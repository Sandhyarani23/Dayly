import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, testFirestoreConnection } from '../lib/firebase';
import {
  deleteAllUserData,
  ensureUserProfileAndSettings,
  getUserFriendlyError,
  updateUserProfile,
  updateUserSettings,
} from '../lib/firestore';
import { applyAppTheme, resolveActiveSeason } from '../lib/theme';
import type { SeasonType, UserProfile, UserSettings } from '../types';

const DEFAULT_SETTINGS: UserSettings = {
  ownerId: '',
  appName: 'Solis',
  theme: 'light',
  personality: 'Supportive',
  writingStyle: 'Conversational',
  language: 'English',
  ttsVoice: 'Kore',
  notificationsEnabled: false,
  memoryEnabled: true,
  journalContextEnabled: true,
  seasonMode: 'auto',
  manualSeason: 'spring',
  hemisphere: 'north',
  accentColor: '',
  bgTint: 'default',
  fontStyle: 'serif',
  autoMemorySuggestions: true,
  autoRecapGeneration: true,
  askBeforeSavingMemory: true,
  memoryFrequency: 'weekly',
};

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  emailVerified: boolean;
  profile: UserProfile | null;
  settings: UserSettings;
  appName: string;
  activeSeason: SeasonType | null;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  signupWithEmail: (name: string, email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  refreshVerification: () => Promise<boolean>;
  logout: () => Promise<void>;
  saveProfile: (updates: Partial<Pick<UserProfile, 'displayName' | 'bio' | 'photoURL'>>) => Promise<void>;
  saveSettings: (updates: Partial<Omit<UserSettings, 'ownerId' | 'createdAt' | 'updatedAt'>>) => Promise<void>;
  deleteAccount: () => Promise<void>;
  setLocalTheme: (theme: 'light' | 'dark' | 'system') => void;
  previewTheme: (partial: Partial<UserSettings>) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<UserSettings>(() => {
    let initialTheme: 'light' | 'dark' | 'system' = 'light';
    let extraPrefs: Partial<UserSettings> = {};
    try {
      const saved = localStorage.getItem('solis_theme');
      if (saved === 'light' || saved === 'dark' || saved === 'system') {
        initialTheme = saved;
      }
      const rawPrefs = localStorage.getItem('solis_theme_prefs');
      if (rawPrefs) {
        const parsed = JSON.parse(rawPrefs) as Partial<UserSettings>;
        extraPrefs = {
          seasonMode: parsed.seasonMode || 'auto',
          manualSeason: parsed.manualSeason || 'spring',
          hemisphere: parsed.hemisphere || 'north',
          accentColor: typeof parsed.accentColor === 'string' ? parsed.accentColor : '',
          bgTint: parsed.bgTint || 'default',
          fontStyle: parsed.fontStyle || 'serif',
          customPaletteJson: typeof parsed.customPaletteJson === 'string' ? parsed.customPaletteJson : '',
        };
      }
    } catch {
      // ignore
    }
    return { ...DEFAULT_SETTINGS, ...extraPrefs, theme: initialTheme };
  });

  useEffect(() => {
    applyAppTheme(settings);
  }, [settings]);

  useEffect(() => {
    if (typeof window === 'undefined' || settings.theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => applyAppTheme(settings);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, [settings]);

  useEffect(() => {
    testFirestoreConnection().catch(() => {});
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setEmailVerified(Boolean(firebaseUser?.emailVerified));

      if (!firebaseUser) {
        setProfile(null);
        setAuthReady(true);
        return;
      }

      if (firebaseUser.emailVerified) {
        try {
          const loaded = await ensureUserProfileAndSettings({
            uid: firebaseUser.uid,
            displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Friend',
            email: firebaseUser.email || '',
            photoURL: firebaseUser.photoURL || '',
          });
          setProfile(loaded.profile);
          setSettings({ ...DEFAULT_SETTINGS, ...loaded.settings });
          applyAppTheme({ ...DEFAULT_SETTINGS, ...loaded.settings });
        } catch (err) {
          console.error('Failed loading user profile:', getUserFriendlyError(err));
        }
      } else {
        setProfile({
          id: firebaseUser.uid,
          ownerId: firebaseUser.uid,
          displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Friend',
          email: firebaseUser.email || '',
          photoURL: firebaseUser.photoURL || '',
          bio: '',
        });
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loginWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const signupWithEmail = useCallback(async (name: string, email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (name.trim()) {
      await updateProfile(cred.user, { displayName: name.trim() });
    }
    try {
      await sendEmailVerification(cred.user);
    } catch {
      // non-fatal if mail rate-limited
    }
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const resendVerification = useCallback(async () => {
    if (!auth.currentUser) throw new Error('Not signed in.');
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshVerification = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    const verified = Boolean(auth.currentUser.emailVerified);
    setEmailVerified(verified);
    if (verified) {
      const loaded = await ensureUserProfileAndSettings({
        uid: auth.currentUser.uid,
        displayName: auth.currentUser.displayName || auth.currentUser.email?.split('@')[0] || 'Friend',
        email: auth.currentUser.email || '',
        photoURL: auth.currentUser.photoURL || '',
      });
      setProfile(loaded.profile);
      setSettings(loaded.settings);
    }
    return verified;
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const saveProfile = useCallback(
    async (updates: Partial<Pick<UserProfile, 'displayName' | 'bio' | 'photoURL'>>) => {
      if (!auth.currentUser || !auth.currentUser.emailVerified) return;
      await updateUserProfile(auth.currentUser.uid, updates);
      if (updates.displayName) {
        try {
          await updateProfile(auth.currentUser, { displayName: updates.displayName });
        } catch {
          // ignore
        }
      }
      setProfile((prev) => (prev ? { ...prev, ...updates } : prev));
    },
    []
  );

  const saveSettings = useCallback(
    async (updates: Partial<Omit<UserSettings, 'ownerId' | 'createdAt' | 'updatedAt'>>) => {
      setSettings((prev) => {
        const next = { ...prev, ...updates };
        applyAppTheme(next);
        return next;
      });
      if (auth.currentUser && auth.currentUser.emailVerified) {
        await updateUserSettings(auth.currentUser.uid, updates);
      }
    },
    []
  );

  const setLocalTheme = useCallback((theme: 'light' | 'dark' | 'system') => {
    setSettings((prev) => {
      const next = { ...prev, theme };
      applyAppTheme(next);
      return next;
    });
  }, []);

  const previewTheme = useCallback(
    (partial: Partial<UserSettings>) => {
      applyAppTheme({ ...settings, ...partial });
    },
    [settings]
  );

  const deleteAccount = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) return;
    if (current.emailVerified) {
      await deleteAllUserData(current.uid);
    }
    await deleteUser(current);
  }, []);

  const appName = settings.appName?.trim() || 'Solis';
  const activeSeason = resolveActiveSeason(settings);

  useEffect(() => {
    document.title = `${appName} — Daily Journal & Life Companion`;
  }, [appName]);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        emailVerified,
        profile,
        settings,
        appName,
        activeSeason,
        loginWithGoogle,
        loginWithEmail,
        signupWithEmail,
        resetPassword,
        resendVerification,
        refreshVerification,
        logout,
        saveProfile,
        saveSettings,
        deleteAccount,
        setLocalTheme,
        previewTheme,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
