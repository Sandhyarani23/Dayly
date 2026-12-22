import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import {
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
    setError(null);
  }, []);

  const refreshJournals = useCallback(async () => {
    if (!uid) return;
    setJournals(await listJournals(uid));
  }, [uid]);

  const refreshConversations = useCallback(async () => {
    if (!uid) return;
    setConversations(await listConversations(uid));
  }, [uid]);

  const refreshMemories = useCallback(async () => {
    if (!uid) return;
    setMemories(await listMemories(uid));
  }, [uid]);

  const refreshMoods = useCallback(async () => {
    if (!uid) return;
    setMoods(await listMoods(uid));
  }, [uid]);

  const refreshMedia = useCallback(async () => {
    if (!uid) return;
    setMedia(await listMedia(uid));
  }, [uid]);

  const refreshReminders = useCallback(async () => {
    if (!uid) return;
    setReminders(await listReminders(uid));
  }, [uid]);

  const refreshGoals = useCallback(async () => {
    if (!uid) return;
    setGoals(await listGoals(uid));
  }, [uid]);

  const refreshRecaps = useCallback(async () => {
    if (!uid) return;
    setRecaps(await listRecaps(uid));
  }, [uid]);

  const refreshEvents = useCallback(async () => {
    if (!uid) return;
    setEvents(await listEvents(uid));
  }, [uid]);

  const refreshAll = useCallback(async () => {
    if (!uid || !emailVerified) return;
    setLoading(true);
    setError(null);
    try {
      const [j, c, m, mo, med, rem, g, rec, ev] = await Promise.all([
        listJournals(uid),
        listConversations(uid),
        listMemories(uid),
        listMoods(uid),
        listMedia(uid),
        listReminders(uid),
        listGoals(uid),
        listRecaps(uid),
        listEvents(uid),
      ]);
      setJournals(j);
      setConversations(c);
      setMemories(m);
      setMoods(mo);
      setMedia(med);
      setReminders(rem);
      setGoals(g);
      setRecaps(rec);
      setEvents(ev);
    } catch (err) {
      setError(getUserFriendlyError(err));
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
