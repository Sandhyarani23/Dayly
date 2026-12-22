import React, { useMemo, useState } from 'react';
import { Loader2, Sparkles, Trash2 } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { deleteMoodRecord, saveMoodRecord } from '../lib/firestore';
import { suggestMoodFromText } from '../lib/api';
import { formatDateShort, MOOD_MAP, MOODS, todayISO } from '../lib/constants';
import type { MoodType } from '../types';

export function MoodsPage() {
  const { user } = useAuth();
  const { moods, refreshMoods } = useData();
  const { showToast } = useToast();

  const [date, setDate] = useState(todayISO());
  const [selectedMood, setSelectedMood] = useState<MoodType>('peaceful');
  const [intensity, setIntensity] = useState(6);
  const [note, setNote] = useState('');
  const [isAiSuggested, setIsAiSuggested] = useState(false);
  const [saving, setSaving] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [chartRange, setChartRange] = useState<'week' | 'month'>('week');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      const existing = moods.find((m) => m.date === date);
      await saveMoodRecord(
        user.uid,
        {
          date,
          mood: selectedMood,
          intensity,
          note,
          isAiSuggested,
        },
        existing?.id
      );
      await refreshMoods();
      showToast('Mood check-in saved.', 'success');
      setIsAiSuggested(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save mood.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAiSuggest = async () => {
    if (note.trim().length < 6) {
      showToast('Write a short note first so a mood can be suggested.', 'info');
      return;
    }
    setSuggesting(true);
    try {
      const res = await suggestMoodFromText(note);
      setSelectedMood(res.mood);
      setIntensity(res.intensity);
      setIsAiSuggested(true);
      showToast(`Suggested: ${MOOD_MAP[res.mood].label} (${res.intensity}/10) — ${res.note}`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not suggest mood.', 'error');
    } finally {
      setSuggesting(false);
    }
  };

  const trendData = useMemo(() => {
    const count = chartRange === 'week' ? 7 : 30;
    const rows: Array<{ label: string; intensity: number; mood: string }> = [];
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const record = moods.find((m) => m.date === iso);
      rows.push({
        label: chartRange === 'week' ? d.toLocaleDateString('en-US', { weekday: 'short' }) : iso.slice(5),
        intensity: record ? record.intensity : 0,
        mood: record ? MOOD_MAP[record.mood].label : 'None',
      });
    }
    return rows;
  }, [moods, chartRange]);

  const distributionData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of moods) {
      counts.set(m.mood, (counts.get(m.mood) || 0) + 1);
    }
    return MOODS.map((m) => ({
      name: m.label,
      count: counts.get(m.value) || 0,
    })).filter((r) => r.count > 0);
  }, [moods]);

  return (
    <div className="space-y-8">
      <header>
        <h1 className="font-serif-display text-3xl font-normal">Mood tracker</h1>
        <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] mt-1">
          Notice shifts in your energy over time. AI mood suggestions are gentle reflections, not medical diagnoses.
        </p>
      </header>

      {/* Check-in form */}
      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-serif-display text-xl font-medium">Log a check-in</h2>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-xs font-mono"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {MOODS.map((m) => {
            const active = selectedMood === m.value;
            return (
              <button
                key={m.value}
                type="button"
                onClick={() => {
                  setSelectedMood(m.value);
                  setIsAiSuggested(false);
                }}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  active
                    ? 'border-[#2F5D50] bg-[#E6EFEC] dark:bg-[#1C2E28] dark:border-[#6BA894]'
                    : 'border-[#E6E2DA] dark:border-[#2A302C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]'
                }`}
              >
                <p className="text-sm font-medium">{m.label}</p>
                <p className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C] mt-0.5 line-clamp-1">
                  {m.description}
                </p>
              </button>
            );
          })}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#6E6A63] dark:text-[#9EA39C]">Intensity</span>
            <span className="font-mono tabular-nums font-medium">{intensity} / 10</span>
          </div>
          <input
            type="range"
            min={1}
            max={10}
            value={intensity}
            onChange={(e) => setIntensity(Number(e.target.value))}
            className="w-full accent-[#2F5D50]"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor="mood-note" className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">
              Optional note
            </label>
            <button
              type="button"
              onClick={handleAiSuggest}
              disabled={suggesting}
              className="inline-flex items-center gap-1.5 text-xs text-[#2F5D50] dark:text-[#6BA894] hover:underline"
            >
              {suggesting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
              Suggest mood from note
            </button>
          </div>
          <textarea
            id="mood-note"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What shaped how you feel today?"
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm focus:outline-none focus:border-[#2F5D50]"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white text-sm font-medium disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save check-in'}
          </button>
        </div>
      </form>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-serif-display text-lg font-medium">Intensity trend</h3>
            <div className="flex items-center p-1 rounded-lg bg-[#F2F0EB] dark:bg-[#1F2421]">
              {(['week', 'month'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setChartRange(r)}
                  className={`px-3 py-1 rounded-md text-xs font-medium capitalize ${
                    chartRange === r ? 'bg-white dark:bg-[#161917] shadow-sm' : 'text-[#6E6A63]'
                  }`}
                >
                  {r === 'week' ? '7 days' : '30 days'}
                </button>
              ))}
            </div>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData}>
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6E6A63' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 10]} tick={{ fontSize: 11, fill: '#6E6A63' }} axisLine={false} tickLine={false} width={28} />
                <Tooltip contentStyle={{ borderRadius: '10px', border: '1px solid #E6E2DA', fontSize: '12px' }} />
                <Area type="monotone" dataKey="intensity" name="Intensity" stroke="#2F5D50" fill="#2F5D50" fillOpacity={0.14} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6">
          <h3 className="font-serif-display text-lg font-medium mb-4">Distribution</h3>
          {distributionData.length === 0 ? (
            <p className="text-sm text-[#6E6A63] py-12 text-center">No mood records logged yet.</p>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={distributionData} layout="vertical">
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#6E6A63' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: '#6E6A63' }} axisLine={false} tickLine={false} width={72} />
                  <Tooltip contentStyle={{ borderRadius: '10px', border: '1px solid #E6E2DA', fontSize: '12px' }} />
                  <Bar dataKey="count" name="Days" fill="#477B6C" radius={[0, 6, 6, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* History */}
      <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6">
        <h3 className="font-serif-display text-lg font-medium mb-4">Recent history</h3>
        {moods.length === 0 ? (
          <p className="text-sm text-[#6E6A63]">Your check-ins will appear here.</p>
        ) : (
          <div className="divide-y divide-[#E6E2DA] dark:divide-[#2A302C]">
            {moods.slice(0, 20).map((m) => (
              <div key={m.id} className="py-3 flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">
                    {MOOD_MAP[m.mood]?.label} <span className="font-mono text-xs text-[#6E6A63] tabular-nums">· {m.intensity}/10</span>
                    {m.isAiSuggested && <span className="text-xs text-[#6E6A63]"> · AI suggested</span>}
                  </p>
                  <p className="text-xs font-mono tabular-nums text-[#6E6A63] mt-0.5">{formatDateShort(m.date)}</p>
                  {m.note && <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] mt-1">{m.note}</p>}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (!user) return;
                    await deleteMoodRecord(user.uid, m.id);
                    await refreshMoods();
                    showToast('Check-in removed.', 'info');
                  }}
                  aria-label="Delete mood record"
                  className="p-1.5 rounded text-[#6E6A63] hover:text-[#9F1239]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
