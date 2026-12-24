import React, { useEffect, useMemo, useState } from 'react';
import { Film, Loader2, Play, Plus, Sparkles, Star, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { deleteEvent, deleteRecap, saveEvent, saveRecap } from '../lib/firestore';
import { generateMemoryReel, generateMonthlyRecap, type MemoryReelPlan } from '../lib/api';
import { ASSETS, formatDateShort, MOOD_MAP, todayISO } from '../lib/constants';
import { SafeImage } from '../components/SafeImage';
import { MemoryReelPlayer } from '../components/MemoryReelPlayer';
import type { RecapItem } from '../types';

interface MemoriesPageProps {
  initialMonth?: string;
  onConsumeInitialMonth?: () => void;
}

export function MemoriesPage({ initialMonth, onConsumeInitialMonth }: MemoriesPageProps) {
  const { user, settings } = useAuth();
  const { journals, moods, media, events, recaps, refreshEvents, refreshRecaps } = useData();
  const { showToast } = useToast();

  const today = todayISO();
  const todayMonthDay = today.slice(5); // MM-DD
  const currentYear = today.slice(0, 4);

  const [recapMonth, setRecapMonth] = useState(initialMonth || today.slice(0, 7));
  const [reelScope, setReelScope] = useState<'month' | 'all'>('month');
  const [creatingReel, setCreatingReel] = useState(false);
  const [activeReel, setActiveReel] = useState<{ plan: MemoryReelPlan; monthLabel: string; periodKey: string } | null>(
    null
  );
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    if (initialMonth) {
      setRecapMonth(initialMonth);
      setReelScope('month');
      onConsumeInitialMonth?.();
    }
  }, [initialMonth, onConsumeInitialMonth]);
  const [draftRecap, setDraftRecap] = useState<{
    id?: string;
    periodKey: string;
    title: string;
    story: string;
    events: string[];
    highlights: string[];
    achievements: string[];
    moodSummary: string;
    reflectionPrompt: string;
  } | null>(null);
  const [savingRecap, setSavingRecap] = useState(false);

  // Add life event
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState(today);
  const [eventDesc, setEventDesc] = useState('');

  const onThisDay = useMemo(
    () => journals.filter((j) => j.date.slice(5) === todayMonthDay && j.date.slice(0, 4) !== currentYear),
    [journals, todayMonthDay, currentYear]
  );

  const favJournals = useMemo(() => journals.filter((j) => j.isFavorite), [journals]);
  const favMedia = useMemo(() => media.filter((m) => m.isFavorite), [media]);
  const allPhotos = useMemo(() => media.filter((m) => m.type === 'photo' && m.storageUrl), [media]);
  const monthPhotos = useMemo(
    () => allPhotos.filter((m) => m.monthKey === recapMonth),
    [allPhotos, recapMonth]
  );
  const reelPhotos = useMemo(
    () => (reelScope === 'month' && monthPhotos.length > 0 ? monthPhotos : allPhotos).slice(0, 20),
    [reelScope, monthPhotos, allPhotos]
  );
  const selectedMonthLabel = useMemo(() => {
    if (reelScope === 'all' || monthPhotos.length === 0) return 'All Memories';
    const [y, m] = recapMonth.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }, [recapMonth, reelScope, monthPhotos.length]);

  const handleCreateAiMemoryVideo = async () => {
    if (reelPhotos.length === 0) {
      showToast('Upload or import at least one photo into your Gallery first.', 'info');
      return;
    }
    setCreatingReel(true);
    try {
      const mJournals = journals
        .filter((j) => (reelScope === 'all' ? true : j.date.startsWith(recapMonth)))
        .slice(0, 15)
        .map((j) => ({ date: j.date, title: j.title, mood: j.mood, excerpt: j.content.slice(0, 300) }));
      const mMoods = moods
        .filter((md) => (reelScope === 'all' ? true : md.date.startsWith(recapMonth)))
        .slice(0, 25)
        .map((md) => ({ date: md.date, mood: md.mood, intensity: md.intensity }));

      const plan = await generateMemoryReel({
        monthLabel: selectedMonthLabel,
        items: reelPhotos.map((p) => ({
          id: p.id,
          title: p.title,
          date: p.date,
          description: p.description || '',
          url: p.storageUrl,
        })),
        journals: mJournals,
        moods: mMoods,
      });
      setActiveReel({ plan, monthLabel: selectedMonthLabel, periodKey: recapMonth });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not build memory video.', 'error');
    } finally {
      setCreatingReel(false);
    }
  };

  const handleSaveReelToRecaps = async (plan: MemoryReelPlan) => {
    if (!user || !activeReel) return;
    try {
      await saveRecap(user.uid, {
        periodType: 'monthly',
        periodKey: activeReel.periodKey,
        title: plan.title,
        story: plan.narrationScript || plan.subtitle,
        events: [`theme:${plan.theme}`, `music:${plan.musicVibe}`],
        highlights: plan.slides.map((s) => `${s.dateLabel}: ${s.caption}`),
        moodSummary: plan.subtitle,
        mediaIds: plan.slides.map((s) => s.mediaId),
      });
      await refreshRecaps();
      showToast('AI memory reel saved to your recaps.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save memory reel.', 'error');
    }
  };

  const replaySavedRecapAsReel = (rec: RecapItem) => {
    const ids = rec.mediaIds || [];
    const matchedPhotos = ids
      .map((id) => media.find((m) => m.id === id && m.type === 'photo' && m.storageUrl))
      .filter((m): m is (typeof media)[number] => Boolean(m));
    if (matchedPhotos.length === 0) {
      showToast('No stored photos are linked to this recap yet.', 'info');
      return;
    }
    const [y, m] = rec.periodKey.split('-').map(Number);
    const label = new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const themeMeta = rec.events?.find((ev) => ev.startsWith('theme:'))?.replace('theme:', '') as MemoryReelPlan['theme'] | undefined;
    const musicMeta = rec.events?.find((ev) => ev.startsWith('music:'))?.replace('music:', '') as MemoryReelPlan['musicVibe'] | undefined;
    const motions: MemoryReelPlan['slides'][number]['motion'][] = ['zoom-in', 'pan-right', 'zoom-out', 'pan-left'];
    setActiveReel({
      monthLabel: label,
      periodKey: rec.periodKey,
      plan: {
        title: rec.title,
        subtitle: rec.moodSummary || `${label} · Moments kept`,
        theme: themeMeta && ['warm-film', 'botanical', 'golden-hour', 'midnight'].includes(themeMeta) ? themeMeta : 'warm-film',
        musicVibe: musicMeta && ['calm-piano', 'warm-ambient', 'lofi-breeze'].includes(musicMeta) ? musicMeta : 'warm-ambient',
        narrationScript: rec.story.slice(0, 450),
        slides: matchedPhotos.map((p, idx) => {
          const savedHighlight = rec.highlights?.[idx] || '';
          const caption = savedHighlight.includes(': ') ? savedHighlight.split(': ').slice(1).join(': ') : savedHighlight || p.title;
          return {
            mediaId: p.id,
            caption,
            dateLabel: formatDateShort(p.date),
            motion: motions[idx % motions.length],
            filter: 'warm',
          };
        }),
      },
    });
  };

  const handleGenerateRecap = async () => {
    const [y, m] = recapMonth.split('-').map(Number);
    const monthLabel = new Date(y, m - 1, 1).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });

    const mJournals = journals
      .filter((j) => j.date.startsWith(recapMonth))
      .map((j) => ({ date: j.date, title: j.title, mood: j.mood, excerpt: j.content.slice(0, 600) }));
    const mMoods = moods
      .filter((md) => md.date.startsWith(recapMonth))
      .map((md) => ({ date: md.date, mood: md.mood, intensity: md.intensity }));
    const mEvents = events
      .filter((ev) => ev.date.startsWith(recapMonth))
      .map((ev) => ({ date: ev.date, title: ev.title, description: ev.description }));
    const mMediaTitles = media
      .filter((med) => med.monthKey === recapMonth)
      .map((med) => med.title);

    setGenerating(true);
    try {
      const res = await generateMonthlyRecap({
        monthLabel,
        journals: mJournals,
        moods: mMoods,
        events: mEvents,
        mediaTitles: mMediaTitles,
      });
      setDraftRecap({
        periodKey: recapMonth,
        ...res,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not generate recap.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveRecap = async () => {
    if (!user || !draftRecap) return;
    setSavingRecap(true);
    try {
      await saveRecap(
        user.uid,
        {
          periodType: 'monthly',
          periodKey: draftRecap.periodKey,
          title: draftRecap.title,
          story: draftRecap.story,
          events: draftRecap.events,
          highlights: draftRecap.highlights,
          achievements: draftRecap.achievements,
          moodSummary: draftRecap.moodSummary,
          reflectionPrompt: draftRecap.reflectionPrompt,
          mediaIds: media.filter((m) => m.monthKey === draftRecap.periodKey).slice(0, 20).map((m) => m.id),
        },
        draftRecap.id
      );
      await refreshRecaps();
      setDraftRecap(null);
      showToast('Monthly recap saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save recap.', 'error');
    } finally {
      setSavingRecap(false);
    }
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !eventTitle.trim()) return;
    try {
      await saveEvent(user.uid, {
        title: eventTitle.trim(),
        date: eventDate,
        description: eventDesc.trim(),
        isImportant: true,
      });
      setEventTitle('');
      setEventDesc('');
      await refreshEvents();
      showToast('Milestone saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add event.', 'error');
    }
  };

  const editSavedRecap = (rec: RecapItem) => {
    setDraftRecap({
      id: rec.id,
      periodKey: rec.periodKey,
      title: rec.title,
      story: rec.story,
      events: rec.events || [],
      highlights: rec.highlights || [],
      achievements: rec.achievements || [],
      moodSummary: rec.moodSummary || '',
      reflectionPrompt: rec.reflectionPrompt || '',
    });
  };

  return (
    <div className="space-y-8">
      <div className="relative rounded-2xl overflow-hidden min-h-[200px] flex items-end p-7 border border-[#E6E2DA] dark:border-[#2A302C]">
        <SafeImage
          src={ASSETS.memoriesCover}
          alt="Instant prints and pressed fern on warm paper cloth"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#161412]/85 via-[#161412]/40 to-transparent" />
        <div className="relative z-10 text-white max-w-xl">
          <h1 className="font-serif-display text-3xl sm:text-4xl font-normal">Memories &amp; recaps</h1>
          <p className="text-sm text-white/80 mt-2">
            Revisit past days, treasured photos, life milestones, and editable monthly stories grounded only in what you actually wrote.
          </p>
        </div>
      </div>

      {/* AI Monthly Memory Video Maker */}
      <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-serif-display text-xl font-medium flex items-center gap-2">
              <Film className="w-4.5 h-4.5 text-[#2F5D50] dark:text-[#6BA894]" />
              AI memory video
            </h2>
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
              Gemini looks at your uploaded photos, adds poetic captions, cinematic motion, color grading, and music—ready to watch or download as a video.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              type="month"
              value={recapMonth}
              onChange={(e) => {
                setRecapMonth(e.target.value);
                setReelScope('month');
              }}
              className="px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-xs font-mono"
            />
            {allPhotos.length > 0 && monthPhotos.length === 0 && (
              <button
                type="button"
                onClick={() => setReelScope('all')}
                className="px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] text-xs hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
              >
                Use all {allPhotos.length} photos
              </button>
            )}
            <button
              type="button"
              disabled={creatingReel || reelPhotos.length === 0}
              onClick={() => void handleCreateAiMemoryVideo()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap"
            >
              {creatingReel ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {creatingReel ? 'Editing film...' : 'Create memory video'}
            </button>
          </div>
        </div>

        {reelPhotos.length > 0 ? (
          <div className="space-y-2">
            <p className="text-[11px] font-mono text-[#6E6A63] dark:text-[#9EA39C]">
              {reelPhotos.length} {reelPhotos.length === 1 ? 'photo' : 'photos'} selected from {selectedMonthLabel}
            </p>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {reelPhotos.slice(0, 10).map((p) => (
                <div
                  key={p.id}
                  className="shrink-0 w-24 h-16 rounded-xl overflow-hidden border border-[#E6E2DA] dark:border-[#2A302C] bg-[#F2F0EB] dark:bg-[#1F2421]"
                >
                  <SafeImage src={p.storageUrl!} alt={p.title} className="w-full h-full object-cover" />
                </div>
              ))}
              {reelPhotos.length > 10 && (
                <div className="shrink-0 w-20 h-16 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#F2F0EB] dark:bg-[#1F2421] flex items-center justify-center text-xs font-mono text-[#6E6A63]">
                  +{reelPhotos.length - 10}
                </div>
              )}
            </div>
          </div>
        ) : (
          <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
            Import photos into your Gallery (or send images in Companion chat) to automatically edit them into a monthly AI memory video.
          </p>
        )}
      </section>

      {/* Monthly Recap Builder */}
      <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-serif-display text-xl font-medium">Monthly recap</h2>
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-0.5">
              Generated strictly from your saved entries, moods, events, and media titles for the selected month.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="month"
              value={recapMonth}
              onChange={(e) => setRecapMonth(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-xs font-mono"
            />
            <button
              type="button"
              disabled={generating}
              onClick={handleGenerateRecap}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white text-xs font-medium disabled:opacity-60 whitespace-nowrap"
            >
              {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {generating ? 'Writing recap...' : 'Prepare recap'}
            </button>
          </div>
        </div>

        {draftRecap && (
          <div className="p-5 rounded-xl bg-[#FAF9F6] dark:bg-[#121513] border border-[#E6E2DA] dark:border-[#2A302C] space-y-4">
            <input
              value={draftRecap.title}
              onChange={(e) => setDraftRecap({ ...draftRecap, title: e.target.value })}
              className="w-full font-serif-display text-xl bg-transparent border-b border-[#E6E2DA] dark:border-[#2A302C] pb-2 focus:outline-none"
            />
            <textarea
              rows={7}
              value={draftRecap.story}
              onChange={(e) => setDraftRecap({ ...draftRecap, story: e.target.value })}
              className="w-full bg-transparent text-sm leading-relaxed focus:outline-none"
            />
            {draftRecap.moodSummary && (
              <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
                <strong>Mood highlight:</strong> {draftRecap.moodSummary}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDraftRecap(null)}
                className="px-3.5 py-2 text-xs text-[#6E6A63]"
              >
                Discard
              </button>
              <button
                type="button"
                disabled={savingRecap}
                onClick={handleSaveRecap}
                className="px-4 py-2 rounded-lg bg-[#2F5D50] text-white text-xs font-medium"
              >
                {savingRecap ? 'Saving...' : 'Save recap'}
              </button>
            </div>
          </div>
        )}

        {recaps.filter((r) => r.periodType === 'monthly').length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            {recaps
              .filter((r) => r.periodType === 'monthly')
              .map((rec) => (
                <article
                  key={rec.id}
                  className="p-5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-[#6E6A63]">{rec.periodKey}</span>
                    <div className="flex items-center gap-2">
                      {(rec.mediaIds || []).length > 0 && (
                        <button
                          type="button"
                          onClick={() => replaySavedRecapAsReel(rec)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#2F5D50] dark:text-[#6BA894] hover:underline"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          Play film
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => editSavedRecap(rec)}
                        className="text-xs text-[#2F5D50] dark:text-[#6BA894] hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!user) return;
                          await deleteRecap(user.uid, rec.id);
                          await refreshRecaps();
                        }}
                        className="text-[#6E6A63] hover:text-[#9F1239]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <h3 className="font-serif-display text-lg font-medium">{rec.title}</h3>
                  <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] line-clamp-4 leading-relaxed">
                    {rec.story}
                  </p>
                </article>
              ))}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* This Day in Previous Years + Favorites */}
        <div className="lg:col-span-7 space-y-6">
          <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6">
            <h2 className="font-serif-display text-lg font-medium mb-3">On this day</h2>
            {onThisDay.length === 0 ? (
              <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C]">
                As the years build, past reflections from {todayMonthDay} will gently resurface here.
              </p>
            ) : (
              onThisDay.map((j) => (
                <div key={j.id} className="py-3 border-t border-[#E6E2DA] dark:border-[#2A302C] first:border-t-0">
                  <p className="text-xs font-mono text-[#6E6A63]">
                    {j.date} · {MOOD_MAP[j.mood]?.label}
                  </p>
                  <p className="font-serif-display text-base font-medium mt-0.5">{j.title}</p>
                  <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] mt-1 line-clamp-3">{j.content}</p>
                </div>
              ))
            )}
          </section>

          <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-4">
            <h2 className="font-serif-display text-lg font-medium flex items-center gap-2">
              <Star className="w-4 h-4 fill-[#B45309] text-[#B45309]" />
              Treasured moments
            </h2>
            {favJournals.length === 0 && favMedia.length === 0 ? (
              <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C]">
                Star any journal entry, photo, or video diary to keep it here.
              </p>
            ) : (
              <>
                {favJournals.map((j) => (
                  <div key={j.id} className="pb-3 border-b border-[#E6E2DA] dark:border-[#2A302C] last:border-b-0">
                    <p className="text-xs font-mono text-[#6E6A63]">{formatDateShort(j.date)}</p>
                    <p className="font-serif-display text-base font-medium">{j.title}</p>
                    <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] line-clamp-2 mt-0.5">
                      {j.summary || j.content}
                    </p>
                  </div>
                ))}
                {favMedia.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2">
                    {favMedia.map((m) => (
                      <div key={m.id} className="rounded-xl overflow-hidden border border-[#E6E2DA] dark:border-[#2A302C]">
                        {m.type === 'photo' && m.storageUrl ? (
                          <SafeImage src={m.storageUrl} alt={m.title} className="w-full h-24 object-cover" />
                        ) : (
                          <div className="h-24 flex items-center justify-center p-2 bg-[#F2F0EB] dark:bg-[#1F2421] text-xs text-center">
                            {m.title}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        </div>

        {/* Important Life Events */}
        <div className="lg:col-span-5">
          <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-4">
            <h2 className="font-serif-display text-lg font-medium">Important events</h2>
            <form onSubmit={handleAddEvent} className="space-y-2.5">
              <input
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                placeholder="Milestone title..."
                className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
              />
              <input
                type="date"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-xs font-mono"
              />
              <textarea
                rows={2}
                value={eventDesc}
                onChange={(e) => setEventDesc(e.target.value)}
                placeholder="Why this day mattered..."
                className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
              />
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#2F5D50] text-white text-xs font-medium"
              >
                <Plus className="w-3.5 h-3.5" />
                Add milestone
              </button>
            </form>

            <div className="divide-y divide-[#E6E2DA] dark:divide-[#2A302C] pt-2">
              {events.length === 0 ? (
                <p className="text-xs text-[#6E6A63] py-2">No life events added yet.</p>
              ) : (
                events.map((ev) => (
                  <div key={ev.id} className="py-3 flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-mono text-[#6E6A63]">{ev.date}</p>
                      <p className="text-sm font-medium mt-0.5">{ev.title}</p>
                      {ev.description && (
                        <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-0.5">{ev.description}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user) return;
                        await deleteEvent(user.uid, ev.id);
                        await refreshEvents();
                      }}
                      className="p-1 text-[#6E6A63] hover:text-[#9F1239]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>

      {activeReel && (
        <MemoryReelPlayer
          plan={activeReel.plan}
          mediaItems={media}
          monthLabel={activeReel.monthLabel}
          ttsVoice={settings.ttsVoice}
          onSaveReel={handleSaveReelToRecaps}
          onClose={() => setActiveReel(null)}
        />
      )}
    </div>
  );
}
