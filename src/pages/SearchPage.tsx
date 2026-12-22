import { useMemo, useState } from 'react';
import { Search as SearchIcon } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { formatDateShort } from '../lib/constants';
import type { NavSection } from '../types';

interface SearchPageProps {
  onNavigate: (section: NavSection, payload?: { openJournalId?: string }) => void;
}

type CategoryFilter = 'all' | 'journal' | 'conversation' | 'video' | 'memory' | 'event';

export function SearchPage({ onNavigate }: SearchPageProps) {
  const { journals, conversations, media, memories, events } = useData();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [dateFilter, setDateFilter] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: Array<{
      id: string;
      kind: Exclude<CategoryFilter, 'all'>;
      title: string;
      snippet: string;
      date?: string;
      target: NavSection;
      journalId?: string;
    }> = [];

    if (category === 'all' || category === 'journal') {
      for (const j of journals) {
        if (dateFilter && j.date !== dateFilter) continue;
        const hay = `${j.title} ${j.content} ${(j.tags || []).join(' ')} ${j.mood}`.toLowerCase();
        if (!q || hay.includes(q)) {
          list.push({
            id: `j-${j.id}`,
            kind: 'journal',
            title: j.title,
            snippet: j.summary || j.content.slice(0, 160),
            date: j.date,
            target: 'journal',
            journalId: j.id,
          });
        }
      }
    }

    if (category === 'all' || category === 'conversation') {
      for (const c of conversations) {
        const hay = `${c.title} ${c.lastMessagePreview}`.toLowerCase();
        if (!q || hay.includes(q)) {
          list.push({
            id: `c-${c.id}`,
            kind: 'conversation',
            title: c.title,
            snippet: c.lastMessagePreview || 'Companion conversation',
            target: 'companion',
          });
        }
      }
    }

    if (category === 'all' || category === 'video') {
      for (const m of media.filter((x) => x.type === 'video')) {
        if (dateFilter && m.date !== dateFilter) continue;
        const hay = `${m.title} ${m.transcript || ''} ${m.aiSummary || ''} ${(m.aiSuggestedTags || []).join(' ')}`.toLowerCase();
        if (!q || hay.includes(q)) {
          list.push({
            id: `v-${m.id}`,
            kind: 'video',
            title: m.title,
            snippet: m.aiSummary || m.transcript?.slice(0, 160) || 'Video diary entry',
            date: m.date,
            target: 'video-diary',
          });
        }
      }
    }

    if (category === 'all' || category === 'memory') {
      for (const mem of memories) {
        const hay = `${mem.category} ${mem.content}`.toLowerCase();
        if (!q || hay.includes(q)) {
          list.push({
            id: `m-${mem.id}`,
            kind: 'memory',
            title: `Memory · ${mem.category}`,
            snippet: mem.content,
            target: 'settings',
          });
        }
      }
    }

    if (category === 'all' || category === 'event') {
      for (const ev of events) {
        if (dateFilter && ev.date !== dateFilter) continue;
        const hay = `${ev.title} ${ev.description || ''}`.toLowerCase();
        if (!q || hay.includes(q)) {
          list.push({
            id: `e-${ev.id}`,
            kind: 'event',
            title: ev.title,
            snippet: ev.description || 'Important event',
            date: ev.date,
            target: 'memories',
          });
        }
      }
    }

    return list;
  }, [query, category, dateFilter, journals, conversations, media, memories, events]);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-serif-display text-3xl font-normal">Search</h1>
        <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] mt-1">
          Find journals, conversations, video diaries, saved memories, events, and tags.
        </p>
      </header>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <SearchIcon className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E6A63]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search anything in your private archive..."
            className="w-full pl-10 pr-4 py-3 rounded-xl bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C] text-sm focus:outline-none focus:border-[#2F5D50]"
          />
        </div>
        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-mono"
        />
        {dateFilter && (
          <button
            type="button"
            onClick={() => setDateFilter('')}
            className="text-xs text-[#6E6A63] hover:text-[#1C1917]"
          >
            Clear
          </button>
        )}
      </div>

      <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F2F0EB] dark:bg-[#1F2421] self-start inline-flex flex-wrap">
        {(['all', 'journal', 'conversation', 'video', 'memory', 'event'] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors ${
              category === cat ? 'bg-white dark:bg-[#161917] shadow-sm' : 'text-[#6E6A63]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] divide-y divide-[#E6E2DA] dark:divide-[#2A302C]">
        {results.length === 0 ? (
          <p className="p-8 text-sm text-center text-[#6E6A63]">No matching items found.</p>
        ) : (
          results.slice(0, 60).map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => onNavigate(r.target, r.journalId ? { openJournalId: r.journalId } : undefined)}
              className="w-full text-left p-5 hover:bg-[#FAF9F6] dark:hover:bg-[#1F2421] transition-colors"
            >
              <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mb-1">
                {r.kind}
                {r.date ? ` · ${formatDateShort(r.date)}` : ''}
              </p>
              <p className="font-serif-display text-lg font-medium">{r.title}</p>
              <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] line-clamp-2 mt-1">{r.snippet}</p>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
