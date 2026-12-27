import React, { useState } from 'react';
import { Globe, Loader2, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { sanitizeJournalForPublic } from '../lib/api';
import { publishPublicJournal } from '../lib/community';
import { COMMUNITY_CATEGORIES } from '../types';

interface PublishJournalModalProps {
  open: boolean;
  onClose: () => void;
  initialTitle: string;
  initialContent: string;
  initialTags?: string[];
  initialMood?: string;
  mediaUrls?: string[];
  onPublished?: (postId: string) => void;
}

export function PublishJournalModal({
  open,
  onClose,
  initialTitle,
  initialContent,
  initialTags = [],
  initialMood,
  mediaUrls = [],
  onPublished,
}: PublishJournalModalProps) {
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const [title, setTitle] = useState(initialTitle);
  const [content, setContent] = useState(initialContent);
  const [summary, setSummary] = useState(initialContent.slice(0, 200));
  const [category, setCategory] = useState<string>(COMMUNITY_CATEGORIES[0]);
  const [tagsInput, setTagsInput] = useState(initialTags.join(', '));
  const [includeMedia, setIncludeMedia] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [sanitizing, setSanitizing] = useState(false);
  const [redactions, setRedactions] = useState<string[]>([]);
  const [publishing, setPublishing] = useState(false);

  // Sync latest draft when opened
  React.useEffect(() => {
    if (open) {
      setTitle(initialTitle);
      setContent(initialContent);
      setSummary(initialContent.trim().slice(0, 200));
      setTagsInput(initialTags.join(', '));
      setConfirmed(false);
      setRedactions([]);
      setIncludeMedia(false);
    }
  }, [open, initialTitle, initialContent, initialTags]);

  if (!open) return null;

  const handleSanitize = async () => {
    if (!content.trim()) return;
    setSanitizing(true);
    try {
      const res = await sanitizeJournalForPublic({
        title: title.trim() || 'Reflection',
        content: content.trim(),
      });
      setTitle(res.safeTitle || title);
      setContent(res.safeContent || content);
      setSummary(res.summary || summary);
      if (COMMUNITY_CATEGORIES.includes(res.category as (typeof COMMUNITY_CATEGORIES)[number])) {
        setCategory(res.category);
      }
      if (res.tags?.length) setTagsInput(res.tags.join(', '));
      setRedactions(res.redactionsMade || []);
      showToast('Prepared a privacy-safe public copy. Please review before publishing.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not prepare safe copy.', 'error');
    } finally {
      setSanitizing(false);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!confirmed) {
      showToast('Please confirm you want to publish this public copy.', 'info');
      return;
    }
    if (!title.trim() || !content.trim()) {
      showToast('Title and content are required to publish.', 'info');
      return;
    }
    setPublishing(true);
    try {
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 12);
      const postId = await publishPublicJournal({
        authorId: user.uid,
        authorName: profile?.displayName || 'Solis Member',
        authorPhotoURL: profile?.photoURL || '',
        title: title.trim(),
        content: content.trim(),
        summary: summary.trim() || content.trim().slice(0, 200),
        category,
        tags,
        mood: initialMood,
        mediaUrls: includeMedia ? mediaUrls : [],
      });
      showToast('Published a separate copy to Community. Your private journal stays private.', 'success');
      onPublished?.(postId);
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not publish journal.', 'error');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <form
        onSubmit={handlePublish}
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-serif-display text-xl font-medium flex items-center gap-2">
              <Globe className="w-5 h-5 text-[#2F5D50] dark:text-[#6BA894]" />
              Publish to Community
            </h2>
            <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] mt-1">
              Creates a completely separate public copy. Your original private journal and its chat links stay strictly private.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close publish modal"
            className="p-1.5 rounded-lg hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* AI Sanitization Helper */}
        <div className="rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs">
            <ShieldCheck className="w-4 h-4 text-[#2F5D50] dark:text-[#6BA894] shrink-0 mt-0.5" />
            <div>
              <p className="font-medium">Privacy helper</p>
              <p className="text-[#6E6A63] dark:text-[#9EA39C]">
                Let Gemini redact names, locations, emails, or sensitive details and suggest category &amp; tags.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={sanitizing}
            onClick={() => void handleSanitize()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E6EFEC] dark:bg-[#1C2E28] text-[#2F5D50] dark:text-[#6BA894] text-xs font-medium shrink-0 disabled:opacity-60"
          >
            {sanitizing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Prepare safe public version
          </button>
        </div>

        {redactions.length > 0 && (
          <div className="rounded-xl border border-[#2F5D50]/25 bg-[#E6EFEC]/50 dark:bg-[#1C2E28]/50 p-3 text-xs space-y-1">
            <p className="font-medium">Changes made for privacy:</p>
            <ul className="list-disc pl-4 text-[#6E6A63] dark:text-[#9EA39C]">
              {redactions.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label className="text-xs text-[#6E6A63] block mb-1">Public title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={180}
              className="w-full px-3.5 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[#6E6A63] block mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
              >
                {COMMUNITY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-[#6E6A63] block mb-1">Tags (comma separated)</label>
              <input
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="mindfulness, growth, morning"
                className="w-full px-3 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-[#6E6A63] block mb-1">Short summary</label>
            <input
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              maxLength={320}
              className="w-full px-3.5 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
            />
          </div>

          <div>
            <label className="text-xs text-[#6E6A63] block mb-1">Public content (editable before publishing)</label>
            <textarea
              rows={8}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm leading-relaxed"
            />
          </div>

          {mediaUrls.length > 0 && (
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={includeMedia}
                onChange={(e) => setIncludeMedia(e.target.checked)}
                className="accent-[#2F5D50]"
              />
              <span>Include {mediaUrls.length} attached photo/video link(s) in this public post</span>
            </label>
          )}
        </div>

        <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="accent-[#2F5D50] mt-0.5"
          />
          <span>
            I confirm that I want to share this separate copy publicly in the Solis Community and that it contains no private details I want kept confidential.
          </span>
        </label>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={publishing || !confirmed}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2F5D50] text-white dark:bg-[#6BA894] dark:text-[#0F1110] text-xs font-medium disabled:opacity-50"
          >
            {publishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
            Publish publicly
          </button>
        </div>
      </form>
    </div>
  );
}
