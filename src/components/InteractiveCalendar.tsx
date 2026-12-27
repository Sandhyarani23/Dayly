import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Grid,
  Loader2,
  Sparkles,
  BookOpen,
  MessageCircle,
  Heart,
  Image as ImageIcon,
  Bell,
  Bookmark,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { generatePeriodRecap } from '../lib/api';
import { saveRecap } from '../lib/firestore';
import { MOOD_MAP, todayISO } from '../lib/constants';
import { detectSeason, SEASON_CONFIGS } from '../lib/theme';
import type {
  Conversation,
  JournalEntry,
  MediaItem,
  MemoryItem,
  MoodRecord,
  ReminderItem,
} from '../types';

interface InteractiveCalendarProps {
  journals: JournalEntry[];
  moods: MoodRecord[];
  media: MediaItem[];
  conversations?: Conversation[];
  reminders?: ReminderItem[];
  memories?: MemoryItem[];
  selectedDate: string;
  onSelectDate: (date: string) => void;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toDateKeyFromTimestamp(val: unknown): string {
  if (!val) return '';
  let ms = 0;
  if (typeof val === 'object' && val !== null) {
    if ('toMillis' in val && typeof (val as { toMillis?: unknown }).toMillis === 'function') {
      ms = (val as { toMillis: () => number }).toMillis();
    } else if ('seconds' in val && typeof (val as { seconds?: unknown }).seconds === 'number') {
      ms = (val as { seconds: number }).seconds * 1000;
    }
  } else if (typeof val === 'number') {
    ms = val;
  } else if (typeof val === 'string') {
    if (/^\d{4}-\d{2}-\d{2}/.test(val)) return val.slice(0, 10);
    ms = Date.parse(val);
  }
  if (!ms || Number.isNaN(ms)) return '';
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface DaySummary {
  entries: number;
  chats: number;
  moods: number;
  mood?: string;
  photos: number;
  videos: number;
  audio: number;
  reminders: number;
  memories: number;
}

export function InteractiveCalendar({
  journals,
  moods,
  media,
  conversations = [],
  reminders = [],
  memories = [],
  selectedDate,
  onSelectDate,
}: InteractiveCalendarProps) {
  const { user, settings } = useAuth();
  const { recaps, refreshRecaps } = useData();
  const { showToast } = useToast();

  const now = new Date();
  const currentYear = now.getFullYear();
  const [viewMode, setViewMode] = useState<'month' | 'year'>('month');
  const [viewYear, setViewYear] = useState(() => {
    const parsed = Number(selectedDate?.slice(0, 4));
    return Number.isFinite(parsed) && parsed >= 1970 && parsed <= 2100 ? parsed : currentYear;
  });
  const [viewMonth, setViewMonth] = useState(() => {
    const parsed = Number(selectedDate?.slice(5, 7));
    return Number.isFinite(parsed) && parsed >= 1 && parsed <= 12 ? parsed - 1 : now.getMonth();
  });
  const [generatingRecap, setGeneratingRecap] = useState(false);

  const monthSeason = detectSeason(new Date(viewYear, viewMonth, 15), settings.hemisphere || 'north');
  const seasonMeta = SEASON_CONFIGS[monthSeason];
  const today = todayISO();

  const yearOptions = useMemo(() => {
    const years = new Set<number>();
    for (let y = currentYear - 4; y <= currentYear + 2; y++) years.add(y);
    for (const j of journals) {
      const y = Number(j.date?.slice(0, 4));
      if (y >= 1970 && y <= 2100) years.add(y);
    }
    for (const m of media) {
      if (m.year >= 1970 && m.year <= 2100) years.add(m.year);
    }
    return Array.from(years).sort((a, b) => a - b);
  }, [currentYear, journals, media]);

  const dayMeta = useMemo(() => {
    const map = new Map<string, DaySummary>();
    const getOrCreate = (key: string): DaySummary => {
      let curr = map.get(key);
      if (!curr) {
        curr = { entries: 0, chats: 0, moods: 0, photos: 0, videos: 0, audio: 0, reminders: 0, memories: 0 };
        map.set(key, curr);
      }
      return curr;
    };

    for (const j of journals) {
      if (!j.date) continue;
      const curr = getOrCreate(j.date);
      curr.entries += 1;
      if (j.isMemory) curr.memories += 1;
      curr.mood = curr.mood || j.mood;
    }
    for (const c of conversations) {
      const key = c.dateKey || toDateKeyFromTimestamp(c.updatedAt || c.createdAt);
      if (!key) continue;
      const curr = getOrCreate(key);
      curr.chats += 1;
      if (c.isMemory) curr.memories += 1;
    }
    for (const m of moods) {
      if (!m.date) continue;
      const curr = getOrCreate(m.date);
      curr.moods += 1;
      curr.mood = m.mood;
    }
    for (const item of media) {
      if (!item.date) continue;
      const curr = getOrCreate(item.date);
      if (item.type === 'video') curr.videos += 1;
      else if (item.type === 'audio') curr.audio += 1;
      else curr.photos += 1;
      if (item.isMemory) curr.memories += 1;
    }
    for (const r of reminders) {
      if (!r.date) continue;
      const curr = getOrCreate(r.date);
      curr.reminders += 1;
    }
    for (const mem of memories) {
      const key = mem.date || toDateKeyFromTimestamp(mem.createdAt);
      if (!key) continue;
      const curr = getOrCreate(key);
      curr.memories += 1;
    }
    return map;
  }, [journals, conversations, moods, media, reminders, memories]);

  const yearlyStats = useMemo(() => {
    const prefix = `${viewYear}-`;
    let entries = 0;
    let chats = 0;
    let moodLogs = 0;
    let mediaCount = 0;
    let reminderCount = 0;
    let memoryCount = 0;
    let activeDays = 0;
    const moodFreq = new Map<string, number>();

    for (const [dateStr, meta] of dayMeta.entries()) {
      if (!dateStr.startsWith(prefix)) continue;
      const total = meta.entries + meta.chats + meta.moods + meta.photos + meta.videos + meta.audio + meta.reminders + meta.memories;
      if (total > 0) activeDays += 1;
      entries += meta.entries;
      chats += meta.chats;
      moodLogs += meta.moods;
      mediaCount += meta.photos + meta.videos + meta.audio;
      reminderCount += meta.reminders;
      memoryCount += meta.memories;
      if (meta.mood) {
        moodFreq.set(meta.mood, (moodFreq.get(meta.mood) || 0) + 1);
      }
    }

    let topMood: string | null = null;
    let topCount = 0;
    for (const [m, c] of moodFreq.entries()) {
      if (c > topCount) {
        topMood = m;
        topCount = c;
      }
    }

    return { entries, chats, moodLogs, mediaCount, reminderCount, memoryCount, activeDays, topMood };
  }, [dayMeta, viewYear]);

  const existingYearlyRecap = useMemo(
    () => recaps.find((r) => r.periodType === 'yearly' && r.periodKey === String(viewYear)) || null,
    [recaps, viewYear]
  );

  const handleGenerateYearlyRecap = async () => {
    if (!user) return;
    const prefix = `${viewYear}-`;
    const yearJournals = journals.filter((j) => j.date?.startsWith(prefix));
    const yearMoods = moods.filter((m) => m.date?.startsWith(prefix));
    const yearMedia = media.filter((m) => m.date?.startsWith(prefix) || m.year === viewYear);
    const yearChats = conversations.filter((c) => {
      const k = c.dateKey || toDateKeyFromTimestamp(c.updatedAt || c.createdAt);
      return k.startsWith(prefix);
    });

    if (yearJournals.length === 0 && yearMoods.length === 0 && yearChats.length === 0) {
      showToast(`No journals, moods, or chats recorded in ${viewYear} yet.`, 'info');
      return;
    }

    setGeneratingRecap(true);
    try {
      const generated = await generatePeriodRecap({
        periodType: 'yearly',
        periodLabel: String(viewYear),
        journals: yearJournals.slice(0, 60).map((j) => ({
          date: j.date,
          title: j.title,
          mood: j.mood,
          excerpt: (j.summary || j.content || '').slice(0, 260),
        })),
        moods: yearMoods.slice(0, 90).map((m) => ({
          date: m.date,
          mood: m.mood,
          intensity: m.intensity,
        })),
        mediaTitles: yearMedia.slice(0, 40).map((m) => m.title),
        chatSummaries: yearChats.slice(0, 30).map((c) => ({
          title: c.title,
          preview: c.lastMessagePreview || '',
        })),
      });

      await saveRecap(
        user.uid,
        {
          periodType: 'yearly',
          periodKey: String(viewYear),
          title: generated.title,
          story: generated.story,
          events: generated.events,
          highlights: generated.highlights,
          achievements: generated.achievements,
          moodSummary: generated.moodSummary,
          reflectionPrompt: generated.reflectionPrompt,
          mediaIds: yearMedia.slice(0, 20).map((m) => m.id),
          isFavorite: existingYearlyRecap?.isFavorite || false,
        },
        existingYearlyRecap?.id
      );
      await refreshRecaps();
      showToast(`${viewYear} yearly recap created.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not generate yearly recap.', 'error');
    } finally {
      setGeneratingRecap(false);
    }
  };

  const prevPeriod = () => {
    if (viewMode === 'year') {
      setViewYear((y) => y - 1);
      return;
    }
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextPeriod = () => {
    if (viewMode === 'year') {
      setViewYear((y) => y + 1);
      return;
    }
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const renderMonthDots = (meta: DaySummary | undefined, isSelected: boolean) => {
    if (!meta) return null;
    const dotClass = 'w-1.5 h-1.5 rounded-full shrink-0';
    const hasMedia = meta.photos > 0 || meta.videos > 0 || meta.audio > 0;
    const moodColor = meta.mood ? MOOD_MAP[meta.mood as keyof typeof MOOD_MAP]?.color : undefined;
    return (
      <div className="flex items-center justify-center gap-0.5 mt-0.5 flex-wrap max-w-[34px]">
        {meta.entries > 0 && (
          <span
            className={dotClass}
            style={{ backgroundColor: isSelected ? 'currentColor' : 'var(--solis-accent)' }}
            title="Journal entry"
          />
        )}
        {meta.chats > 0 && (
          <span
            className={dotClass}
            style={{ backgroundColor: isSelected ? 'currentColor' : '#2563EB' }}
            title="Conversation"
          />
        )}
        {meta.moods > 0 && (
          <span
            className={dotClass}
            style={{ backgroundColor: isSelected ? 'currentColor' : moodColor || '#D97706' }}
            title="Mood"
          />
        )}
        {hasMedia && (
          <span
            className={dotClass}
            style={{ backgroundColor: isSelected ? 'currentColor' : 'var(--solis-cal-highlight, #B45309)' }}
            title="Media"
          />
        )}
        {meta.reminders > 0 && (
          <span
            className={dotClass}
            style={{ backgroundColor: isSelected ? 'currentColor' : '#7C3AED' }}
            title="Reminder"
          />
        )}
        {meta.memories > 0 && (
          <span
            className={dotClass}
            style={{ backgroundColor: isSelected ? 'currentColor' : '#DB2777' }}
            title="Memory"
          />
        )}
      </div>
    );
  };

  const renderMonthGrid = () => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<number | null> = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);

    return (
      <>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[#6E6A63] dark:text-[#9EA39C] mb-2">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
            <div key={d} className="py-1">
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {cells.map((day, idx) => {
            if (!day) return <div key={`e-${idx}`} />;
            const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const meta = dayMeta.get(dateStr);
            const isSelected = selectedDate === dateStr;
            const isToday = today === dateStr;

            return (
              <button
                key={dateStr}
                type="button"
                onClick={() => onSelectDate(dateStr)}
                className={`relative h-11 rounded-lg flex flex-col items-center justify-center text-xs tabular-nums transition-colors ${
                  isSelected
                    ? 'bg-[#2F5D50] text-white dark:bg-[#6BA894] dark:text-[#0F1110] font-semibold'
                    : isToday
                      ? 'bg-[#E6EFEC] dark:bg-[#1C2E28] text-[#1C1917] dark:text-[#F3F2EE] font-semibold'
                      : 'hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] text-[#1C1917] dark:text-[#F3F2EE]'
                }`}
              >
                <span>{day}</span>
                {renderMonthDots(meta, isSelected)}
              </button>
            );
          })}
        </div>
      </>
    );
  };

  const renderYearGrid = () => (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {MONTH_SHORT.map((mLabel, mIdx) => {
          const firstDay = new Date(viewYear, mIdx, 1).getDay();
          const daysInMonth = new Date(viewYear, mIdx + 1, 0).getDate();
          const cells: Array<number | null> = [];
          for (let i = 0; i < firstDay; i++) cells.push(null);
          for (let d = 1; d <= daysInMonth; d++) cells.push(d);
          const mSeason = detectSeason(new Date(viewYear, mIdx, 15), settings.hemisphere || 'north');
          const mSeasonColor = SEASON_CONFIGS[mSeason].light.accent;

          return (
            <div
              key={mLabel}
              className="rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] p-2.5"
            >
              <button
                type="button"
                onClick={() => {
                  setViewMonth(mIdx);
                  setViewMode('month');
                }}
                className="w-full flex items-center justify-between text-[11px] font-medium mb-1.5 hover:underline"
              >
                <span>{mLabel}</span>
                {settings.seasonMode !== 'off' && (
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: mSeasonColor }} />
                )}
              </button>
              <div className="grid grid-cols-7 gap-0.5 text-[9px] text-center">
                {cells.map((day, idx) => {
                  if (!day) return <span key={`ye-${mIdx}-${idx}`} />;
                  const dateStr = `${viewYear}-${String(mIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                  const meta = dayMeta.get(dateStr);
                  const total = meta
                    ? meta.entries + meta.chats + meta.moods + meta.photos + meta.videos + meta.audio + meta.reminders + meta.memories
                    : 0;
                  const isSelected = selectedDate === dateStr;
                  const isToday = today === dateStr;
                  return (
                    <button
                      key={dateStr}
                      type="button"
                      title={dateStr}
                      onClick={() => onSelectDate(dateStr)}
                      className={`h-4 w-full rounded flex items-center justify-center tabular-nums transition-colors ${
                        isSelected
                          ? 'bg-[#2F5D50] text-white dark:bg-[#6BA894] dark:text-[#0F1110] font-semibold'
                          : total > 0
                            ? 'bg-[#E6EFEC] dark:bg-[#1C2E28] text-[#1C1917] dark:text-[#F3F2EE] font-medium'
                            : isToday
                              ? 'ring-1 ring-[#2F5D50]'
                              : 'text-[#6E6A63] dark:text-[#9EA39C] hover:bg-black/5 dark:hover:bg-white/10'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Yearly Activity Summary & Gemini Yearly Recap */}
      <div className="rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-serif-display font-medium">{viewYear} in review</p>
            <p className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C]">
              {yearlyStats.activeDays} active days
              {yearlyStats.topMood ? ` · Top mood: ${MOOD_MAP[yearlyStats.topMood as keyof typeof MOOD_MAP]?.label || yearlyStats.topMood}` : ''}
            </p>
          </div>
          <button
            type="button"
            disabled={generatingRecap}
            onClick={() => void handleGenerateYearlyRecap()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2F5D50] text-white dark:bg-[#6BA894] dark:text-[#0F1110] text-xs font-medium disabled:opacity-60"
          >
            {generatingRecap ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {existingYearlyRecap ? 'Refresh yearly recap' : 'Generate yearly recap'}
          </button>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
          {[
            { label: 'Journals', value: yearlyStats.entries, icon: BookOpen },
            { label: 'Chats', value: yearlyStats.chats, icon: MessageCircle },
            { label: 'Moods', value: yearlyStats.moodLogs, icon: Heart },
            { label: 'Media', value: yearlyStats.mediaCount, icon: ImageIcon },
            { label: 'Reminders', value: yearlyStats.reminderCount, icon: Bell },
            { label: 'Memories', value: yearlyStats.memoryCount, icon: Bookmark },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.label}
                className="rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-2"
              >
                <Icon className="w-3 h-3 mx-auto text-[#2F5D50] dark:text-[#6BA894] mb-0.5" />
                <p className="font-mono text-sm font-semibold tabular-nums">{stat.value}</p>
                <p className="text-[10px] text-[#6E6A63] dark:text-[#9EA39C]">{stat.label}</p>
              </div>
            );
          })}
        </div>

        {existingYearlyRecap && (
          <div className="pt-3 border-t border-[#E6E2DA] dark:border-[#2A302C] space-y-1.5">
            <p className="text-xs font-semibold">{existingYearlyRecap.title}</p>
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] leading-relaxed whitespace-pre-line">
              {existingYearlyRecap.story}
            </p>
            {existingYearlyRecap.highlights && existingYearlyRecap.highlights.length > 0 && (
              <ul className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C] list-disc pl-4 space-y-0.5">
                {existingYearlyRecap.highlights.slice(0, 4).map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5 space-y-4">
      {/* Header + Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          {viewMode === 'month' && (
            <select
              aria-label="Select month"
              value={viewMonth}
              onChange={(e) => setViewMonth(Number(e.target.value))}
              className="font-serif-display text-base font-medium bg-[#FAF9F6] dark:bg-[#121513] border border-[#E6E2DA] dark:border-[#2A302C] rounded-lg px-2 py-1"
            >
              {MONTH_NAMES.map((m, idx) => (
                <option key={m} value={idx}>
                  {m}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label="Select year"
            value={viewYear}
            onChange={(e) => setViewYear(Number(e.target.value))}
            className="font-serif-display text-base font-medium bg-[#FAF9F6] dark:bg-[#121513] border border-[#E6E2DA] dark:border-[#2A302C] rounded-lg px-2 py-1 tabular-nums"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          {viewMode === 'month' && settings.seasonMode !== 'off' && (
            <span className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C] inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: seasonMeta.light.accent }} />
              {seasonMeta.label}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center p-0.5 rounded-lg bg-[#F2F0EB] dark:bg-[#1F2421]">
            <button
              type="button"
              onClick={() => setViewMode('month')}
              className={`px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 ${
                viewMode === 'month' ? 'bg-white dark:bg-[#161917] shadow-sm' : 'text-[#6E6A63]'
              }`}
            >
              <CalendarIcon className="w-3 h-3" />
              Month
            </button>
            <button
              type="button"
              onClick={() => setViewMode('year')}
              className={`px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 ${
                viewMode === 'year' ? 'bg-white dark:bg-[#161917] shadow-sm' : 'text-[#6E6A63]'
              }`}
            >
              <Grid className="w-3 h-3" />
              Year
            </button>
          </div>
          <button
            type="button"
            onClick={prevPeriod}
            aria-label={viewMode === 'year' ? 'Previous year' : 'Previous month'}
            className="p-1.5 rounded-lg text-[#6E6A63] dark:text-[#9EA39C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={nextPeriod}
            aria-label={viewMode === 'year' ? 'Next year' : 'Next month'}
            className="p-1.5 rounded-lg text-[#6E6A63] dark:text-[#9EA39C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {viewMode === 'month' ? renderMonthGrid() : renderYearGrid()}

      {/* Legend */}
      <div className="pt-3 border-t border-[#E6E2DA] dark:border-[#2A302C] flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[#6E6A63] dark:text-[#9EA39C]">
        <span className="inline-flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--solis-accent)' }} />
          Journal
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB]" />
          Chat
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-[#D97706]" />
          Mood
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--solis-cal-highlight, #B45309)' }} />
          Media
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-[#7C3AED]" />
          Reminder
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-[#DB2777]" />
          Memory
        </span>
      </div>
    </div>
  );
}
