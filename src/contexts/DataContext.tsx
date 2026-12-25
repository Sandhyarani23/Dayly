import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import {
  listCollections,
  listConversations,
  listEvents,
  listGoals,
  listJournals,
  listMedia,
  listMemories,
  listMoods,
  listRecaps,
  listReminders,
  getUserFriendlyError,
} from '../lib/firestore';
import type {
  Conversation,
  GoalItem,
  JournalEntry,
  LifeEvent,
  MediaItem,
  MemoryCollection,
  MemoryItem,
  MoodRecord,
  RecapItem,
  ReminderItem,
} from '../types';

interface DataContextValue {
  loading: boolean;
  error: string | null;
  journals: JournalEntry[];
  conversations: Conversation[];
  memories: MemoryItem[];
  moods: MoodRecord[];
  media: MediaItem[];
  reminders: ReminderItem[];
  goals: GoalItem[];
  recaps: RecapItem[];
  events: LifeEvent[];
  collections: MemoryCollection[];
  refreshAll: () => Promise<void>;
  refreshJournals: () => Promise<void>;
  refreshConversations: () => Promise<void>;
  refreshMemories: () => Promise<void>;
  refreshMoods: () => Promise<void>;
  refreshMedia: () => Promise<void>;
  refreshReminders: () => Promise<void>;
  refreshGoals: () => Promise<void>;
  refreshRecaps: () => Promise<void>;
  refreshEvents: () => Promise<void>;
  refreshCollections: () => Promise<void>;
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { user, authReady, emailVerified } = useAuth();
  const uid = user?.uid;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [journals, setJournals] = useState<JournalEntry[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [moods, setMoods] = useState<MoodRecord[]>([]);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [recaps, setRecaps] = useState<RecapItem[]>([]);
  const [events, setEvents] = useState<LifeEvent[]>([]);
  const [collections, setCollections] = useState<MemoryCollection[]>([]);

  const clear = useCallback(() => {
    setJournals([]);
    setConversations([]);
    setMemories([]);
    setMoods([]);
    setMedia([]);
    setReminders([]);
    setGoals([]);
    setRecaps([]);
    setEvents([]);
    setCollections([]);
    setError(null);
  }, []);

  const refreshJournals = useCallback(async () => {
    if (!uid || !emailVerified) return;
    setJournals(await listJournals(uid));
  }, [uid, emailVerified]);

  const refreshConversations = useCallback(async () => {
    if (!uid || !emailVerified) return;
    setConversations(await listConversations(uid));
  }, [uid, emailVerified]);

  const refreshMemories = useCallback(async () => {
    if (!uid || !emailVerified) return;
    setMemories(await listMemories(uid));
  }, [uid, emailVerified]);

  const refreshMoods = useCallback(async () => {
    if (!uid || !emailVerified) return;
    setMoods(await listMoods(uid));
  }, [uid, emailVerified]);

  const refreshMedia = useCallback(async () => {
    if (!uid || !emailVerified) return;
    setMedia(await listMedia(uid));
  }, [uid, emailVerified]);

  const refreshReminders = useCallback(async () => {
    if (!uid || !emailVerified) return;
    setReminders(await listReminders(uid));
  }, [uid, emailVerified]);

  const refreshGoals = useCallback(async () => {
    if (!uid || !emailVerified) return;
    setGoals(await listGoals(uid));
  }, [uid, emailVerified]);

  const refreshRecaps = useCallback(async () => {
    if (!uid || !emailVerified) return;
    setRecaps(await listRecaps(uid));
  }, [uid, emailVerified]);

  const refreshEvents = useCallback(async () => {
    if (!uid || !emailVerified) return;
    setEvents(await listEvents(uid));
  }, [uid, emailVerified]);

  const refreshCollections = useCallback(async () => {
    if (!uid || !emailVerified) return;
    setCollections(await listCollections(uid));
  }, [uid, emailVerified]);

  const refreshAll = useCallback(async () => {
    if (!uid || !emailVerified) return;
    setLoading(true);
    setError(null);
    try {
      const results = await Promise.allSettled([
        listJournals(uid),
        listConversations(uid),
        listMemories(uid),
        listMoods(uid),
        listMedia(uid),
        listReminders(uid),
        listGoals(uid),
        listRecaps(uid),
        listEvents(uid),
        listCollections(uid),
      ]);
      const [j, c, m, mo, med, rem, g, rec, ev, col] = results;
      if (j.status === 'fulfilled') setJournals(j.value);
      if (c.status === 'fulfilled') setConversations(c.value);
      if (m.status === 'fulfilled') setMemories(m.value);
      if (mo.status === 'fulfilled') setMoods(mo.value);
      if (med.status === 'fulfilled') setMedia(med.value);
      if (rem.status === 'fulfilled') setReminders(rem.value);
      if (g.status === 'fulfilled') setGoals(g.value);
      if (rec.status === 'fulfilled') setRecaps(rec.value);
      if (ev.status === 'fulfilled') setEvents(ev.value);
      if (col.status === 'fulfilled') setCollections(col.value);

      const failures = results
        .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
        .map((r) => getUserFriendlyError(r.reason));
      if (failures.length > 0) {
        setError(failures[0]);
      }
    } finally {
      setLoading(false);
    }
  }, [uid, emailVerified]);

  useEffect(() => {
    if (!authReady) return;
    if (!uid || !emailVerified) {
      clear();
      return;
    }
    refreshAll();
  }, [authReady, uid, emailVerified, refreshAll, clear]);

  return (
    <DataContext.Provider
      value={{
        loading,
        error,
        journals,
        conversations,
        memories,
        moods,
        media,
        reminders,
        goals,
        recaps,
        events,
        collections,
        refreshAll,
        refreshJournals,
        refreshConversations,
        refreshMemories,
        refreshMoods,
        refreshMedia,
        refreshReminders,
        refreshGoals,
        refreshRecaps,
        refreshEvents,
        refreshCollections,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used within DataProvider');
  return ctx;
}
