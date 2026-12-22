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
import type { UserProfile, UserSettings } from '../types';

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
};

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  emailVerified: boolean;
  profile: UserProfile | null;
  settings: UserSettings;
  appName: string;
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
}

const AuthContext = createContext<AuthContextValue | null>(null);

function applyThemeClass(theme: 'light' | 'dark' | 'system') {
  const prefersDark =
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', isDark);
  try {
    localStorage.setItem('solis_theme', theme);
  } catch {
    // ignore storage errors
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<UserSettings>(() => {
    let initialTheme: 'light' | 'dark' | 'system' = 'light';
    try {
      const saved = localStorage.getItem('solis_theme');
      if (saved === 'light' || saved === 'dark' || saved === 'system') {
        initialTheme = saved;
      }
    } catch {
      // ignore
    }
    return { ...DEFAULT_SETTINGS, theme: initialTheme };
  });

  useEffect(() => {
    applyThemeClass(settings.theme);
  }, [settings.theme]);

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
          setSettings(loaded.settings);
          applyThemeClass(loaded.settings.theme);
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
        if (updates.theme) applyThemeClass(updates.theme);
        return next;
      });
      if (auth.currentUser && auth.currentUser.emailVerified) {
        await updateUserSettings(auth.currentUser.uid, updates);
      }
    },
    []
  );

  const setLocalTheme = useCallback((theme: 'light' | 'dark' | 'system') => {
    setSettings((prev) => ({ ...prev, theme }));
    applyThemeClass(theme);
  }, []);

  const deleteAccount = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) return;
    if (current.emailVerified) {
      await deleteAllUserData(current.uid);
    }
    await deleteUser(current);
  }, []);

  const appName = settings.appName?.trim() || 'Solis';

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
