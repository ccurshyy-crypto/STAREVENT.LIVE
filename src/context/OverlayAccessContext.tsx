import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  getSupabaseClient,
  SUPABASE_ACCESS_KEYS_TABLE,
} from '../lib/supabaseClient';
import {
  auth as firebaseAuth,
  signInWithGooglePopup,
  signOutFirebaseAuth,
  subscribeFirebaseAuth,
} from '../firebase';
import {
  getFirebaseAccessAccountById,
  verifyPasswordAgainstFirebaseAccount,
} from '../lib/firebaseAccessAccounts';

import { normalizeCloudUserKey } from '../lib/supabaseWorkspaceSync';

export interface OverlayAccessKeyRow {
  id?: string | number;
  access_id: string;
  password: string;
  label: string | null;
  is_active: boolean;
  created_at?: string;
}

export interface UnlockedOverlaySession {
  accessId: string;
  label: string;
  unlockedAt: number;
  authType?: 'supabase_auth' | 'firebase_auth' | 'access_key';
  userId?: string;
  email?: string;
  normalizedUserKey?: string;
}

export function getSessionCloudUserKey(
  session: Pick<UnlockedOverlaySession, 'accessId' | 'email' | 'normalizedUserKey' | 'authType'> | null | undefined
): string {
  if (!session) return '';
  const cleanAccessId = typeof session.accessId === 'string' ? session.accessId.trim() : '';
  const isAccessKeyId =
    session.authType === 'access_key' ||
    (Boolean(cleanAccessId) && !cleanAccessId.includes('@') && !cleanAccessId.startsWith('FB_'));
  if (isAccessKeyId && cleanAccessId) {
    return normalizeCloudUserKey(cleanAccessId);
  }
  if (session.normalizedUserKey && session.normalizedUserKey.trim()) {
    return normalizeCloudUserKey(session.normalizedUserKey);
  }
  const emailLower =
    typeof session.email === 'string' && session.email.includes('@')
      ? session.email.trim().toLowerCase()
      : '';
  return normalizeCloudUserKey(emailLower || cleanAccessId);
}

const STORAGE_KEY = 'starevent_overlay_access_v1';

function loadStoredSession(): UnlockedOverlaySession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UnlockedOverlaySession> | null;
    if (!parsed || typeof parsed.accessId !== 'string' || !parsed.accessId.trim()) {
      return null;
    }
    const email =
      typeof parsed.email === 'string' && parsed.email.trim()
        ? parsed.email.trim().toLowerCase()
        : undefined;
    const accessId = parsed.accessId.trim();
    const resolvedAuthType: UnlockedOverlaySession['authType'] =
      parsed.authType === 'supabase_auth' ||
      parsed.authType === 'firebase_auth' ||
      parsed.authType === 'access_key'
        ? parsed.authType
        : 'access_key';
    const canonicalKey =
      resolvedAuthType === 'access_key' && !accessId.includes('@')
        ? normalizeCloudUserKey(accessId)
        : normalizeCloudUserKey(parsed.normalizedUserKey || email || accessId);
    return {
      accessId,
      label: typeof parsed.label === 'string' ? parsed.label : '',
      unlockedAt:
        typeof parsed.unlockedAt === 'number' && Number.isFinite(parsed.unlockedAt)
          ? parsed.unlockedAt
          : Date.now(),
      authType: resolvedAuthType,
      userId: typeof parsed.userId === 'string' ? parsed.userId : undefined,
      email,
      normalizedUserKey: canonicalKey,
    };
  } catch {
    return null;
  }
}

function persistSession(session: UnlockedOverlaySession | null) {
  if (typeof window === 'undefined') return;
  try {
    if (session) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore localStorage quota/privacy errors
  }
}

function escapeLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function sanitizeAccessIdInput(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, '')
    .slice(0, 48);
}

function deriveWorkspaceUidFromAuthUser(
  userId: string,
  profileUid?: string | null,
  metaUid?: unknown
): string {
  if (typeof profileUid === 'string' && profileUid.trim().length >= 3) {
    return profileUid.trim().toUpperCase().slice(0, 32);
  }
  if (typeof metaUid === 'string' && metaUid.trim().length >= 3) {
    return metaUid.trim().toUpperCase().slice(0, 32);
  }
  return `USR-${userId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

interface UnlockResult {
  ok: boolean;
  error?: string;
  session?: UnlockedOverlaySession;
}

export interface SignupInput {
  mode: 'mobile' | 'gmail';
  name: string;
  identifier: string;
  password: string;
}

export interface SignupResult {
  ok: boolean;
  error?: string;
  accessId?: string;
  loginIdentifier?: string;
  loginType?: 'mobile' | 'gmail';
  displayName?: string;
}

interface OverlayAccessContextValue {
  session: UnlockedOverlaySession | null;
  isUnlocked: boolean;
  isReady: boolean;
  isOwnerAccount: boolean;
  ownerGateToken: string;
  unlockWithCredentials: (loginId: string, password: string) => Promise<UnlockResult>;
  signupWithCredentials: (input: SignupInput) => Promise<SignupResult>;
  unlockWithGoogle: () => Promise<UnlockResult>;
  lockAndLogout: () => void;
  getPaymentAuthHeaders: () => Promise<Record<string, string>>;
}

const OverlayAccessContext = createContext<OverlayAccessContextValue | null>(null);

export function OverlayAccessProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<UnlockedOverlaySession | null>(() =>
    loadStoredSession()
  );
  const [customerBearerToken, setCustomerBearerToken] = useState<string>('');
  const [isOwnerAccount, setIsOwnerAccount] = useState<boolean>(false);
  const [ownerGateToken, setOwnerGateToken] = useState<string>('');
  const [isReady, setIsReady] = useState(false);

  const lockAndLogout = useCallback(() => {
    setSession(null);
    setCustomerBearerToken('');
    setIsOwnerAccount(false);
    setOwnerGateToken('');
    persistSession(null);
    void fetch('/api/customer-auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    }).catch(() => {});
    void signOutFirebaseAuth().catch(() => {});
    try {
      const supabase = getSupabaseClient();
      void supabase.auth.signOut();
    } catch {
      // Ignore signOut errors
    }
  }, []);

  const getPaymentAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (customerBearerToken) {
      headers['Authorization'] = `Bearer ${customerBearerToken}`;
      return headers;
    }
    try {
      const supabase = getSupabaseClient();
      const { data } = await supabase.auth.getSession();
      const accessToken = data?.session?.access_token;
      if (accessToken) {
        headers['Authorization'] = `Bearer ${accessToken}`;
        return headers;
      }
    } catch {
      // Fall back to Firebase ID token or HttpOnly session cookie
    }
    try {
      const fbUser = firebaseAuth.currentUser;
      if (fbUser) {
        const idToken = await fbUser.getIdToken();
        if (idToken) {
          headers['Authorization'] = `Bearer ${idToken}`;
          return headers;
        }
      }
    } catch {
      // Fall back to HttpOnly session cookie sent via credentials: 'include'
    }
    return headers;
  }, [customerBearerToken]);

  // Keep session synchronized across open browser tabs (login & logout)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (evt: StorageEvent) => {
      if (evt.key !== STORAGE_KEY) return;
      setSession(loadStoredSession());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Re-verify active session on load without logging out active users during hydration or Supabase downtime
  useEffect(() => {
    let active = true;

    const waitForFirebaseAuthUser = () =>
      new Promise<typeof firebaseAuth.currentUser>((resolve) => {
        if (firebaseAuth.currentUser) {
          resolve(firebaseAuth.currentUser);
          return;
        }
        let settled = false;
        let unsub: (() => void) | null = null;
        const timer = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            if (unsub) unsub();
            resolve(firebaseAuth.currentUser);
          }
        }, 2500);
        unsub = subscribeFirebaseAuth((user) => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            if (unsub) unsub();
            resolve(user);
          }
        });
      });

    const syncFirebaseSessionWithServer = async (
      fbUser: NonNullable<typeof firebaseAuth.currentUser>,
      existingSession: UnlockedOverlaySession | null
    ): Promise<boolean> => {
      try {
        const idToken = await fbUser.getIdToken();
        const syncRes = await fetch('/api/customer-auth/sync-firebase', {
          method: 'POST',
          credentials: 'include',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'X-Requested-With': 'XMLHttpRequest',
          },
        });
        const syncJson = (await syncRes.json().catch(() => null)) as {
          ok?: boolean;
          token?: string;
          customerId?: string;
          normalizedUserKey?: string;
          email?: string;
          label?: string;
          isOwnerAccount?: boolean;
          ownerGateToken?: string;
        } | null;
        if (!active) return true;
        if (syncRes.ok && syncJson?.ok && syncJson.customerId) {
          if (typeof syncJson.token === 'string') {
            setCustomerBearerToken(syncJson.token);
          }
          const isOwner = syncJson.isOwnerAccount === true;
          setIsOwnerAccount(isOwner);
          setOwnerGateToken(
            isOwner && typeof syncJson.ownerGateToken === 'string'
              ? syncJson.ownerGateToken
              : ''
          );
          const fbEmail = syncJson.email || fbUser.email?.trim().toLowerCase() || undefined;
          const refreshed: UnlockedOverlaySession = {
            accessId: syncJson.customerId,
            label: syncJson.label || fbUser.displayName || fbEmail || syncJson.customerId,
            unlockedAt: existingSession?.unlockedAt || Date.now(),
            authType: 'firebase_auth',
            userId: fbUser.uid,
            email: fbEmail,
            normalizedUserKey: normalizeCloudUserKey(
              syncJson.normalizedUserKey || fbEmail || syncJson.customerId
            ),
          };
          setSession(refreshed);
          persistSession(refreshed);
          return true;
        }
      } catch {
        // Fall through so client session still stays intact
      }
      return false;
    };

    const verifySession = async () => {
      try {
        // 0. Always check server-verified HttpOnly owner gate cookie (never trust localStorage for admin privileges)
        let serverOwnerAuthorized = false;
        try {
          const gateRes = await fetch('/api/admin/gate-status', {
            cache: 'no-store',
            credentials: 'include',
          });
          const gateJson = (await gateRes.json().catch(() => null)) as {
            authorized?: boolean;
          } | null;
          serverOwnerAuthorized = Boolean(gateRes.ok && gateJson?.authorized);
        } catch {
          serverOwnerAuthorized = false;
        }
        if (!active) return;
        setIsOwnerAccount(serverOwnerAuthorized);

        // 0.5. Check shared server HttpOnly session cookie (works identically on www.starevent.live & starevent.live)
        type ServerSessionPayload = {
          authenticated?: boolean;
          customerId?: string;
          normalizedUserKey?: string;
          email?: string;
          label?: string;
          isOwnerAccount?: boolean;
          authSource?: string;
        };
        let serverSession: ServerSessionPayload | null = null;
        try {
          const sessRes = await fetch('/api/customer-auth/session', {
            cache: 'no-store',
            credentials: 'include',
          });
          if (sessRes.ok) {
            serverSession = (await sessRes.json().catch(() => null)) as ServerSessionPayload | null;
          }
        } catch {
          serverSession = null;
        }
        if (!active) return;
        if (serverSession?.isOwnerAccount) {
          serverOwnerAuthorized = true;
          setIsOwnerAccount(true);
        }

        const supabase = getSupabaseClient();
        const current = loadStoredSession();

        // 1. If stored session is an access_key session (Mobile/Gmail signup, Access ID, Overlay Account, Owner Admin)
        if (current && current.authType === 'access_key') {
          const serverMatchesCurrent = Boolean(
            serverSession?.authenticated &&
              ((typeof serverSession.customerId === 'string' &&
                serverSession.customerId.trim().toLowerCase() ===
                  current.accessId.trim().toLowerCase()) ||
                (typeof serverSession.normalizedUserKey === 'string' &&
                  serverSession.normalizedUserKey.trim().toLowerCase() ===
                    getSessionCloudUserKey(current).toLowerCase()))
          );

          if (serverOwnerAuthorized || serverMatchesCurrent) {
            const refreshedSession: UnlockedOverlaySession = {
              ...current,
              label:
                typeof serverSession?.label === 'string' && serverSession.label.trim()
                  ? serverSession.label.trim()
                  : current.label,
              normalizedUserKey: !current.accessId.includes('@')
                ? normalizeCloudUserKey(current.accessId)
                : normalizeCloudUserKey(
                    serverSession?.normalizedUserKey || current.email || current.accessId
                  ),
            };
            setSession(refreshedSession);
            persistSession(refreshedSession);
            return;
          }

          const cleanId = current.accessId.trim();
          // Check Firebase Firestore accessAccounts: only sign out if explicitly marked inactive
          try {
            const fbAcct = await getFirebaseAccessAccountById(cleanId);
            if (!active) return;
            if (fbAcct) {
              if (!fbAcct.isActive) {
                setSession(null);
                persistSession(null);
              } else {
                const refreshed: UnlockedOverlaySession = {
                  accessId: fbAcct.accessId,
                  label: fbAcct.label || current.label,
                  unlockedAt: current.unlockedAt,
                  authType: 'access_key',
                  normalizedUserKey: normalizeCloudUserKey(fbAcct.accessId),
                };
                setSession(refreshed);
                persistSession(refreshed);
              }
              return;
            }
          } catch {
            // Non-fatal; keep session intact
          }

          // Check legacy Supabase overlay_access_keys ONLY for explicit deactivation (never clear if row is absent,
          // because Mobile/Gmail self-registered accounts and server accounts are not stored in Supabase)
          try {
            const { data, error } = await supabase
              .from(SUPABASE_ACCESS_KEYS_TABLE)
              .select('access_id, label, is_active')
              .ilike('access_id', escapeLikePattern(cleanId));

            if (!active) return;

            if (!error && Array.isArray(data)) {
              const rows = data as Array<{
                access_id: string;
                label: string | null;
                is_active: boolean;
              }>;
              const exactRow = rows.find(
                (r) => String(r.access_id || '').trim().toLowerCase() === cleanId.toLowerCase()
              );

              if (exactRow) {
                if (exactRow.is_active === false) {
                  setSession(null);
                  persistSession(null);
                } else {
                  const cleanAccessId = String(exactRow.access_id).trim();
                  const refreshed: UnlockedOverlaySession = {
                    accessId: cleanAccessId,
                    label: typeof exactRow.label === 'string' ? exactRow.label : current.label,
                    unlockedAt: current.unlockedAt,
                    authType: 'access_key',
                    normalizedUserKey: normalizeCloudUserKey(cleanAccessId),
                  };
                  setSession(refreshed);
                  persistSession(refreshed);
                }
                return;
              }
            }
          } catch {
            // Keep cached session if Supabase is unavailable or paused
          }

          // Preserve active local session (self-service Mobile/Gmail signup or server account) across page refresh
          setSession(current);
          return;
        }

        // 1.5. Wait for Firebase Auth (Google) hydration before deciding sign-in status
        const activeFbUser = await waitForFirebaseAuthUser();
        if (!active) return;

        if (activeFbUser && activeFbUser.emailVerified) {
          const synced = await syncFirebaseSessionWithServer(activeFbUser, current);
          if (!active) return;
          if (synced) return;

          const fbEmail = activeFbUser.email?.trim().toLowerCase() || current?.email;
          const fallbackAccessId =
            current?.accessId || `FB_${activeFbUser.uid.slice(0, 24).toUpperCase()}`;
          const preservedFbSession: UnlockedOverlaySession = {
            accessId: fallbackAccessId,
            label: current?.label || activeFbUser.displayName || fbEmail || fallbackAccessId,
            unlockedAt: current?.unlockedAt || Date.now(),
            authType: 'firebase_auth',
            userId: activeFbUser.uid,
            email: fbEmail,
            normalizedUserKey: normalizeCloudUserKey(
              current?.normalizedUserKey || fbEmail || fallbackAccessId
            ),
          };
          setSession(preservedFbSession);
          persistSession(preservedFbSession);
          return;
        }

        // 1.75. Preserve stored Firebase Auth session across refresh (cleared explicitly on lockAndLogout)
        if (current && current.authType === 'firebase_auth') {
          setSession(current);
          return;
        }

        // 2. Check active Supabase Auth session (for legacy email-based accounts)
        try {
          const { data: authData, error: authError } = await supabase.auth.getUser();
          if (!active) return;

          if (!authError && authData?.user) {
            const authUser = authData.user;
            let profileUid: string | null = null;
            let profileName: string | null = null;
            let profileActive = true;

            try {
              const { data: prof } = await supabase
                .from('profiles')
                .select('uid, full_name, is_active')
                .eq('id', authUser.id)
                .maybeSingle();
              if (prof) {
                profileUid = typeof prof.uid === 'string' ? prof.uid : null;
                profileName = typeof prof.full_name === 'string' ? prof.full_name : null;
                if (prof.is_active === false) profileActive = false;
              }
            } catch {
              // profiles table may not be migrated yet; fall back to user_metadata
            }

            if (!active) return;

            if (!profileActive || authUser.user_metadata?.is_active === false) {
              await supabase.auth.signOut();
              if (active) {
                setSession(null);
                persistSession(null);
              }
              return;
            }

            const workspaceUid = deriveWorkspaceUidFromAuthUser(
              authUser.id,
              profileUid,
              authUser.user_metadata?.uid
            );
            const emailLower = authUser.email ? authUser.email.trim().toLowerCase() : undefined;

            // Ensure shared .starevent.live HttpOnly session cookie is synced across www & non-www
            try {
              const { data: sbSessionData } = await supabase.auth.getSession();
              const sbAccessToken = sbSessionData?.session?.access_token;
              if (sbAccessToken && !serverSession?.authenticated) {
                const syncRes = await fetch('/api/customer-auth/sync-supabase', {
                  method: 'POST',
                  credentials: 'include',
                  headers: {
                    Authorization: `Bearer ${sbAccessToken}`,
                    'X-Requested-With': 'XMLHttpRequest',
                  },
                });
                const syncJson = (await syncRes.json().catch(() => null)) as {
                  ok?: boolean;
                  token?: string;
                } | null;
                if (syncRes.ok && syncJson?.ok && typeof syncJson.token === 'string') {
                  setCustomerBearerToken(syncJson.token);
                }
              }
            } catch {
              // Non-fatal
            }

            if (!active) return;
            const refreshed: UnlockedOverlaySession = {
              accessId: workspaceUid,
              label: profileName || emailLower || workspaceUid,
              unlockedAt: current?.unlockedAt || Date.now(),
              authType: 'supabase_auth',
              userId: authUser.id,
              email: emailLower,
              normalizedUserKey: normalizeCloudUserKey(emailLower || workspaceUid),
            };
            setSession(refreshed);
            persistSession(refreshed);
            return;
          }
        } catch {
          // Non-fatal if Supabase is paused or offline
        }

        // 3. Restore session from shared .starevent.live HttpOnly cookie when switching between www & non-www
        if (serverSession?.authenticated && serverSession.customerId) {
          const restoredAccessId = String(serverSession.customerId).trim();
          const restoredEmail =
            typeof serverSession.email === 'string' && serverSession.email.includes('@')
              ? serverSession.email.trim().toLowerCase()
              : undefined;
          const restored: UnlockedOverlaySession = {
            accessId: restoredAccessId,
            label:
              typeof serverSession.label === 'string' && serverSession.label.trim()
                ? serverSession.label.trim()
                : restoredEmail || restoredAccessId,
            unlockedAt: current?.unlockedAt || Date.now(),
            authType:
              serverSession.authSource === 'firebase_jwt'
                ? 'firebase_auth'
                : restoredEmail && serverSession.authSource === 'supabase_jwt'
                  ? 'supabase_auth'
                  : 'access_key',
            email: restoredEmail,
            normalizedUserKey: normalizeCloudUserKey(
              serverSession.normalizedUserKey || restoredEmail || restoredAccessId
            ),
          };
          setSession(restored);
          persistSession(restored);
          return;
        }

        // 4. Preserve stored session if present (explicit logout clears localStorage via lockAndLogout)
        if (current) {
          setSession(current);
          return;
        }

        setSession(null);
      } catch {
        // Keep cached localStorage session if offline
      } finally {
        if (active) setIsReady(true);
      }
    };

    void verifySession();

    // Keep Firebase Auth state synced if IndexedDB hydrates after mount
    const unsubscribeFb = subscribeFirebaseAuth((fbUser) => {
      if (!active || !fbUser || !fbUser.emailVerified) return;
      const existing = loadStoredSession();
      if (existing && existing.authType !== 'firebase_auth') return;
      void syncFirebaseSessionWithServer(fbUser, existing);
    });

    return () => {
      active = false;
      unsubscribeFb();
    };
  }, []);

  const unlockWithCredentials = useCallback(
    async (rawLoginId: string, rawPassword: string): Promise<UnlockResult> => {
      const trimmedId = String(rawLoginId || '').trim();
      const trimmedPass = String(rawPassword || '').trim();

      if (!trimmedId || !trimmedPass) {
        return {
          ok: false,
          error: 'Please enter both Login ID and Password.',
        };
      }

      const supabase = getSupabaseClient();

      const hasWildcardChars = /[*%]/.test(trimmedId);

      // 0. Check server-side authentication first (Owner Admin, Overlay Accounts, Mobile/Gmail Signups, Firebase Access Accounts)
      if (!hasWildcardChars) {
        try {
          const srvRes = await fetch('/api/customer-auth/login', {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            body: JSON.stringify({ loginId: trimmedId, password: trimmedPass }),
          });
          const srvJson = (await srvRes.json().catch(() => null)) as {
            ok?: boolean;
            token?: string;
            customerId?: string;
            label?: string;
            email?: string;
            isOwnerAccount?: boolean;
            ownerGateToken?: string;
            error?: string;
          } | null;

          if (srvRes.ok && srvJson?.ok) {
            const isOwner = srvJson.isOwnerAccount === true;
            if (typeof srvJson.token === 'string') {
              setCustomerBearerToken(srvJson.token);
            }
            setIsOwnerAccount(isOwner);
            setOwnerGateToken(
              isOwner && typeof srvJson.ownerGateToken === 'string' ? srvJson.ownerGateToken : ''
            );
            const verifiedAccessId = String(srvJson.customerId || trimmedId).trim().toUpperCase();
            const verifiedEmail =
              typeof srvJson.email === 'string' && srvJson.email.includes('@')
                ? srvJson.email.trim().toLowerCase()
                : undefined;
            const nextSession: UnlockedOverlaySession = {
              accessId: verifiedAccessId,
              label: typeof srvJson.label === 'string' ? srvJson.label : '',
              unlockedAt: Date.now(),
              authType: 'access_key',
              email: verifiedEmail,
              normalizedUserKey: !verifiedAccessId.includes('@')
                ? normalizeCloudUserKey(verifiedAccessId)
                : normalizeCloudUserKey(verifiedEmail || verifiedAccessId),
            };
            setSession(nextSession);
            persistSession(nextSession);
            return { ok: true, session: nextSession };
          }

          if (srvRes.status === 403 && typeof srvJson?.error === 'string') {
            return {
              ok: false,
              error: srvJson.error,
            };
          }
        } catch {
          // Continue to direct Firebase Firestore fallback below
        }

        // 0.5. Direct Firebase Firestore AccessAccount fallback (zero Supabase dependency)
        if (!trimmedId.includes('@')) {
          try {
            const fbAcct = await getFirebaseAccessAccountById(trimmedId);
            if (fbAcct) {
              const passOk = await verifyPasswordAgainstFirebaseAccount(trimmedPass, fbAcct);
              if (!passOk) {
                return {
                  ok: false,
                  error: 'Invalid Login ID or Password. Please check your credentials.',
                };
              }
              if (!fbAcct.isActive) {
                return {
                  ok: false,
                  error: 'This account is currently inactive. Contact Star Event Live.',
                };
              }
              setIsOwnerAccount(false);
              setOwnerGateToken('');
              const nextSession: UnlockedOverlaySession = {
                accessId: fbAcct.accessId,
                label: fbAcct.label || fbAcct.accessId,
                unlockedAt: Date.now(),
                authType: 'access_key',
                normalizedUserKey: normalizeCloudUserKey(fbAcct.accessId),
              };
              setSession(nextSession);
              persistSession(nextSession);
              return { ok: true, session: nextSession };
            }
          } catch {
            // Continue to legacy fallback below
          }
        }
      }

      // 1. Legacy fallback: Supabase `overlay_access_keys` (ignored quietly if Supabase is paused)
      if (!hasWildcardChars && !trimmedId.includes('@')) {
        try {
          const { data, error } = await supabase
            .from(SUPABASE_ACCESS_KEYS_TABLE)
            .select('access_id, password, label, is_active')
            .ilike('access_id', escapeLikePattern(trimmedId));

          if (!error && Array.isArray(data) && data.length > 0) {
            const rows = data as OverlayAccessKeyRow[];
            const exactIdRows = rows.filter(
              (row) => String(row.access_id || '').trim().toLowerCase() === trimmedId.toLowerCase()
            );

            if (exactIdRows.length > 0) {
              const matched = exactIdRows.find(
                (row) => String(row.password || '').trim() === trimmedPass
              );

              if (!matched) {
                return {
                  ok: false,
                  error: 'Invalid Login ID or Password. Please check with Star Event Live.',
                };
              }

              if (matched.is_active !== true) {
                return {
                  ok: false,
                  error: 'This account is currently inactive. Contact Star Event Live.',
                };
              }

              const canonicalAccessId = String(matched.access_id).trim();
              setIsOwnerAccount(false);
              setOwnerGateToken('');
              const nextSession: UnlockedOverlaySession = {
                accessId: canonicalAccessId,
                label: typeof matched.label === 'string' ? matched.label : '',
                unlockedAt: Date.now(),
                authType: 'access_key',
                normalizedUserKey: normalizeCloudUserKey(canonicalAccessId),
              };

              setSession(nextSession);
              persistSession(nextSession);
              return { ok: true, session: nextSession };
            }
          }
        } catch {
          // Legacy Supabase unreachable — fall through to clean invalid-credentials message
        }
      }

      // 2. Fallback: Email + Password login
      if (trimmedId.includes('@')) {
        const email = trimmedId.toLowerCase().slice(0, 254);
        try {
          const { data, error } = await supabase.auth.signInWithPassword({
            email,
            password: trimmedPass,
          });

          if (error || !data?.user) {
            const msg = error?.message?.toLowerCase() || '';
            if (msg.includes('exceed_egress_quota') || msg.includes('restricted')) {
              return {
                ok: false,
                error:
                  'Invalid Login ID or Password. Please use the credentials provided by Star Event Live Admin.',
              };
            }
            if (msg.includes('ban') || msg.includes('deactivat') || msg.includes('disabled')) {
              return {
                ok: false,
                error: 'This account has been deactivated by the administrator.',
              };
            }
            return {
              ok: false,
              error: 'Invalid Login ID or Password. Please check with Star Event Live Admin.',
            };
          }

          const authUser = data.user;
          let profileUid: string | null = null;
          let profileName: string | null = null;
          let profileActive = true;

          try {
            const { data: prof } = await supabase
              .from('profiles')
              .select('uid, full_name, is_active')
              .eq('id', authUser.id)
              .maybeSingle();
            if (prof) {
              profileUid = typeof prof.uid === 'string' ? prof.uid : null;
              profileName = typeof prof.full_name === 'string' ? prof.full_name : null;
              if (prof.is_active === false) profileActive = false;
            }
          } catch {
            // Fall back to user_metadata if profiles table not yet migrated
          }

          if (!profileActive || authUser.user_metadata?.is_active === false) {
            await supabase.auth.signOut();
            return {
              ok: false,
              error: 'This account has been deactivated by the administrator.',
            };
          }

          const workspaceUid = deriveWorkspaceUidFromAuthUser(
            authUser.id,
            profileUid,
            authUser.user_metadata?.uid
          );
          const normalizedEmail = (authUser.email || email).trim().toLowerCase();

          try {
            const sbToken = data.session?.access_token;
            if (sbToken) {
              const syncRes = await fetch('/api/customer-auth/sync-supabase', {
                method: 'POST',
                credentials: 'include',
                headers: {
                  Authorization: `Bearer ${sbToken}`,
                  'X-Requested-With': 'XMLHttpRequest',
                },
              });
              const syncJson = (await syncRes.json().catch(() => null)) as {
                ok?: boolean;
                token?: string;
              } | null;
              if (syncRes.ok && syncJson?.ok && typeof syncJson.token === 'string') {
                setCustomerBearerToken(syncJson.token);
              }
            }
          } catch {
            // Non-fatal
          }

          const nextSession: UnlockedOverlaySession = {
            accessId: workspaceUid,
            label: profileName || normalizedEmail || workspaceUid,
            unlockedAt: Date.now(),
            authType: 'supabase_auth',
            userId: authUser.id,
            email: normalizedEmail,
            normalizedUserKey: normalizeCloudUserKey(normalizedEmail || workspaceUid),
          };

          setSession(nextSession);
          persistSession(nextSession);
          return { ok: true, session: nextSession };
        } catch {
          return {
            ok: false,
            error: 'Invalid Login ID or Password. Please check with Star Event Live Admin.',
          };
        }
      }

      return {
        ok: false,
        error:
          'Invalid Login ID or Password. Please check the credentials created in Admin Panel.',
      };
    },
    []
  );

  const unlockWithGoogle = useCallback(async (): Promise<UnlockResult> => {
    try {
      const fbUser = await signInWithGooglePopup();
      const idToken = await fbUser.getIdToken();
      const emailLower = fbUser.email ? fbUser.email.trim().toLowerCase() : undefined;
      const fallbackAccessId = `FB_${fbUser.uid.slice(0, 24).toUpperCase()}`;

      let token = '';
      let customerId = fallbackAccessId;
      let label = fbUser.displayName || emailLower || fallbackAccessId;
      let isOwner = false;
      let gateToken = '';
      let normalizedKey = normalizeCloudUserKey(emailLower || fallbackAccessId);

      try {
        const syncRes = await fetch('/api/customer-auth/sync-firebase', {
          method: 'POST',
          credentials: 'include',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'X-Requested-With': 'XMLHttpRequest',
          },
        });
        const syncJson = (await syncRes.json().catch(() => null)) as {
          ok?: boolean;
          token?: string;
          customerId?: string;
          normalizedUserKey?: string;
          label?: string;
          isOwnerAccount?: boolean;
          ownerGateToken?: string;
        } | null;

        if (syncRes.ok && syncJson?.ok) {
          if (typeof syncJson.token === 'string') token = syncJson.token;
          if (typeof syncJson.customerId === 'string' && syncJson.customerId) {
            customerId = syncJson.customerId;
          }
          if (typeof syncJson.label === 'string' && syncJson.label) {
            label = syncJson.label;
          }
          if (typeof syncJson.normalizedUserKey === 'string' && syncJson.normalizedUserKey) {
            normalizedKey = syncJson.normalizedUserKey;
          }
          isOwner = syncJson.isOwnerAccount === true;
          gateToken =
            isOwner && typeof syncJson.ownerGateToken === 'string'
              ? syncJson.ownerGateToken
              : '';
        }
      } catch {
        // Non-fatal: Firebase Auth client session is still active
      }

      if (token) {
        setCustomerBearerToken(token);
      }
      setIsOwnerAccount(isOwner);
      setOwnerGateToken(gateToken);

      const nextSession: UnlockedOverlaySession = {
        accessId: customerId,
        label,
        unlockedAt: Date.now(),
        authType: 'firebase_auth',
        userId: fbUser.uid,
        email: emailLower,
        normalizedUserKey: normalizedKey,
      };

      setSession(nextSession);
      persistSession(nextSession);
      return { ok: true, session: nextSession };
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
        return {
          ok: false,
          error: 'Google sign-in was cancelled. Please try again.',
        };
      }
      return {
        ok: false,
        error: 'Could not complete Google sign-in. Please allow popups and try again.',
      };
    }
  }, []);

  const signupWithCredentials = useCallback(
    async (input: SignupInput): Promise<SignupResult> => {
      try {
        const res = await fetch('/api/customer-auth/signup', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({
            mode: input.mode,
            name: input.name.trim(),
            identifier: input.identifier.trim(),
            password: input.password.trim(),
          }),
        });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
          accessId?: string;
          loginIdentifier?: string;
          loginType?: 'mobile' | 'gmail';
          displayName?: string;
        } | null;

        if (!res.ok || !json?.ok) {
          return {
            ok: false,
            error: json?.error || 'Could not complete signup. Please check your details.',
          };
        }

        return {
          ok: true,
          accessId: json.accessId,
          loginIdentifier: json.loginIdentifier,
          loginType: json.loginType,
          displayName: json.displayName,
        };
      } catch {
        return {
          ok: false,
          error: 'Network error while creating account. Please try again.',
        };
      }
    },
    []
  );

  const value = useMemo<OverlayAccessContextValue>(
    () => ({
      session,
      isUnlocked: Boolean(session),
      isReady,
      isOwnerAccount,
      ownerGateToken,
      unlockWithCredentials,
      signupWithCredentials,
      unlockWithGoogle,
      lockAndLogout,
      getPaymentAuthHeaders,
    }),
    [
      session,
      isReady,
      isOwnerAccount,
      ownerGateToken,
      unlockWithCredentials,
      signupWithCredentials,
      unlockWithGoogle,
      lockAndLogout,
      getPaymentAuthHeaders,
    ]
  );

  return (
    <OverlayAccessContext.Provider value={value}>
      {children}
    </OverlayAccessContext.Provider>
  );
}

export function useOverlayAccess(): OverlayAccessContextValue {
  const ctx = useContext(OverlayAccessContext);
  if (!ctx) {
    throw new Error('useOverlayAccess must be used inside <OverlayAccessProvider>');
  }
  return ctx;
}
