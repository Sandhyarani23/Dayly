import React, { useState } from 'react';
import { Bell, Check, Download, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { deleteReminder, saveReminder } from '../lib/firestore';
import { formatDateShort, todayISO } from '../lib/constants';
import type { ReminderItem } from '../types';

function downloadIcsFile(rem: ReminderItem) {
  const dt = rem.date.replace(/-/g, '') + 'T' + rem.time.replace(':', '') + '00';
  const rrule =
    rem.repeat === 'daily'
      ? 'RRULE:FREQ=DAILY'
      : rem.repeat === 'weekly'
        ? 'RRULE:FREQ=WEEKLY'
        : rem.repeat === 'monthly'
          ? 'RRULE:FREQ=MONTHLY'
          : '';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Solis Journal//EN',
    'BEGIN:VEVENT',
    `SUMMARY:${rem.title}`,
    `DTSTART:${dt}`,
    `DESCRIPTION:${rem.note || 'Personal journal reminder'}`,
    rrule,
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${rem.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

export function RemindersPage() {
  const { user } = useAuth();
  const { reminders, refreshReminders } = useData();
  const { showToast } = useToast();

  const [title, setTitle] = useState('');
  const [type, setType] = useState<ReminderItem['type']>('journal');
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState('20:30');
  const [repeat, setRepeat] = useState<ReminderItem['repeat']>('daily');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const activeReminders = reminders.filter((r) => !r.completed);
  const completedReminders = reminders.filter((r) => r.completed);

  const requestNotifications = async () => {
    if (typeof Notification === 'undefined') {
      showToast('Browser notifications are not supported on this device.', 'info');
      return;
    }
    const perm = await Notification.requestPermission();
    showToast(
      perm === 'granted' ? 'Browser notifications enabled.' : 'Notification permission was not granted.',
      perm === 'granted' ? 'success' : 'info'
    );
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim()) return;
    setSaving(true);
    try {
      await saveReminder(user.uid, {
        title: title.trim(),
        type,
        date,
        time,
        repeat,
        completed: false,
        note: note.trim(),
      });
      setTitle('');
      setNote('');
      await refreshReminders();
      showToast('Reminder created.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save reminder.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleComplete = async (rem: ReminderItem) => {
    if (!user) return;
    await saveReminder(
      user.uid,
      {
        title: rem.title,
        type: rem.type,
        date: rem.date,
        time: rem.time,
        repeat: rem.repeat,
        completed: !rem.completed,
        note: rem.note || '',
      },
      rem.id
    );
    await refreshReminders();
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-serif-display text-3xl font-normal">Calendar &amp; reminders</h1>
          <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] mt-1">
            Gentle nudges for journaling, video diaries, and mood check-ins. Export any reminder as .ics for Google Calendar.
          </p>
        </div>
        <button
          type="button"
          onClick={requestNotifications}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
        >
          <Bell className="w-3.5 h-3.5" />
          Enable browser alerts
        </button>
      </header>

      <form
        onSubmit={handleAdd}
        className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-4"
      >
        <h2 className="font-serif-display text-lg font-medium">Add reminder</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Evening journal reflection"
            required
            className="lg:col-span-2 px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value as ReminderItem['type'])}
            className="px-3 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
          >
            <option value="journal">Journal</option>
            <option value="video">Video diary</option>
            <option value="mood">Mood check-in</option>
            <option value="custom">Custom</option>
          </select>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="px-3 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-xs font-mono"
          />
          <input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className="px-3 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-xs font-mono"
          />
        </div>
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
          <select
            value={repeat}
            onChange={(e) => setRepeat(e.target.value as ReminderItem['repeat'])}
            className="px-3 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
          >
            <option value="none">One time</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional note..."
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
          />
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#2F5D50] text-white text-sm font-medium"
          >
            <Plus className="w-4 h-4" />
            Save
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-3">
          <h3 className="font-serif-display text-lg font-medium">Upcoming ({activeReminders.length})</h3>
          {activeReminders.length === 0 ? (
            <p className="text-sm text-[#6E6A63]">No active reminders scheduled.</p>
          ) : (
            <div className="divide-y divide-[#E6E2DA] dark:divide-[#2A302C]">
              {activeReminders.map((rem) => (
                <div key={rem.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => toggleComplete(rem)}
                      aria-label="Mark completed"
                      className="mt-0.5 w-5 h-5 rounded-md border border-[#E6E2DA] dark:border-[#2A302C] hover:border-[#2F5D50] flex items-center justify-center"
                    />
                    <div>
                      <p className="text-sm font-medium">{rem.title}</p>
                      <p className="text-xs font-mono tabular-nums text-[#6E6A63] mt-0.5">
                        {formatDateShort(rem.date)} · {rem.time} · {rem.repeat} · {rem.type}
                      </p>
                      {rem.note && <p className="text-xs text-[#6E6A63] mt-1">{rem.note}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => downloadIcsFile(rem)}
                      title="Export to calendar (.ics)"
                      className="p-1.5 rounded hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] text-[#6E6A63]"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user) return;
                        await deleteReminder(user.uid, rem.id);
                        await refreshReminders();
                      }}
                      aria-label="Delete reminder"
                      className="p-1.5 rounded hover:bg-[#FFF5F5] text-[#6E6A63] hover:text-[#9F1239]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-3">
          <h3 className="font-serif-display text-lg font-medium">Completed ({completedReminders.length})</h3>
          {completedReminders.length === 0 ? (
            <p className="text-sm text-[#6E6A63]">Completed reminders appear here.</p>
          ) : (
            <div className="divide-y divide-[#E6E2DA] dark:divide-[#2A302C]">
              {completedReminders.map((rem) => (
                <div key={rem.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => toggleComplete(rem)}
                      aria-label="Reopen reminder"
                      className="w-5 h-5 rounded-md bg-[#2F5D50] text-white flex items-center justify-center"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <div>
                      <p className="text-sm line-through text-[#6E6A63]">{rem.title}</p>
                      <p className="text-xs font-mono text-[#6E6A63]">{formatDateShort(rem.date)}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!user) return;
                      await deleteReminder(user.uid, rem.id);
                      await refreshReminders();
                    }}
                    className="p-1.5 text-[#6E6A63] hover:text-[#9F1239]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
