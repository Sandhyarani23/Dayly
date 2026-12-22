import React, { useMemo, useState } from 'react';
import { Loader2, Plus, Sparkles, Star, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { deleteEvent, deleteRecap, saveEvent, saveRecap } from '../lib/firestore';
import { generateMonthlyRecap } from '../lib/api';
import { ASSETS, formatDateShort, MOOD_MAP, todayISO } from '../lib/constants';
import { SafeImage } from '../components/SafeImage';
import type { RecapItem } from '../types';

export function MemoriesPage() {
  const { user } = useAuth();
  const { journals, moods, media, events, recaps, refreshEvents, refreshRecaps } = useData();
  const { showToast } = useToast();

  const today = todayISO();
  const todayMonthDay = today.slice(5); // MM-DD
  const currentYear = today.slice(0, 4);

  const [recapMonth, setRecapMonth] = useState(today.slice(0, 7));
  const [generating, setGenerating] = useState(false);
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
    </div>
  );
}
