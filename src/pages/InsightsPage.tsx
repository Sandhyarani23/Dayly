import React, { useMemo, useState } from 'react';
import { Loader2, Plus, Sparkles, Trash2 } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { deleteGoal, saveGoal } from '../lib/firestore';
import { generateWeeklyInsights } from '../lib/api';
import { countWords } from '../lib/constants';
import type { WeeklyInsightResult } from '../types';

export function InsightsPage() {
  const { user } = useAuth();
  const { journals, moods, goals, refreshGoals } = useData();
  const { showToast } = useToast();

  const [generating, setGenerating] = useState(false);
  const [insight, setInsight] = useState<WeeklyInsightResult | null>(null);

  // Goals CRUD
  const [goalTitle, setGoalTitle] = useState('');
  const [goalDesc, setGoalDesc] = useState('');

  const topTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const j of journals) {
      for (const t of j.tags || []) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([tag, count]) => ({ tag, count }));
  }, [journals]);

  const totalWords = useMemo(
    () => journals.reduce((sum, j) => sum + (j.wordCount || countWords(j.content)), 0),
    [journals]
  );

  const avgMood = useMemo(() => {
    if (moods.length === 0) return null;
    const sum = moods.reduce((s, m) => s + m.intensity, 0);
    return (sum / moods.length).toFixed(1);
  }, [moods]);

  const monthlyActivity = useMemo(() => {
    const map = new Map<string, number>();
    for (const j of journals) {
      const mk = j.date.slice(0, 7);
      map.set(mk, (map.get(mk) || 0) + 1);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-6)
      .map(([month, entries]) => ({ month, entries }));
  }, [journals]);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const res = await generateWeeklyInsights({
        periodLabel: 'recent entries and check-ins',
        journals: journals.slice(0, 14).map((j) => ({
          date: j.date,
          title: j.title,
          mood: j.mood,
          tags: j.tags,
          excerpt: j.content.slice(0, 500),
        })),
        moods: moods.slice(0, 14).map((m) => ({
          date: m.date,
          mood: m.mood,
          intensity: m.intensity,
        })),
        goals: goals.map((g) => ({ title: g.title, status: g.status, progress: g.progress })),
      });
      setInsight(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not generate insights.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !goalTitle.trim()) return;
    try {
      await saveGoal(user.uid, {
        title: goalTitle.trim(),
        description: goalDesc.trim(),
        status: 'active',
        progress: 0,
        targetDate: '',
      });
      setGoalTitle('');
      setGoalDesc('');
      await refreshGoals();
      showToast('Goal added.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save goal.', 'error');
    }
  };

  const updateGoalProgress = async (id: string, progress: number) => {
    if (!user) return;
    const g = goals.find((item) => item.id === id);
    if (!g) return;
    await saveGoal(
      user.uid,
      {
        title: g.title,
        description: g.description,
        status: progress >= 100 ? 'completed' : 'active',
        progress,
        targetDate: g.targetDate,
      },
      id
    );
    await refreshGoals();
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-serif-display text-3xl font-normal">Personal insights</h1>
          <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] mt-1">
            All AI reflections are gentle suggestions based on your entries, not verified psychological conclusions.
          </p>
        </div>
        <button
          type="button"
          disabled={generating}
          onClick={handleGenerate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white text-sm font-medium disabled:opacity-60"
        >
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {generating ? 'Reflecting...' : 'Generate AI summary'}
        </button>
      </header>

      {/* Summary metrics */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total entries', value: journals.length },
          { label: 'Words written', value: totalWords.toLocaleString() },
          { label: 'Mood check-ins', value: moods.length },
          { label: 'Avg. intensity', value: avgMood ? `${avgMood}/10` : '—' },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-5"
          >
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C]">{stat.label}</p>
            <p className="font-mono text-2xl font-medium tabular-nums mt-1.5">{stat.value}</p>
          </div>
        ))}
      </section>

      {insight && (
        <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 sm:p-8 space-y-5">
          <div>
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mb-1">
              AI-generated reflective summary (suggestion)
            </p>
            <p className="font-serif-display text-xl leading-relaxed">{insight.summary}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-[#E6E2DA] dark:border-[#2A302C] text-sm">
            <div>
              <h3 className="text-xs font-medium text-[#6E6A63] dark:text-[#9EA39C] mb-2">Recurring themes</h3>
              <ul className="space-y-1">
                {insight.recurringThemes.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-medium text-[#6E6A63] dark:text-[#9EA39C] mb-2">Achievements</h3>
              <ul className="space-y-1">
                {insight.achievements.length > 0 ? insight.achievements.map((a, i) => <li key={i}>{a}</li>) : <li className="text-[#6E6A63]">Keep showing up gently.</li>}
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-medium text-[#6E6A63] dark:text-[#9EA39C] mb-2">Gentle suggestions</h3>
              <ul className="space-y-1">
                {insight.gentleSuggestions.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#F5F3EE] dark:bg-[#1F2421] text-sm">
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mb-1">Question to sit with</p>
            <p className="font-serif-display text-base italic">{insight.reflectionQuestion}</p>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6">
          <h3 className="font-serif-display text-lg font-medium mb-4">Monthly journaling activity</h3>
          {monthlyActivity.length === 0 ? (
            <p className="text-sm text-[#6E6A63] py-10 text-center">No activity data yet.</p>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyActivity}>
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#6E6A63' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6E6A63' }} axisLine={false} tickLine={false} width={28} />
                  <Tooltip contentStyle={{ borderRadius: '10px', border: '1px solid #E6E2DA', fontSize: '12px' }} />
                  <Bar dataKey="entries" fill="#2F5D50" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6">
          <h3 className="font-serif-display text-lg font-medium mb-4">Frequently discussed tags</h3>
          {topTags.length === 0 ? (
            <p className="text-sm text-[#6E6A63] py-10 text-center">Add tags to your journal entries to see themes emerge.</p>
          ) : (
            <div className="space-y-3">
              {topTags.map((item) => (
                <div key={item.tag} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span>{item.tag}</span>
                    <span className="font-mono tabular-nums text-[#6E6A63]">{item.count}</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[#F2F0EB] dark:bg-[#1F2421] overflow-hidden">
                    <div
                      className="h-full bg-[#2F5D50] dark:bg-[#6BA894]"
                      style={{ width: `${Math.min(100, (item.count / Math.max(topTags[0].count, 1)) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Personal Goals */}
      <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-5">
        <h2 className="font-serif-display text-xl font-medium">Personal goals</h2>
        <form onSubmit={handleAddGoal} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <input
            value={goalTitle}
            onChange={(e) => setGoalTitle(e.target.value)}
            placeholder="Goal title..."
            className="sm:col-span-5 px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
          />
          <input
            value={goalDesc}
            onChange={(e) => setGoalDesc(e.target.value)}
            placeholder="Short intention (optional)"
            className="sm:col-span-5 px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
          />
          <button
            type="submit"
            className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#2F5D50] text-white text-sm font-medium"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        </form>

        {goals.length === 0 ? (
          <p className="text-sm text-[#6E6A63]">No personal goals recorded yet.</p>
        ) : (
          <div className="divide-y divide-[#E6E2DA] dark:divide-[#2A302C]">
            {goals.map((g) => (
              <div key={g.id} className="py-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-sm">
                      {g.title}{' '}
                      <span className="text-xs text-[#6E6A63]">· {g.status}</span>
                    </p>
                    {g.description && <p className="text-xs text-[#6E6A63] mt-0.5">{g.description}</p>}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs tabular-nums">{g.progress}%</span>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user) return;
                        await deleteGoal(user.uid, g.id);
                        await refreshGoals();
                      }}
                      className="text-[#6E6A63] hover:text-[#9F1239]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={g.progress}
                  onChange={(e) => updateGoalProgress(g.id, Number(e.target.value))}
                  className="w-full accent-[#2F5D50]"
                />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
