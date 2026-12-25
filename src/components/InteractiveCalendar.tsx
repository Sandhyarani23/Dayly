import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { MOOD_MAP, todayISO } from '../lib/constants';
import { detectSeason, SEASON_CONFIGS } from '../lib/theme';
import type { JournalEntry, MediaItem, MoodRecord } from '../types';

interface InteractiveCalendarProps {
  journals: JournalEntry[];
  moods: MoodRecord[];
  media: MediaItem[];
  selectedDate: string;
  onSelectDate: (date: string) => void;
}

export function InteractiveCalendar({
  journals,
  moods,
  media,
  selectedDate,
  onSelectDate,
}: InteractiveCalendarProps) {
  const { settings } = useAuth();
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth()); // 0-indexed
  const monthSeason = detectSeason(new Date(viewYear, viewMonth, 15), settings.hemisphere || 'north');
  const seasonMeta = SEASON_CONFIGS[monthSeason];

  const today = todayISO();

  const dayMeta = useMemo(() => {
    const map = new Map<string, { entries: number; photos: number; videos: number; mood?: string }>();
    for (const j of journals) {
      const curr = map.get(j.date) || { entries: 0, photos: 0, videos: 0 };
      curr.entries += 1;
      curr.mood = curr.mood || j.mood;
      map.set(j.date, curr);
    }
    for (const m of moods) {
      const curr = map.get(m.date) || { entries: 0, photos: 0, videos: 0 };
      curr.mood = m.mood;
      map.set(m.date, curr);
    }
    for (const item of media) {
      const curr = map.get(item.date) || { entries: 0, photos: 0, videos: 0 };
      if (item.type === 'video') curr.videos += 1;
      if (item.type === 'photo') curr.photos += 1;
      map.set(item.date, curr);
    }
    return map;
  }, [journals, moods, media]);

  const firstDay = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const cells: Array<number | null> = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="font-serif-display text-lg font-medium">{monthLabel}</h3>
          {settings.seasonMode !== 'off' && (
            <p className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C] flex items-center gap-1.5 mt-0.5">
              <span
                className="w-2 h-2 rounded-full inline-block"
                style={{ backgroundColor: seasonMeta.light.accent }}
              />
              <span>{seasonMeta.label} season</span>
            </p>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={prevMonth}
            aria-label="Previous month"
            className="p-1.5 rounded-lg text-[#6E6A63] dark:text-[#9EA39C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={nextMonth}
            aria-label="Next month"
            className="p-1.5 rounded-lg text-[#6E6A63] dark:text-[#9EA39C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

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
          const moodColor = meta?.mood ? MOOD_MAP[meta.mood as keyof typeof MOOD_MAP]?.color : undefined;

          return (
            <button
              key={dateStr}
              type="button"
              onClick={() => onSelectDate(dateStr)}
              className={`relative h-10 rounded-lg flex flex-col items-center justify-center text-xs tabular-nums transition-colors ${
                isSelected
                  ? 'bg-[#2F5D50] text-white dark:bg-[#6BA894] dark:text-[#0F1110] font-semibold'
                  : isToday
                    ? 'bg-[#E6EFEC] dark:bg-[#1C2E28] text-[#1C1917] dark:text-[#F3F2EE] font-semibold'
                    : 'hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] text-[#1C1917] dark:text-[#F3F2EE]'
              }`}
            >
              <span>{day}</span>
              {meta && (
                <div className="flex items-center gap-0.5 mt-0.5">
                  {moodColor && (
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: isSelected ? 'currentColor' : moodColor }}
                    />
                  )}
                  {meta.entries > 0 && !moodColor && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#2F5D50] dark:bg-[#6BA894]" />
                  )}
                  {(meta.photos > 0 || meta.videos > 0) && (
                    <span
                      className="w-1 h-1 rounded-full"
                      style={{ backgroundColor: isSelected ? 'currentColor' : '#B45309' }}
                    />
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-4 pt-3 border-t border-[#E6E2DA] dark:border-[#2A302C] flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#6E6A63] dark:text-[#9EA39C]">
        <span>Mood or entry recorded</span>
        <span aria-hidden="true">·</span>
        <span>Photo or video attached</span>
      </div>
    </div>
  );
}
