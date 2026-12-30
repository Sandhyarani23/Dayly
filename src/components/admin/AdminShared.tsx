import { useState, type ReactNode } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';

export function AdminCard({
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-[#E5DDF0] dark:border-[#322C3E] bg-[#FFFFFF] dark:bg-[#1C1824] p-5 shadow-[0_1px_2px_rgba(45,27,78,0.04)] ${className}`}
    >
      {(title || action) && (
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            {title && (
              <h3 className="text-sm font-semibold text-[#241A36] dark:text-[#F4EFFB]">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="text-xs text-[#6E6182] dark:text-[#A99CBE] mt-0.5">{subtitle}</p>
            )}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function AdminKpi({
  label,
  value,
  sublabel,
  icon: Icon,
  tone = 'lavender',
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  icon: typeof AlertTriangle;
  tone?: 'lavender' | 'emerald' | 'amber' | 'rose' | 'slate';
}) {
  const toneClasses: Record<string, string> = {
    lavender: 'bg-[#F1EBFA] text-[#6B4E9B] dark:bg-[#2B223C] dark:text-[#C4B0EE]',
    emerald: 'bg-[#E6F4EE] text-[#1F6F54] dark:bg-[#183128] dark:text-[#6EE7B7]',
    amber: 'bg-[#FEF3DC] text-[#9A5B06] dark:bg-[#352613] dark:text-[#FCD34D]',
    rose: 'bg-[#FDECEF] text-[#A21D3C] dark:bg-[#3A1923] dark:text-[#FDA4AF]',
    slate: 'bg-[#EFECE7] text-[#5B5368] dark:bg-[#262130] dark:text-[#C2B8D3]',
  };
  return (
    <div className="rounded-2xl border border-[#E5DDF0] dark:border-[#322C3E] bg-[#FFFFFF] dark:bg-[#1C1824] p-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[11px] font-medium text-[#6E6182] dark:text-[#A99CBE] truncate">
          {label}
        </p>
        <p className="text-2xl font-semibold tracking-tight text-[#241A36] dark:text-[#F4EFFB] mt-1 tabular-nums">
          {value}
        </p>
        {sublabel && (
          <p className="text-[11px] text-[#7D7091] dark:text-[#9689AC] mt-1 truncate">
            {sublabel}
          </p>
        )}
      </div>
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${toneClasses[tone]}`}>
        <Icon className="w-4 h-4" />
      </div>
    </div>
  );
}

export function StatusBadge({
  label,
  tone = 'slate',
}: {
  label: string;
  tone?: 'emerald' | 'amber' | 'rose' | 'lavender' | 'slate';
}) {
  const styles: Record<string, string> = {
    emerald: 'bg-[#E6F4EE] text-[#165A43] border-[#BFE3D3] dark:bg-[#173026] dark:text-[#6EE7B7] dark:border-[#24503E]',
    amber: 'bg-[#FEF3DC] text-[#8F5304] border-[#F6D79A] dark:bg-[#352613] dark:text-[#FCD34D] dark:border-[#5D411A]',
    rose: 'bg-[#FDECEF] text-[#961935] border-[#F7C2CC] dark:bg-[#3A1923] dark:text-[#FDA4AF] dark:border-[#632638]',
    lavender: 'bg-[#F1EBFA] text-[#5E418D] border-[#DDD0F2] dark:bg-[#2B223C] dark:text-[#C4B0EE] dark:border-[#463861]',
    slate: 'bg-[#F2EEF6] text-[#5E5270] border-[#DFD8E8] dark:bg-[#272231] dark:text-[#BFB5D1] dark:border-[#3E364D]',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap ${styles[tone]}`}
    >
      {label}
    </span>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="py-10 px-4 text-center rounded-xl border border-dashed border-[#DDD3EC] dark:border-[#3A3249] bg-[#FAF7FD] dark:bg-[#17131E]">
      <p className="text-sm font-medium text-[#2D2142] dark:text-[#EDE6F7]">{title}</p>
      <p className="text-xs text-[#6E6182] dark:text-[#A99CBE] mt-1 max-w-md mx-auto">
        {description}
      </p>
    </div>
  );
}

export function ConfirmActionModal({
  open,
  title,
  description,
  confirmLabel,
  danger = true,
  requireReason = false,
  reasonLabel = 'Reason (recorded in audit log)',
  reasonPlaceholder = 'Briefly explain why this action is being taken...',
  busy = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');

  if (!open) return null;

  const canSubmit = !busy && (!requireReason || reason.trim().length >= 3);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#170F24]/55 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-2xl border border-[#E5DDF0] dark:border-[#3A3249] bg-[#FFFFFF] dark:bg-[#1C1824] shadow-2xl p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                danger
                  ? 'bg-[#FDECEF] text-[#A21D3C] dark:bg-[#3A1923] dark:text-[#FDA4AF]'
                  : 'bg-[#F1EBFA] text-[#6B4E9B] dark:bg-[#2B223C] dark:text-[#C4B0EE]'
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-[#241A36] dark:text-[#F4EFFB]">{title}</h4>
              <p className="text-xs text-[#6E6182] dark:text-[#A99CBE] mt-1 leading-relaxed">
                {description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close confirmation dialog"
            className="p-1 rounded-lg text-[#6E6182] hover:bg-[#F3EEF9] dark:hover:bg-[#2B2437]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4">
          <label className="block text-[11px] font-medium text-[#5E5270] dark:text-[#BFB5D1] mb-1.5">
            {reasonLabel}
            {requireReason && <span className="text-[#A21D3C] dark:text-[#FDA4AF] ml-0.5">*</span>}
          </label>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={reasonPlaceholder}
            maxLength={500}
            className="w-full rounded-xl border border-[#DDD3EC] dark:border-[#3A3249] bg-[#FAF7FD] dark:bg-[#14101B] px-3 py-2 text-xs text-[#241A36] dark:text-[#F4EFFB] focus:outline-none focus:border-[#6B4E9B]"
          />
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setReason('');
              onCancel();
            }}
            disabled={busy}
            className="px-3.5 py-2 rounded-xl text-xs font-medium border border-[#DDD3EC] dark:border-[#3A3249] text-[#5E5270] dark:text-[#C5BBD6] hover:bg-[#F3EEF9] dark:hover:bg-[#292234]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => {
              const cleaned = reason.trim();
              setReason('');
              onConfirm(cleaned);
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium text-white flex items-center gap-1.5 disabled:opacity-50 ${
              danger
                ? 'bg-[#B42346] hover:bg-[#951C39]'
                : 'bg-[#6B4E9B] hover:bg-[#583E84]'
            }`}
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
