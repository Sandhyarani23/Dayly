import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import { apiFetch } from './api';
import { clampStr, safeId } from './validation';
import type {
  AccountControlDoc,
  AdminAccessCheck,
  AdminAiMetrics,
  AdminAuditLogDoc,
  AdminMediaMetrics,
  AdminOverviewMetrics,
  AdminReportDoc,
  AdminSystemHealth,
  CommunityGroup,
  PublicComment,
  PublicJournalPost,
  PublicProfile,
  StoryItem,
} from '../types';

function toMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof val === 'string') return Date.parse(val) || 0;
  if (typeof val === 'object') {
    if ('toMillis' in val && typeof (val as { toMillis?: unknown }).toMillis === 'function') {
      return (val as { toMillis: () => number }).toMillis();
    }
    if ('seconds' in val && typeof (val as { seconds?: unknown }).seconds === 'number') {
      return (val as { seconds: number }).seconds * 1000;
    }
  }
  return 0;
}

export function formatAdminDate(val: unknown): string {
  const ms = toMs(val);
  if (!ms) return '—';
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatBytes(bytes: number | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatUptime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0s';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

// ---------- Server-side verified RBAC & telemetry APIs ----------
export async function checkAdminAccess(): Promise<AdminAccessCheck> {
  return apiFetch<AdminAccessCheck>('/api/admin/me');
}

export async function fetchAdminOverview(): Promise<AdminOverviewMetrics> {
  return apiFetch<AdminOverviewMetrics>('/api/admin/overview');
}

export async function fetchAdminAiMetrics(): Promise<AdminAiMetrics> {
  return apiFetch<AdminAiMetrics>('/api/admin/ai-metrics');
}

export async function fetchAdminMediaMetrics(): Promise<AdminMediaMetrics> {
  return apiFetch<AdminMediaMetrics>('/api/admin/media-metrics');
}

export async function fetchAdminSystemHealth(): Promise<AdminSystemHealth> {
  return apiFetch<AdminSystemHealth>('/api/admin/system-health');
}

// ---------- Firestore Admin Role Check & Connectivity Probe ----------
export async function checkFirestoreAdminRole(uid: string): Promise<{
  connected: boolean;
  hasRoleDoc: boolean;
  latencyMs: number;
  error?: string;
}> {
  const start = Date.now();
  try {
    const snap = await getDoc(doc(db, 'adminRoles', uid));
    return {
      connected: true,
      hasRoleDoc: snap.exists(),
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      connected: false,
      hasRoleDoc: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'Unable to reach Firestore.',
    };
  }
}

// ---------- Immutable Audit Logging ----------
export async function logAdminAction(params: {
  adminUid: string;
  adminEmail?: string;
  action: string;
  targetType: string;
  targetId: string;
  details?: string;
}): Promise<void> {
  const id = safeId('alog');
  await setDoc(doc(db, 'adminAuditLogs', id), {
    adminUid: params.adminUid,
    adminEmail: clampStr(params.adminEmail || '', 200),
    action: clampStr(params.action, 80),
    targetType: clampStr(params.targetType, 60),
    targetId: clampStr(params.targetId, 160),
    details: clampStr(params.details || '', 800),
    createdAt: serverTimestamp(),
  });
}

export async function listAdminAuditLogs(maxItems = 100): Promise<AdminAuditLogDoc[]> {
  const snap = await getDocs(query(collection(db, 'adminAuditLogs'), limit(maxItems)));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<AdminAuditLogDoc, 'id'>) }))
    .sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
}

// ---------- Public Directory & Account Controls (NEVER reads private user data or Vault) ----------
export async function listAdminPublicProfiles(maxItems = 120): Promise<PublicProfile[]> {
  const snap = await getDocs(query(collection(db, 'publicProfiles'), limit(maxItems)));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<PublicProfile, 'id'>) }))
    .sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
}

export async function listAccountControls(maxItems = 200): Promise<AccountControlDoc[]> {
  const snap = await getDocs(query(collection(db, 'accountControls'), limit(maxItems)));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AccountControlDoc, 'id'>) }));
}

export async function setAccountStatus(params: {
  targetUid: string;
  status: 'active' | 'suspended';
  reason: string;
  adminUid: string;
  adminEmail?: string;
}): Promise<void> {
  const ref = doc(db, 'accountControls', params.targetUid);
  const existing = await getDoc(ref);
  const payload = {
    uid: params.targetUid,
    status: params.status,
    reason: clampStr(params.reason, 500),
    updatedBy: params.adminUid,
    updatedByEmail: clampStr(params.adminEmail || '', 200),
    updatedAt: serverTimestamp(),
  };
  if (existing.exists()) {
    await updateDoc(ref, {
      status: payload.status,
      reason: payload.reason,
      updatedBy: payload.updatedBy,
      updatedByEmail: payload.updatedByEmail,
      updatedAt: payload.updatedAt,
    });
  } else {
    await setDoc(ref, payload);
  }
  await logAdminAction({
    adminUid: params.adminUid,
    adminEmail: params.adminEmail,
    action: params.status === 'suspended' ? 'user.suspend' : 'user.reactivate',
    targetType: 'user',
    targetId: params.targetUid,
    details: params.reason || `Set status to ${params.status}.`,
  });
}

// ---------- Public Community Moderation (strictly public/community collections only) ----------
export async function listAdminPublicJournals(maxItems = 100): Promise<PublicJournalPost[]> {
  const snap = await getDocs(query(collection(db, 'publicJournals'), limit(maxItems)));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<PublicJournalPost, 'id'>) }))
    .sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
}

export async function adminDeletePublicJournal(params: {
  postId: string;
  title: string;
  reason: string;
  adminUid: string;
  adminEmail?: string;
}): Promise<void> {
  await deleteDoc(doc(db, 'publicJournals', params.postId));
  await logAdminAction({
    adminUid: params.adminUid,
    adminEmail: params.adminEmail,
    action: 'public_journal.remove',
    targetType: 'journal',
    targetId: params.postId,
    details: `Removed "${clampStr(params.title, 80)}". Reason: ${params.reason || 'Policy violation'}`,
  });
}

export async function listAdminJournalComments(postId: string): Promise<PublicComment[]> {
  const snap = await getDocs(query(collection(db, 'publicJournals', postId, 'comments'), limit(60)));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<PublicComment, 'id'>) }))
    .sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
}

export async function adminDeleteJournalComment(params: {
  postId: string;
  commentId: string;
  reason: string;
  adminUid: string;
  adminEmail?: string;
}): Promise<void> {
  await deleteDoc(doc(db, 'publicJournals', params.postId, 'comments', params.commentId));
  await logAdminAction({
    adminUid: params.adminUid,
    adminEmail: params.adminEmail,
    action: 'comment.remove',
    targetType: 'comment',
    targetId: `${params.postId}/${params.commentId}`,
    details: params.reason || 'Removed public comment.',
  });
}

export async function listAdminPublicStories(maxItems = 80): Promise<StoryItem[]> {
  // Strictly queries public stories only — admins never list private/friends stories.
  const snap = await getDocs(
    query(collection(db, 'stories'), where('audience', '==', 'public'), limit(maxItems))
  );
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<StoryItem, 'id'>) }))
    .sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
}

export async function adminDeletePublicStory(params: {
  storyId: string;
  authorName: string;
  reason: string;
  adminUid: string;
  adminEmail?: string;
}): Promise<void> {
  await deleteDoc(doc(db, 'stories', params.storyId));
  await logAdminAction({
    adminUid: params.adminUid,
    adminEmail: params.adminEmail,
    action: 'story.remove',
    targetType: 'story',
    targetId: params.storyId,
    details: `Removed public story by ${clampStr(params.authorName, 60)}. Reason: ${params.reason || 'Policy violation'}`,
  });
}

export async function listAdminGroups(maxItems = 80): Promise<CommunityGroup[]> {
  const snap = await getDocs(query(collection(db, 'communityGroups'), limit(maxItems)));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityGroup, 'id'>) }))
    .sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
}

export async function adminDeleteGroup(params: {
  groupId: string;
  name: string;
  reason: string;
  adminUid: string;
  adminEmail?: string;
}): Promise<void> {
  await deleteDoc(doc(db, 'communityGroups', params.groupId));
  await logAdminAction({
    adminUid: params.adminUid,
    adminEmail: params.adminEmail,
    action: 'group.remove',
    targetType: 'group',
    targetId: params.groupId,
    details: `Removed group "${clampStr(params.name, 80)}". Reason: ${params.reason || 'Policy violation'}`,
  });
}

// ---------- Reports Management ----------
export async function listAdminReports(maxItems = 120): Promise<AdminReportDoc[]> {
  const snap = await getDocs(query(collection(db, 'reports'), limit(maxItems)));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<AdminReportDoc, 'id'>) }))
    .sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
}

export async function updateAdminReportStatus(params: {
  reportId: string;
  status: AdminReportDoc['status'];
  adminNote: string;
  resolutionAction: string;
  adminUid: string;
  adminEmail?: string;
}): Promise<void> {
  await updateDoc(doc(db, 'reports', params.reportId), {
    status: params.status,
    adminNote: clampStr(params.adminNote, 800),
    resolutionAction: clampStr(params.resolutionAction, 120),
    reviewedBy: params.adminUid,
    reviewedAt: serverTimestamp(),
  });
  await logAdminAction({
    adminUid: params.adminUid,
    adminEmail: params.adminEmail,
    action: `report.${params.status}`,
    targetType: 'report',
    targetId: params.reportId,
    details: `${params.resolutionAction || 'Updated status'}${params.adminNote ? ` — ${params.adminNote}` : ''}`,
  });
}
