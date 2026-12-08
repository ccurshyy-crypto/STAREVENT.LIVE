import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  createInitialCricketSuiteState,
  reconcileMatchCompletion,
} from '../data/cricketSampleData';
import {
  auth,
  signInWithGooglePopup,
  signOutFirebaseAuth,
  subscribeFirebaseAuth,
} from '../firebase';
import {
  applyLiveDocToSuiteState,
  clearLiveFirestoreCache,
  commitLiveScoreboardTransaction,
  fetchLiveScoreboardDocOnce,
  generateActionId,
  subscribeLiveScoreboardDoc,
  type FirestoreConnectionStatus,
  type FirestoreLiveMatchDoc,
  type FirestoreLiveScoreboardDoc,
} from '../lib/firestoreLiveSync';
import {
  clearWorkspaceSyncCache,
  loadWorkspaceFromFirestore,
  saveWorkspaceToFirestore,
  subscribeWorkspaceRevision,
} from '../lib/firestoreWorkspaceSync';
import {
  applyCompactLiveSnapshotToSuiteState,
  fetchLatestRealtimeSnapshot,
  pushRealtimeScoreboardUpdate,
  sanitizeLiveRoomId,
  subscribeRealtimeScoreboardStream,
} from '../lib/realtimeLiveSync';
import {
  fetchServerWorkspace,
  pushServerWorkspace,
  subscribeServerWorkspaceStream,
} from '../lib/realtimeWorkspaceSync';
import {
  getSupabaseClient,
  SUPABASE_SCOREBOARD_TABLE,
} from '../lib/supabaseClient';
import {
  broadcastSupabaseScoreboardInstant,
  buildSupabaseScoreboardSnapshot,
  fetchLatestSupabaseScoreboard,
  subscribeSupabaseScoreboard,
  upsertSupabaseScoreboardSnapshot,
  warmSupabaseRoomChannel,
} from '../lib/supabaseLiveSync';
import {
  loadWorkspaceFromIndexedDB,
  saveWorkspaceToIndexedDB,
} from '../lib/workspaceIndexedDb';
import {
  toSafeErrorMessage,
  toSafeIsoDateString,
  toSafeNumber,
  toSafeText,
  toSafeTimestampMs,
  toSafeYmdString,
  unwrapFirestoreValues,
} from '../lib/safeRender';
import { CricketSuiteState, OverlayThemeId } from '../types/cricketSuite';

const CACHE_STORAGE_PREFIX = 'starevent_cricket_suite_v2:';
const PENDING_STORAGE_PREFIX = 'starevent_cricket_pending_v2:';
const CHANNEL_PREFIX = 'starevent_cricket_overlay_v2:';

// Unique per-tab device identifier so Realtime echoes from this tab are ignored
// while updates from any other device (Desktop <-> Mobile) are applied immediately
// regardless of device clock skew.
const CLIENT_DEVICE_ID = (() => {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fallback below
  }
  return `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
})();

export type WorkspaceLoadStatus = 'loading' | 'ready' | 'offline-cache' | 'error';

export function sanitizeUid(raw: string | null | undefined): string {
  return String(raw || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, 48);
}

function escapeLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function getCacheStorageKey(uid: string): string {
  return `${CACHE_STORAGE_PREFIX}${sanitizeUid(uid)}`;
}

function getPendingStorageKey(uid: string): string {
  return `${PENDING_STORAGE_PREFIX}${sanitizeUid(uid)}`;
}

/**
 * Isolated per-user Supabase `live_scoreboards` room key:
 * `match_id` equals the user's `access_id` directly (e.g. `STAREVENTLIVE35484`).
 */
export function getSupabaseMatchId(uid: string): string {
  return sanitizeUid(uid);
}

function getLegacySupabaseMatchId(uid: string): string {
  return `cricket_suite_v2_${sanitizeUid(uid)}`;
}

function hasMeaningfulUserData(state: CricketSuiteState | null | undefined): boolean {
  if (!state) return false;
  return (
    state.tournaments.length > 0 ||
    state.teams.length > 0 ||
    state.matches.length > 0 ||
    state.groups.length > 0 ||
    state.pointTableOverrides.length > 0 ||
    Boolean(state.user?.channelLogoUrl?.trim()) ||
    state.user?.userTheme === 'worldcup' ||
    state.user?.userTheme === 'lightning-pro' ||
    state.user?.userTheme === 'star-navy-orange' ||
    state.user?.userTheme === 'carbon-red-pro' ||
    Boolean(state.user?.worldcupUnlockExpiresAt) ||
    Boolean(state.user?.customThemeColors?.enabled)
  );
}

function getRevision(state: CricketSuiteState | null | undefined): number {
  if (!state) return 0;
  return typeof state.revision === 'number' && Number.isFinite(state.revision)
    ? state.revision
    : 0;
}

function getUpdatedAt(state: CricketSuiteState | null | undefined): number {
  if (!state) return 0;
  return typeof state.updatedAt === 'number' && Number.isFinite(state.updatedAt)
    ? state.updatedAt
    : 0;
}

function normalizeLoadedState(
  rawInput: Partial<CricketSuiteState> | null | undefined,
  uid: string,
  userLabel?: string,
  serverUpdatedAtIso?: string | null
): CricketSuiteState | null {
  if (
    !uid ||
    !rawInput ||
    typeof rawInput !== 'object' ||
    !Array.isArray(rawInput.matches) ||
    !Array.isArray(rawInput.teams)
  ) {
    return null;
  }

  // Recursively unwrap any Firestore Timestamps (`{ seconds, nanoseconds }`) or Date instances
  const raw = unwrapFirestoreValues(rawInput);

  const base = createInitialCricketSuiteState(uid, userLabel);
  const parsedServerTs = serverUpdatedAtIso ? Date.parse(serverUpdatedAtIso) : NaN;
  const rawUpdatedAt = toSafeTimestampMs(raw.updatedAt, 0);
  const resolvedUpdatedAt =
    rawUpdatedAt > 0
      ? rawUpdatedAt
      : Number.isFinite(parsedServerTs)
        ? parsedServerTs
        : 0;

  const rawRevision =
    typeof raw.revision === 'number' && Number.isFinite(raw.revision) && raw.revision >= 0
      ? raw.revision
      : resolvedUpdatedAt > 0
        ? 1
        : 0;

  const normalizedTournaments = Array.isArray(raw.tournaments)
    ? raw.tournaments
        .filter((t): t is CricketSuiteState['tournaments'][number] => Boolean(t && typeof t === 'object'))
        .map((t) => {
          const rawDates = Array.isArray(t.tournamentDates)
            ? t.tournamentDates
                .map((d) => toSafeYmdString(d, ''))
                .filter(Boolean)
            : undefined;
          const safeStart = toSafeYmdString(t.startDate, rawDates?.[0] || '');
          const safeEnd = toSafeYmdString(
            t.endDate,
            rawDates?.[rawDates.length - 1] || safeStart
          );
          const safeValidDays =
            t.validDays !== undefined && t.validDays !== null
              ? Math.max(1, Math.trunc(toSafeNumber(t.validDays, 1)))
              : undefined;
          const safeAmountPaid =
            t.amountPaid !== undefined && t.amountPaid !== null
              ? Math.max(0, toSafeNumber(t.amountPaid, 0))
              : undefined;
          const safePaymentId = toSafeText(t.paymentId, '').trim() || undefined;
          const safeOrderId = toSafeText(t.orderId, '').trim() || undefined;
          const safeUtr = toSafeText(t.utr, '').trim() || undefined;
          const safePin = toSafeText(t.pin, '').trim() || undefined;
          const safeCreatedAt = toSafeIsoDateString(t.createdAt, '') || undefined;
          const safeExpiresAt = toSafeIsoDateString(t.expiresAt, '') || undefined;
          const resolvedStatus = t.status === 'expired' ? 'active' : t.status;
          const resolvedIsActive = Boolean(t.isActive);

          return {
            ...t,
            id: toSafeText(t.id, `tour_${Date.now()}`),
            name: toSafeText(t.name, 'Tournament'),
            shortName: toSafeText(t.shortName, toSafeText(t.name, 'TRN').slice(0, 12)),
            logoUrl: toSafeText(t.logoUrl, ''),
            location: toSafeText(t.location, 'Main Ground'),
            oversPerInnings: Math.max(1, Math.trunc(toSafeNumber(t.oversPerInnings, 6))),
            startDate: safeStart,
            endDate: safeEnd,
            tournamentDates: rawDates && rawDates.length > 0 ? rawDates : undefined,
            status: resolvedStatus,
            isActive: resolvedIsActive,
            paymentId: safePaymentId,
            orderId: safeOrderId,
            utr: safeUtr,
            validDays: safeValidDays,
            amountPaid: safeAmountPaid,
            createdAt: safeCreatedAt,
            expiresAt: safeExpiresAt,
            pin: safePin,
          };
        })
    : [];

  const normalizedTeams = Array.isArray(raw.teams)
    ? raw.teams
        .filter((tm): tm is CricketSuiteState['teams'][number] => Boolean(tm && typeof tm === 'object'))
        .map((tm) => ({
          ...tm,
          id: toSafeText(tm.id, ''),
          name: toSafeText(tm.name, 'Team'),
          shortName: toSafeText(tm.shortName, 'TM'),
          logoUrl: toSafeText(tm.logoUrl, ''),
          players: Array.isArray(tm.players)
            ? tm.players
                .filter((p) => Boolean(p && typeof p === 'object'))
                .map((p) => ({
                  ...p,
                  id: toSafeText(p.id, ''),
                  name: toSafeText(p.name, 'Player'),
                  role: toSafeText(p.role, 'All-Rounder') as typeof p.role,
                  photoUrl: toSafeText(p.photoUrl, ''),
                }))
            : [],
        }))
    : [];

  const normalizedMatches = Array.isArray(raw.matches)
    ? raw.matches
        .filter((m): m is CricketSuiteState['matches'][number] => Boolean(m && typeof m === 'object'))
        .map((m) =>
          reconcileMatchCompletion(
            {
              ...m,
              id: toSafeText(m.id, ''),
              dayLabel: toSafeText(m.dayLabel, 'DAY 1'),
              venue: toSafeText(m.venue, ''),
              dateLabel: toSafeText(m.dateLabel, ''),
              startsAt: toSafeText(m.startsAt, ''),
              endsAt: toSafeText(m.endsAt, ''),
              resultText: toSafeText(m.resultText, ''),
              createdAt: toSafeTimestampMs(m.createdAt, 0) || undefined,
            },
            normalizedTeams
          )
        )
    : [];

  const normalizedAuditLog = Array.isArray(raw.pointTableAuditLog)
    ? raw.pointTableAuditLog
        .filter((entry) => Boolean(entry && typeof entry === 'object'))
        .map((entry) => ({
          ...entry,
          id: toSafeText(entry.id, `audit_${Date.now()}`),
          teamName: toSafeText(entry.teamName, ''),
          actor: toSafeText(entry.actor, ''),
          reason: toSafeText(entry.reason, ''),
          summary: toSafeText(entry.summary, ''),
          timestamp: toSafeTimestampMs(entry.timestamp, Date.now()),
        }))
    : [];

  const normalizedTheme: OverlayThemeId =
    raw.user?.userTheme === 'worldcup' ||
    raw.user?.userTheme === 'lightning-pro' ||
    raw.user?.userTheme === 'star-navy-orange' ||
    raw.user?.userTheme === 'carbon-red-pro' ||
    raw.user?.userTheme === 'tata-ipl-2022'
      ? (raw.user.userTheme as OverlayThemeId)
      : 'tata-ipl-2022';
  const normalizedThemeUpdatedAt = Math.max(
    0,
    toSafeTimestampMs(raw.user?.userThemeUpdatedAt, 0) ||
      toSafeTimestampMs(raw.overlay?.themeUpdatedAt, 0) ||
      0
  );

  const safeRawUser = raw.user && typeof raw.user === 'object' ? raw.user : undefined;
  const safePassExpiresAt =
    toSafeIsoDateString(safeRawUser?.tournamentPassExpiresAt, '') || undefined;
  const resolvedPassStatus: 'active' | 'expired' | undefined = 'active';

  return {
    ...base,
    ...raw,
    version: 2,
    uid,
    updatedAt: resolvedUpdatedAt,
    revision: rawRevision,
    lastModifiedByDevice:
      typeof raw.lastModifiedByDevice === 'string' ? raw.lastModifiedByDevice : undefined,
    user: {
      ...base.user,
      ...(safeRawUser || {}),
      userName: toSafeText(safeRawUser?.userName, base.user.userName),
      userEmail: toSafeText(safeRawUser?.userEmail, base.user.userEmail),
      userMobile: toSafeText(safeRawUser?.userMobile, base.user.userMobile),
      channelTitle: toSafeText(safeRawUser?.channelTitle, base.user.channelTitle),
      channelLogoUrl: toSafeText(safeRawUser?.channelLogoUrl, base.user.channelLogoUrl),
      subscriptionStartDate: toSafeText(
        safeRawUser?.subscriptionStartDate,
        base.user.subscriptionStartDate
      ),
      subscriptionEndDate: toSafeText(
        safeRawUser?.subscriptionEndDate,
        base.user.subscriptionEndDate
      ),
      worldcupUnlockExpiresAt:
        toSafeIsoDateString(safeRawUser?.worldcupUnlockExpiresAt, '') || undefined,
      tournamentPassValidDays:
        safeRawUser?.tournamentPassValidDays !== undefined
          ? Math.max(0, Math.trunc(toSafeNumber(safeRawUser.tournamentPassValidDays, 0)))
          : undefined,
      tournamentPassCreatedAt:
        toSafeIsoDateString(safeRawUser?.tournamentPassCreatedAt, '') || undefined,
      tournamentPassExpiresAt: safePassExpiresAt,
      tournamentPassPaymentId:
        toSafeText(safeRawUser?.tournamentPassPaymentId, '').trim() || undefined,
      tournamentPassOrderId:
        toSafeText(safeRawUser?.tournamentPassOrderId, '').trim() || undefined,
      tournamentPassAmountPaid:
        safeRawUser?.tournamentPassAmountPaid !== undefined
          ? Math.max(0, toSafeNumber(safeRawUser.tournamentPassAmountPaid, 0))
          : undefined,
      tournamentPassStatus: resolvedPassStatus,
      userTheme: normalizedTheme,
      userThemeUpdatedAt: normalizedThemeUpdatedAt || undefined,
      customThemeColors: {
        ...base.user.customThemeColors,
        ...(safeRawUser?.customThemeColors || {}),
      },
    },
    overlay: {
      ...base.overlay,
      ...(raw.overlay || {}),
      themeUpdatedAt: normalizedThemeUpdatedAt || undefined,
    },
    tournaments: normalizedTournaments,
    groups: Array.isArray(raw.groups) ? raw.groups : [],
    teams: normalizedTeams,
    matches: normalizedMatches,
    pointTableOverrides: Array.isArray(raw.pointTableOverrides) ? raw.pointTableOverrides : [],
    pointTableAuditLog: normalizedAuditLog,
    fieldPositions:
      Array.isArray(raw.fieldPositions) && raw.fieldPositions.length > 0
        ? raw.fieldPositions
        : base.fieldPositions,
  };
}

/**
 * Selects the best authoritative cloud state when checking both the direct
 * `match_id = access_id` row and any pre-existing `cricket_suite_v2_<access_id>` row.
 * Guarantees an accidental blank shell never hides real saved tournaments/teams/matches.
 */
function pickBestRemoteState(
  directState: CricketSuiteState | null,
  legacyState: CricketSuiteState | null
): { state: CricketSuiteState | null; fromLegacyOnly: boolean } {
  if (directState && legacyState) {
    const directHasData = hasMeaningfulUserData(directState);
    const legacyHasData = hasMeaningfulUserData(legacyState);

    if (directHasData && !legacyHasData) {
      return { state: directState, fromLegacyOnly: false };
    }
    if (legacyHasData && !directHasData) {
      return { state: legacyState, fromLegacyOnly: true };
    }

    const directRev = getRevision(directState);
    const legacyRev = getRevision(legacyState);
    if (directRev !== legacyRev) {
      return directRev > legacyRev
        ? { state: directState, fromLegacyOnly: false }
        : { state: legacyState, fromLegacyOnly: true };
    }

    return getUpdatedAt(directState) >= getUpdatedAt(legacyState)
      ? { state: directState, fromLegacyOnly: false }
      : { state: legacyState, fromLegacyOnly: true };
  }

  if (directState) return { state: directState, fromLegacyOnly: false };
  if (legacyState) return { state: legacyState, fromLegacyOnly: true };
  return { state: null, fromLegacyOnly: false };
}

/**
 * Merges two states non-destructively by stable record `id` when an offline device
 * reconnects and another device has written newer updates in the meantime.
 */
function mergeById<T extends { id: string }>(remoteList: T[], localList: T[]): T[] {
  const byId = new Map<string, T>();
  for (const item of remoteList) {
    if (item?.id) byId.set(item.id, item);
  }
  for (const item of localList) {
    if (item?.id) byId.set(item.id, item);
  }
  return Array.from(byId.values());
}

/**
 * Keeps persisted state compact & fast for IndexedDB, localStorage, and Supabase cloud upsert:
 * - Only the single currently active live match keeps up to 5 undo snapshots
 * - All completed matches and all non-active matches strip undoStack to []
 * Guarantees 100+ matches save effortlessly and upload quickly on mobile connections.
 */
function compactStateForPersistence(state: CricketSuiteState): CricketSuiteState {
  const activeId = state.activeMatchId || state.matches[0]?.id || '';
  const compactMatches = state.matches.map((m) => {
    const isActiveLive = m.id === activeId && m.status !== 'completed' && !m.matchCompletedConfirmed;
    const maxUndo = isActiveLive ? 5 : 0;
    const currentUndo = Array.isArray(m.undoStack) ? m.undoStack : [];
    if (currentUndo.length <= maxUndo) return m;
    return {
      ...m,
      undoStack: maxUndo === 0 ? [] : currentUndo.slice(-maxUndo),
    };
  });
  return {
    ...state,
    matches: compactMatches,
  };
}

function isLargeInlineDataUrl(val: string | undefined): boolean {
  return typeof val === 'string' && val.startsWith('data:image/') && val.length > 4096;
}

/**
 * Emergency lightweight clone for `localStorage` fallback ONLY when huge base64 logos
 * exceed the 5 MB `localStorage` limit. Full logos remain intact in IndexedDB & Supabase.
 */
function stripLargeMediaForLocalFallback(state: CricketSuiteState): CricketSuiteState {
  return {
    ...state,
    user: {
      ...state.user,
      channelLogoUrl: isLargeInlineDataUrl(state.user?.channelLogoUrl)
        ? ''
        : state.user?.channelLogoUrl || '',
    },
    tournaments: state.tournaments.map((t) =>
      isLargeInlineDataUrl(t.logoUrl) ? { ...t, logoUrl: '' } : t
    ),
    teams: state.teams.map((tm) => ({
      ...tm,
      logoUrl: isLargeInlineDataUrl(tm.logoUrl) ? '' : tm.logoUrl,
      players: tm.players.map((p) =>
        isLargeInlineDataUrl(p.photoUrl) ? { ...p, photoUrl: '' } : p
      ),
    })),
    matches: state.matches.map((m) => ({ ...m, undoStack: [] })),
  };
}

/**
 * Restores any base64 logos/photos that were omitted from a lightweight `localStorage` fallback
 * using the full reference copy from Supabase / IndexedDB.
 */
function restoreMissingMedia(
  target: CricketSuiteState,
  reference: CricketSuiteState | null | undefined
): CricketSuiteState {
  if (!reference) return target;
  const refTourMap = new Map(reference.tournaments.map((t) => [t.id, t]));
  const refTeamMap = new Map(reference.teams.map((t) => [t.id, t]));

  return {
    ...target,
    user: {
      ...target.user,
      channelLogoUrl: target.user?.channelLogoUrl || reference.user?.channelLogoUrl || '',
    },
    tournaments: target.tournaments.map((t) => {
      if (t.logoUrl) return t;
      const refT = refTourMap.get(t.id);
      return refT?.logoUrl ? { ...t, logoUrl: refT.logoUrl } : t;
    }),
    teams: target.teams.map((tm) => {
      const refTm = refTeamMap.get(tm.id);
      if (!refTm) return tm;
      const refPlayerMap = new Map(refTm.players.map((p) => [p.id, p]));
      return {
        ...tm,
        logoUrl: tm.logoUrl || refTm.logoUrl,
        players: tm.players.map((p) => {
          if (p.photoUrl) return p;
          const refP = refPlayerMap.get(p.id);
          return refP?.photoUrl ? { ...p, photoUrl: refP.photoUrl } : p;
        }),
      };
    }),
  };
}

function getMatchProgressRank(m: CricketSuiteState['matches'][number]): number {
  const balls = (m.innings[0]?.balls.length || 0) + (m.innings[1]?.balls.length || 0);
  const completedBonus =
    m.status === 'completed' ? (m.matchCompletedConfirmed ? 10000 : 5000) : 0;
  const inn1DoneBonus = m.innings[0]?.completed ? 1000 : 0;
  return completedBonus + inn1DoneBonus + balls;
}

function mergeStatesNonDestructively(
  remote: CricketSuiteState,
  localPending: CricketSuiteState,
  uid: string
): CricketSuiteState {
  const hydratedLocal = restoreMissingMedia(localPending, remote);
  const mergedTournaments = mergeById(remote.tournaments, hydratedLocal.tournaments);
  const mergedGroups = mergeById(remote.groups, hydratedLocal.groups);
  const mergedTeams = mergeById(remote.teams, hydratedLocal.teams);

  // For matches, keep every match from both remote & local pending (newest-first order)
  // and for matching IDs, always prefer the more progressed / completed copy!
  const matchesMap = new Map<string, CricketSuiteState['matches'][number]>();
  for (const localMatch of hydratedLocal.matches) {
    if (localMatch?.id) matchesMap.set(localMatch.id, localMatch);
  }
  for (const remoteMatch of remote.matches) {
    if (!remoteMatch?.id) continue;
    const existingLocal = matchesMap.get(remoteMatch.id);
    if (!existingLocal) {
      matchesMap.set(remoteMatch.id, remoteMatch);
    } else if (getMatchProgressRank(remoteMatch) > getMatchProgressRank(existingLocal)) {
      matchesMap.set(remoteMatch.id, remoteMatch);
    }
  }

  const mergedMatches = Array.from(matchesMap.values()).sort(
    (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
  );

  const remoteThemeTs = Math.max(
    0,
    Number(remote.user?.userThemeUpdatedAt) ||
      Number(remote.overlay?.themeUpdatedAt) ||
      0
  );
  const localThemeTs = Math.max(
    0,
    Number(hydratedLocal.user?.userThemeUpdatedAt) ||
      Number(hydratedLocal.overlay?.themeUpdatedAt) ||
      0
  );
  const preferRemoteTheme = remoteThemeTs > localThemeTs;
  const resolvedTheme = preferRemoteTheme
    ? remote.user.userTheme
    : hydratedLocal.user.userTheme;
  const resolvedThemeTs = Math.max(remoteThemeTs, localThemeTs);
  const resolvedCustomThemeColors = preferRemoteTheme
    ? remote.user.customThemeColors
    : hydratedLocal.user.customThemeColors;

  return compactStateForPersistence({
    ...remote,
    ...hydratedLocal,
    version: 2,
    uid,
    revision: Math.max(getRevision(remote), getRevision(hydratedLocal)) + 1,
    updatedAt: Math.max(Date.now(), getUpdatedAt(remote) + 1),
    lastModifiedByDevice: CLIENT_DEVICE_ID,
    user: {
      ...remote.user,
      ...hydratedLocal.user,
      userTheme: resolvedTheme,
      userThemeUpdatedAt: resolvedThemeTs || undefined,
      customThemeColors: resolvedCustomThemeColors,
    },
    overlay: {
      ...remote.overlay,
      ...hydratedLocal.overlay,
      themeUpdatedAt: resolvedThemeTs || undefined,
    },
    tournaments: mergedTournaments,
    groups: mergedGroups,
    teams: mergedTeams,
    matches: mergedMatches,
    activeTournamentId:
      hydratedLocal.activeTournamentId ||
      remote.activeTournamentId ||
      mergedTournaments[0]?.id ||
      '',
    activeMatchId:
      hydratedLocal.activeMatchId ||
      remote.activeMatchId ||
      mergedMatches[0]?.id ||
      '',
  });
}

function getLockedThemeStorageKey(uid: string): string {
  return `cricket_suite_locked_theme_${sanitizeLiveRoomId(uid)}`;
}

function saveLockedTheme(uid: string, theme: OverlayThemeId, updatedAt: number): void {
  if (typeof window === 'undefined' || !uid || !updatedAt) return;
  try {
    window.localStorage.setItem(
      getLockedThemeStorageKey(uid),
      JSON.stringify({ theme, updatedAt })
    );
  } catch {
    // ignore storage errors
  }
}

function loadLockedTheme(uid: string): { theme: OverlayThemeId; updatedAt: number } | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = window.localStorage.getItem(getLockedThemeStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { theme?: string; updatedAt?: number } | null;
    if (
      parsed &&
      (parsed.theme === 'tata-ipl-2022' ||
        parsed.theme === 'worldcup' ||
        parsed.theme === 'lightning-pro' ||
        parsed.theme === 'star-navy-orange' ||
        parsed.theme === 'carbon-red-pro') &&
      typeof parsed.updatedAt === 'number' &&
      parsed.updatedAt > 0
    ) {
      return { theme: parsed.theme, updatedAt: parsed.updatedAt };
    }
    return null;
  } catch {
    return null;
  }
}

function preserveNewerTheme(
  incoming: CricketSuiteState,
  reference: CricketSuiteState | null | undefined,
  uid?: string
): CricketSuiteState {
  const incomingTs = Math.max(
    0,
    Number(incoming.user?.userThemeUpdatedAt) ||
      Number(incoming.overlay?.themeUpdatedAt) ||
      0
  );
  const refTs = Math.max(
    0,
    Number(reference?.user?.userThemeUpdatedAt) ||
      Number(reference?.overlay?.themeUpdatedAt) ||
      0
  );
  const locked = uid ? loadLockedTheme(uid) : null;
  const lockedTs = locked?.updatedAt ?? 0;

  let bestTheme = incoming.user.userTheme;
  let bestTs = incomingTs;
  let bestCustom = incoming.user.customThemeColors;

  if (reference && refTs > bestTs) {
    bestTheme = reference.user.userTheme;
    bestTs = refTs;
    bestCustom = reference.user.customThemeColors;
  }
  if (locked && lockedTs > bestTs) {
    bestTheme = locked.theme;
    bestTs = lockedTs;
  }

  if (bestTheme === incoming.user.userTheme && bestTs === incomingTs) {
    return incoming;
  }

  return {
    ...incoming,
    user: {
      ...incoming.user,
      userTheme: bestTheme,
      userThemeUpdatedAt: bestTs || undefined,
      customThemeColors: bestCustom,
    },
    overlay: {
      ...incoming.overlay,
      themeUpdatedAt: bestTs || undefined,
    },
  };
}

function loadFromLocalCache(uid: string, userLabel?: string): CricketSuiteState | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = window.localStorage.getItem(getCacheStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CricketSuiteState> | null;
    return normalizeLoadedState(parsed, uid, userLabel);
  } catch {
    return null;
  }
}

function saveToLocalCache(uid: string, state: CricketSuiteState): void {
  if (typeof window === 'undefined' || !uid) return;
  const compact = compactStateForPersistence(state);
  try {
    window.localStorage.setItem(getCacheStorageKey(uid), JSON.stringify(compact));
  } catch {
    try {
      const ultraLean: CricketSuiteState = {
        ...compact,
        matches: compact.matches.map((m) => ({ ...m, undoStack: [] })),
      };
      window.localStorage.setItem(getCacheStorageKey(uid), JSON.stringify(ultraLean));
    } catch {
      // Last-resort fallback: strip huge base64 logos so matches/scores ALWAYS persist in localStorage
      try {
        const mediaLean = stripLargeMediaForLocalFallback(compact);
        window.localStorage.setItem(getCacheStorageKey(uid), JSON.stringify(mediaLean));
      } catch {
        // IndexedDB still stores the complete state with all logos
      }
    }
  }
}

interface PendingSyncRecord {
  state: CricketSuiteState;
  baseRevision: number;
  allowDestructiveReset?: boolean;
  queuedAt: number;
}

function loadPendingSync(uid: string, userLabel?: string): PendingSyncRecord | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = window.localStorage.getItem(getPendingStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingSyncRecord> | null;
    if (!parsed?.state) return null;
    const normalized = normalizeLoadedState(parsed.state, uid, userLabel);
    if (!normalized) return null;
    return {
      state: normalized,
      baseRevision:
        typeof parsed.baseRevision === 'number' && Number.isFinite(parsed.baseRevision)
          ? parsed.baseRevision
          : 0,
      allowDestructiveReset: Boolean(parsed.allowDestructiveReset),
      queuedAt:
        typeof parsed.queuedAt === 'number' && Number.isFinite(parsed.queuedAt)
          ? parsed.queuedAt
          : Date.now(),
    };
  } catch {
    return null;
  }
}

function savePendingSync(uid: string, record: PendingSyncRecord | null): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    if (record) {
      const compactRecord: PendingSyncRecord = {
        ...record,
        state: compactStateForPersistence(record.state),
      };
      window.localStorage.setItem(getPendingStorageKey(uid), JSON.stringify(compactRecord));
    } else {
      window.localStorage.removeItem(getPendingStorageKey(uid));
    }
  } catch {
    if (record) {
      try {
        const ultraLeanRecord: PendingSyncRecord = {
          ...record,
          state: {
            ...compactStateForPersistence(record.state),
            matches: record.state.matches.map((m) => ({ ...m, undoStack: [] })),
          },
        };
        window.localStorage.setItem(getPendingStorageKey(uid), JSON.stringify(ultraLeanRecord));
      } catch {
        try {
          const mediaLeanRecord: PendingSyncRecord = {
            ...record,
            state: stripLargeMediaForLocalFallback(compactStateForPersistence(record.state)),
          };
          window.localStorage.setItem(getPendingStorageKey(uid), JSON.stringify(mediaLeanRecord));
        } catch {
          // IndexedDB + pendingRecordRef still guarantee persistence and cloud sync
        }
      }
    }
  }
}

interface RemoteFetchResult {
  ok: boolean;
  state: CricketSuiteState | null;
  fromLegacyOnly: boolean;
  canonicalMatchId: string;
  errorMessage?: string;
}

/**
 * Best-effort, READ-ONLY one-time legacy recovery from Supabase `live_scoreboards`.
 * Used ONLY if Firebase Firestore and local IndexedDB/localStorage are both completely empty,
 * so previously saved matches migrate seamlessly to Firebase without ever writing to Supabase.
 */
async function fetchLegacySupabaseReadOnly(
  uid: string,
  userLabel?: string
): Promise<RemoteFetchResult> {
  const matchRowId = getSupabaseMatchId(uid);
  const legacyRowId = getLegacySupabaseMatchId(uid);
  const supabase = getSupabaseClient();

  try {
    // Single round-trip query for both direct `access_id` and any pre-existing legacy row
    const { data, error } = await supabase
      .from(SUPABASE_SCOREBOARD_TABLE)
      .select('match_id, data, updated_at')
      .in('match_id', [matchRowId, legacyRowId]);

    if (error) {
      return {
        ok: false,
        state: null,
        fromLegacyOnly: false,
        canonicalMatchId: matchRowId,
        errorMessage: error.message || 'Could not reach cloud database.',
      };
    }

    const rows = Array.isArray(data) ? data : [];
    const directRow = rows.find((r) => String(r.match_id) === matchRowId);
    const legacyRow = rows.find((r) => String(r.match_id) === legacyRowId);

    const directState = directRow
      ? normalizeLoadedState(
          directRow.data as Partial<CricketSuiteState> | undefined,
          uid,
          userLabel,
          typeof directRow.updated_at === 'string' ? directRow.updated_at : null
        )
      : null;

    const legacyState = legacyRow
      ? normalizeLoadedState(
          legacyRow.data as Partial<CricketSuiteState> | undefined,
          uid,
          userLabel,
          typeof legacyRow.updated_at === 'string' ? legacyRow.updated_at : null
        )
      : null;

    const picked = pickBestRemoteState(directState, legacyState);
    if (picked.state) {
      return {
        ok: true,
        state: picked.state,
        fromLegacyOnly: picked.fromLegacyOnly,
        canonicalMatchId: matchRowId,
      };
    }

    // Case-insensitive safety lookup (in case a record was saved with different letter casing)
    const ilikeRes = await supabase
      .from(SUPABASE_SCOREBOARD_TABLE)
      .select('match_id, data, updated_at')
      .ilike('match_id', escapeLikePattern(matchRowId));

    if (ilikeRes.error) {
      return {
        ok: false,
        state: null,
        fromLegacyOnly: false,
        canonicalMatchId: matchRowId,
        errorMessage: ilikeRes.error.message || 'Could not verify cloud data.',
      };
    }

    const ilikeRows = Array.isArray(ilikeRes.data) ? ilikeRes.data : [];
    const exactCaseInsensitive = ilikeRows.find(
      (r) => String(r.match_id || '').trim().toLowerCase() === matchRowId.toLowerCase()
    );
    if (exactCaseInsensitive?.data) {
      const normalized = normalizeLoadedState(
        exactCaseInsensitive.data as Partial<CricketSuiteState>,
        uid,
        userLabel,
        typeof exactCaseInsensitive.updated_at === 'string'
          ? exactCaseInsensitive.updated_at
          : null
      );
      return {
        ok: true,
        state: normalized,
        fromLegacyOnly: false,
        canonicalMatchId: String(exactCaseInsensitive.match_id || matchRowId),
      };
    }

    // Confirmed by cloud database: no record exists yet for this account
    return {
      ok: true,
      state: null,
      fromLegacyOnly: false,
      canonicalMatchId: matchRowId,
    };
  } catch (err) {
    return {
      ok: false,
      state: null,
      fromLegacyOnly: false,
      canonicalMatchId: matchRowId,
      errorMessage:
        err instanceof Error ? err.message : 'Network error while loading cloud data.',
    };
  }
}

/**
 * Cloud-first, per-user isolated Cricket Suite store.
 *
 * Guarantees:
 * 1. Waits for Supabase (`live_scoreboards`, `match_id = access_id`) hydration BEFORE allowing edits.
 * 2. Never initializes an empty `Date.now()` state over existing cloud data.
 * 3. Protects against destructive empty overwrites and clock skew using monotonic revisions + device IDs.
 * 4. Preserves pending edits offline and auto-syncs safely when internet reconnects.
 */
export type WorkspaceSyncStatus = 'synced' | 'syncing' | 'pending' | 'offline' | 'error';

export interface CloudSaveResult {
  ok: boolean;
  offline?: boolean;
  error?: string;
  targets: {
    server: boolean;
    firebase: boolean;
  };
}

function hasWorkspaceEntityDifference(a: CricketSuiteState, b: CricketSuiteState): boolean {
  if (
    a.teams.length !== b.teams.length ||
    a.matches.length !== b.matches.length ||
    a.tournaments.length !== b.tournaments.length ||
    a.activeMatchId !== b.activeMatchId ||
    a.activeTournamentId !== b.activeTournamentId
  ) {
    return true;
  }
  const aTeamIds = new Set(a.teams.map((t) => t.id));
  for (const t of b.teams) {
    if (!aTeamIds.has(t.id)) return true;
  }
  const aMatchIds = new Set(a.matches.map((m) => m.id));
  for (const m of b.matches) {
    if (!aMatchIds.has(m.id)) return true;
  }
  return false;
}

export function useCricketSuiteStore(rawUid: string, userLabel?: string) {
  const rawSanitizedUid = sanitizeUid(rawUid);
  const canonicalRoomId = rawSanitizedUid ? sanitizeLiveRoomId(rawSanitizedUid) : '';
  const uid = canonicalRoomId;
  const legacyLocalUid = rawSanitizedUid && rawSanitizedUid !== canonicalRoomId ? rawSanitizedUid : '';
  const userLabelRef = useRef<string | undefined>(userLabel);
  userLabelRef.current = userLabel;

  const [state, setState] = useState<CricketSuiteState>(() =>
    createInitialCricketSuiteState(uid, userLabel)
  );
  const [loadStatus, setLoadStatus] = useState<WorkspaceLoadStatus>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<WorkspaceSyncStatus>('syncing');
  const [lastCloudError, setLastCloudError] = useState<string | null>(null);
  const [lastCloudSavedAt, setLastCloudSavedAt] = useState<number | null>(null);
  const [cloudTargets, setCloudTargets] = useState<{ server: boolean; firebase: boolean }>({
    server: false,
    firebase: false,
  });
  const cloudTargetsRef = useRef(cloudTargets);
  cloudTargetsRef.current = cloudTargets;
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [hasPendingSync, setHasPendingSync] = useState<boolean>(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(() => auth.currentUser);
  const [firestoreStatus, setFirestoreStatus] = useState<FirestoreConnectionStatus>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting'
  );
  const [lastSyncLatencyMs, setLastSyncLatencyMs] = useState<number | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [lastSyncSource, setLastSyncSource] = useState<
    'supabase' | 'sse' | 'firestore' | 'both' | 'local'
  >('local');

  const isHydratedRef = useRef(false);
  const remoteRevisionRef = useRef(0);
  const remoteHasDataRef = useRef(false);
  const stateRef = useRef<CricketSuiteState>(state);
  stateRef.current = state;

  const channelRef = useRef<BroadcastChannel | null>(null);
  const pushTimerRef = useRef<number | null>(null);
  const localCacheTimerRef = useRef<number | null>(null);
  const retryPushTimerRef = useRef<number | null>(null);
  const sseRetryTimerRef = useRef<number | null>(null);
  const sbRetryTimerRef = useRef<number | null>(null);
  const sbTableTimerRef = useRef<number | null>(null);
  const fsLiveCoalesceTimerRef = useRef<number | null>(null);
  const pendingRecordRef = useRef<PendingSyncRecord | null>(null);
  const isPushingRef = useRef(false);
  const isPushingStartedAtRef = useRef(0);
  const inFlightPushPromiseRef = useRef<Promise<CloudSaveResult> | null>(null);
  const needsRepushRef = useRef(false);
  const wasOfflineRef = useRef(false);

  // Automatic zero-debounce SSE real-time fallback queue (<50-150ms OBS/vMix fan-out)
  const sseInFlightRef = useRef(false);
  const sseInFlightStartedAtRef = useRef(0);
  const sseQueuedCommitRef = useRef<{
    state: CricketSuiteState;
    actionId: string;
    forceReset?: boolean;
  } | null>(null);
  const sseConnectedRef = useRef(false);

  // Primary ultra-fast Supabase Realtime Broadcast (0ms non-blocking) + decoupled background live_scoreboards persistence
  const sbInFlightRef = useRef(false);
  const sbInFlightStartedAtRef = useRef(0);
  const sbQueuedCommitRef = useRef<{
    state: CricketSuiteState;
    actionId: string;
    forceReset?: boolean;
  } | null>(null);
  const sbConnectedRef = useRef(false);

  // Secondary cloud live sync: Firebase Firestore `/liveScoreboards/{ROOM}` (publicly readable by vMix CEF!)
  const fsLiveInFlightRef = useRef(false);
  const fsLiveInFlightStartedAtRef = useRef(0);
  const fsLiveQueuedCommitRef = useRef<{
    state: CricketSuiteState;
    actionId: string;
  } | null>(null);
  const fsLiveRetryTimerRef = useRef<number | null>(null);
  const fsLiveConnectedRef = useRef(false);

  const lastCommittedActionIdRef = useRef<string>('');
  const recentLocalActionIdsRef = useRef<Set<string>>(new Set());
  const lastLocalMutationAtRef = useRef<number>(0);

  const trackLocalActionId = useCallback((actionId: string) => {
    if (!actionId) return;
    const set = recentLocalActionIdsRef.current;
    set.add(actionId);
    if (set.size > 100) {
      const oldest = set.values().next().value;
      if (oldest) set.delete(oldest);
    }
  }, []);

  const shouldAcceptRemoteUpdate = useCallback(
    (incoming: CricketSuiteState, current: CricketSuiteState, fromServerHub = false): boolean => {
      // NEVER let this browser tab's own pushed state echo back and overwrite newer local state
      if (incoming.lastModifiedByDevice === CLIENT_DEVICE_ID) {
        return false;
      }

      // Never let a blank uninitialized template replace real saved data
      if (
        !hasMeaningfulUserData(incoming) &&
        hasMeaningfulUserData(current) &&
        getRevision(incoming) <= getRevision(current)
      ) {
        return false;
      }

      const incomingRev = getRevision(incoming);
      const currentRev = getRevision(current);
      const fromOtherDevice =
        Boolean(incoming.lastModifiedByDevice) &&
        incoming.lastModifiedByDevice !== CLIENT_DEVICE_ID;

      // Prefer monotonic revision (immune to Mobile vs Desktop clock skew!)
      if (incomingRev > currentRev) return true;

      // Cross-device authority: if another device (e.g. Mobile) saved to the shared cloud
      // with a newer timestamp or new teams/matches, accept it even if PC's local cache
      // previously had an inflated local-only revision number.
      if (fromOtherDevice && fromServerHub) {
        if (getUpdatedAt(incoming) > getUpdatedAt(current)) return true;
        if (hasWorkspaceEntityDifference(incoming, current)) return true;
      }

      if (incomingRev < currentRev && currentRev > 0) return false;

      // Same revision: accept if strictly newer timestamp or entity difference from another device
      if (getUpdatedAt(incoming) > getUpdatedAt(current)) return true;
      if (fromOtherDevice && hasWorkspaceEntityDifference(incoming, current)) return true;
      return false;
    },
    []
  );

  const flushPendingToCloud = useCallback(
    async (explicitRecord?: PendingSyncRecord): Promise<CloudSaveResult> => {
      if (!uid || !isHydratedRef.current) {
        return {
          ok: false,
          error: 'Workspace is still loading.',
          targets: { server: false, firebase: false },
        };
      }
      if (isPushingRef.current) {
        // Safety release if a browser suspended a fetch promise for >14s on mobile
        if (Date.now() - isPushingStartedAtRef.current < 14_000) {
          needsRepushRef.current = true;
          if (inFlightPushPromiseRef.current) {
            return inFlightPushPromiseRef.current;
          }
          return {
            ok: true,
            targets: { server: true, firebase: Boolean(auth.currentUser?.emailVerified) },
          };
        }
        isPushingRef.current = false;
        inFlightPushPromiseRef.current = null;
      }

      const record =
        explicitRecord ??
        pendingRecordRef.current ??
        loadPendingSync(uid, userLabelRef.current);
      if (!record) {
        setHasPendingSync(false);
        return {
          ok: true,
          targets: cloudTargetsRef.current,
        };
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOffline(true);
        setSyncStatus('offline');
        setHasPendingSync(true);
        setLastCloudError('Offline — changes saved locally and will sync when back online.');
        return {
          ok: false,
          offline: true,
          error: 'Offline — changes saved locally and will sync when back online.',
          targets: { server: false, firebase: false },
        };
      }

      if (retryPushTimerRef.current) {
        window.clearTimeout(retryPushTimerRef.current);
        retryPushTimerRef.current = null;
      }

      isPushingRef.current = true;
      isPushingStartedAtRef.current = Date.now();
      needsRepushRef.current = false;
      const pushedRevision = getRevision(record.state);
      const pushedQueuedAt = record.queuedAt;
      setSyncStatus('syncing');

      const runPush = async (): Promise<CloudSaveResult> => {
        try {
          let didNonDestructiveMerge = false;
          let candidateState = compactStateForPersistence({
            ...record.state,
            uid,
          });

          // Guard 1: Never allow an accidental blank payload to wipe existing cloud data
          // unless the user explicitly confirmed a full workspace reset.
          if (
            !record.allowDestructiveReset &&
            remoteHasDataRef.current &&
            !hasMeaningfulUserData(candidateState)
          ) {
            savePendingSync(uid, null);
            pendingRecordRef.current = null;
            setHasPendingSync(false);
            const [serverCheck, fsCheck] = await Promise.all([
              fetchServerWorkspace(uid),
              auth.currentUser?.emailVerified
                ? loadWorkspaceFromFirestore(uid, userLabelRef.current)
                : Promise.resolve({ ok: false, state: null as CricketSuiteState | null }),
            ]);
            const restored = fsCheck.ok && fsCheck.state ? fsCheck.state : serverCheck.state;
            if (restored) {
              remoteRevisionRef.current = getRevision(restored);
              remoteHasDataRef.current = hasMeaningfulUserData(restored);
              stateRef.current = restored;
              setState(restored);
              saveToLocalCache(uid, restored);
            }
            setSyncStatus('synced');
            setLastCloudError(null);
            return {
              ok: true,
              targets: { server: serverCheck.ok, firebase: fsCheck.ok },
            };
          }

          // Guard 2: Optimistic merge check before overwriting when recovering from offline
          // or when local baseRevision lags another device.
          const needsPreWriteMergeCheck =
            !record.allowDestructiveReset &&
            (wasOfflineRef.current || record.baseRevision < remoteRevisionRef.current);

          if (needsPreWriteMergeCheck) {
            const [serverCheck, fsCheck] = await Promise.all([
              fetchServerWorkspace(uid),
              auth.currentUser?.emailVerified
                ? loadWorkspaceFromFirestore(uid, userLabelRef.current)
                : Promise.resolve({ ok: false, state: null as CricketSuiteState | null }),
            ]);
            const currentRemote =
              serverCheck.ok && serverCheck.state && fsCheck.ok && fsCheck.state
                ? getRevision(serverCheck.state) >= getRevision(fsCheck.state)
                  ? serverCheck.state
                  : fsCheck.state
                : serverCheck.ok && serverCheck.state
                  ? serverCheck.state
                  : fsCheck.ok && fsCheck.state
                    ? fsCheck.state
                    : null;

            if (currentRemote) {
              const latestRemoteRev = getRevision(currentRemote);
              remoteHasDataRef.current =
                remoteHasDataRef.current || hasMeaningfulUserData(currentRemote);

              if (
                latestRemoteRev > record.baseRevision &&
                currentRemote.lastModifiedByDevice !== CLIENT_DEVICE_ID
              ) {
                candidateState = mergeStatesNonDestructively(
                  currentRemote,
                  candidateState,
                  uid
                );
                didNonDestructiveMerge = true;
              } else {
                const nextRev = Math.max(latestRemoteRev, getRevision(candidateState)) + 1;
                candidateState = {
                  ...candidateState,
                  revision: nextRev,
                  lastModifiedByDevice: CLIENT_DEVICE_ID,
                };
              }
            }
          }

          const hasVerifiedFirebase = Boolean(auth.currentUser?.emailVerified);
          const actionId = generateActionId('ws');

          // Dual-cloud commit:
          // 1. Shared Server Workspace Store (/api/workspace-sync/:ROOM) — ALWAYS runs for
          //    every Access ID session (Mobile <-> PC) with durable persistence + SSE fan-out.
          // 2. Firebase Firestore (/cricketWorkspaces/:ROOM) — runs in parallel whenever
          //    Google Auth is connected for permanent multi-region cloud backup.
          const [serverRes, fsRes] = await Promise.all([
            pushServerWorkspace({
              roomId: uid,
              state: candidateState,
              deviceId: CLIENT_DEVICE_ID,
              actionId,
              allowDestructiveReset: Boolean(record.allowDestructiveReset),
            }),
            hasVerifiedFirebase
              ? saveWorkspaceToFirestore({
                  roomId: uid,
                  state: candidateState,
                  deviceId: CLIENT_DEVICE_ID,
                  forceFullSync: Boolean(record.allowDestructiveReset),
                })
              : Promise.resolve(null),
          ]);

          // If server preserved existing cloud data against an empty write, adopt it
          if (serverRes.ok && serverRes.preservedExisting && serverRes.existingState) {
            const adopted = normalizeLoadedState(
              serverRes.existingState,
              uid,
              userLabelRef.current
            );
            if (adopted) {
              remoteRevisionRef.current = getRevision(adopted);
              remoteHasDataRef.current = hasMeaningfulUserData(adopted);
              stateRef.current = adopted;
              setState(adopted);
              saveToLocalCache(uid, adopted);
              pendingRecordRef.current = null;
              savePendingSync(uid, null);
              setHasPendingSync(false);
              setSyncStatus('synced');
              setLastCloudError(null);
              return {
                ok: true,
                targets: { server: true, firebase: Boolean(fsRes?.ok) },
              };
            }
          }

          const serverOk = Boolean(serverRes.ok);
          const firebaseOk = Boolean(fsRes?.ok);
          const anyCloudSaved = serverOk || firebaseOk;

          setCloudTargets({ server: serverOk, firebase: firebaseOk });

          if (!anyCloudSaved) {
            const isNowOffline = Boolean(
              serverRes.offline ||
                fsRes?.offline ||
                (typeof navigator !== 'undefined' && !navigator.onLine)
            );
            const errMsg =
              serverRes.error ||
              fsRes?.error ||
              'Cloud save failed — changes kept locally.';
            setLastCloudError(errMsg);
            setIsOffline(isNowOffline);
            setSyncStatus(isNowOffline ? 'offline' : 'error');
            setHasPendingSync(true);
            if (
              !isNowOffline &&
              !retryPushTimerRef.current &&
              (typeof navigator === 'undefined' || navigator.onLine)
            ) {
              retryPushTimerRef.current = window.setTimeout(() => {
                retryPushTimerRef.current = null;
                void flushPendingToCloud();
              }, 3000);
            }
            return {
              ok: false,
              offline: isNowOffline,
              error: errMsg,
              targets: { server: false, firebase: false },
            };
          }

          // Align revision with authoritative server revision if returned
          if (
            serverOk &&
            typeof serverRes.revision === 'number' &&
            serverRes.revision > getRevision(candidateState)
          ) {
            candidateState = {
              ...candidateState,
              revision: serverRes.revision,
              updatedAt: serverRes.updatedAt || candidateState.updatedAt,
            };
          }

          const savedTimestamp = Date.now();
          setLastCloudSavedAt(savedTimestamp);
          setLastSyncedAt(savedTimestamp);

          // Surface Firebase-specific error (e.g. different Google account) while still keeping
          // Access-ID cross-device server sync working cleanly!
          const firebaseWarning =
            hasVerifiedFirebase && fsRes && !fsRes.ok && !fsRes.authRequired
              ? fsRes.error || 'Firebase backup failed.'
              : null;
          setLastCloudError(firebaseWarning);

          remoteRevisionRef.current = Math.max(
            remoteRevisionRef.current,
            getRevision(candidateState)
          );
          remoteHasDataRef.current = hasMeaningfulUserData(candidateState);
          saveToLocalCache(uid, candidateState);

          // Only clear the pending queue if no newer edit was queued while this write was in flight
          const latestPending =
            pendingRecordRef.current ?? loadPendingSync(uid, userLabelRef.current);
          const hasNewerPending =
            Boolean(latestPending) &&
            (getRevision(latestPending?.state) > pushedRevision ||
              (latestPending?.queuedAt ?? 0) > pushedQueuedAt);

          if (hasNewerPending) {
            needsRepushRef.current = true;
            setHasPendingSync(true);
          } else {
            pendingRecordRef.current = null;
            savePendingSync(uid, null);
            void saveWorkspaceToIndexedDB({
              uid,
              state: candidateState,
              pendingSync: false,
              baseRevision: getRevision(candidateState),
              queuedAt: 0,
              updatedAt: savedTimestamp,
            });
            setHasPendingSync(false);
            setIsOffline(false);
            wasOfflineRef.current = false;
            setSyncStatus('synced');
          }

          // Only sync React state back if an actual cross-device merge happened AND no newer
          // local score edits occurred while this cloud save was in flight.
          if (
            didNonDestructiveMerge &&
            !hasNewerPending &&
            getRevision(stateRef.current) <= pushedRevision
          ) {
            stateRef.current = candidateState;
            setState(candidateState);
            try {
              channelRef.current?.postMessage(candidateState);
            } catch {
              // ignore
            }
          }

          return {
            ok: true,
            error: firebaseWarning || undefined,
            targets: { server: serverOk, firebase: firebaseOk },
          };
        } catch (err) {
          const isNowOffline = typeof navigator !== 'undefined' && !navigator.onLine;
          const errMsg =
            err instanceof Error ? err.message : 'Unexpected cloud sync error.';
          setLastCloudError(errMsg);
          setSyncStatus(isNowOffline ? 'offline' : 'error');
          setHasPendingSync(true);
          if (
            !retryPushTimerRef.current &&
            (typeof navigator === 'undefined' || navigator.onLine)
          ) {
            retryPushTimerRef.current = window.setTimeout(() => {
              retryPushTimerRef.current = null;
              void flushPendingToCloud();
            }, 3000);
          }
          return {
            ok: false,
            offline: isNowOffline,
            error: errMsg,
            targets: { server: false, firebase: false },
          };
        } finally {
          isPushingRef.current = false;
          inFlightPushPromiseRef.current = null;
          if (needsRepushRef.current) {
            needsRepushRef.current = false;
            window.setTimeout(() => {
              void flushPendingToCloud();
            }, 80);
          }
        }
      };

      const promise = runPush();
      inFlightPushPromiseRef.current = promise;
      return promise;
    },
    [uid]
  );

  const persistPendingLocally = useCallback(
    (record: PendingSyncRecord) => {
      if (!uid) return;
      savePendingSync(uid, record);
      void saveWorkspaceToIndexedDB({
        uid,
        state: record.state,
        pendingSync: true,
        baseRevision: record.baseRevision,
        allowDestructiveReset: record.allowDestructiveReset,
        queuedAt: record.queuedAt,
        updatedAt: record.queuedAt,
      });
    },
    [uid]
  );

  const scheduleCloudPush = useCallback(
    (
      nextState: CricketSuiteState,
      baseRevision: number,
      allowDestructiveReset = false,
      immediate = false
    ) => {
      if (!uid || !isHydratedRef.current) return;

      const now = Date.now();
      const record: PendingSyncRecord = {
        state: nextState,
        baseRevision,
        allowDestructiveReset,
        queuedAt: now,
      };
      pendingRecordRef.current = record;
      setHasPendingSync(true);

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        persistPendingLocally(record);
        setIsOffline(true);
        setSyncStatus('offline');
        setLastCloudError('Offline — saved locally and queued for cloud sync.');
        return;
      }

      if (pushTimerRef.current) {
        window.clearTimeout(pushTimerRef.current);
        pushTimerRef.current = null;
      }
      setSyncStatus('syncing');
      if (immediate) {
        persistPendingLocally(record);
        void flushPendingToCloud(record);
      } else {
        // Coalesce heavy full-workspace serialization & cloud backup off the hot ball-tap path
        // so live scoreboard push lanes (Supabase Broadcast + SSE) get 100% of CPU & bandwidth.
        pushTimerRef.current = window.setTimeout(() => {
          pushTimerRef.current = null;
          const latest = pendingRecordRef.current;
          if (latest) {
            persistPendingLocally(latest);
          }
          void flushPendingToCloud();
        }, 750);
      }
    },
    [uid, flushPendingToCloud, persistPendingLocally]
  );

  // Cloud-first hydration from Shared Server Workspace Store + Firebase Firestore
  // Local IndexedDB / localStorage act strictly as an offline fallback/pending-edit cache
  // so fresh teams & matches created on Mobile ALWAYS appear immediately on PC!
  const hydrateFromCloud = useCallback(async () => {
    if (!uid) {
      setLoadStatus('error');
      setLoadError('No active Account ID found. Please sign in again.');
      return;
    }

    isHydratedRef.current = false;
    setLoadStatus('loading');
    setLoadError(null);
    setSyncStatus('syncing');

    // Wait for Firebase Auth to restore any persisted Google Sign-In session before querying Firestore
    try {
      await auth.authStateReady();
    } catch {
      // Continue safely
    }

    // Read local cache from canonical room ID, falling back to legacy mixed-case key if present
    const [idbCanonical, idbLegacy] = await Promise.all([
      loadWorkspaceFromIndexedDB(uid),
      legacyLocalUid ? loadWorkspaceFromIndexedDB(legacyLocalUid) : Promise.resolve(null),
    ]);
    const idbRaw = idbCanonical?.state ? idbCanonical : idbLegacy;
    const pending =
      loadPendingSync(uid, userLabelRef.current) ??
      (legacyLocalUid ? loadPendingSync(legacyLocalUid, userLabelRef.current) : null);
    const cached =
      loadFromLocalCache(uid, userLabelRef.current) ??
      (legacyLocalUid ? loadFromLocalCache(legacyLocalUid, userLabelRef.current) : null);
    const idbNormalized = idbRaw?.state
      ? normalizeLoadedState(idbRaw.state, uid, userLabelRef.current)
      : null;

    type LocalCandidate = {
      state: CricketSuiteState;
      pendingSync: boolean;
      baseRevision: number;
      allowDestructiveReset?: boolean;
      hasFullMedia: boolean;
    };

    const localCandidates: LocalCandidate[] = [];
    if (idbNormalized) {
      localCandidates.push({
        state: idbNormalized,
        pendingSync: Boolean(idbRaw?.pendingSync),
        baseRevision:
          typeof idbRaw?.baseRevision === 'number' && Number.isFinite(idbRaw.baseRevision)
            ? idbRaw.baseRevision
            : 0,
        allowDestructiveReset: Boolean(idbRaw?.allowDestructiveReset),
        hasFullMedia: true,
      });
    }
    if (pending?.state) {
      localCandidates.push({
        state: pending.state,
        pendingSync: true,
        baseRevision: pending.baseRevision,
        allowDestructiveReset: pending.allowDestructiveReset,
        hasFullMedia: false,
      });
    }
    if (cached) {
      localCandidates.push({
        state: cached,
        pendingSync: false,
        baseRevision: 0,
        hasFullMedia: false,
      });
    }

    localCandidates.sort((a, b) => {
      if (a.pendingSync !== b.pendingSync) return a.pendingSync ? -1 : 1;
      const revDiff = getRevision(b.state) - getRevision(a.state);
      if (revDiff !== 0) return revDiff;
      const tsDiff = getUpdatedAt(b.state) - getUpdatedAt(a.state);
      if (tsDiff !== 0) return tsDiff;
      if (a.hasFullMedia !== b.hasFullMedia) return a.hasFullMedia ? -1 : 1;
      return 0;
    });

    const bestLocal = localCandidates[0] ?? null;
    const hasVerifiedFirebase = Boolean(auth.currentUser?.emailVerified);

    // Fetch BOTH Shared Cloud Server Store AND Firebase Firestore in parallel
    const [serverResult, firestoreResult] = await Promise.all([
      fetchServerWorkspace(uid),
      hasVerifiedFirebase
        ? loadWorkspaceFromFirestore(uid, userLabelRef.current)
        : Promise.resolve(null),
    ]);

    const serverState =
      serverResult.ok && serverResult.state
        ? normalizeLoadedState(serverResult.state, uid, userLabelRef.current)
        : null;
    const firebaseState =
      firestoreResult?.ok && firestoreResult.state
        ? normalizeLoadedState(firestoreResult.state, uid, userLabelRef.current)
        : null;

    const anyCloudReachable = Boolean(serverResult.ok || firestoreResult?.ok);
    const firebaseError =
      hasVerifiedFirebase && firestoreResult && !firestoreResult.ok && !firestoreResult.authRequired
        ? firestoreResult.error || null
        : null;

    if (!anyCloudReachable) {
      const offlineFlag = Boolean(
        serverResult.offline ||
          firestoreResult?.offline ||
          (typeof navigator !== 'undefined' && !navigator.onLine)
      );
      const errMsg =
        serverResult.error ||
        firestoreResult?.error ||
        'Offline — showing saved local data until connection returns.';
      const safeErrMsg = toSafeErrorMessage(errMsg, 'Could not reach the cloud database right now.');
      setLastCloudError(safeErrMsg);

      if (bestLocal && (bestLocal.pendingSync || hasMeaningfulUserData(bestLocal.state))) {
        const offlineState = compactStateForPersistence({ ...bestLocal.state, uid });
        isHydratedRef.current = true;
        remoteRevisionRef.current = bestLocal.pendingSync
          ? bestLocal.baseRevision
          : getRevision(offlineState);
        remoteHasDataRef.current = hasMeaningfulUserData(offlineState);
        stateRef.current = offlineState;
        setState(offlineState);
        if (bestLocal.pendingSync) {
          pendingRecordRef.current = {
            state: offlineState,
            baseRevision: bestLocal.baseRevision,
            allowDestructiveReset: bestLocal.allowDestructiveReset,
            queuedAt: Date.now(),
          };
          setHasPendingSync(true);
        }
        setIsOffline(offlineFlag);
        setSyncStatus(offlineFlag ? 'offline' : 'error');
        setLoadStatus('offline-cache');
        setLoadError(safeErrMsg);
        return;
      }

      const fallbackBlank = createInitialCricketSuiteState(uid, userLabelRef.current);
      isHydratedRef.current = true;
      stateRef.current = fallbackBlank;
      setState(fallbackBlank);
      setIsOffline(offlineFlag);
      setSyncStatus(offlineFlag ? 'offline' : 'error');
      setLoadStatus('offline-cache');
      setLoadError(safeErrMsg);
      return;
    }

    // At least one cloud backend responded cleanly!
    setIsOffline(false);
    setCloudTargets({
      server: Boolean(serverResult.ok),
      firebase: Boolean(firestoreResult?.ok),
    });
    setLastCloudError(firebaseError ? toSafeErrorMessage(firebaseError, '') : null);

    // Combine Server + Firebase cloud states so NO team or match is ever lost across stores
    let cloudState: CricketSuiteState | null = null;
    let needsCrossCloudBackfill = false;

    if (serverState && firebaseState) {
      const serverTs = getUpdatedAt(serverState);
      const fsTs = getUpdatedAt(firebaseState);
      if (hasWorkspaceEntityDifference(serverState, firebaseState)) {
        const primary = serverTs >= fsTs ? serverState : firebaseState;
        const secondary = serverTs >= fsTs ? firebaseState : serverState;
        cloudState = mergeStatesNonDestructively(primary, secondary, uid);
        needsCrossCloudBackfill = true;
      } else {
        cloudState = serverTs >= fsTs ? serverState : firebaseState;
      }
    } else if (serverState) {
      cloudState = serverState;
      if (hasVerifiedFirebase && firestoreResult?.ok && !firestoreResult.exists) {
        needsCrossCloudBackfill = true;
      }
    } else if (firebaseState) {
      cloudState = firebaseState;
      if (serverResult.ok && !serverResult.exists) {
        needsCrossCloudBackfill = true;
      }
    }

    if (cloudState) {
      let resolvedState = compactStateForPersistence(cloudState);
      const remoteRev = getRevision(cloudState);
      remoteRevisionRef.current = remoteRev;
      remoteHasDataRef.current = hasMeaningfulUserData(cloudState);

      // CRITICAL: Only merge local data onto cloud when `bestLocal.pendingSync === true`
      // (actual unsynced offline edits made on THIS device). A non-pending browser cache
      // must NEVER hide or replace fresh cloud teams/matches created on another device!
      const hasUnsyncedLocalEdits =
        Boolean(bestLocal?.pendingSync) && hasMeaningfulUserData(bestLocal?.state);

      if (bestLocal && hasUnsyncedLocalEdits) {
        const isStrictLocalDescendant =
          bestLocal.baseRevision > 0 &&
          remoteRev <= bestLocal.baseRevision &&
          !hasWorkspaceEntityDifference(cloudState, bestLocal.state);

        if (isStrictLocalDescendant) {
          const restored = restoreMissingMedia(bestLocal.state, cloudState);
          resolvedState = compactStateForPersistence({
            ...restored,
            uid,
            revision: Math.max(remoteRev, getRevision(restored)) + 1,
            updatedAt: Math.max(Date.now(), getUpdatedAt(cloudState) + 1),
            lastModifiedByDevice: CLIENT_DEVICE_ID,
          });
        } else {
          resolvedState = mergeStatesNonDestructively(cloudState, bestLocal.state, uid);
        }

        const mergedRecord: PendingSyncRecord = {
          state: resolvedState,
          baseRevision: remoteRev,
          allowDestructiveReset: bestLocal.allowDestructiveReset,
          queuedAt: Date.now(),
        };
        pendingRecordRef.current = mergedRecord;
        savePendingSync(uid, mergedRecord);
        saveToLocalCache(uid, resolvedState);
        void saveWorkspaceToIndexedDB({
          uid,
          state: resolvedState,
          pendingSync: true,
          baseRevision: remoteRev,
          allowDestructiveReset: bestLocal.allowDestructiveReset,
          queuedAt: mergedRecord.queuedAt,
          updatedAt: Date.now(),
        });
        isHydratedRef.current = true;
        stateRef.current = resolvedState;
        setState(resolvedState);
        setLoadStatus('ready');
        setHasPendingSync(true);
        void flushPendingToCloud(mergedRecord);
        return;
      }

      // Restore any cached local logo data URIs without altering cloud entities
      if (bestLocal?.state) {
        resolvedState = compactStateForPersistence(
          restoreMissingMedia(resolvedState, bestLocal.state)
        );
      }
      // Never let a stale cloud snapshot revert a theme explicitly selected more recently
      resolvedState = preserveNewerTheme(resolvedState, bestLocal?.state, uid);

      isHydratedRef.current = true;
      stateRef.current = resolvedState;
      setState(resolvedState);
      saveToLocalCache(uid, resolvedState);
      void saveWorkspaceToIndexedDB({
        uid,
        state: resolvedState,
        pendingSync: false,
        baseRevision: getRevision(resolvedState),
        queuedAt: 0,
        updatedAt: Date.now(),
      });
      setLoadStatus('ready');
      setLastCloudSavedAt(getUpdatedAt(resolvedState) || Date.now());

      if (needsCrossCloudBackfill) {
        const backfillRecord: PendingSyncRecord = {
          state: resolvedState,
          baseRevision: remoteRev,
          queuedAt: Date.now(),
        };
        pendingRecordRef.current = backfillRecord;
        setHasPendingSync(true);
        void flushPendingToCloud(backfillRecord);
      } else {
        pendingRecordRef.current = null;
        savePendingSync(uid, null);
        setHasPendingSync(false);
        setSyncStatus('synced');
      }
      return;
    }

    // Cloud confirmed NO saved workspace exists yet for this ID.
    // 1. Recover from IndexedDB / localStorage if this device has previously created teams/matches
    //    and immediately upload them to cloud so PC can see them right away!
    if (bestLocal && hasMeaningfulUserData(bestLocal.state)) {
      const compactedRecovery = compactStateForPersistence({
        ...bestLocal.state,
        uid,
        revision: Math.max(1, getRevision(bestLocal.state)),
        updatedAt: Math.max(Date.now(), getUpdatedAt(bestLocal.state)),
        lastModifiedByDevice: CLIENT_DEVICE_ID,
      });
      const recoveryRecord: PendingSyncRecord = {
        state: compactedRecovery,
        baseRevision: 0,
        queuedAt: Date.now(),
      };
      pendingRecordRef.current = recoveryRecord;
      savePendingSync(uid, recoveryRecord);
      saveToLocalCache(uid, compactedRecovery);
      void saveWorkspaceToIndexedDB({
        uid,
        state: compactedRecovery,
        pendingSync: true,
        baseRevision: 0,
        queuedAt: recoveryRecord.queuedAt,
        updatedAt: Date.now(),
      });
      isHydratedRef.current = true;
      remoteRevisionRef.current = 0;
      remoteHasDataRef.current = false;
      stateRef.current = compactedRecovery;
      setState(compactedRecovery);
      setLoadStatus('ready');
      setHasPendingSync(true);
      void flushPendingToCloud(recoveryRecord);
      return;
    }

    // 2. One-time silent read-only migration from legacy Supabase if readable (ZERO Supabase writes)
    try {
      const legacy = await fetchLegacySupabaseReadOnly(uid, userLabelRef.current);
      if (legacy.ok && legacy.state && hasMeaningfulUserData(legacy.state)) {
        const migrated = compactStateForPersistence({
          ...legacy.state,
          uid,
          revision: Math.max(1, getRevision(legacy.state)),
          updatedAt: Math.max(Date.now(), getUpdatedAt(legacy.state)),
          lastModifiedByDevice: CLIENT_DEVICE_ID,
        });
        const migrationRecord: PendingSyncRecord = {
          state: migrated,
          baseRevision: 0,
          queuedAt: Date.now(),
        };
        pendingRecordRef.current = migrationRecord;
        savePendingSync(uid, migrationRecord);
        saveToLocalCache(uid, migrated);
        void saveWorkspaceToIndexedDB({
          uid,
          state: migrated,
          pendingSync: true,
          baseRevision: 0,
          queuedAt: migrationRecord.queuedAt,
          updatedAt: Date.now(),
        });
        isHydratedRef.current = true;
        remoteRevisionRef.current = 0;
        remoteHasDataRef.current = false;
        stateRef.current = migrated;
        setState(migrated);
        setLoadStatus('ready');
        setHasPendingSync(true);
        void flushPendingToCloud(migrationRecord);
        return;
      }
    } catch {
      // Ignore legacy Supabase read failures completely
    }

    const freshBlank = createInitialCricketSuiteState(uid, userLabelRef.current);
    isHydratedRef.current = true;
    remoteRevisionRef.current = 0;
    remoteHasDataRef.current = false;
    stateRef.current = freshBlank;
    setState(freshBlank);
    setLoadStatus('ready');
    setHasPendingSync(false);
    setSyncStatus('synced');
  }, [uid, legacyLocalUid, flushPendingToCloud]);

  // Run initial cloud hydration whenever authenticated `uid` changes
  useEffect(() => {
    void hydrateFromCloud();
    return () => {
      isHydratedRef.current = false;
      if (pushTimerRef.current) {
        window.clearTimeout(pushTimerRef.current);
        pushTimerRef.current = null;
      }
      if (retryPushTimerRef.current) {
        window.clearTimeout(retryPushTimerRef.current);
        retryPushTimerRef.current = null;
      }
      if (localCacheTimerRef.current) {
        window.clearTimeout(localCacheTimerRef.current);
        localCacheTimerRef.current = null;
      }
      if (sseRetryTimerRef.current) {
        window.clearTimeout(sseRetryTimerRef.current);
        sseRetryTimerRef.current = null;
      }
      if (sbRetryTimerRef.current) {
        window.clearTimeout(sbRetryTimerRef.current);
        sbRetryTimerRef.current = null;
      }
      if (sbTableTimerRef.current) {
        window.clearTimeout(sbTableTimerRef.current);
        sbTableTimerRef.current = null;
      }
      if (fsLiveRetryTimerRef.current) {
        window.clearTimeout(fsLiveRetryTimerRef.current);
        fsLiveRetryTimerRef.current = null;
      }
      if (fsLiveCoalesceTimerRef.current) {
        window.clearTimeout(fsLiveCoalesceTimerRef.current);
        fsLiveCoalesceTimerRef.current = null;
      }
    };
  }, [hydrateFromCloud]);

  // Eagerly pre-connect Supabase Realtime WebSocket when room loads so the very first tap fires in <25ms
  useEffect(() => {
    if (!uid) return;
    warmSupabaseRoomChannel(uid);
  }, [uid]);

  // Automatic zero-debounce push to Express Real-Time SSE Hub (works without popups on all devices!)
  const flushRealtimeQueue = useCallback(async () => {
    if (!uid || !isHydratedRef.current) return;
    if (sseInFlightRef.current) {
      // Fast safety unlock if a mobile browser stalled a network promise for >3.5s
      if (Date.now() - sseInFlightStartedAtRef.current < 3_500) {
        return;
      }
      sseInFlightRef.current = false;
    }

    const nextItem = sseQueuedCommitRef.current;
    if (!nextItem) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setFirestoreStatus('offline');
      return;
    }

    if (sseRetryTimerRef.current) {
      window.clearTimeout(sseRetryTimerRef.current);
      sseRetryTimerRef.current = null;
    }

    sseQueuedCommitRef.current = null;
    sseInFlightRef.current = true;
    sseInFlightStartedAtRef.current = Date.now();
    if (!sbConnectedRef.current) {
      setFirestoreStatus('syncing');
    }

    let succeeded = false;
    try {
      const res = await pushRealtimeScoreboardUpdate({
        roomId: uid,
        state: nextItem.state,
        actionId: nextItem.actionId,
        deviceId: CLIENT_DEVICE_ID,
        forceReset: nextItem.forceReset,
      });

      if (res.ok) {
        succeeded = true;
        lastCommittedActionIdRef.current = nextItem.actionId;
        sseConnectedRef.current = true;
        if (typeof res.revision === 'number') {
          remoteRevisionRef.current = Math.max(remoteRevisionRef.current, res.revision);
        }
        setLastSyncedAt(res.updatedAt ?? Date.now());
        setLastSyncSource(sbConnectedRef.current ? 'both' : 'sse');
        if (typeof res.latencyMs === 'number' && !sbConnectedRef.current) {
          setLastSyncLatencyMs(res.latencyMs);
        }
        if (!sseQueuedCommitRef.current && !sbQueuedCommitRef.current) {
          setFirestoreStatus('connected');
        }
      } else if (res.offline) {
        if (!sseQueuedCommitRef.current) {
          sseQueuedCommitRef.current = nextItem;
        }
        sseConnectedRef.current = false;
        setFirestoreStatus('offline');
      } else {
        if (!sseQueuedCommitRef.current) {
          sseQueuedCommitRef.current = nextItem;
        }
        sseConnectedRef.current = false;
        setFirestoreStatus(sbConnectedRef.current ? 'connected' : 'reconnecting');
        sseRetryTimerRef.current = window.setTimeout(() => {
          sseRetryTimerRef.current = null;
          if (sseQueuedCommitRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
            void flushRealtimeQueue();
          }
        }, 350);
      }
    } finally {
      sseInFlightRef.current = false;
      // Always drain newly queued score updates immediately after a successful push,
      // or quickly retry if a newer ball was tapped while a failed push was in flight.
      if (
        sseQueuedCommitRef.current &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        if (succeeded) {
          void flushRealtimeQueue();
        } else if (!sseRetryTimerRef.current) {
          sseRetryTimerRef.current = window.setTimeout(() => {
            sseRetryTimerRef.current = null;
            if (sseQueuedCommitRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
              void flushRealtimeQueue();
            }
          }, 350);
        }
      }
    }
  }, [uid]);

  // Background durable Postgres `live_scoreboards` table persistence — completely decoupled
  // from instant WebSocket Broadcast so slow HTTP DB writes NEVER delay live OBS/vMix updates!
  const flushSupabaseQueue = useCallback(async () => {
    if (!uid || !isHydratedRef.current) return;
    if (sbInFlightRef.current) {
      if (Date.now() - sbInFlightStartedAtRef.current < 4_500) {
        return;
      }
      sbInFlightRef.current = false;
    }

    const nextItem = sbQueuedCommitRef.current;
    if (!nextItem) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setFirestoreStatus('offline');
      return;
    }

    if (sbRetryTimerRef.current) {
      window.clearTimeout(sbRetryTimerRef.current);
      sbRetryTimerRef.current = null;
    }

    sbQueuedCommitRef.current = null;
    sbInFlightRef.current = true;
    sbInFlightStartedAtRef.current = Date.now();

    let succeeded = false;
    try {
      const res = await upsertSupabaseScoreboardSnapshot({
        roomId: uid,
        state: nextItem.state,
        actionId: nextItem.actionId,
        deviceId: CLIENT_DEVICE_ID,
        forceReset: nextItem.forceReset,
      });

      if (res.ok) {
        succeeded = true;
        lastCommittedActionIdRef.current = nextItem.actionId;
        sbConnectedRef.current = true;
        remoteRevisionRef.current = Math.max(remoteRevisionRef.current, res.revision);
        setLastSyncedAt(res.updatedAt || Date.now());
        setLastSyncSource(sseConnectedRef.current ? 'both' : 'supabase');
        if (!sbQueuedCommitRef.current && !sseQueuedCommitRef.current) {
          setFirestoreStatus('connected');
        }
      } else if (res.restricted) {
        // Project currently quota-restricted: avoid retry spam while Broadcast + Express SSE keep live sync instant
        sbConnectedRef.current = false;
      } else if (res.offline) {
        if (!sbQueuedCommitRef.current) {
          sbQueuedCommitRef.current = nextItem;
        }
        sbConnectedRef.current = false;
        setFirestoreStatus('offline');
      } else {
        if (!sbQueuedCommitRef.current) {
          sbQueuedCommitRef.current = nextItem;
        }
        sbRetryTimerRef.current = window.setTimeout(() => {
          sbRetryTimerRef.current = null;
          if (sbQueuedCommitRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
            void flushSupabaseQueue();
          }
        }, 700);
      }
    } finally {
      sbInFlightRef.current = false;
      if (
        sbQueuedCommitRef.current &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        if (succeeded) {
          void flushSupabaseQueue();
        } else if (!sbRetryTimerRef.current) {
          sbRetryTimerRef.current = window.setTimeout(() => {
            sbRetryTimerRef.current = null;
            if (sbQueuedCommitRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
              void flushSupabaseQueue();
            }
          }, 700);
        }
      }
    }
  }, [uid]);

  // CLOUD MIRROR: Firebase Firestore `/liveScoreboards/{ROOM}` so vMix overlays read the exact same live path
  const flushFirestoreLiveQueue = useCallback(async () => {
    if (!uid || !isHydratedRef.current) return;
    if (!auth.currentUser || !auth.currentUser.emailVerified) {
      fsLiveQueuedCommitRef.current = null;
      return;
    }
    if (fsLiveInFlightRef.current) {
      if (Date.now() - fsLiveInFlightStartedAtRef.current < 4_500) {
        return;
      }
      fsLiveInFlightRef.current = false;
    }

    const nextItem = fsLiveQueuedCommitRef.current;
    if (!nextItem) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    if (fsLiveRetryTimerRef.current) {
      window.clearTimeout(fsLiveRetryTimerRef.current);
      fsLiveRetryTimerRef.current = null;
    }

    fsLiveQueuedCommitRef.current = null;
    fsLiveInFlightRef.current = true;
    fsLiveInFlightStartedAtRef.current = Date.now();

    let succeeded = false;
    try {
      const res = await commitLiveScoreboardTransaction({
        roomId: uid,
        state: nextItem.state,
        actionId: nextItem.actionId,
        deviceId: CLIENT_DEVICE_ID,
      });
      if (res.ok) {
        succeeded = true;
        fsLiveConnectedRef.current = true;
        lastCommittedActionIdRef.current = nextItem.actionId;
        if (typeof res.committedRevision === 'number') {
          remoteRevisionRef.current = Math.max(remoteRevisionRef.current, res.committedRevision);
        }
        setLastSyncedAt(Date.now());
        if (!sbConnectedRef.current && !sseConnectedRef.current) {
          setLastSyncSource('firestore');
          if (typeof res.latencyMs === 'number') {
            setLastSyncLatencyMs(res.latencyMs);
          }
          setFirestoreStatus('connected');
        }
      } else if (res.permissionDenied) {
        fsLiveConnectedRef.current = false;
      } else if (!res.offline) {
        if (!fsLiveQueuedCommitRef.current) {
          fsLiveQueuedCommitRef.current = nextItem;
        }
        fsLiveRetryTimerRef.current = window.setTimeout(() => {
          fsLiveRetryTimerRef.current = null;
          if (fsLiveQueuedCommitRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
            void flushFirestoreLiveQueue();
          }
        }, 800);
      }
    } finally {
      fsLiveInFlightRef.current = false;
      if (
        fsLiveQueuedCommitRef.current &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        if (succeeded) {
          void flushFirestoreLiveQueue();
        } else if (!fsLiveRetryTimerRef.current) {
          fsLiveRetryTimerRef.current = window.setTimeout(() => {
            fsLiveRetryTimerRef.current = null;
            if (fsLiveQueuedCommitRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
              void flushFirestoreLiveQueue();
            }
          }, 800);
        }
      }
    }
  }, [uid]);

  const enqueueLiveCommit = useCallback(
    (nextState: CricketSuiteState, actionId: string, forceReset = false) => {
      if (!uid || !isHydratedRef.current) return;
      trackLocalActionId(actionId);

      // Build lean snapshot ONCE (~4-8 KB) and fire Supabase WebSocket Broadcast immediately (0ms, zero lock!)
      const leanSnapshot = buildSupabaseScoreboardSnapshot({
        state: nextState,
        roomId: uid,
        actionId,
        deviceId: CLIENT_DEVICE_ID,
        forceReset,
      });

      // 1A. INSTANT PRIMARY (0ms): Fire-and-forget Supabase Realtime WebSocket Broadcast (NEVER waits on Postgres!)
      void broadcastSupabaseScoreboardInstant({
        roomId: uid,
        state: nextState,
        actionId,
        deviceId: CLIENT_DEVICE_ID,
        forceReset,
        prebuiltSnapshot: leanSnapshot,
      }).then((res) => {
        if (res.ok) {
          lastCommittedActionIdRef.current = actionId;
          sbConnectedRef.current = true;
          remoteRevisionRef.current = Math.max(remoteRevisionRef.current, res.revision);
          setLastSyncedAt(res.updatedAt || Date.now());
          setLastSyncSource(sseConnectedRef.current ? 'both' : 'supabase');
          setLastSyncLatencyMs(res.latencyMs);
          setFirestoreStatus('connected');
        }
      });

      // 1B. DURABLE BACKGROUND: Coalesced Supabase Postgres table upsert (350ms latest-wins) for cold starts/reloads
      sbQueuedCommitRef.current = { state: nextState, actionId, forceReset };
      if (forceReset) {
        if (sbTableTimerRef.current) {
          window.clearTimeout(sbTableTimerRef.current);
          sbTableTimerRef.current = null;
        }
        void flushSupabaseQueue();
      } else if (!sbTableTimerRef.current) {
        sbTableTimerRef.current = window.setTimeout(() => {
          sbTableTimerRef.current = null;
          void flushSupabaseQueue();
        }, 350);
      }

      // 2. INSTANT FALLBACK (0ms): Express Real-Time SSE Hub so scoreboards never stall
      sseQueuedCommitRef.current = { state: nextState, actionId, forceReset };
      void flushRealtimeQueue();

      // 3. CLOUD REAL-TIME MIRROR: Firebase Firestore `/liveScoreboards/{ROOM}` (120ms micro-coalesce prevents per-doc contention)
      if (auth.currentUser?.emailVerified) {
        fsLiveQueuedCommitRef.current = { state: nextState, actionId };
        if (forceReset) {
          if (fsLiveCoalesceTimerRef.current) {
            window.clearTimeout(fsLiveCoalesceTimerRef.current);
            fsLiveCoalesceTimerRef.current = null;
          }
          void flushFirestoreLiveQueue();
        } else if (!fsLiveCoalesceTimerRef.current) {
          fsLiveCoalesceTimerRef.current = window.setTimeout(() => {
            fsLiveCoalesceTimerRef.current = null;
            void flushFirestoreLiveQueue();
          }, 120);
        }
      }
    },
    [uid, trackLocalActionId, flushSupabaseQueue, flushFirestoreLiveQueue, flushRealtimeQueue]
  );

  // Track Firebase Auth state for Workspace / Tournament persistence (Score Control stays on Supabase!)
  const prevAuthUidRef = useRef<string | null>(auth.currentUser?.uid ?? null);
  useEffect(() => {
    const unsubscribe = subscribeFirebaseAuth((user) => {
      setFirebaseUser(user);
      const nextAuthUid = user?.emailVerified ? user.uid : null;
      const authChangedToSignedIn = Boolean(nextAuthUid) && nextAuthUid !== prevAuthUidRef.current;
      prevAuthUidRef.current = nextAuthUid;

      if (authChangedToSignedIn && uid) {
        clearWorkspaceSyncCache(uid);
        clearLiveFirestoreCache(uid);
        if (
          !isHydratedRef.current ||
          (!pendingRecordRef.current && lastLocalMutationAtRef.current === 0)
        ) {
          void hydrateFromCloud();
        } else if (isHydratedRef.current) {
          fsLiveQueuedCommitRef.current = {
            state: stateRef.current,
            actionId: generateActionId('fs_auth'),
          };
          void flushFirestoreLiveQueue();
        }
      }
    });
    return unsubscribe;
  }, [uid, hydrateFromCloud, flushFirestoreLiveQueue]);

  // Immediately push hydrated state to Supabase Realtime + SSE hub on load so open OBS/vMix overlays sync instantly
  useEffect(() => {
    if ((loadStatus === 'ready' || loadStatus === 'offline-cache') && uid && isHydratedRef.current) {
      enqueueLiveCommit(stateRef.current, generateActionId('hydrate'));
    }
  }, [loadStatus, uid, enqueueLiveCommit]);

  const connectFirebaseLive = useCallback(async () => {
    try {
      const user = await signInWithGooglePopup();
      setFirebaseUser(user);
      if (user?.emailVerified && uid) {
        clearWorkspaceSyncCache(uid);
        clearLiveFirestoreCache(uid);
        await hydrateFromCloud();
      }
      return { ok: true as const, user };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Google Sign-In was cancelled.',
      };
    }
  }, [uid, hydrateFromCloud]);

  const disconnectFirebaseLive = useCallback(async () => {
    await signOutFirebaseAuth();
    clearWorkspaceSyncCache(uid);
    clearLiveFirestoreCache(uid);
  }, [uid]);

  // Automatic real-time listener for multi-device scorer sync (Supabase Realtime primary + SSE fallback)
  useEffect(() => {
    if (!uid) return;
    let mounted = true;

    const applyIncomingLiveSnapshot = (
      snap: Parameters<typeof applyCompactLiveSnapshotToSuiteState>[1],
      source: 'supabase' | 'sse'
    ) => {
      if (!mounted || !isHydratedRef.current) return;
      // CRITICAL: Unconditionally ignore our own browser tab's echo!
      if (
        snap.deviceId === CLIENT_DEVICE_ID ||
        (snap.actionId &&
          (snap.actionId === lastCommittedActionIdRef.current ||
            recentLocalActionIdsRef.current.has(snap.actionId)))
      ) {
        return;
      }
      // Do not let an in-flight background snapshot clobber an active local scoring tap
      if (
        (sbInFlightRef.current ||
          Boolean(sbQueuedCommitRef.current) ||
          sseInFlightRef.current ||
          Boolean(sseQueuedCommitRef.current)) &&
        snap.revision <= getRevision(stateRef.current)
      ) {
        return;
      }
      setState((prev) => {
        const currentRev = getRevision(prev);
        if (snap.revision < currentRev && currentRev > 0) {
          return prev;
        }
        const merged = applyCompactLiveSnapshotToSuiteState(prev, snap, uid);
        stateRef.current = merged;
        remoteRevisionRef.current = Math.max(remoteRevisionRef.current, getRevision(merged));
        remoteHasDataRef.current =
          remoteHasDataRef.current || hasMeaningfulUserData(merged);
        saveToLocalCache(uid, merged);
        try {
          channelRef.current?.postMessage(merged);
        } catch {
          // ignore
        }
        return merged;
      });
      setLastSyncedAt(snap.updatedAt || Date.now());
      setLastSyncSource(source);
    };

    const unsubscribeSupabase = subscribeSupabaseScoreboard({
      roomId: uid,
      onStatusChange: (status) => {
        if (!mounted) return;
        sbConnectedRef.current = status === 'connected';
        if (status === 'connected') {
          setFirestoreStatus(sbInFlightRef.current ? 'syncing' : 'connected');
          if (sbQueuedCommitRef.current) {
            void flushSupabaseQueue();
          }
        } else if (!sseConnectedRef.current) {
          setFirestoreStatus(status);
        }
      },
      onSnapshot: (snap) => {
        sbConnectedRef.current = true;
        applyIncomingLiveSnapshot(snap, 'supabase');
      },
    });

    const unsubscribeStream = subscribeRealtimeScoreboardStream({
      roomId: uid,
      onStatusChange: (status) => {
        if (!mounted) return;
        sseConnectedRef.current = status === 'connected';
        if (status === 'connected') {
          setFirestoreStatus(sseInFlightRef.current ? 'syncing' : 'connected');
          if (sseQueuedCommitRef.current) {
            void flushRealtimeQueue();
          }
        } else if (!sbConnectedRef.current) {
          setFirestoreStatus(status);
        }
      },
      onSnapshot: (snap) => {
        applyIncomingLiveSnapshot(snap, 'sse');
      },
    });

    return () => {
      mounted = false;
      unsubscribeSupabase();
      unsubscribeStream();
    };
  }, [uid, flushSupabaseQueue, flushRealtimeQueue]);

  // Same-browser instant cross-tab sync (Dashboard <-> /overlay?id=<access_id>)
  useEffect(() => {
    if (!uid || typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(`${CHANNEL_PREFIX}${uid.toUpperCase()}`);
    channelRef.current = ch;

    ch.onmessage = (evt) => {
      if (!isHydratedRef.current) return;
      const incoming = normalizeLoadedState(
        evt.data as Partial<CricketSuiteState> | undefined,
        uid,
        userLabelRef.current
      );
      if (!incoming) return;
      setState((prev) => {
        if (!shouldAcceptRemoteUpdate(incoming, prev)) return prev;
        const themeSafe = preserveNewerTheme(incoming, prev, uid);
        stateRef.current = themeSafe;
        remoteRevisionRef.current = Math.max(remoteRevisionRef.current, getRevision(themeSafe));
        remoteHasDataRef.current =
          remoteHasDataRef.current || hasMeaningfulUserData(themeSafe);
        saveToLocalCache(uid, themeSafe);
        return themeSafe;
      });
    };

    return () => {
      ch.close();
      channelRef.current = null;
    };
  }, [uid, shouldAcceptRemoteUpdate]);

  // Multi-device workspace sync:
  // 1. Real-time Server Workspace SSE stream (/api/workspace-sync/:ROOM/stream) for ALL Access-ID devices
  // 2. Firebase Firestore revision listener (/cricketWorkspaces/:ROOM) when signed into Google
  // 3. Reconnect, tab-visibility, and window-focus reconciliation
  useEffect(() => {
    if (!uid) return;
    let mounted = true;

    const applyIncomingRemote = (
      rawPayload: Partial<CricketSuiteState> | null | undefined,
      fromServerHub = false
    ) => {
      if (!mounted || !isHydratedRef.current) return;
      const incoming = normalizeLoadedState(
        rawPayload,
        uid,
        userLabelRef.current
      );
      if (!incoming) return;

      const activePending =
        pendingRecordRef.current ?? loadPendingSync(uid, userLabelRef.current);

      let applied = false;
      setState((prev) => {
        if (activePending) {
          if (incoming.lastModifiedByDevice === CLIENT_DEVICE_ID) {
            return prev;
          }
          if (
            getRevision(incoming) <= getRevision(prev) &&
            !hasWorkspaceEntityDifference(incoming, prev)
          ) {
            return prev;
          }
          applied = true;
          const merged = mergeStatesNonDestructively(incoming, prev, uid);
          const mergedRecord: PendingSyncRecord = {
            state: merged,
            baseRevision: Math.max(getRevision(incoming), getRevision(prev)),
            queuedAt: Date.now(),
          };
          pendingRecordRef.current = mergedRecord;
          savePendingSync(uid, mergedRecord);
          saveToLocalCache(uid, merged);
          void flushPendingToCloud(mergedRecord);
          return merged;
        }

        if (!shouldAcceptRemoteUpdate(incoming, prev, fromServerHub)) return prev;
        applied = true;
        const withLocalMedia = preserveNewerTheme(
          restoreMissingMedia(incoming, prev),
          prev,
          uid
        );
        remoteRevisionRef.current = Math.max(
          remoteRevisionRef.current,
          getRevision(withLocalMedia)
        );
        remoteHasDataRef.current =
          remoteHasDataRef.current || hasMeaningfulUserData(withLocalMedia);
        saveToLocalCache(uid, withLocalMedia);
        void saveWorkspaceToIndexedDB({
          uid,
          state: withLocalMedia,
          pendingSync: false,
          baseRevision: getRevision(withLocalMedia),
          queuedAt: 0,
          updatedAt: Date.now(),
        });
        try {
          channelRef.current?.postMessage(withLocalMedia);
        } catch {
          // ignore
        }
        return withLocalMedia;
      });
      if (applied && !activePending) {
        setSyncStatus('synced');
        setLastCloudSavedAt(Date.now());
        setLastSyncedAt(Date.now());
        setIsOffline(false);
      }
    };

    const pullLatestFromCloud = async () => {
      if (!mounted || !isHydratedRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;

      // Never run a background focus/visibility pull while active local scoring edits are in flight
      if (
        pendingRecordRef.current ||
        loadPendingSync(uid, userLabelRef.current) ||
        sseInFlightRef.current ||
        Boolean(sseQueuedCommitRef.current)
      ) {
        if (pendingRecordRef.current || loadPendingSync(uid, userLabelRef.current)) {
          await flushPendingToCloud();
        }
        return;
      }
      if (Date.now() - lastLocalMutationAtRef.current < 2500) {
        return;
      }

      const fetchStartedAt = Date.now();
      const [serverRes, fsRes] = await Promise.all([
        fetchServerWorkspace(uid),
        auth.currentUser?.emailVerified
          ? loadWorkspaceFromFirestore(uid, userLabelRef.current)
          : Promise.resolve(null),
      ]);
      if (!mounted) return;

      // Abort applying background pull if the scorer tapped a ball while this fetch was in flight
      if (
        lastLocalMutationAtRef.current >= fetchStartedAt ||
        pendingRecordRef.current ||
        sseInFlightRef.current ||
        Boolean(sseQueuedCommitRef.current)
      ) {
        return;
      }

      if (serverRes.ok && serverRes.state && fsRes?.ok && fsRes.state) {
        const newer =
          getUpdatedAt(serverRes.state) >= getUpdatedAt(fsRes.state)
            ? serverRes.state
            : fsRes.state;
        applyIncomingRemote(newer, true);
      } else if (serverRes.ok && serverRes.state) {
        applyIncomingRemote(serverRes.state, true);
      } else if (fsRes?.ok && fsRes.state) {
        applyIncomingRemote(fsRes.state, true);
      }
    };

    // 1. Real-time Server Workspace SSE stream (delivers Mobile teams & matches to PC instantly!)
    const unsubscribeServerWorkspace = subscribeServerWorkspaceStream({
      roomId: uid,
      onWorkspace: (evt) => {
        if (!mounted || !isHydratedRef.current) return;
        if (evt.deviceId && evt.deviceId === CLIENT_DEVICE_ID) return;
        applyIncomingRemote(
          {
            ...evt.workspace,
            revision: evt.revision,
            updatedAt: evt.updatedAt,
            lastModifiedByDevice: evt.deviceId || evt.workspace.lastModifiedByDevice,
          },
          true
        );
      },
    });

    // 2. Listen to Firebase `/cricketWorkspaces/{ROOM}` revision updates for cross-device sync
    const unsubscribeWorkspace = firebaseUser?.emailVerified
      ? subscribeWorkspaceRevision({
          roomId: uid,
          onRemoteChange: ({ revision, deviceId, updatedAtMs }) => {
            if (!mounted || !isHydratedRef.current) return;
            if (deviceId === CLIENT_DEVICE_ID) return;
            if (
              revision !== remoteRevisionRef.current ||
              revision > getRevision(stateRef.current) ||
              updatedAtMs > getUpdatedAt(stateRef.current)
            ) {
              void pullLatestFromCloud();
            }
          },
        })
      : () => {};

    const onOnline = () => {
      setIsOffline(false);
      wasOfflineRef.current = true;
      setFirestoreStatus('reconnecting');
      if (sbQueuedCommitRef.current) {
        void flushSupabaseQueue();
      }
      if (fsLiveQueuedCommitRef.current) {
        void flushFirestoreLiveQueue();
      }
      if (sseQueuedCommitRef.current) {
        void flushRealtimeQueue();
      } else if (!sbQueuedCommitRef.current && isHydratedRef.current) {
        enqueueLiveCommit(stateRef.current, generateActionId('reconnect'));
      }
      if (!isHydratedRef.current) {
        void hydrateFromCloud();
      } else if (pendingRecordRef.current || loadPendingSync(uid, userLabelRef.current)) {
        void flushPendingToCloud();
      } else {
        void pullLatestFromCloud();
      }
    };

    const onOffline = () => {
      setIsOffline(true);
      wasOfflineRef.current = true;
      setSyncStatus('offline');
      sseConnectedRef.current = false;
      sbConnectedRef.current = false;
      setFirestoreStatus('offline');
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (localCacheTimerRef.current) {
          window.clearTimeout(localCacheTimerRef.current);
          localCacheTimerRef.current = null;
          saveToLocalCache(uid, stateRef.current);
        }
        if (pushTimerRef.current) {
          window.clearTimeout(pushTimerRef.current);
          pushTimerRef.current = null;
          if (pendingRecordRef.current) {
            persistPendingLocally(pendingRecordRef.current);
          }
          void flushPendingToCloud();
        }
        if (sbTableTimerRef.current) {
          window.clearTimeout(sbTableTimerRef.current);
          sbTableTimerRef.current = null;
        }
        if (sbQueuedCommitRef.current) {
          void flushSupabaseQueue();
        }
        if (fsLiveCoalesceTimerRef.current) {
          window.clearTimeout(fsLiveCoalesceTimerRef.current);
          fsLiveCoalesceTimerRef.current = null;
        }
        if (fsLiveQueuedCommitRef.current) {
          void flushFirestoreLiveQueue();
        }
        if (sseQueuedCommitRef.current) {
          void flushRealtimeQueue();
        }
      } else if (document.visibilityState === 'visible') {
        warmSupabaseRoomChannel(uid);
        if (sbQueuedCommitRef.current) {
          void flushSupabaseQueue();
        }
        if (sseQueuedCommitRef.current) {
          void flushRealtimeQueue();
        }
        // Always check latest shared cloud workspace when returning to tab
        void pullLatestFromCloud();
      }
    };

    const onWindowFocus = () => {
      void pullLatestFromCloud();
    };

    const onPageHide = () => {
      if (localCacheTimerRef.current) {
        window.clearTimeout(localCacheTimerRef.current);
        localCacheTimerRef.current = null;
      }
      saveToLocalCache(uid, stateRef.current);
      if (pushTimerRef.current) {
        window.clearTimeout(pushTimerRef.current);
        pushTimerRef.current = null;
      }
      if (pendingRecordRef.current) {
        persistPendingLocally(pendingRecordRef.current);
      }
      if (sbTableTimerRef.current) {
        window.clearTimeout(sbTableTimerRef.current);
        sbTableTimerRef.current = null;
        void flushSupabaseQueue();
      }
      if (pendingRecordRef.current || loadPendingSync(uid, userLabelRef.current)) {
        void flushPendingToCloud();
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('focus', onWindowFocus);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      mounted = false;
      unsubscribeServerWorkspace();
      unsubscribeWorkspace();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('focus', onWindowFocus);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onPageHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    uid,
    firebaseUser,
    shouldAcceptRemoteUpdate,
    flushPendingToCloud,
    hydrateFromCloud,
    flushRealtimeQueue,
    flushSupabaseQueue,
    flushFirestoreLiveQueue,
    enqueueLiveCommit,
    persistPendingLocally,
  ]);

  // Optimistic local UI update + instant zero-debounce SSE live push + IndexedDB & cloud save
  const updateState = useCallback(
    (
      updater: (prev: CricketSuiteState) => CricketSuiteState,
      options?: { actionId?: string }
    ) => {
      if (!uid || !isHydratedRef.current) return;

      const prev = stateRef.current;
      const nextRaw = updater(prev);
      if (nextRaw === prev) return;

      const nowMs = Date.now();
      const themeChanged =
        nextRaw.user.userTheme !== prev.user.userTheme ||
        Boolean(nextRaw.user.customThemeColors?.enabled) !==
          Boolean(prev.user.customThemeColors?.enabled);
      const nextThemeUpdatedAt = themeChanged
        ? nowMs
        : Math.max(
            0,
            Number(nextRaw.user.userThemeUpdatedAt) ||
              Number(prev.user.userThemeUpdatedAt) ||
              Number(prev.overlay.themeUpdatedAt) ||
              0
          );

      const baseRev = Math.max(remoteRevisionRef.current, getRevision(prev));
      const actionId = options?.actionId || generateActionId('upd');
      const nextRevision = baseRev + 1;
      const next: CricketSuiteState = compactStateForPersistence({
        ...nextRaw,
        version: 2,
        uid,
        revision: nextRevision,
        updatedAt: nowMs,
        lastModifiedByDevice: CLIENT_DEVICE_ID,
        user: {
          ...nextRaw.user,
          userThemeUpdatedAt: nextThemeUpdatedAt || undefined,
        },
        overlay: {
          ...nextRaw.overlay,
          themeUpdatedAt: nextThemeUpdatedAt || undefined,
        },
      });

      if (themeChanged && nextThemeUpdatedAt > 0) {
        saveLockedTheme(uid, next.user.userTheme, nextThemeUpdatedAt);
      }

      const matchCompletionChanged = next.matches.some((nm) => {
        const pm = prev.matches.find((m) => m.id === nm.id);
        if (!pm) return true;
        return (
          nm.status !== pm.status ||
          Boolean(nm.matchCompletedConfirmed) !== Boolean(pm.matchCompletedConfirmed) ||
          Boolean(nm.innings[0]?.completed) !== Boolean(pm.innings[0]?.completed) ||
          Boolean(nm.innings[1]?.completed) !== Boolean(pm.innings[1]?.completed)
        );
      });

      const isImmediateFlush =
        themeChanged ||
        next.matches.length !== prev.matches.length ||
        next.tournaments.length !== prev.tournaments.length ||
        next.teams.length !== prev.teams.length ||
        next.activeMatchId !== prev.activeMatchId ||
        matchCompletionChanged;

      // Update ref & React state synchronously so back-to-back taps see the latest state immediately
      lastLocalMutationAtRef.current = Date.now();
      stateRef.current = next;
      setState(next);

      // 1. Emit live updates FIRST (0ms delay — NEVER blocked by synchronous localStorage.setItem!)
      try {
        channelRef.current?.postMessage(next);
      } catch {
        // Ignore closed channel
      }
      enqueueLiveCommit(next, actionId, false);

      // 2. Coalesce localStorage serialization off the hot ball-tap path (immediate on structural changes)
      if (isImmediateFlush) {
        if (localCacheTimerRef.current) {
          window.clearTimeout(localCacheTimerRef.current);
          localCacheTimerRef.current = null;
        }
        saveToLocalCache(uid, next);
      } else if (!localCacheTimerRef.current) {
        localCacheTimerRef.current = window.setTimeout(() => {
          localCacheTimerRef.current = null;
          saveToLocalCache(uid, stateRef.current);
        }, 180);
      }

      // 3. Durable workspace cloud + IndexedDB persistence (immediate on create/complete/delete, coalesced on ball taps)
      scheduleCloudPush(next, baseRev, false, isImmediateFlush);
    },
    [uid, enqueueLiveCommit, scheduleCloudPush]
  );

  // Explicit user-confirmed full workspace reset (never triggered automatically on login)
  const resetAllData = useCallback(() => {
    if (!uid || !isHydratedRef.current) return;
    const baseRev = Math.max(remoteRevisionRef.current, getRevision(stateRef.current));
    const freshBase = createInitialCricketSuiteState(uid, userLabelRef.current);
    const fresh: CricketSuiteState = {
      ...freshBase,
      revision: baseRev + 1,
      updatedAt: Date.now(),
      lastModifiedByDevice: CLIENT_DEVICE_ID,
    };
    stateRef.current = fresh;
    setState(fresh);
    saveToLocalCache(uid, fresh);
    try {
      channelRef.current?.postMessage(fresh);
    } catch {
      // ignore
    }
    enqueueLiveCommit(fresh, generateActionId('reset'), true);
    scheduleCloudPush(fresh, baseRev, true, true);
  }, [uid, enqueueLiveCommit, scheduleCloudPush]);

  const syncNow = useCallback(() => {
    if (uid && isHydratedRef.current) {
      enqueueLiveCommit(stateRef.current, generateActionId('sync'), false);
    }
    if (!isHydratedRef.current) {
      void hydrateFromCloud();
      return;
    }
    if (pendingRecordRef.current || loadPendingSync(uid, userLabelRef.current)) {
      void flushPendingToCloud();
    } else {
      void hydrateFromCloud();
    }
  }, [uid, hydrateFromCloud, flushPendingToCloud, enqueueLiveCommit]);

  const flushCloudSave = useCallback(async (): Promise<CloudSaveResult> => {
    if (pushTimerRef.current) {
      window.clearTimeout(pushTimerRef.current);
      pushTimerRef.current = null;
    }
    return flushPendingToCloud();
  }, [flushPendingToCloud]);

  // All tournaments are free and unlimited — no automatic expiration watcher needed.

  return {
    uid,
    canonicalRoomId,
    state,
    loadStatus,
    loadError,
    isHydrated: loadStatus === 'ready' || loadStatus === 'offline-cache',
    syncStatus,
    lastCloudError,
    lastCloudSavedAt,
    cloudTargets,
    isOffline,
    hasPendingSync,
    firebaseUser,
    firestoreStatus,
    lastSyncLatencyMs,
    lastSyncedAt,
    lastSyncSource,
    connectFirebaseLive,
    disconnectFirebaseLive,
    updateState,
    flushCloudSave,
    resetDemoData: resetAllData,
    retryLoad: hydrateFromCloud,
    syncNow,
  };
}

/**
 * Computes a compact semantic fingerprint of the visible scoreboard state so
 * genuine score / ball / overlay / theme updates are NEVER mistakenly dropped
 * by revision skew across Supabase, Firebase Firestore, and Express SSE.
 */
function computeOverlayContentFingerprint(
  state: CricketSuiteState | null,
  preferredMatchId?: string
): string {
  if (!state) return '';
  const targetMatchId = (preferredMatchId || state.activeMatchId || '').trim().toLowerCase();
  const match =
    state.matches.find((m) => m.id.toLowerCase() === targetMatchId) ??
    state.matches.find((m) => m.id === state.activeMatchId) ??
    state.matches[0];
  const innIdx = match?.currentInningsIndex ?? 0;
  const inn = match?.innings?.[innIdx];
  const ballsCount = inn?.balls?.length ?? 0;
  const lastBall = ballsCount > 0 ? inn?.balls[ballsCount - 1] : null;
  const tr = state.overlay?.activeTransition;
  const mainCard = state.overlay?.mainCard;
  const mainCardKey = mainCard
    ? 'mode' in mainCard
      ? `${mainCard.kind}:${mainCard.mode}`
      : mainCard.kind
    : '';
  return [
    state.activeMatchId || '',
    match?.id || '',
    match?.status || '',
    innIdx,
    inn?.runs ?? 0,
    inn?.wickets ?? 0,
    inn?.legalBalls ?? 0,
    ballsCount,
    lastBall?.id ?? '',
    inn?.strikerId ?? '',
    inn?.nonStrikerId ?? '',
    inn?.bowlerId ?? '',
    state.user?.userTheme ?? '',
    state.overlay?.bottomScoreMode ?? '',
    mainCardKey,
    tr ? `${tr.id}:${tr.type}` : '',
    state.overlay?.customMsgHeading ?? '',
    state.overlay?.customMsgDescription ?? '',
  ].join('|');
}

/**
 * Public real-time listener for `/overlay?id=<access_id>` (also supports `?uid=<access_id>&match=<matchId>`).
 * Works WITHOUT login inside vMix / OBS Studio and stays 100% transparent when no id or no data exists.
 *
 * Multi-tier real-time transport:
 * 1. PRIMARY: Supabase Realtime Broadcast (`cricket-live:<ROOM>`) + `live_scoreboards` Postgres Changes
 * 2. CLOUD REAL-TIME: Firebase Firestore `onSnapshot` on `/liveScoreboards/{ROOM}` (public exact-key read!)
 * 3. FALLBACK: Express SSE Hub (`/api/live-sync/:ROOM/stream`) with heartbeat watchdog + `/latest` reconciliation
 * 4. Instant same-browser BroadcastChannel + localStorage fallback
 */
export function useCricketOverlayListener(rawUid: string, rawMatchId?: string) {
  const requestedUid = sanitizeUid(rawUid);
  const canonicalRoomId = requestedUid ? sanitizeLiveRoomId(requestedUid) : '';
  const requestedMatchId = rawMatchId ? sanitizeUid(rawMatchId) : undefined;
  const [state, setState] = useState<CricketSuiteState | null>(null);
  const [connectionStatus, setConnectionStatus] =
    useState<FirestoreConnectionStatus>('reconnecting');
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [lastSyncSource, setLastSyncSource] = useState<
    'supabase' | 'sse' | 'firestore' | 'local' | 'none'
  >('none');
  const [lastHeartbeatAt, setLastHeartbeatAt] = useState<number | null>(null);

  const currentStateRef = useRef<CricketSuiteState | null>(null);
  const lastAppliedActionIdRef = useRef<string>('');
  const lastAppliedFingerprintRef = useRef<string>('');
  const supabaseActiveRef = useRef(false);
  const firestoreActiveRef = useRef(false);

  useEffect(() => {
    if (!canonicalRoomId) {
      currentStateRef.current = null;
      lastAppliedActionIdRef.current = '';
      lastAppliedFingerprintRef.current = '';
      setState(null);
      setLastUpdatedAt(null);
      setLastSyncSource('none');
      return;
    }

    let mounted = true;
    supabaseActiveRef.current = false;
    firestoreActiveRef.current = false;
    let sseStreamConnected = false;
    let lastDataFrameAt = 0;

    const updateAggregatedStatus = (
      source: 'supabase' | 'firestore' | 'sse',
      status: FirestoreConnectionStatus
    ) => {
      if (!mounted) return;
      if (source === 'supabase') supabaseActiveRef.current = status === 'connected';
      if (source === 'firestore') firestoreActiveRef.current = status === 'connected';
      if (source === 'sse') sseStreamConnected = status === 'connected';

      if (supabaseActiveRef.current || firestoreActiveRef.current || sseStreamConnected) {
        setConnectionStatus('connected');
      } else {
        setConnectionStatus(status);
      }
    };

    const matchesRequestedMatch = (
      incomingActiveMatchId?: string,
      incomingMatchStateId?: string
    ): boolean => {
      if (!requestedMatchId) return true;
      const target = requestedMatchId.trim().toLowerCase();
      const active = (incomingActiveMatchId || '').trim().toLowerCase();
      const stateId = (incomingMatchStateId || '').trim().toLowerCase();
      if (!active && !stateId) return true;
      return active === target || stateId === target;
    };

    const recentAppliedActionIds = new Set<string>();
    const rememberAppliedActionId = (actionId?: string) => {
      if (!actionId) return;
      recentAppliedActionIds.add(actionId);
      if (recentAppliedActionIds.size > 64) {
        const oldest = recentAppliedActionIds.values().next().value;
        if (oldest) recentAppliedActionIds.delete(oldest);
      }
    };

    const shouldAcceptOverlayUpdate = (
      prev: CricketSuiteState | null,
      meta: {
        revision: number;
        updatedAt: number;
        deviceId?: string;
        actionId?: string;
        activeMatchId?: string;
        forceReset?: boolean;
        nextFingerprint?: string;
      }
    ): { accept: boolean; allowRevisionAdopt: boolean } => {
      if (!prev) return { accept: true, allowRevisionAdopt: true };

      // Already rendered this exact action from a faster transport (Supabase Broadcast / SSE) —
      // ignore delayed echoes from slower backup transports so the overlay never flickers or reverts!
      if (
        meta.actionId &&
        (meta.actionId === lastAppliedActionIdRef.current ||
          recentAppliedActionIds.has(meta.actionId))
      ) {
        return { accept: false, allowRevisionAdopt: false };
      }

      if (meta.forceReset) {
        return { accept: true, allowRevisionAdopt: true };
      }

      if (
        meta.activeMatchId &&
        meta.activeMatchId.toLowerCase() !== (prev.activeMatchId || '').toLowerCase()
      ) {
        return { accept: true, allowRevisionAdopt: true };
      }

      const prevRev = getRevision(prev);
      const prevUpdatedAt = getUpdatedAt(prev);

      if (meta.revision > prevRev) {
        return { accept: true, allowRevisionAdopt: false };
      }

      // Same scoring device sending a strictly older revision (e.g. slower Firestore/table commit
      // arriving after a newer WebSocket Broadcast ball): reject so the score NEVER jumps backward!
      const isSameDevice =
        Boolean(meta.deviceId) &&
        Boolean(prev.lastModifiedByDevice) &&
        meta.deviceId === prev.lastModifiedByDevice;
      if (isSameDevice && meta.revision < prevRev) {
        return { accept: false, allowRevisionAdopt: false };
      }

      // Cross-device handoff or newer timestamp wins so overlay NEVER freezes after switching scorer device
      if (meta.updatedAt > prevUpdatedAt) {
        return { accept: true, allowRevisionAdopt: true };
      }

      if (
        meta.nextFingerprint &&
        meta.nextFingerprint !== lastAppliedFingerprintRef.current &&
        meta.updatedAt >= prevUpdatedAt - 2_000
      ) {
        return { accept: true, allowRevisionAdopt: true };
      }

      if (
        meta.revision === prevRev &&
        meta.actionId &&
        meta.actionId !== lastAppliedActionIdRef.current &&
        meta.updatedAt >= prevUpdatedAt
      ) {
        return { accept: true, allowRevisionAdopt: false };
      }

      return { accept: false, allowRevisionAdopt: false };
    };

    const commitOverlayState = (
      nextState: CricketSuiteState,
      meta: {
        source: 'supabase' | 'sse' | 'firestore' | 'local';
        updatedAt: number;
        actionId?: string;
        fingerprint: string;
      }
    ) => {
      currentStateRef.current = nextState;
      if (meta.actionId) {
        lastAppliedActionIdRef.current = meta.actionId;
        rememberAppliedActionId(meta.actionId);
      }
      lastAppliedFingerprintRef.current = meta.fingerprint;
      lastDataFrameAt = Date.now();
      setState(nextState);
      setLastUpdatedAt(meta.updatedAt || Date.now());
      setLastSyncSource(meta.source);
    };

    const applyLiveSnapshot = (
      snap: Parameters<typeof applyCompactLiveSnapshotToSuiteState>[1],
      source: 'supabase' | 'sse'
    ) => {
      if (!mounted) return;
      if (!matchesRequestedMatch(snap.activeMatchId, snap.matchState?.id)) {
        return;
      }
      const prev = currentStateRef.current;
      const candidate = applyCompactLiveSnapshotToSuiteState(prev, snap, canonicalRoomId, {
        allowRevisionAdopt: true,
      });
      const nextFingerprint = computeOverlayContentFingerprint(candidate, requestedMatchId);

      const decision = shouldAcceptOverlayUpdate(prev, {
        revision: snap.revision || 1,
        updatedAt: snap.updatedAt || Date.now(),
        deviceId: snap.deviceId,
        actionId: snap.actionId,
        activeMatchId: snap.activeMatchId || snap.matchState?.id,
        forceReset: snap.forceReset,
        nextFingerprint,
      });
      if (!decision.accept) return;

      const resolvedState = decision.allowRevisionAdopt
        ? candidate
        : applyCompactLiveSnapshotToSuiteState(prev, snap, canonicalRoomId, {
            allowRevisionAdopt: false,
          });

      commitOverlayState(resolvedState, {
        source,
        updatedAt: snap.updatedAt || Date.now(),
        actionId: snap.actionId,
        fingerprint: nextFingerprint,
      });
    };

    const applyFirestoreDoc = (
      liveDoc: FirestoreLiveScoreboardDoc | FirestoreLiveMatchDoc
    ) => {
      if (!mounted) return;
      const docActiveMatchId =
        'activeMatchId' in liveDoc ? liveDoc.activeMatchId : liveDoc.matchState?.id;
      if (!matchesRequestedMatch(docActiveMatchId, liveDoc.matchState?.id)) {
        return;
      }
      const prev = currentStateRef.current;
      const docUpdatedAt = toSafeTimestampMs(liveDoc.updatedAt, Date.now());
      const candidate = applyLiveDocToSuiteState(prev, liveDoc, canonicalRoomId, {
        allowRevisionAdopt: true,
      });
      const nextFingerprint = computeOverlayContentFingerprint(candidate, requestedMatchId);

      const decision = shouldAcceptOverlayUpdate(prev, {
        revision: Math.max(1, Number(liveDoc.revision) || 1),
        updatedAt: docUpdatedAt,
        deviceId: liveDoc.deviceId,
        actionId: liveDoc.lastActionId,
        activeMatchId: docActiveMatchId,
        nextFingerprint,
      });
      if (!decision.accept) return;

      const resolvedState = decision.allowRevisionAdopt
        ? candidate
        : applyLiveDocToSuiteState(prev, liveDoc, canonicalRoomId, {
            allowRevisionAdopt: false,
          });

      commitOverlayState(resolvedState, {
        source: 'firestore',
        updatedAt: docUpdatedAt,
        actionId: liveDoc.lastActionId,
        fingerprint: nextFingerprint,
      });
    };

    // Show cached copy immediately if available on same browser (zero blank frame)
    const cached =
      loadFromLocalCache(canonicalRoomId) ?? loadFromLocalCache(requestedUid);
    if (cached && !currentStateRef.current) {
      const fp = computeOverlayContentFingerprint(cached, requestedMatchId);
      currentStateRef.current = cached;
      lastAppliedFingerprintRef.current = fp;
      setState(cached);
      if (cached.updatedAt) {
        setLastUpdatedAt(cached.updatedAt);
        setLastSyncSource('local');
      }
    }

    // 1. PRIMARY: Supabase Realtime Broadcast (`cricket-live:<ROOM>`) + `live_scoreboards` Postgres Changes
    const unsubscribeSupabase = subscribeSupabaseScoreboard({
      roomId: canonicalRoomId,
      matchId: requestedMatchId,
      onStatusChange: (status) => {
        updateAggregatedStatus('supabase', status);
      },
      onSnapshot: (snap) => {
        if (!mounted) return;
        updateAggregatedStatus('supabase', 'connected');
        applyLiveSnapshot(snap, 'supabase');
      },
    });

    // Immediate Supabase cold-start read for instant OBS / vMix boot
    void fetchLatestSupabaseScoreboard(canonicalRoomId).then((snap) => {
      if (!mounted || !snap) return;
      applyLiveSnapshot(snap, 'supabase');
    });

    // 2. CLOUD REAL-TIME: Firebase Firestore `onSnapshot` on `/liveScoreboards/{ROOM}` (publicly readable!)
    const unsubscribeFirestore = subscribeLiveScoreboardDoc({
      roomId: canonicalRoomId,
      matchId: requestedMatchId,
      onStatusChange: (status) => {
        updateAggregatedStatus('firestore', status);
      },
      onData: ({ doc: liveDoc }) => {
        if (!mounted) return;
        updateAggregatedStatus('firestore', 'connected');
        applyFirestoreDoc(liveDoc);
      },
    });

    // 3. AUTOMATIC FALLBACK: Express Real-Time SSE Stream (<50ms push)
    const unsubscribeSse = subscribeRealtimeScoreboardStream({
      roomId: canonicalRoomId,
      matchId: requestedMatchId,
      onStatusChange: (status) => {
        updateAggregatedStatus('sse', status);
      },
      onHeartbeat: (ts) => {
        if (!mounted) return;
        setLastHeartbeatAt(ts);
      },
      onSnapshot: (snap) => {
        if (!mounted) return;
        updateAggregatedStatus('sse', 'connected');
        applyLiveSnapshot(snap, 'sse');
      },
    });

    // Immediate latest Express SSE snapshot check for sub-50ms cold start
    void fetchLatestRealtimeSnapshot(canonicalRoomId, requestedMatchId).then((snap) => {
      if (!mounted || !snap) return;
      applyLiveSnapshot(snap, 'sse');
    });

    // 4. INSTANT SAME-BROWSER CHANNEL (0ms when scorer & preview are in same browser)
    let ch: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      ch = new BroadcastChannel(`${CHANNEL_PREFIX}${canonicalRoomId}`);
      ch.onmessage = (evt) => {
        if (!mounted) return;
        const incoming = normalizeLoadedState(
          evt.data as Partial<CricketSuiteState> | undefined,
          canonicalRoomId
        );
        if (!incoming) return;
        const prev = currentStateRef.current;
        const nextFingerprint = computeOverlayContentFingerprint(incoming, requestedMatchId);
        const decision = shouldAcceptOverlayUpdate(prev, {
          revision: getRevision(incoming),
          updatedAt: getUpdatedAt(incoming) || Date.now(),
          deviceId: incoming.lastModifiedByDevice,
          activeMatchId: incoming.activeMatchId,
          nextFingerprint,
        });
        if (!decision.accept) return;
        const merged = preserveNewerTheme(incoming, prev, canonicalRoomId);
        commitOverlayState(merged, {
          source: 'local',
          updatedAt: merged.updatedAt || Date.now(),
          fingerprint: nextFingerprint,
        });
      };
    }

    const onStorage = (evt: StorageEvent) => {
      if (!mounted) return;
      if (
        evt.key !== getCacheStorageKey(canonicalRoomId) &&
        evt.key !== getCacheStorageKey(requestedUid)
      ) {
        return;
      }
      if (!evt.newValue) return;
      try {
        const parsed = normalizeLoadedState(
          JSON.parse(evt.newValue) as Partial<CricketSuiteState>,
          canonicalRoomId
        );
        if (parsed) {
          const prev = currentStateRef.current;
          const nextFingerprint = computeOverlayContentFingerprint(parsed, requestedMatchId);
          if (
            !prev ||
            getRevision(parsed) > getRevision(prev) ||
            getUpdatedAt(parsed) > getUpdatedAt(prev) ||
            nextFingerprint !== lastAppliedFingerprintRef.current
          ) {
            const merged = preserveNewerTheme(parsed, prev, canonicalRoomId);
            commitOverlayState(merged, {
              source: 'local',
              updatedAt: merged.updatedAt || Date.now(),
              fingerprint: nextFingerprint,
            });
          }
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('storage', onStorage);

    const pullLatestFromAll = () => {
      if (!mounted) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void fetchLatestSupabaseScoreboard(canonicalRoomId).then((snap) => {
        if (!mounted || !snap) return;
        applyLiveSnapshot(snap, 'supabase');
      });
      void fetchLatestRealtimeSnapshot(canonicalRoomId, requestedMatchId).then((snap) => {
        if (!mounted || !snap) return;
        applyLiveSnapshot(snap, 'sse');
      });
      void fetchLiveScoreboardDocOnce(canonicalRoomId, requestedMatchId).then((liveDoc) => {
        if (!mounted || !liveDoc) return;
        applyFirestoreDoc(liveDoc);
      });
    };

    // 5. Safety reconciliation poll for vMix CEF:
    // Checks every 2s if all push channels look down, or every 6s when idle, so vMix CEF NEVER freezes!
    let lastFallbackPullAt = 0;
    const fallbackTimer = window.setInterval(() => {
      if (!mounted) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const now = Date.now();
      const anyRealtimeConnected =
        supabaseActiveRef.current || firestoreActiveRef.current || sseStreamConnected;
      const dataSilentMs = lastDataFrameAt > 0 ? now - lastDataFrameAt : 10_000;
      const sinceLastPullMs = now - lastFallbackPullAt;
      if (!anyRealtimeConnected || (dataSilentMs >= 6_000 && sinceLastPullMs >= 5_500)) {
        lastFallbackPullAt = now;
        pullLatestFromAll();
      }
    }, 2_000);

    // 6. Online / Visibility reconnect hooks
    const onOnline = () => {
      setConnectionStatus('reconnecting');
      pullLatestFromAll();
    };
    const onOffline = () => {
      setConnectionStatus('offline');
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        pullLatestFromAll();
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      mounted = false;
      window.clearInterval(fallbackTimer);
      unsubscribeSupabase();
      unsubscribeFirestore();
      unsubscribeSse();
      ch?.close();
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [requestedUid, canonicalRoomId, requestedMatchId]);

  return {
    uid: canonicalRoomId || requestedUid,
    state,
    connectionStatus,
    lastUpdatedAt,
    lastSyncSource,
    lastHeartbeatAt,
  };
}
