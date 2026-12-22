import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Mail, Lock, User as UserIcon, Sun, Moon } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { ASSETS } from '../lib/constants';
import { SafeImage } from './SafeImage';

type AuthMode = 'signin' | 'signup' | 'reset';

function mapAuthError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();
  if (lower.includes('operation-not-allowed')) {
    return 'Email/Password sign-in is not yet enabled in Firebase Console. Please sign in with Google, or enable Email/Password under Firebase Authentication > Sign-in method.';
  }
  if (lower.includes('email-already-in-use')) {
    return 'An account already exists with this email. Try signing in instead.';
  }
  if (lower.includes('invalid-credential') || lower.includes('wrong-password') || lower.includes('user-not-found')) {
    return 'Email or password did not match an account.';
  }
  if (lower.includes('weak-password')) {
    return 'Please choose a password of at least 6 characters.';
  }
  if (lower.includes('popup-closed-by-user')) {
    return 'Sign-in window was closed before completing.';
  }
  if (lower.includes('popup-blocked')) {
    return 'Your browser blocked the sign-in popup. Please allow popups for this site and try again.';
  }
  return raw;
}

export function AuthScreen() {
  const { loginWithGoogle, loginWithEmail, signupWithEmail, resetPassword, settings, setLocalTheme, appName } = useAuth();
  const { showToast } = useToast();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isDark =
    settings.theme === 'dark' ||
    (settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'reset') {
        if (!email.trim()) throw new Error('Enter your email address first.');
        await resetPassword(email);
        showToast('Password reset link sent to your email.', 'success');
        setMode('signin');
      } else if (mode === 'signup') {
        if (!name.trim()) throw new Error('Please enter your name.');
        if (password.length < 6) throw new Error('Password must be at least 6 characters.');
        await signupWithEmail(name, email, password);
        showToast('Account created. Check your inbox to verify your email.', 'success');
      } else {
        await loginWithEmail(email, password);
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setBusy(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-[#FAF9F6] dark:bg-[#0F1110] text-[#1C1917] dark:text-[#F3F2EE]">
      {/* Editorial visual side */}
      <div className="relative hidden lg:flex flex-col justify-between overflow-hidden min-h-screen">
        <SafeImage
          src={ASSETS.authBackdrop}
          alt="Sunlight falling across warm plaster walls and olive leaves"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#161513]/85 via-[#161513]/30 to-[#161513]/25" />

        <div className="relative z-10 p-10">
          <span className="font-serif-display text-2xl font-medium text-white tracking-tight">
            {appName}
          </span>
        </div>

        <div className="relative z-10 p-10 max-w-lg">
          <p className="text-xs text-white/80 mb-3 tracking-wide">
            Private personal journal &amp; companion
          </p>
          <h1 className="font-serif-display text-4xl xl:text-5xl font-normal text-white leading-[1.12] mb-5">
            A quiet place for your days, memories, and honest reflections.
          </h1>
          <p className="text-sm text-white/80 leading-relaxed">
            Write freely, record daily video diaries, notice gentle emotional patterns, and talk through
            your thoughts with a companion that respects your privacy.
          </p>
        </div>
      </div>

      {/* Form side */}
      <div className="flex flex-col justify-between p-6 sm:p-10 lg:p-14">
        <div className="flex items-center justify-between">
          <span className="lg:hidden font-serif-display text-xl font-medium tracking-tight">{appName}</span>
          <div className="ml-auto">
            <button
              type="button"
              onClick={() => setLocalTheme(isDark ? 'light' : 'dark')}
              aria-label="Toggle color theme"
              className="p-2 rounded-lg text-[#6E6A63] dark:text-[#9EA39C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="w-full max-w-md mx-auto py-8"
        >
          <h2 className="font-serif-display text-3xl font-normal mb-2">
            {mode === 'signin' && 'Welcome back'}
            {mode === 'signup' && 'Begin your journal'}
            {mode === 'reset' && 'Reset password'}
          </h2>
          <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] mb-8">
            {mode === 'signin' && 'Every entry, conversation, and video diary stays strictly private to you.'}
            {mode === 'signup' && 'Create your private sanctuary for daily writing, media, and reflection.'}
            {mode === 'reset' && 'Enter your email and we will send a link to choose a new password.'}
          </p>

          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-[#FFF5F5] dark:bg-[#2A1517] border border-[#FECACA] dark:border-[#5B2127] text-sm text-[#991B1B] dark:text-[#FCA5A5] leading-relaxed">
              {error}
            </div>
          )}

          {mode !== 'reset' && (
            <>
              <button
                type="button"
                onClick={handleGoogle}
                disabled={busy}
                className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] text-sm font-medium transition-colors disabled:opacity-60"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                  />
                </svg>
                Continue with Google
              </button>

              <div className="flex items-center gap-3 my-6 text-xs text-[#6E6A63] dark:text-[#9EA39C]">
                <div className="flex-1 h-px bg-[#E6E2DA] dark:bg-[#2A302C]" />
                <span>or with email</span>
                <div className="flex-1 h-px bg-[#E6E2DA] dark:bg-[#2A302C]" />
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-medium text-[#6E6A63] dark:text-[#9EA39C] mb-1.5">
                  Full name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E6A63] dark:text-[#9EA39C]" />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C] text-sm focus:outline-none focus:border-[#2F5D50] dark:focus:border-[#6BA894] transition-colors"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#6E6A63] dark:text-[#9EA39C] mb-1.5">
                Email address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E6A63] dark:text-[#9EA39C]" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C] text-sm focus:outline-none focus:border-[#2F5D50] dark:focus:border-[#6BA894] transition-colors"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="auth-password" className="block text-xs font-medium text-[#6E6A63] dark:text-[#9EA39C]">
                    Password
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setMode('reset');
                      }}
                      className="text-xs text-[#2F5D50] dark:text-[#6BA894] hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E6A63] dark:text-[#9EA39C]" />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-[#161917] border border-[#E6E2DA] dark:border-[#2A302C] text-sm focus:outline-none focus:border-[#2F5D50] dark:focus:border-[#6BA894] transition-colors"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:hover:bg-[#82BAA7] text-white dark:text-[#0F1110] text-sm font-medium transition-colors disabled:opacity-60 mt-2"
            >
              <span>
                {busy
                  ? 'Please wait...'
                  : mode === 'signin'
                    ? 'Sign in'
                    : mode === 'signup'
                      ? 'Create account'
                      : 'Send reset link'}
              </span>
              {!busy && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          <p className="text-sm text-center text-[#6E6A63] dark:text-[#9EA39C] mt-6">
            {mode === 'signin' && (
              <>
                New here?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode('signup');
                  }}
                  className="text-[#2F5D50] dark:text-[#6BA894] font-medium hover:underline"
                >
                  Create an account
                </button>
              </>
            )}
            {mode === 'signup' && (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode('signin');
                  }}
                  className="text-[#2F5D50] dark:text-[#6BA894] font-medium hover:underline"
                >
                  Sign in
                </button>
              </>
            )}
            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('signin');
                }}
                className="text-[#2F5D50] dark:text-[#6BA894] font-medium hover:underline"
              >
                Back to sign in
              </button>
            )}
          </p>
        </motion.div>

        <p className="text-xs text-center text-[#6E6A63] dark:text-[#9EA39C]">
          Encrypted in transit · Isolated per account · Export or delete anytime
        </p>
      </div>
    </div>
  );
}
