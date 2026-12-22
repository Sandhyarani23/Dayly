import {
  Home,
  MessageCircle,
  BookOpen,
  Video,
  Images,
  Heart,
  Clock,
  BarChart3,
  Bell,
  Search,
  Settings,
  Sun,
  Moon,
  LogOut,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { NavSection } from '../types';
import { SafeImage } from './SafeImage';

export const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof Home; group: 'primary' | 'reflect' | 'utility' }> = [
  { id: 'dashboard', label: 'Home', icon: Home, group: 'primary' },
  { id: 'companion', label: 'Companion', icon: MessageCircle, group: 'primary' },
  { id: 'journal', label: 'Journal', icon: BookOpen, group: 'primary' },
  { id: 'video-diary', label: 'Video diary', icon: Video, group: 'primary' },
  { id: 'gallery', label: 'Gallery', icon: Images, group: 'primary' },
  { id: 'moods', label: 'Moods', icon: Heart, group: 'reflect' },
  { id: 'memories', label: 'Memories', icon: Clock, group: 'reflect' },
  { id: 'insights', label: 'Insights', icon: BarChart3, group: 'reflect' },
  { id: 'reminders', label: 'Reminders', icon: Bell, group: 'reflect' },
  { id: 'search', label: 'Search', icon: Search, group: 'utility' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'utility' },
];

interface SidebarProps {
  active: NavSection;
  onNavigate: (section: NavSection) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ active, onNavigate, mobileOpen, onCloseMobile }: SidebarProps) {
  const { appName, profile, settings, saveSettings, logout } = useAuth();

  const isDark =
    settings.theme === 'dark' ||
    (settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const toggleTheme = () => {
    saveSettings({ theme: isDark ? 'light' : 'dark' }).catch(() => {});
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
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors whitespace-nowrap ${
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
    <div className="h-full flex flex-col bg-[#F5F3EE] dark:bg-[#121513] border-r border-[#E6E2DA] dark:border-[#2A302C] w-60 shrink-0">
      <div className="flex items-center justify-between px-5 h-16 shrink-0">
        <button
          type="button"
          onClick={() => {
            onNavigate('dashboard');
            onCloseMobile();
          }}
          className="font-serif-display text-xl font-medium tracking-tight text-[#1C1917] dark:text-[#F3F2EE] whitespace-nowrap shrink-0"
        >
          {appName}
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

      <nav className="flex-1 overflow-y-auto px-3 pb-4">
        {renderNavGroup('primary')}
        {renderNavGroup('reflect', 'Reflect')}
        {renderNavGroup('utility', 'Workspace')}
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
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-[#6E6A63] dark:text-[#9EA39C] hover:bg-[#EAE7E0] dark:hover:bg-[#1F2421] transition-colors"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{isDark ? 'Light' : 'Dark'}</span>
          </button>
          <button
            type="button"
            onClick={logout}
            aria-label="Sign out"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-[#6E6A63] dark:text-[#9EA39C] hover:text-[#9F1239] dark:hover:text-[#FCA5A5] hover:bg-[#EAE7E0] dark:hover:bg-[#1F2421] transition-colors"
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
      <aside className="hidden lg:block h-screen sticky top-0">{sidebarContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="absolute inset-0 bg-black/40" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
