import { useState } from 'react';
import { MailCheck, RefreshCw, LogOut } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';

export function VerifyEmailGate() {
  const { user, resendVerification, refreshVerification, logout } = useAuth();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);

  const handleResend = async () => {
    setBusy(true);
    try {
      await resendVerification();
      showToast('Verification email sent. Check your inbox and spam folder.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not send email.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCheck = async () => {
    setBusy(true);
    try {
      const ok = await refreshVerification();
      if (ok) {
        showToast('Email verified. Welcome in.', 'success');
      } else {
        showToast('Still waiting for verification. Click the link in your email first.', 'info');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[#FAF9F6] dark:bg-[#0F1110]">
      <div className="max-w-md w-full rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-8 text-center">
        <MailCheck className="w-8 h-8 text-[#2F5D50] dark:text-[#6BA894] mx-auto mb-4" />
        <h1 className="font-serif-display text-2xl mb-2">Verify your email</h1>
        <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] leading-relaxed mb-6">
          To keep your private journal protected, please click the verification link sent to{' '}
          <strong className="text-[#1C1917] dark:text-[#F3F2EE]">{user?.email}</strong>.
        </p>
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleCheck}
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#2F5D50] hover:bg-[#254B40] text-white text-sm font-medium transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            I have verified my email
          </button>
          <button
            type="button"
            onClick={handleResend}
            disabled={busy}
            className="w-full px-4 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] text-sm font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] transition-colors"
          >
            Resend verification email
          </button>
          <button
            type="button"
            onClick={logout}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs text-[#6E6A63] dark:text-[#9EA39C] hover:text-[#1C1917] dark:hover:text-[#F3F2EE]"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
