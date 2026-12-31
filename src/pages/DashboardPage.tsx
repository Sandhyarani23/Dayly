import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  MessageCircle,
  Video,
  Heart,
  RefreshCw,
  Calendar as CalendarIcon,
  Check,
  Phone,
} from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import {
  ASSETS,
  DEFAULT_REFLECTION_PROMPTS,
  formatDateLong,
  formatDateShort,
  greetingByTime,
  MOOD_MAP,
  todayISO,
} from '../lib/constants';
import { fetchReflectionPrompt } from '../lib/api';
import { saveMoodRecord } from '../lib/firestore';
import { SafeImage } from '../components/SafeImage';
import { InteractiveCalendar } from '../components/InteractiveCalendar';
import type { MoodType, NavSection } from '../types';

interface DashboardPageProps {
  onNavigate: (
    section: NavSection,
    payload?: {
      openJournalDate?: string;
      openJournalId?: string;
      prompt?: string;
      openVoice?: boolean;
      openVideo?: boolean;
    }
  ) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const { user, profile } = useAuth();
  const { journals, conversations, moods, media, reminders, memories, refreshMoods } = useData();
  const { showToast } = useToast();

  const today = todayISO();
  const currentMonth = today.slice(0, 7);
  const firstName = (profile?.displayName || 'Friend').split(' ')[0];

  const [selectedDate, setSelectedDate] = useState(today);
  const [prompt, setPrompt] = useState(() => {
    const idx = new Date().getDate() % DEFAULT_REFLECTION_PROMPTS.length;
    return DEFAULT_REFLECTION_PROMPTS[idx];
  });
  const [refreshingPrompt, setRefreshingPrompt] = useState(false);
  const [savingMood, setSavingMood] = useState(false);

  const todayJournals = useMemo(
    () => journals.filter((j) => j.date === today && !j.isDraft),
    [journals, today]
  );
  const todayMood = useMemo(() => moods.find((m) => m.date === today), [moods, today]);
  const recentJournals = journals.slice(0, 4);
  const recentVideos = useMemo(() => media.filter((m) => m.type === 'video').slice(0, 3), [media]);
  const recentChats = conversations.slice(0, 3);
  const upcomingReminders = useMemo(
    () => reminders.filter((r) => !r.completed && r.date >= today).slice(0, 4),
    [reminders, today]
  );
  const monthlyMemories = useMemo(
    () => ({
      entries: journals.filter((j) => j.date.startsWith(currentMonth) && !j.isDraft).length,
      mediaCount: media.filter((m) => m.monthKey === currentMonth).length,
      moodCount: moods.filter((m) => m.date.startsWith(currentMonth)).length,
    }),
    [journals, media, moods, currentMonth]
  );

  // Selected calendar date details
  const selectedDayDetails = useMemo(() => {
    const matchesTs = (val: unknown) => {
      if (!val) return false;
      if (typeof val === 'string' && val.startsWith(selectedDate)) return true;
      let ms = 0;
      if (typeof val === 'object' && val !== null) {
        if ('toMillis' in val && typeof (val as { toMillis?: unknown }).toMillis === 'function') {
          ms = (val as { toMillis: () => number }).toMillis();
        } else if ('seconds' in val && typeof (val as { seconds?: unknown }).seconds === 'number') {
          ms = (val as { seconds: number }).seconds * 1000;
        }
      } else if (typeof val === 'number') {
        ms = val;
      }
      if (!ms || Number.isNaN(ms)) return false;
      const d = new Date(ms);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return iso === selectedDate;
    };
    return {
      journals: journals.filter((j) => j.date === selectedDate),
      conversations: conversations.filter((c) => c.dateKey === selectedDate || (!c.dateKey && matchesTs(c.updatedAt || c.createdAt))),
      moods: moods.filter((m) => m.date === selectedDate),
      media: media.filter((m) => m.date === selectedDate),
      reminders: reminders.filter((r) => r.date === selectedDate),
      memories: memories.filter((mem) => mem.date === selectedDate || (!mem.date && matchesTs(mem.createdAt))),
    };
  }, [selectedDate, journals, conversations, moods, media, reminders, memories]);

  // 7-day activity chart
  const weeklyData = useMemo(() => {
    const days: Array<{ day: string; date: string; entries: number; moodScore: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { weekday: 'short' });
      const entries = journals.filter((j) => j.date === iso).length;
      const dayMood = moods.find((m) => m.date === iso);
      days.push({
        day: label,
        date: iso,
        entries,
        moodScore: dayMood ? dayMood.intensity : 0,
      });
    }
    return days;
  }, [journals, moods]);

  const handleRefreshPrompt = async () => {
    setRefreshingPrompt(true);
    try {
      const res = await fetchReflectionPrompt({
        recentMoods: moods.slice(0, 5).map((m) => m.mood),
        recentTopics: journals
          .slice(0, 4)
          .flatMap((j) => j.tags || [])
          .slice(0, 6),
        timeOfDay: greetingByTime().toLowerCase(),
      });
      if (res.prompt) setPrompt(res.prompt);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not fetch a new prompt.', 'error');
    } finally {
      setRefreshingPrompt(false);
    }
  };

  const quickLogMood = async (mood: MoodType) => {
    if (!user) return;
    setSavingMood(true);
    try {
      const intensity = MOOD_MAP[mood].score;
      await saveMoodRecord(
        user.uid,
        {
          date: today,
          mood,
          intensity,
          note: todayMood?.note || '',
          isAiSuggested: false,
        },
        todayMood?.id
      );
      await refreshMoods();
      showToast(`Today's mood set to ${MOOD_MAP[mood].label}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save mood.', 'error');
    } finally {
      setSavingMood(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header Greeting */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs tabular-nums text-[#6E6A63] dark:text-[#9EA39C] mb-1.5">
            {formatDateLong(today)}
          </p>
          <h1 className="font-serif-display text-3xl sm:text-4xl font-normal tracking-tight">
            {greetingByTime()}, {firstName}
          </h1>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => onNavigate('journal', { openJournalDate: today })}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:hover:bg-[#82BAA7] text-white dark:text-[#0F1110] text-sm font-medium transition-colors whitespace-nowrap"
          >
            <BookOpen className="w-4 h-4" />
            Write today
          </button>
          <button
            type="button"
            onClick={() => onNavigate('companion', { openVoice: true })}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] text-sm font-medium transition-colors whitespace-nowrap"
          >
            <Phone className="w-4 h-4 text-[#2F5D50] dark:text-[#6BA894]" />
            Talk to companion
          </button>
          <button
            type="button"
            onClick={() => onNavigate('companion', { openVideo: true })}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] text-sm font-medium transition-colors whitespace-nowrap"
          >
            <Video className="w-4 h-4 text-[#2F5D50] dark:text-[#6BA894]" />
            Video call
          </button>
        </div>
      </header>

      {/* Hero Reflection Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 relative rounded-2xl overflow-hidden min-h-[260px] flex flex-col justify-end p-7 border border-[#E6E2DA] dark:border-[#2A302C]">
          <SafeImage
            src={ASSETS.heroSanctuary}
            alt="Sunlit oak desk with open journal and cup of tea"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#141311]/88 via-[#141311]/45 to-[#141311]/15" />

          <div className="relative z-10 max-w-xl">
            <p className="text-xs text-white/75 mb-2">Daily reflection prompt</p>
            <p className="font-serif-display text-xl sm:text-2xl text-white leading-snug mb-5">
              {prompt}
            </p>
            <div className="flex items-center gap-4 flex-wrap">
              <button
                type="button"
                onClick={() => onNavigate('companion', { prompt })}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-white hover:underline"
              >
                Reflect in chat
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleRefreshPrompt}
                disabled={refreshingPrompt}
                className="inline-flex items-center gap-1.5 text-xs text-white/80 hover:text-white transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingPrompt ? 'animate-spin' : ''}`} />
                New prompt
              </button>
            </div>
          </div>
        </div>

        {/* Today's Status & Quick Mood */}
        <div className="lg:col-span-5 rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 flex flex-col justify-between gap-5">
          <div>
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mb-1">Today’s check-in</p>
            <div className="flex items-baseline justify-between gap-4 pb-4 border-b border-[#E6E2DA] dark:border-[#2A302C]">
              <div>
                <h2 className="font-serif-display text-xl font-medium">
                  {todayJournals.length > 0 ? 'Journal recorded' : 'Waiting for today’s entry'}
                </h2>
                <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-1">
                  {todayJournals.length > 0
                    ? `${todayJournals.length} ${todayJournals.length === 1 ? 'entry' : 'entries'} saved today`
                    : 'Even three quiet lines count.'}
                </p>
              </div>
              {todayJournals.length > 0 && (
                <Check className="w-5 h-5 text-[#2F5D50] dark:text-[#6BA894] shrink-0" />
              )}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
                {todayMood ? `Current mood: ${MOOD_MAP[todayMood.mood].label}` : 'How are you feeling right now?'}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('moods')}
                className="text-xs text-[#2F5D50] dark:text-[#6BA894] hover:underline"
              >
                Full tracker
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['peaceful', 'happy', 'grateful', 'neutral', 'anxious', 'stressed', 'sad'] as MoodType[]).map(
                (m) => {
                  const active = todayMood?.mood === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      disabled={savingMood}
                      onClick={() => quickLogMood(m)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#2F5D50] text-white dark:bg-[#6BA894] dark:text-[#0F1110]'
                          : 'bg-[#F2F0EB] dark:bg-[#1F2421] text-[#1C1917] dark:text-[#F3F2EE] hover:bg-[#E6E2DA] dark:hover:bg-[#2A302C]'
                      }`}
                    >
                      {MOOD_MAP[m].label}
                    </button>
                  );
                }
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-4 border-t border-[#E6E2DA] dark:border-[#2A302C]">
            <div>
              <p className="font-mono text-lg font-medium tabular-nums">{monthlyMemories.entries}</p>
              <p className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C]">Entries this mo.</p>
            </div>
            <div>
              <p className="font-mono text-lg font-medium tabular-nums">{monthlyMemories.mediaCount}</p>
              <p className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C]">Media saved</p>
            </div>
            <div>
              <p className="font-mono text-lg font-medium tabular-nums">{monthlyMemories.moodCount}</p>
              <p className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C]">Check-ins</p>
            </div>
          </div>
        </div>
      </section>

      {/* Quick Actions */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Record video diary', sub: 'Camera & Gemini notes', icon: Video, target: 'video-diary' as NavSection },
          { label: 'Log mood check-in', sub: 'Track energy & patterns', icon: Heart, target: 'moods' as NavSection },
          { label: 'Open memories', sub: 'On this day & recaps', icon: CalendarIcon, target: 'memories' as NavSection },
          { label: 'Weekly insights', sub: 'Patterns & themes', icon: BookOpen, target: 'insights' as NavSection },
        ].map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.label}
              type="button"
              onClick={() => onNavigate(action.target)}
              className="text-left p-4 rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] hover:border-[#2F5D50]/50 dark:hover:border-[#6BA894]/50 transition-colors"
            >
              <Icon className="w-4 h-4 text-[#2F5D50] dark:text-[#6BA894] mb-3" />
              <p className="text-sm font-medium text-[#1C1917] dark:text-[#F3F2EE]">{action.label}</p>
              <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-0.5">{action.sub}</p>
            </button>
          );
        })}
      </section>

      {/* Main Split: Calendar + Selected Day | Weekly Activity + Recents */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-5">
          <InteractiveCalendar
            journals={journals}
            moods={moods}
            media={media}
            conversations={conversations}
            reminders={reminders}
            memories={memories}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
          />

          <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-serif-display text-base font-medium">{formatDateLong(selectedDate)}</h3>
              <button
                type="button"
                onClick={() => onNavigate('journal', { openJournalDate: selectedDate })}
                className="text-xs text-[#2F5D50] dark:text-[#6BA894] hover:underline"
              >
                Add entry
              </button>
            </div>

            {selectedDayDetails.journals.length === 0 &&
            selectedDayDetails.conversations.length === 0 &&
            selectedDayDetails.moods.length === 0 &&
            selectedDayDetails.media.length === 0 &&
            selectedDayDetails.reminders.length === 0 &&
            selectedDayDetails.memories.length === 0 ? (
              <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] py-3">
                Nothing recorded for this date yet.
              </p>
            ) : (
              <div className="space-y-3 text-sm">
                {selectedDayDetails.moods.map((m) => (
                  <div key={m.id} className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
                    Mood · <span className="text-[#1C1917] dark:text-[#F3F2EE] font-medium">{MOOD_MAP[m.mood].label}</span> ({m.intensity}/10)
                    {m.note ? ` — ${m.note}` : ''}
                  </div>
                ))}
                {selectedDayDetails.journals.map((j) => (
                  <button
                    key={j.id}
                    type="button"
                    onClick={() => onNavigate('journal', { openJournalId: j.id })}
                    className="block w-full text-left py-2 border-t border-[#E6E2DA] dark:border-[#2A302C] hover:text-[#2F5D50] dark:hover:text-[#6BA894] transition-colors"
                  >
                    <p className="font-medium truncate">Journal · {j.title}</p>
                    <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] line-clamp-1 mt-0.5">
                      {j.summary || j.content}
                    </p>
                  </button>
                ))}
                {selectedDayDetails.conversations.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onNavigate('companion')}
                    className="block w-full text-left py-2 border-t border-[#E6E2DA] dark:border-[#2A302C] hover:text-[#2F5D50] dark:hover:text-[#6BA894] transition-colors"
                  >
                    <p className="text-xs font-medium truncate">Chat · {c.title}</p>
                    <p className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C] line-clamp-1">
                      {c.lastMessagePreview || `${c.messageCount || 0} messages`}
                    </p>
                  </button>
                ))}
                {selectedDayDetails.reminders.map((r) => (
                  <div key={r.id} className="text-xs pt-2 border-t border-[#E6E2DA] dark:border-[#2A302C] flex items-center justify-between gap-2">
                    <span className={r.completed ? 'line-through text-[#6E6A63]' : 'font-medium'}>
                      Reminder · {r.title}
                    </span>
                    <span className="font-mono text-[10px] text-[#6E6A63] tabular-nums">{r.time}</span>
                  </div>
                ))}
                {selectedDayDetails.memories.map((mem) => (
                  <div key={mem.id} className="text-xs pt-2 border-t border-[#E6E2DA] dark:border-[#2A302C] text-[#6E6A63] dark:text-[#9EA39C]">
                    Memory · <span className="text-[#1C1917] dark:text-[#F3F2EE]">{mem.content}</span>
                  </div>
                ))}
                {selectedDayDetails.media.length > 0 && (
                  <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] pt-2 border-t border-[#E6E2DA] dark:border-[#2A302C]">
                    {selectedDayDetails.media.length} media item(s) saved on this day
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 space-y-6">
          {/* Weekly Activity Chart */}
          <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h3 className="font-serif-display text-lg font-medium">Weekly reflection rhythm</h3>
                <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-0.5">
                  Journal entries recorded over the past seven days
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('insights')}
                className="text-xs text-[#2F5D50] dark:text-[#6BA894] hover:underline whitespace-nowrap"
              >
                View insights
              </button>
            </div>
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklyData}>
                  <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#6E6A63' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6E6A63' }} axisLine={false} tickLine={false} width={28} />
                  <Tooltip
                    cursor={{ fill: 'rgba(47, 93, 80, 0.08)' }}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #E6E2DA',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="entries" name="Entries" fill="#2F5D50" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Recent Journal Entries */}
          <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-serif-display text-lg font-medium">Recent entries</h3>
              <button
                type="button"
                onClick={() => onNavigate('journal')}
                className="text-xs text-[#2F5D50] dark:text-[#6BA894] hover:underline"
              >
                All entries
              </button>
            </div>
            {recentJournals.length === 0 ? (
              <div className="py-6 text-center">
                <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] mb-3">
                  Your journal is waiting for its very first page.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('journal', { openJournalDate: today })}
                  className="text-sm font-medium text-[#2F5D50] dark:text-[#6BA894] hover:underline"
                >
                  Write your first entry
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#E6E2DA] dark:divide-[#2A302C]">
                {recentJournals.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => onNavigate('journal', { openJournalId: entry.id })}
                    className="w-full text-left py-3.5 first:pt-0 last:pb-0 group"
                  >
                    <div className="flex items-center gap-2 text-xs text-[#6E6A63] dark:text-[#9EA39C] mb-1">
                      <span className="font-mono tabular-nums">{formatDateShort(entry.date)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{MOOD_MAP[entry.mood]?.label || entry.mood}</span>
                      {entry.isDraft && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Draft</span>
                        </>
                      )}
                    </div>
                    <p className="font-serif-display text-base font-medium group-hover:text-[#2F5D50] dark:group-hover:text-[#6BA894] transition-colors">
                      {entry.title}
                    </p>
                    <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] line-clamp-1 mt-1">
                      {entry.summary || entry.content}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 2-col recents: Conversations + Reminders & Videos */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-serif-display text-base font-medium">Recent conversations</h3>
                <button
                  type="button"
                  onClick={() => onNavigate('companion')}
                  className="text-xs text-[#2F5D50] dark:text-[#6BA894] hover:underline"
                >
                  Open
                </button>
              </div>
              {recentChats.length === 0 ? (
                <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] py-3">
                  No conversations yet. Start chatting with your companion anytime.
                </p>
              ) : (
                <div className="space-y-3">
                  {recentChats.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onNavigate('companion')}
                      className="block w-full text-left hover:text-[#2F5D50] dark:hover:text-[#6BA894] transition-colors"
                    >
                      <p className="text-sm font-medium truncate">{c.title}</p>
                      <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] truncate mt-0.5">
                        {c.lastMessagePreview || 'Open conversation'}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-serif-display text-base font-medium">Upcoming reminders</h3>
                <button
                  type="button"
                  onClick={() => onNavigate('reminders')}
                  className="text-xs text-[#2F5D50] dark:text-[#6BA894] hover:underline"
                >
                  Manage
                </button>
              </div>
              {upcomingReminders.length === 0 ? (
                <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] py-3">
                  No upcoming reminders. Add a daily journaling nudge when ready.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {upcomingReminders.map((r) => (
                    <div key={r.id} className="text-sm">
                      <p className="font-medium truncate">{r.title}</p>
                      <p className="text-xs font-mono tabular-nums text-[#6E6A63] dark:text-[#9EA39C]">
                        {formatDateShort(r.date)} · {r.time} · {r.repeat}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {recentVideos.length > 0 && (
            <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-serif-display text-base font-medium">Recent video diaries</h3>
                <button
                  type="button"
                  onClick={() => onNavigate('video-diary')}
                  className="text-xs text-[#2F5D50] dark:text-[#6BA894] hover:underline"
                >
                  View all
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {recentVideos.map((vid) => (
                  <button
                    key={vid.id}
                    type="button"
                    onClick={() => onNavigate('video-diary')}
                    className="text-left group"
                  >
                    <p className="text-sm font-medium truncate group-hover:text-[#2F5D50] dark:group-hover:text-[#6BA894]">
                      {vid.title}
                    </p>
                    <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-0.5 font-mono tabular-nums">
                      {formatDateShort(vid.date)}
                      {vid.aiSuggestedMood ? ` · ${vid.aiSuggestedMood}` : ''}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
