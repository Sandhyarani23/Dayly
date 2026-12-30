import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  BarChart3,
  Bell,
  Bookmark,
  BookOpen,
  Clock,
  Heart,
  Home,
  Images,
  Link2,
  Lock,
  LogOut,
  MessageCircle,
  Moon,
  MoreHorizontal,
  Pencil,
  Phone,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  Shield,
  Sun,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { deleteConversation, updateConversationMeta } from '../lib/firestore';
import { checkAdminAccess } from '../lib/admin';
import { SEASON_CONFIGS } from '../lib/theme';
import type { Conversation, NavSection } from '../types';
import { SafeImage } from './SafeImage';

export const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof Home; group: 'primary' | 'reflect' | 'utility' }> = [
  { id: 'dashboard', label: 'Home', icon: Home, group: 'primary' },
  { id: 'companion', label: 'Companion', icon: MessageCircle, group: 'primary' },
  { id: 'journal', label: 'Journal', icon: BookOpen, group: 'primary' },
  { id: 'video-diary', label: 'Video diary', icon: Video, group: 'primary' },
  { id: 'gallery', label: 'Gallery', icon: Images, group: 'primary' },
  { id: 'community', label: 'Community', icon: Users, group: 'primary' },
  { id: 'moods', label: 'Moods', icon: Heart, group: 'reflect' },
  { id: 'memories', label: 'Memories', icon: Clock, group: 'reflect' },
  { id: 'insights', label: 'Insights', icon: BarChart3, group: 'reflect' },
  { id: 'reminders', label: 'Reminders', icon: Bell, group: 'reflect' },
  { id: 'vault', label: 'Private Vault', icon: Lock, group: 'utility' },
  { id: 'search', label: 'Search', icon: Search, group: 'utility' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'utility' },
];

interface SidebarProps {
  active: NavSection;
  activeConversationId?: string;
  onNavigate: (section: NavSection) => void;
  onOpenConversation: (conversationId: string) => void;
  onNewChat: () => void;
  onOpenJournal: (journalId: string) => void;
  onOpenAdmin?: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function toTimestampMs(c: Conversation): number {
  const raw = c.updatedAt || c.createdAt;
  if (!raw) {
    if (c.dateKey) return new Date(`${c.dateKey}T12:00:00`).getTime();
    return 0;
  }
  if (typeof raw === 'number') return raw;
  if (typeof raw === 'string') return new Date(raw).getTime() || 0;
  if (typeof raw === 'object') {
    if ('toMillis' in raw && typeof (raw as { toMillis?: unknown }).toMillis === 'function') {
      return (raw as { toMillis: () => number }).toMillis();
    }
    if ('seconds' in raw && typeof (raw as { seconds?: unknown }).seconds === 'number') {
      return (raw as { seconds: number }).seconds * 1000;
    }
  }
  return 0;
}

function formatShortDate(ms: number, fallbackDateKey?: string): string {
  const d = ms > 0 ? new Date(ms) : fallbackDateKey ? new Date(`${fallbackDateKey}T12:00:00`) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function Sidebar({
  active,
  activeConversationId,
  onNavigate,
  onOpenConversation,
  onNewChat,
  onOpenJournal,
  onOpenAdmin,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const { user, appName, profile, settings, activeSeason, saveSettings, logout } = useAuth();
  const { conversations, refreshConversations } = useData();
  const { showToast } = useToast();

  const [chatSearch, setChatSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let active = true;
    if (!user?.uid || !user.emailVerified) {
      setIsAdmin(false);
      return;
    }
    checkAdminAccess()
      .then((res) => {
        if (active) setIsAdmin(Boolean(res.isAdmin));
      })
      .catch(() => {
        if (active) setIsAdmin(false);
      });
    return () => {
      active = false;
    };
  }, [user?.uid, user?.emailVerified]);

  const isDark =
    settings.theme === 'dark' ||
    (settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const toggleTheme = () => {
    saveSettings({ theme: isDark ? 'light' : 'dark' }).catch(() => {});
  };

  const groupedChats = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    const filtered = conversations.filter((c) => {
      if (showArchived ? !c.archived : Boolean(c.archived)) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        (c.lastMessagePreview || '').toLowerCase().includes(q)
      );
    });

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dayMs = 86_400_000;

    const groups: Array<{ label: string; items: Conversation[] }> = [
      { label: 'Pinned', items: [] },
      { label: 'Today', items: [] },
      { label: 'Yesterday', items: [] },
      { label: 'Previous 7 Days', items: [] },
      { label: 'Previous 30 Days', items: [] },
      { label: 'Older', items: [] },
    ];

    for (const c of filtered) {
      if (c.pinned && !showArchived) {
        groups[0].items.push(c);
        continue;
      }
      const ms = toTimestampMs(c);
      if (ms >= startOfToday) groups[1].items.push(c);
      else if (ms >= startOfToday - dayMs) groups[2].items.push(c);
      else if (ms >= startOfToday - 7 * dayMs) groups[3].items.push(c);
      else if (ms >= startOfToday - 30 * dayMs) groups[4].items.push(c);
      else groups[5].items.push(c);
    }

    return groups.filter((g) => g.items.length > 0);
  }, [conversations, chatSearch, showArchived]);

  const archivedCount = useMemo(
    () => conversations.filter((c) => Boolean(c.archived)).length,
    [conversations]
  );

  const handleRenameCommit = async (convId: string) => {
    if (!user?.uid) return;
    const clean = renameText.trim();
    setRenamingId(null);
    if (!clean) return;
    try {
      await updateConversationMeta(user.uid, convId, { title: clean });
      await refreshConversations();
    } catch {
      showToast('Could not rename chat.', 'error');
    }
  };

  const handleQuickUpdate = async (
    conv: Conversation,
    updates: Partial<Pick<Conversation, 'pinned' | 'archived' | 'isMemory'>>,
    toastMsg: string
  ) => {
    if (!user?.uid) return;
    setMenuId(null);
    try {
      await updateConversationMeta(user.uid, conv.id, updates);
      await refreshConversations();
      showToast(toastMsg, 'success');
    } catch {
      showToast('Could not update chat.', 'error');
    }
  };

  const handleDeleteChat = async (conv: Conversation) => {
    if (!user?.uid) return;
    setMenuId(null);
    try {
      await deleteConversation(user.uid, conv.id);
      await refreshConversations();
      showToast('Conversation deleted.', 'success');
    } catch {
      showToast('Could not delete conversation.', 'error');
    }
  };

  const renderNavGroup = (group: 'primary' | 'reflect' | 'utility', label?: string) => (
    <div className="space-y-0.5">
      {label && (
        <p className="px-3 pt-4 pb-1.5 text-[11px] font-medium text-[#6E6A63]/80 dark:text-[#9EA39C]/75">
          {label}
        </p>
      )}
      {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
        const Icon = item.icon;
        const isActive = active === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onNavigate(item.id);
              onCloseMobile();
            }}
            className={`w-full flex items-center gap-3 px-3 py-1.5 rounded-lg text-sm transition-colors whitespace-nowrap ${
              isActive
                ? 'bg-[#E6EFEC] dark:bg-[#1C2E28] text-[#1C1917] dark:text-[#F3F2EE] font-medium'
                : 'text-[#6E6A63] dark:text-[#9EA39C] hover:text-[#1C1917] dark:hover:text-[#F3F2EE] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]'
            }`}
          >
            <Icon
              className={`w-4 h-4 shrink-0 ${
                isActive ? 'text-[#2F5D50] dark:text-[#6BA894]' : 'opacity-80'
              }`}
            />
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
    </div>
  );

  const sidebarContent = (
    <div className="h-full flex flex-col bg-[#F5F3EE] dark:bg-[#161917] border-r border-[#E6E2DA] dark:border-[#2A302C] w-64 shrink-0">
      <div className="flex items-center justify-between px-5 h-16 shrink-0">
        <button
          type="button"
          onClick={() => {
            onNavigate('dashboard');
            onCloseMobile();
          }}
          className="flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <span className="font-serif-display text-xl font-medium tracking-tight text-[#1C1917] dark:text-[#F3F2EE]">
            {appName}
          </span>
          {activeSeason && (
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#E6EFEC] dark:bg-[#1C2E28] text-[#2F5D50] dark:text-[#6BA894]">
              {SEASON_CONFIGS[activeSeason].label}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close menu"
          className="lg:hidden p-1.5 rounded-lg text-[#6E6A63] dark:text-[#9EA39C] hover:bg-black/5 dark:hover:bg-white/10"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-4 space-y-1">
        {renderNavGroup('primary')}

        {/* Dedicated Chat History Section */}
        <div className="pt-4">
          <div className="flex items-center justify-between px-2 pb-1.5">
            <span className="text-[11px] font-medium text-[#6E6A63]/85 dark:text-[#9EA39C]/80">
              {showArchived ? 'Archived Chats' : 'Chats'}
            </span>
            <div className="flex items-center gap-1">
              {(archivedCount > 0 || showArchived) && (
                <button
                  type="button"
                  onClick={() => setShowArchived((v) => !v)}
                  title={showArchived ? 'Show active chats' : `Archived (${archivedCount})`}
                  className="p-1 rounded text-[#6E6A63] hover:text-[#1C1917] hover:bg-black/5 dark:hover:bg-white/10"
                >
                  {showArchived ? (
                    <ArchiveRestore className="w-3.5 h-3.5" />
                  ) : (
                    <Archive className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onNewChat();
                  onCloseMobile();
                }}
                title="New chat"
                aria-label="Start new chat"
                className="p-1 rounded text-[#2F5D50] dark:text-[#6BA894] hover:bg-[#E6EFEC] dark:hover:bg-[#1C2E28]"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {conversations.length > 0 && (
            <div className="px-1 pb-2">
              <div className="relative">
                <Search className="w-3 h-3 text-[#6E6A63] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={chatSearch}
                  onChange={(e) => setChatSearch(e.target.value)}
                  placeholder="Search chats..."
                  className="w-full pl-7 pr-2 py-1 text-[11px] rounded-md border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FFFFFF] dark:bg-[#1F2421] focus:outline-none focus:border-[#2F5D50]"
                />
              </div>
            </div>
          )}

          <div className="space-y-2.5 max-h-64 overflow-y-auto pr-0.5">
            {groupedChats.length === 0 ? (
              <p className="px-2 py-1.5 text-[11px] text-[#6E6A63]/75">
                {showArchived ? 'No archived chats.' : 'No chats yet.'}
              </p>
            ) : (
              groupedChats.map((group) => (
                <div key={group.label} className="space-y-0.5">
                  <p className="px-2 text-[10px] font-medium uppercase tracking-wide text-[#6E6A63]/65 dark:text-[#9EA39C]/60">
                    {group.label}
                  </p>
                  {group.items.map((c) => {
                    const isSelected = active === 'companion' && activeConversationId === c.id;
                    const shortDate = formatShortDate(toTimestampMs(c), c.dateKey);
                    return (
                      <div key={c.id} className="relative group">
                        {renamingId === c.id ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              handleRenameCommit(c.id);
                            }}
                            className="px-1 py-0.5"
                          >
                            <input
                              autoFocus
                              value={renameText}
                              onChange={(e) => setRenameText(e.target.value)}
                              onBlur={() => handleRenameCommit(c.id)}
                              className="w-full px-2 py-1 text-xs rounded border border-[#2F5D50] bg-white dark:bg-[#1F2421]"
                            />
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenConversation(c.id);
                              onCloseMobile();
                            }}
                            className={`w-full flex items-center justify-between gap-1.5 pl-2.5 pr-7 py-1.5 rounded-lg text-left text-xs transition-colors ${
                              isSelected
                                ? 'bg-[#E6EFEC] dark:bg-[#1C2E28] text-[#1C1917] dark:text-[#F3F2EE] font-medium'
                                : 'text-[#6E6A63] dark:text-[#9EA39C] hover:text-[#1C1917] dark:hover:text-[#F3F2EE] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]'
                            }`}
                          >
                            <span className="min-w-0 flex-1 flex items-center gap-1.5">
                              {c.pinned && <Pin className="w-2.5 h-2.5 shrink-0 text-[#2F5D50]" />}
                              {(c.sessionMode === 'voice' || c.sessionMode === 'mixed') && (
                                <Phone className="w-2.5 h-2.5 shrink-0 text-[#2F5D50] dark:text-[#6BA894]" />
                              )}
                              {c.journalId && (
                                <Link2 className="w-2.5 h-2.5 shrink-0 text-[#2F5D50] dark:text-[#6BA894]" />
                              )}
                              <span className="truncate">{c.title}</span>
                            </span>
                            {shortDate && (
                              <span className="text-[10px] opacity-60 shrink-0 tabular-nums">
                                {shortDate}
                              </span>
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setMenuId((cur) => (cur === c.id ? null : c.id));
                          }}
                          aria-label="Chat options"
                          className="absolute right-1 top-1/2 -translate-y-1/2 p-1 rounded opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-black/10 dark:hover:bg-white/10"
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </button>

                        {menuId === c.id && (
                          <div className="absolute right-0 top-full mt-1 z-30 w-44 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FFFFFF] dark:bg-[#161917] shadow-lg py-1 text-xs">
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickUpdate(
                                  c,
                                  { pinned: !c.pinned },
                                  c.pinned ? 'Unpinned chat.' : 'Pinned chat.'
                                )
                              }
                              className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
                            >
                              {c.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                              {c.pinned ? 'Unpin' : 'Pin'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setMenuId(null);
                                setRenamingId(c.id);
                                setRenameText(c.title);
                              }}
                              className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
                            >
                              <Pencil className="w-3.5 h-3.5" /> Rename
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickUpdate(
                                  c,
                                  { isMemory: !c.isMemory },
                                  c.isMemory ? 'Removed from Memories.' : 'Saved chat to Memories.'
                                )
                              }
                              className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
                            >
                              <Bookmark className="w-3.5 h-3.5" />
                              {c.isMemory ? 'Remove Memory' : 'Save to Memories'}
                            </button>
                            {c.journalId && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMenuId(null);
                                  onOpenJournal(c.journalId!);
                                  onCloseMobile();
                                }}
                                className="w-full px-3 py-1.5 flex items-center gap-2 text-[#2F5D50] dark:text-[#6BA894] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
                              >
                                <BookOpen className="w-3.5 h-3.5" /> Open Journal
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickUpdate(
                                  c,
                                  { archived: !c.archived, pinned: false },
                                  c.archived ? 'Restored from archive.' : 'Chat archived.'
                                )
                              }
                              className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
                            >
                              {c.archived ? (
                                <ArchiveRestore className="w-3.5 h-3.5" />
                              ) : (
                                <Archive className="w-3.5 h-3.5" />
                              )}
                              {c.archived ? 'Unarchive' : 'Archive'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteChat(c)}
                              className="w-full px-3 py-1.5 flex items-center gap-2 text-[#9F1239] dark:text-[#FCA5A5] hover:bg-[#FFF5F5] dark:hover:bg-[#2A1517]"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Delete
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>

        {renderNavGroup('reflect', 'Reflect')}
        {renderNavGroup('utility', 'Workspace')}
        {isAdmin && onOpenAdmin && (
          <div className="pt-2">
            <button
              type="button"
              onClick={() => {
                onOpenAdmin();
                onCloseMobile();
              }}
              className="w-full flex items-center gap-3 px-3 py-1.5 rounded-lg text-sm font-medium text-[#6B4E9B] dark:text-[#C4B0EE] hover:bg-[#F1EBFA] dark:hover:bg-[#2B223C] transition-colors whitespace-nowrap"
            >
              <Shield className="w-4 h-4 shrink-0" />
              <span className="truncate">Admin Dashboard</span>
            </button>
          </div>
        )}
      </nav>

      <div className="p-3 border-t border-[#E6E2DA] dark:border-[#2A302C] space-y-2">
        <div className="flex items-center gap-2.5 px-2 py-1.5">
          <div className="w-8 h-8 rounded-full overflow-hidden bg-[#E6EFEC] dark:bg-[#1C2E28] shrink-0">
            {profile?.photoURL ? (
              <SafeImage
                src={profile.photoURL}
                alt={profile.displayName || 'Profile'}
                className="w-full h-full object-cover"
                fallbackLabel={(profile.displayName || 'U').charAt(0).toUpperCase()}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-xs font-medium text-[#2F5D50] dark:text-[#6BA894]">
                {(profile?.displayName || 'U').charAt(0).toUpperCase()}
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium truncate text-[#1C1917] dark:text-[#F3F2EE]">
              {profile?.displayName || 'Friend'}
            </p>
            <p className="text-[11px] truncate text-[#6E6A63] dark:text-[#9EA39C]">
              {profile?.email || ''}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between px-1">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Switch theme"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-[#6E6A63] dark:text-[#9EA39C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] transition-colors"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{isDark ? 'Light' : 'Dark'}</span>
          </button>
          <button
            type="button"
            onClick={logout}
            aria-label="Sign out"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-[#6E6A63] dark:text-[#9EA39C] hover:text-[#9F1239] dark:hover:text-[#FCA5A5] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block h-screen sticky top-0 z-20">{sidebarContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="absolute inset-0 bg-black/40" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
