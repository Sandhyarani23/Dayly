import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, Menu } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './contexts/ToastContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { DataProvider, useData } from './contexts/DataContext';
import { VaultProvider } from './contexts/VaultContext';
import { AuthScreen } from './components/AuthScreen';
import { VerifyEmailGate } from './components/VerifyEmailGate';
import { Sidebar } from './components/Sidebar';
import { SeasonalBackdrop } from './components/SeasonalBackdrop';
import { DashboardPage } from './pages/DashboardPage';
import { CompanionPage } from './pages/CompanionPage';
import { JournalPage } from './pages/JournalPage';
import { VideoDiaryPage } from './pages/VideoDiaryPage';
import { GalleryPage } from './pages/GalleryPage';
import { MoodsPage } from './pages/MoodsPage';
import { MemoriesPage } from './pages/MemoriesPage';
import { InsightsPage } from './pages/InsightsPage';
import { RemindersPage } from './pages/RemindersPage';
import { SearchPage } from './pages/SearchPage';
import { SettingsPage } from './pages/SettingsPage';
import { CommunityPage } from './pages/CommunityPage';
import { PrivateVaultPage } from './pages/PrivateVaultPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { SolisAiBuddy } from './components/buddy/SolisAiBuddy';
import type { NavSection } from './types';

function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

function AppShell() {
  const { user, authReady, emailVerified, appName } = useAuth();
  const { error: dataError, refreshAll } = useData();

  const [section, setSection] = useState<NavSection>('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [onAdminRoute, setOnAdminRoute] = useState<boolean>(() =>
    typeof window !== 'undefined' ? isAdminPath(window.location.pathname) : false
  );

  useEffect(() => {
    const handlePop = () => setOnAdminRoute(isAdminPath(window.location.pathname));
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  const navigateToPath = (path: string) => {
    if (typeof window !== 'undefined' && window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setOnAdminRoute(isAdminPath(path));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Cross-page navigation payloads
  const [journalDate, setJournalDate] = useState<string | undefined>();
  const [journalId, setJournalId] = useState<string | undefined>();
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [companionPrompt, setCompanionPrompt] = useState<string | undefined>();
  const [memoriesMonth, setMemoriesMonth] = useState<string | undefined>();
  const [openVoiceRequest, setOpenVoiceRequest] = useState(false);
  const [openVideoRequest, setOpenVideoRequest] = useState(false);

  const navigate = (
    target: NavSection,
    payload?: {
      openJournalDate?: string;
      openJournalId?: string;
      openConversationId?: string;
      prompt?: string;
      monthKey?: string;
      openVoice?: boolean;
      openVideo?: boolean;
    }
  ) => {
    if (payload?.openJournalDate) setJournalDate(payload.openJournalDate);
    if (payload?.openJournalId) setJournalId(payload.openJournalId);
    if (payload?.openConversationId !== undefined) setActiveConvId(payload.openConversationId);
    if (payload?.prompt) setCompanionPrompt(payload.prompt);
    if (payload?.monthKey) setMemoriesMonth(payload.monthKey);
    if (payload?.openVoice) {
      setActiveConvId(null);
      setOpenVoiceRequest(true);
    }
    if (payload?.openVideo) {
      setActiveConvId(null);
      setOpenVideoRequest(true);
    }
    setSection(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF9F6] dark:bg-[#0F1110] text-[#6E6A63] dark:text-[#9EA39C]">
        <Loader2 className="w-5 h-5 animate-spin mr-2.5" />
        <span className="text-sm">Opening your space...</span>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  if (!emailVerified) {
    return <VerifyEmailGate />;
  }

  if (onAdminRoute) {
    return <AdminDashboardPage onExit={() => navigateToPath('/')} />;
  }

  return (
    <div className="solis-app-shell relative min-h-screen flex bg-[#FAF9F6] dark:bg-[#0F1110] text-[#1C1917] dark:text-[#F3F2EE]">
      <SeasonalBackdrop />
      <Sidebar
        active={section}
        activeConversationId={activeConvId || undefined}
        onNavigate={(next) => navigate(next)}
        onOpenConversation={(cid) => {
          setActiveConvId(cid);
          setSection('companion');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onNewChat={() => {
          setActiveConvId(null);
          setSection('companion');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenJournal={(id) => navigate('journal', { openJournalId: id })}
        onOpenAdmin={() => navigateToPath('/admin')}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="relative z-10 flex-1 flex flex-col min-w-0">
        {/* Compact mobile top header */}
        <header className="lg:hidden sticky top-0 z-30 h-14 flex items-center justify-between px-4 border-b border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6]/95 dark:bg-[#0F1110]/95 backdrop-blur-sm">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            className="p-2 -ml-2 rounded-lg text-[#1C1917] dark:text-[#F3F2EE] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-serif-display text-lg font-medium">{appName}</span>
          <div className="w-9" />
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          {dataError && (
            <div className="mb-6 p-4 rounded-xl border border-[#FECACA] dark:border-[#5B2127] bg-[#FFF5F5] dark:bg-[#2A1517] text-sm text-[#991B1B] dark:text-[#FCA5A5] flex items-center justify-between gap-4">
              <span>{dataError}</span>
              <button
                type="button"
                onClick={() => refreshAll()}
                className="text-xs font-medium underline shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={section}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
            >
              {section === 'dashboard' && <DashboardPage onNavigate={navigate} />}
              {section === 'companion' && (
                <CompanionPage
                  initialPrompt={companionPrompt}
                  onConsumePrompt={() => setCompanionPrompt(undefined)}
                  onOpenJournal={(id) => navigate('journal', { openJournalId: id })}
                  onOpenMemories={() => navigate('memories')}
                  externalConvId={activeConvId}
                  onSelectConvId={setActiveConvId}
                  openVoiceOnMount={openVoiceRequest}
                  onConsumeOpenVoice={() => setOpenVoiceRequest(false)}
                  openVideoOnMount={openVideoRequest}
                  onConsumeOpenVideo={() => setOpenVideoRequest(false)}
                />
              )}
              {section === 'journal' && (
                <JournalPage
                  initialDate={journalDate}
                  initialJournalId={journalId}
                  onConsumeInitial={() => {
                    setJournalDate(undefined);
                    setJournalId(undefined);
                  }}
                  onOpenConversation={(cid) => navigate('companion', { openConversationId: cid })}
                />
              )}
              {section === 'video-diary' && (
                <VideoDiaryPage
                  onOpenJournal={(id) => navigate('journal', { openJournalId: id })}
                  onOpenMemories={(monthKey) => navigate('memories', { monthKey })}
                />
              )}
              {section === 'gallery' && (
                <GalleryPage onOpenMemories={(monthKey) => navigate('memories', { monthKey })} />
              )}
              {section === 'moods' && <MoodsPage />}
              {section === 'memories' && (
                <MemoriesPage
                  initialMonth={memoriesMonth}
                  onConsumeInitialMonth={() => setMemoriesMonth(undefined)}
                  onOpenJournal={(id) => navigate('journal', { openJournalId: id })}
                  onOpenConversation={(cid) => navigate('companion', { openConversationId: cid })}
                  onOpenVideoDiary={() => navigate('video-diary')}
                />
              )}
              {section === 'insights' && <InsightsPage />}
              {section === 'reminders' && <RemindersPage />}
              {section === 'search' && <SearchPage onNavigate={navigate} />}
              {section === 'community' && <CommunityPage />}
              {section === 'vault' && <PrivateVaultPage />}
              {section === 'settings' && <SettingsPage />}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <SolisAiBuddy activeSection={section} onNavigate={navigate} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <DataProvider>
            <VaultProvider>
              <AppShell />
            </VaultProvider>
          </DataProvider>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
