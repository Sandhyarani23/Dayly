import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from './AuthContext';
import {
  changeVaultPassword,
  createVaultConfig,
  enrollVaultPasskey,
  getVaultConfig,
  listVaultItemsMeta,
  regenerateVaultRecoveryKey,
  removeVaultPasskey,
  removeVaultPin,
  setVaultPin,
  unlockVaultWithPassword,
  unlockVaultWithPin,
  unlockVaultWithRecoveryKey,
  unlockVaultWithRegisteredPasskey,
  updateVaultSettings,
  decryptVaultItem,
} from '../lib/vault';
import type { VaultConfigDoc, VaultItemDecrypted, VaultItemDoc } from '../types';

interface VaultContextValue {
  config: VaultConfigDoc | null;
  configLoading: boolean;
  configError: string | null;
  hasVault: boolean;
  isUnlocked: boolean;
  dek: CryptoKey | null;
  items: VaultItemDecrypted[];
  itemsLoading: boolean;
  secondsUntilLock: number | null;
  cooldownSeconds: number;
  failedAttempts: number;
  refreshConfig: () => Promise<void>;
  refreshItems: (activeDek?: CryptoKey) => Promise<void>;
  createVault: (params: { password: string; pin?: string; autoLockMinutes?: number }) => Promise<string>;
  unlockWithPassword: (password: string) => Promise<void>;
  unlockWithPin: (pin: string) => Promise<void>;
  unlockWithRecoveryKey: (recoveryKey: string) => Promise<void>;
  unlockWithPasskey: () => Promise<void>;
  lockVault: () => void;
  updateSettings: (
    updates: Partial<Pick<VaultConfigDoc, 'autoLockMinutes' | 'lockOnTabHidden' | 'hideSensitivePreviews'>>
  ) => Promise<void>;
  changePassword: (newPassword: string) => Promise<void>;
  configurePin: (pin: string) => Promise<void>;
  disablePin: () => Promise<void>;
  rotateRecoveryKey: () => Promise<string>;
  registerPasskey: () => Promise<boolean>;
  disablePasskey: () => Promise<void>;
  registerBlobUrl: (url: string) => void;
  revokeAllBlobUrls: () => void;
}

const VaultContext = createContext<VaultContextValue | null>(null);

export function VaultProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const uid = user?.uid;

  const [config, setConfig] = useState<VaultConfigDoc | null>(null);
  const [configLoading, setConfigLoading] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  // DEK stays ONLY in React memory — never persisted to localStorage, sessionStorage, or Firestore.
  const [dek, setDek] = useState<CryptoKey | null>(null);
  const [items, setItems] = useState<VaultItemDecrypted[]>([]);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownUntilMs, setCooldownUntilMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const lastActivityRef = useRef<number>(Date.now());
  const blobUrlsRef = useRef<Set<string>>(new Set());

  const revokeAllBlobUrls = useCallback(() => {
    for (const url of blobUrlsRef.current) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }
    blobUrlsRef.current.clear();
  }, []);

  const registerBlobUrl = useCallback((url: string) => {
    blobUrlsRef.current.add(url);
  }, []);

  const lockVault = useCallback(() => {
    revokeAllBlobUrls();
    setDek(null);
    setItems([]);
    setItemsLoading(false);
  }, [revokeAllBlobUrls]);

  const refreshConfig = useCallback(async () => {
    if (!uid) {
      setConfig(null);
      setConfigError(null);
      return;
    }
    setConfigLoading(true);
    setConfigError(null);
    try {
      const doc = await getVaultConfig(uid);
      setConfig(doc);
    } catch (err) {
      setConfigError(err instanceof Error ? err.message : 'Could not load vault status.');
    } finally {
      setConfigLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    lockVault();
    refreshConfig();
  }, [uid, lockVault, refreshConfig]);

  const refreshItems = useCallback(
    async (activeDek?: CryptoKey) => {
      const key = activeDek || dek;
      if (!uid || !key) {
        setItems([]);
        return;
      }
      setItemsLoading(true);
      try {
        const metas: VaultItemDoc[] = await listVaultItemsMeta(uid);
        const decrypted: VaultItemDecrypted[] = [];
        for (const meta of metas) {
          try {
            decrypted.push(await decryptVaultItem(key, meta));
          } catch {
            // Skip unreadable corrupt record without crashing vault view
          }
        }
        setItems(decrypted);
      } finally {
        setItemsLoading(false);
      }
    },
    [uid, dek]
  );

  // Track user interaction & auto-lock countdown
  useEffect(() => {
    if (!dek) return;
    lastActivityRef.current = Date.now();
    const bump = () => {
      lastActivityRef.current = Date.now();
    };
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, bump, { passive: true }));

    const handleVisibility = () => {
      if (document.hidden && config?.lockOnTabHidden) {
        lockVault();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const tick = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      const mins = config?.autoLockMinutes ?? 15;
      if (mins > 0 && current - lastActivityRef.current >= mins * 60_000) {
        lockVault();
      }
    }, 1000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, bump));
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(tick);
    };
  }, [dek, config?.autoLockMinutes, config?.lockOnTabHidden, lockVault]);

  // Cooldown ticker after repeated failed unlock attempts
  useEffect(() => {
    if (cooldownUntilMs <= Date.now()) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [cooldownUntilMs]);

  useEffect(() => {
    return () => {
      revokeAllBlobUrls();
    };
  }, [revokeAllBlobUrls]);

  const checkCooldown = useCallback(() => {
    const remaining = Math.ceil((cooldownUntilMs - Date.now()) / 1000);
    if (remaining > 0) {
      throw new Error(`Too many failed attempts. Please wait ${remaining}s and try again.`);
    }
  }, [cooldownUntilMs]);

  const recordFailure = useCallback(() => {
    setFailedAttempts((prev) => {
      const next = prev + 1;
      if (next >= 3) {
        const waitSec = Math.min(60, 5 * Math.pow(2, next - 3));
        setCooldownUntilMs(Date.now() + waitSec * 1000);
      }
      return next;
    });
  }, []);

  const onUnlockSuccess = useCallback(
    async (unlockedDek: CryptoKey) => {
      setFailedAttempts(0);
      setCooldownUntilMs(0);
      lastActivityRef.current = Date.now();
      setDek(unlockedDek);
      await refreshItems(unlockedDek);
    },
    [refreshItems]
  );

  const createVault = useCallback(
    async (params: { password: string; pin?: string; autoLockMinutes?: number }) => {
      if (!uid) throw new Error('Please sign in first.');
      const result = await createVaultConfig({
        uid,
        password: params.password,
        pin: params.pin,
        autoLockMinutes: params.autoLockMinutes ?? 15,
      });
      setConfig(result.config);
      await onUnlockSuccess(result.dek);
      return result.recoveryKey;
    },
    [uid, onUnlockSuccess]
  );

  const unlockWithPassword = useCallback(
    async (password: string) => {
      checkCooldown();
      if (!config) throw new Error('No vault found.');
      try {
        const unlockedDek = await unlockVaultWithPassword(config, password);
        await onUnlockSuccess(unlockedDek);
      } catch (err) {
        recordFailure();
        throw err;
      }
    },
    [checkCooldown, config, onUnlockSuccess, recordFailure]
  );

  const unlockWithPin = useCallback(
    async (pin: string) => {
      checkCooldown();
      if (!config) throw new Error('No vault found.');
      try {
        const unlockedDek = await unlockVaultWithPin(config, pin);
        await onUnlockSuccess(unlockedDek);
      } catch (err) {
        recordFailure();
        throw err;
      }
    },
    [checkCooldown, config, onUnlockSuccess, recordFailure]
  );

  const unlockWithRecoveryKey = useCallback(
    async (recoveryKey: string) => {
      checkCooldown();
      if (!config) throw new Error('No vault found.');
      try {
        const unlockedDek = await unlockVaultWithRecoveryKey(config, recoveryKey);
        await onUnlockSuccess(unlockedDek);
      } catch (err) {
        recordFailure();
        throw err;
      }
    },
    [checkCooldown, config, onUnlockSuccess, recordFailure]
  );

  const unlockWithPasskey = useCallback(async () => {
    if (!config) throw new Error('No vault found.');
    const unlockedDek = await unlockVaultWithRegisteredPasskey(config);
    await onUnlockSuccess(unlockedDek);
  }, [config, onUnlockSuccess]);

  const updateSettings = useCallback(
    async (
      updates: Partial<Pick<VaultConfigDoc, 'autoLockMinutes' | 'lockOnTabHidden' | 'hideSensitivePreviews'>>
    ) => {
      if (!uid) throw new Error('Please sign in.');
      const updated = await updateVaultSettings(uid, updates);
      setConfig(updated);
    },
    [uid]
  );

  const changePassword = useCallback(
    async (newPassword: string) => {
      if (!uid || !dek) throw new Error('Unlock your vault first.');
      const updated = await changeVaultPassword({ uid, dek, newPassword });
      setConfig(updated);
    },
    [uid, dek]
  );

  const configurePin = useCallback(
    async (pin: string) => {
      if (!uid || !dek) throw new Error('Unlock your vault first.');
      const updated = await setVaultPin({ uid, dek, pin });
      setConfig(updated);
    },
    [uid, dek]
  );

  const disablePin = useCallback(async () => {
    if (!uid) throw new Error('Please sign in.');
    const updated = await removeVaultPin(uid);
    setConfig(updated);
  }, [uid]);

  const rotateRecoveryKey = useCallback(async () => {
    if (!uid || !dek) throw new Error('Unlock your vault first.');
    const res = await regenerateVaultRecoveryKey({ uid, dek });
    setConfig(res.config);
    return res.recoveryKey;
  }, [uid, dek]);

  const registerPasskey = useCallback(async () => {
    if (!uid || !dek) throw new Error('Unlock your vault first.');
    const res = await enrollVaultPasskey({
      uid,
      email: user?.email || uid,
      dek,
    });
    setConfig(res.config);
    return res.prfSupported;
  }, [uid, dek, user?.email]);

  const disablePasskey = useCallback(async () => {
    if (!uid) throw new Error('Please sign in.');
    const updated = await removeVaultPasskey(uid);
    setConfig(updated);
  }, [uid]);

  const secondsUntilLock = useMemo(() => {
    if (!dek) return null;
    const mins = config?.autoLockMinutes ?? 15;
    if (mins <= 0) return null;
    const remaining = Math.max(0, Math.ceil((lastActivityRef.current + mins * 60_000 - nowMs) / 1000));
    return remaining;
  }, [dek, config?.autoLockMinutes, nowMs]);

  const cooldownSeconds = useMemo(
    () => Math.max(0, Math.ceil((cooldownUntilMs - nowMs) / 1000)),
    [cooldownUntilMs, nowMs]
  );

  const value = useMemo<VaultContextValue>(
    () => ({
      config,
      configLoading,
      configError,
      hasVault: Boolean(config),
      isUnlocked: Boolean(dek),
      dek,
      items,
      itemsLoading,
      secondsUntilLock,
      cooldownSeconds,
      failedAttempts,
      refreshConfig,
      refreshItems,
      createVault,
      unlockWithPassword,
      unlockWithPin,
      unlockWithRecoveryKey,
      unlockWithPasskey,
      lockVault,
      updateSettings,
      changePassword,
      configurePin,
      disablePin,
      rotateRecoveryKey,
      registerPasskey,
      disablePasskey,
      registerBlobUrl,
      revokeAllBlobUrls,
    }),
    [
      config,
      configLoading,
      configError,
      dek,
      items,
      itemsLoading,
      secondsUntilLock,
      cooldownSeconds,
      failedAttempts,
      refreshConfig,
      refreshItems,
      createVault,
      unlockWithPassword,
      unlockWithPin,
      unlockWithRecoveryKey,
      unlockWithPasskey,
      lockVault,
      updateSettings,
      changePassword,
      configurePin,
      disablePin,
      rotateRecoveryKey,
      registerPasskey,
      disablePasskey,
      registerBlobUrl,
      revokeAllBlobUrls,
    ]
  );

  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>;
}

export function useVault(): VaultContextValue {
  const ctx = useContext(VaultContext);
  if (!ctx) {
    throw new Error('useVault must be used within VaultProvider.');
  }
  return ctx;
}
