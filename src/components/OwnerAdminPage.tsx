import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  auth,
  signInWithGooglePopup,
  signOutFirebaseAuth,
  subscribeFirebaseAuth,
  waitForFirebaseAuthReady,
} from '../firebase';
import {
  createFirebaseAccessAccount,
  deleteFirebaseAccessAccount,
  getAccountScoreboardUrls,
  isAccessAccountExpired,
  isOwnerGoogleUser,
  listFirebaseAccessAccounts,
  normalizeAccessAccountId,
  toEpochMillis,
  updateFirebaseAccessAccount,
  type AccessAccountPermission,
  type FirebaseAccessAccount,
} from '../lib/firebaseAccessAccounts';
import { AdminAccessKeysPanel } from './AdminAccessKeysPanel';
import { AdminPaymentsPanel } from './AdminPaymentsPanel';
import { AdminTournamentCodesPanel } from './AdminTournamentCodesPanel';
import { GenerateUserPanel } from './GenerateUserPanel';
import { AuctionRentalAdminPanel } from './auction/AuctionRentalAdminPanel';

interface OwnerAdminPageProps {
  ownerGateToken?: string;
  onBackHome: () => void;
}

interface OverlayAccountDTO {
  loginId: string;
  assignedUser: string;
  uid: string;
  isActive: boolean;
  permissions: AccessAccountPermission[];
  expiresAtMs: number | null;
  createdAt: string;
  updatedAt: string;
  source: 'firestore' | 'rtdb' | 'server';
}

function randomAdminInt(maxExclusive: number): number {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    return arr[0] % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

function generateClientLoginId(): string {
  const num = 1000 + randomAdminInt(9000);
  return `STAR-${num}`;
}

function generateClientPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += chars[randomAdminInt(chars.length)];
  }
  return out;
}

function mapFirebaseAccountToDTO(acct: FirebaseAccessAccount): OverlayAccountDTO {
  const createdMs = toEpochMillis(acct.createdAt) ?? Date.now();
  const updatedMs = toEpochMillis(acct.updatedAt) ?? createdMs;
  return {
    loginId: acct.accessId,
    assignedUser: acct.label || 'Authorized Operator',
    uid: acct.workspaceUid || acct.accessId,
    isActive: acct.isActive,
    permissions: acct.permissions && acct.permissions.length > 0 ? acct.permissions : ['scoreboard', 'overlay_control'],
    expiresAtMs: toEpochMillis(acct.expiresAt),
    createdAt: new Date(createdMs).toISOString(),
    updatedAt: new Date(updatedMs).toISOString(),
    source: acct.storageSource || 'firestore',
  };
}

function dateInputToEndOfDayMs(dateStr: string): number | null {
  const clean = dateStr.trim();
  if (!clean) return null;
  const parsed = Date.parse(`${clean}T23:59:59.999Z`);
  return Number.isFinite(parsed) ? parsed : null;
}

function msToDateInput(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return '';
  try {
    return new Date(ms).toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

function OverlayAccountsManager({
  adminToken,
  onLockAdmin,
}: {
  adminToken: string;
  onLockAdmin: () => void;
}) {
  const [fbUser, setFbUser] = useState<User | null>(() => auth.currentUser);
  const [fbAuthReady, setFbAuthReady] = useState<boolean>(() => Boolean(auth.currentUser));
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [serverPersistent, setServerPersistent] = useState<boolean | null>(null);

  const [accounts, setAccounts] = useState<OverlayAccountDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Create form
  const [loginId, setLoginId] = useState(() => generateClientLoginId());
  const [password, setPassword] = useState(() => generateClientPassword());
  const [showCreatePass, setShowCreatePass] = useState(true);
  const [assignedUser, setAssignedUser] = useState('');
  const [uid, setUid] = useState('');
  const [validUntilDate, setValidUntilDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [justCreated, setJustCreated] = useState<{
    loginId: string;
    password: string;
    assignedUser: string;
    uid: string;
  } | null>(null);
  const [copiedBundle, setCopiedBundle] = useState(false);

  // Edit / Reset password modal state
  const [editingAccount, setEditingAccount] = useState<OverlayAccountDTO | null>(null);
  const [editAssignedUser, setEditAssignedUser] = useState('');
  const [editUid, setEditUid] = useState('');
  const [editValidUntilDate, setEditValidUntilDate] = useState('');
  const [editNewPassword, setEditNewPassword] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void waitForFirebaseAuthReady().then((restoredUser) => {
      if (!active) return;
      setFbUser(restoredUser);
      setFbAuthReady(true);
    });
    const unsub = subscribeFirebaseAuth((user) => {
      if (!active) return;
      setFbUser(user);
      setFbAuthReady(true);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const ownerGoogleReady = isOwnerGoogleUser(fbUser);

  const handleConnectGoogle = async () => {
    setErrorMsg(null);
    setConnectingGoogle(true);
    try {
      const user = await signInWithGooglePopup();
      setFbUser(user);
      setFbAuthReady(true);
      // Best-effort sync of verified Google ID token to server cookie session
      try {
        const idToken = await user.getIdToken();
        if (idToken) {
          await fetch('/api/customer-auth/sync-firebase', {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
              Authorization: `Bearer ${idToken}`,
            },
          });
        }
      } catch {
        // Non-fatal: Firebase Auth itself is already persisted permanently in browser
      }
    } catch {
      setErrorMsg('Google sign-in was cancelled or blocked. Allow popups and try again.');
    } finally {
      setConnectingGoogle(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    setErrorMsg(null);
    try {
      await signOutFirebaseAuth();
      setFbUser(null);
    } catch {
      setErrorMsg('Could not disconnect Google account right now.');
    }
  };

  const onLockAdminRef = useRef(onLockAdmin);
  useEffect(() => {
    onLockAdminRef.current = onLockAdmin;
  }, [onLockAdmin]);

  const mountedRef = useRef(true);
  const loadSeqRef = useRef(0);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadAccounts = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setErrorMsg(null);

    const controller = new AbortController();
    const fetchTimer = window.setTimeout(() => controller.abort(), 6000);

    try {
      const serverPromise = (async () => {
        const res = await fetch('/api/admin/overlay-accounts', {
          credentials: 'include',
          headers: { Authorization: `Bearer ${adminToken}` },
          cache: 'no-store',
          signal: controller.signal,
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          accounts?: Array<Partial<OverlayAccountDTO> & { loginId?: string }>;
          persistentStoreConfigured?: boolean;
          error?: string;
        } | null;
        return { res, data };
      })();

      const shouldQueryFirestore = isOwnerGoogleUser(auth.currentUser);
      const firestorePromise = shouldQueryFirestore
        ? listFirebaseAccessAccounts()
        : Promise.resolve<FirebaseAccessAccount[] | null>(null);

      const [serverResult, firestoreResult] = await Promise.allSettled([
        serverPromise,
        firestorePromise,
      ]);

      if (!mountedRef.current || seq !== loadSeqRef.current) return;

      const merged = new Map<string, OverlayAccountDTO>();
      let loadErrors: string[] = [];
      let isServerPersistent = false;

      // 1. Handle server-side persistent store response
      if (serverResult.status === 'fulfilled') {
        const { res, data } = serverResult.value;
        if (res.status === 401) {
          setLoading(false);
          onLockAdminRef.current();
          return;
        }
        if (data && typeof data.persistentStoreConfigured === 'boolean') {
          isServerPersistent = data.persistentStoreConfigured;
          setServerPersistent(data.persistentStoreConfigured);
        } else {
          setServerPersistent(false);
        }
        if (!res.ok || !data?.ok) {
          if (data?.error) {
            loadErrors.push(data.error);
          }
        } else if (Array.isArray(data.accounts)) {
          for (const item of data.accounts) {
            if (!item?.loginId) continue;
            const cleanId = normalizeAccessAccountId(item.loginId);
            if (cleanId.length < 3) continue;
            merged.set(cleanId, {
              loginId: cleanId,
              assignedUser: item.assignedUser || 'Authorized Operator',
              uid: item.uid || cleanId,
              isActive: item.isActive !== false,
              permissions:
                Array.isArray(item.permissions) && item.permissions.length > 0
                  ? (item.permissions as AccessAccountPermission[])
                  : ['scoreboard', 'overlay_control'],
              expiresAtMs: typeof item.expiresAtMs === 'number' ? item.expiresAtMs : null,
              createdAt: item.createdAt || new Date().toISOString(),
              updatedAt: item.updatedAt || item.createdAt || new Date().toISOString(),
              source: isServerPersistent ? 'firestore' : 'server',
            });
          }
        }
      } else {
        setServerPersistent(false);
        if (!shouldQueryFirestore) {
          loadErrors.push('Could not reach server to check account status.');
        }
      }

      // 2. Primary permanent database: Firebase Firestore accessAccounts
      if (shouldQueryFirestore) {
        if (firestoreResult.status === 'fulfilled' && Array.isArray(firestoreResult.value)) {
          for (const fbAcct of firestoreResult.value) {
            merged.set(fbAcct.accessId, mapFirebaseAccountToDTO(fbAcct));
          }
          loadErrors = [];
        } else if (firestoreResult.status === 'rejected') {
          const err = firestoreResult.reason;
          const msg = err instanceof Error ? err.message : 'Failed to load users from database.';
          loadErrors.push(msg);
        }
      }

      if (merged.size > 0) {
        const sorted = Array.from(merged.values()).sort(
          (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
        );
        setAccounts(sorted);
      } else if (loadErrors.length === 0 && (shouldQueryFirestore || isServerPersistent)) {
        setAccounts([]);
      }

      if (loadErrors.length > 0) {
        setErrorMsg(loadErrors[0]);
      }
    } finally {
      window.clearTimeout(fetchTimer);
      if (mountedRef.current && seq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [adminToken]);

  const fbUserUid = fbUser?.uid ?? null;
  useEffect(() => {
    if (!fbAuthReady) return;
    void loadAccounts();
  }, [fbAuthReady, fbUserUid, loadAccounts]);

  const handleAutoGenerate = () => {
    setLoginId(generateClientLoginId());
    setPassword(generateClientPassword());
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanLoginId = normalizeAccessAccountId(loginId);
    const plainPassSnapshot = password.trim();
    const assignedSnapshot = assignedUser.trim() || 'Authorized Operator';
    const cleanUid = normalizeAccessAccountId(uid || cleanLoginId) || cleanLoginId;
    const expiresAtMs = dateInputToEndOfDayMs(validUntilDate);

    if (cleanLoginId.length < 3) {
      setErrorMsg('Login ID must be at least 3 characters (letters, numbers, - or _).');
      return;
    }
    if (plainPassSnapshot.length < 4 || plainPassSnapshot.length > 128) {
      setErrorMsg('Password must be between 4 and 128 characters.');
      return;
    }

    setSaving(true);
    try {
      let createdDTO: OverlayAccountDTO | null = null;

      if (isOwnerGoogleUser(auth.currentUser)) {
        // Primary permanent save to Firebase Firestore — waits for commit before returning
        const saved = await createFirebaseAccessAccount({
          accessId: cleanLoginId,
          password: plainPassSnapshot,
          label: assignedSnapshot,
          workspaceUid: cleanUid,
          permissions: ['scoreboard', 'overlay_control'],
          expiresAtMs,
        });
        createdDTO = mapFirebaseAccountToDTO(saved);
      } else if (serverPersistent === true) {
        const res = await fetch('/api/admin/overlay-accounts', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            loginId: cleanLoginId,
            password: plainPassSnapshot,
            assignedUser: assignedSnapshot,
            uid: cleanUid,
            permissions: ['scoreboard', 'overlay_control'],
            expiresAtMs,
          }),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          account?: Partial<OverlayAccountDTO> & { loginId?: string };
          error?: string;
        } | null;
        if (!res.ok || !data?.ok || !data.account?.loginId) {
          setErrorMsg(data?.error || 'Could not save user account to the database.');
          return;
        }
        createdDTO = {
          loginId: data.account.loginId,
          assignedUser: data.account.assignedUser || assignedSnapshot,
          uid: data.account.uid || cleanUid,
          isActive: data.account.isActive !== false,
          permissions: ['scoreboard', 'overlay_control'],
          expiresAtMs: data.account.expiresAtMs ?? expiresAtMs,
          createdAt: data.account.createdAt || new Date().toISOString(),
          updatedAt: data.account.updatedAt || new Date().toISOString(),
          source: 'firestore',
        };
      } else {
        setErrorMsg(
          'Connect your Owner Google account (ccurshyy@gmail.com) above before generating users so they are saved permanently to Firebase.'
        );
        return;
      }

      setJustCreated({
        loginId: createdDTO.loginId,
        password: plainPassSnapshot,
        assignedUser: createdDTO.assignedUser,
        uid: createdDTO.uid,
      });
      setCopiedBundle(false);
      setSuccessMsg(
        `Saved Login ID "${createdDTO.loginId}" permanently to the database.`
      );
      setLoginId(generateClientLoginId());
      setPassword(generateClientPassword());
      setAssignedUser('');
      setUid('');
      setValidUntilDate('');
      await loadAccounts();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to save user login to the database.';
      setErrorMsg(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (acct: OverlayAccountDTO) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyId(acct.loginId);
    try {
      const nextActive = !acct.isActive;
      if (isOwnerGoogleUser(auth.currentUser) && acct.source !== 'server') {
        await updateFirebaseAccessAccount(acct.loginId, { isActive: nextActive });
      } else {
        const res = await fetch(
          `/api/admin/overlay-accounts/${encodeURIComponent(acct.loginId)}`,
          {
            method: 'PATCH',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({ isActive: nextActive }),
          }
        );
        const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
        if (!res.ok || !data?.ok) {
          setErrorMsg(data?.error || 'Failed to update user account status.');
          return;
        }
      }
      setSuccessMsg(
        `Account "${acct.loginId}" is now ${nextActive ? 'Active' : 'Inactive'}.`
      );
      await loadAccounts();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to update user account status.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    const nextPass = editNewPassword.trim();
    if (nextPass && (nextPass.length < 4 || nextPass.length > 128)) {
      setErrorMsg('New password must be between 4 and 128 characters.');
      return;
    }
    const expiresAtMs = dateInputToEndOfDayMs(editValidUntilDate);
    setSavingEdit(true);
    try {
      if (isOwnerGoogleUser(auth.currentUser) && editingAccount.source !== 'server') {
        await updateFirebaseAccessAccount(editingAccount.loginId, {
          label: editAssignedUser,
          workspaceUid: editUid || editingAccount.loginId,
          expiresAtMs,
          ...(nextPass ? { newPassword: nextPass } : {}),
        });
      } else {
        const res = await fetch(
          `/api/admin/overlay-accounts/${encodeURIComponent(editingAccount.loginId)}`,
          {
            method: 'PATCH',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({
              assignedUser: editAssignedUser,
              uid: editUid,
              expiresAtMs,
              ...(nextPass ? { newPassword: nextPass } : {}),
            }),
          }
        );
        const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
        if (!res.ok || !data?.ok) {
          setErrorMsg(data?.error || 'Failed to update account.');
          return;
        }
      }
      const editedId = editingAccount.loginId;
      setEditingAccount(null);
      setEditNewPassword('');
      setEditValidUntilDate('');
      setSuccessMsg(`Updated Login "${editedId}" in the database.`);
      await loadAccounts();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error updating account.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (acct: OverlayAccountDTO) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyId(acct.loginId);
    try {
      if (isOwnerGoogleUser(auth.currentUser) && acct.source !== 'server') {
        await deleteFirebaseAccessAccount(acct.loginId);
      } else {
        const res = await fetch(
          `/api/admin/overlay-accounts/${encodeURIComponent(acct.loginId)}`,
          {
            method: 'DELETE',
            credentials: 'include',
            headers: {
              'X-Requested-With': 'XMLHttpRequest',
              Authorization: `Bearer ${adminToken}`,
            },
          }
        );
        const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
        if (!res.ok || !data?.ok) {
          setErrorMsg(data?.error || 'Failed to revoke user account.');
          return;
        }
      }
      setConfirmDeleteId(null);
      if (justCreated?.loginId === acct.loginId) {
        setJustCreated(null);
      }
      setSuccessMsg(`Revoked Login "${acct.loginId}".`);
      await loadAccounts();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to revoke user account.');
    } finally {
      setBusyId(null);
    }
  };

  const copyLoginId = (id: string) => {
    navigator.clipboard?.writeText(id).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <Tv className="w-5 h-5 text-[#FFE600] shrink-0" aria-hidden="true" />
          <div>
            <h3 className="font-display text-base sm:text-lg font-black text-white leading-tight">
              Scoreboard Overlay Control Accounts
            </h3>
            <p className="text-[11px] font-mono text-zinc-400">
              Firebase Firestore permanent storage · Hashed credentials
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onLockAdmin}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-950/60 hover:bg-red-900/70 border border-red-500/35 text-xs font-semibold text-red-200 whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" />
            Lock Admin
          </button>
        </div>
      </div>

      {ownerGoogleReady ? (
        <div className="rounded-xl bg-emerald-950/45 border border-emerald-500/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span className="text-xs font-semibold text-emerald-100 truncate">
              Google Sync Connected (Permanent) · {fbUser?.email}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleDisconnectGoogle()}
            className="text-[11px] font-semibold text-emerald-200/80 hover:text-white underline underline-offset-2 whitespace-nowrap cursor-pointer"
          >
            Disconnect
          </button>
        </div>
      ) : fbAuthReady && serverPersistent === false ? (
        <div className="rounded-xl bg-[#071E36] border border-[#3B82F6]/45 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-[#93C5FD]">
              Connect Owner Google Account for Permanent Database Sync
            </p>
            <p className="text-[11px] text-zinc-300">
              Sign in with ccurshyy@gmail.com once — your session stays saved permanently in this browser across pages and reloads.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleConnectGoogle()}
            disabled={connectingGoogle}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#1A75FF] hover:bg-[#2580FF] disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{connectingGoogle ? 'Connecting...' : 'Connect Google'}</span>
          </button>
        </div>
      ) : null}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-red-950/75 border border-red-500/50 px-4 py-2.5 text-xs font-medium text-red-100"
        >
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl bg-emerald-950/65 border border-emerald-500/45 px-4 py-2.5 text-xs font-medium text-emerald-100">
          {successMsg}
        </div>
      )}

      {justCreated && (
        <div className="rounded-xl bg-[#071E36] border border-emerald-400/50 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
              New User Login Ready — Share With Client
            </p>
            <button
              type="button"
              onClick={() => {
                const urls = getAccountScoreboardUrls({
                  accessId: justCreated.loginId,
                  workspaceUid: justCreated.uid,
                });
                const text = [
                  'Star Event Live Login',
                  `ID: ${justCreated.loginId}`,
                  `Password: ${justCreated.password}`,
                  `Control URL: ${urls.controlUrl}`,
                  `Overlay URL: ${urls.overlayUrl}`,
                ].join('\n');
                navigator.clipboard?.writeText(text).catch(() => {});
                setCopiedBundle(true);
                window.setTimeout(() => setCopiedBundle(false), 1800);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A75FF] hover:bg-[#2580FF] text-white text-xs font-bold"
            >
              {copiedBundle ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedBundle ? 'Copied!' : 'Copy ID & Password'}</span>
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
            <div className="rounded-lg bg-[#040B2D] border border-[#3B82F6]/30 px-3 py-2">
              <span className="text-[#93C5FD]/70 block text-[10px]">LOGIN ID</span>
              <span className="text-white font-bold">{justCreated.loginId}</span>
            </div>
            <div className="rounded-lg bg-[#040B2D] border border-[#3B82F6]/30 px-3 py-2">
              <span className="text-[#93C5FD]/70 block text-[10px]">PASSWORD</span>
              <span className="text-emerald-300 font-bold">{justCreated.password}</span>
            </div>
            <div className="sm:col-span-2 rounded-lg bg-[#040B2D] border border-[#3B82F6]/30 px-3 py-2 break-all">
              <span className="text-[#93C5FD]/70 block text-[10px]">SCOREBOARD OVERLAY URL</span>
              <span className="text-[#93C5FD]">
                {getAccountScoreboardUrls({ accessId: justCreated.loginId, workspaceUid: justCreated.uid }).overlayUrl}
              </span>
            </div>
          </div>
        </div>
      )}

      <form
        onSubmit={handleCreate}
        className="rounded-xl bg-[#050E36] border border-[#3B82F6]/35 p-4 space-y-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#60A5FA]">
            Generate User Login ID &amp; Password
          </p>
          <button
            type="button"
            onClick={handleAutoGenerate}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#0A1852] hover:bg-[#102575] border border-[#3B82F6]/40 text-[11px] font-bold text-[#93C5FD] hover:text-white transition-colors"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Auto-Generate ID &amp; Pass</span>
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-[#93C5FD]">
              User Login ID *
            </label>
            <input
              type="text"
              required
              value={loginId}
              onChange={(e) => setLoginId(e.target.value.toUpperCase())}
              placeholder="e.g. STAR-2045"
              className="w-full px-3 py-2 rounded-lg bg-[#071240] border border-[#3B82F6]/35 focus:border-[#60A5FA] focus:outline-none text-xs font-mono text-white uppercase"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-[#93C5FD]">
              Password (min 4 chars) *
            </label>
            <div className="relative">
              <input
                type={showCreatePass ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Set user password"
                className="w-full pl-3 pr-9 py-2 rounded-lg bg-[#071240] border border-[#3B82F6]/35 focus:border-[#60A5FA] focus:outline-none text-xs font-mono text-white"
              />
              <button
                type="button"
                onClick={() => setShowCreatePass((v) => !v)}
                aria-label={showCreatePass ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#93C5FD] hover:text-white"
              >
                {showCreatePass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-[#93C5FD]">
              Client / Operator Name
            </label>
            <input
              type="text"
              value={assignedUser}
              onChange={(e) => setAssignedUser(e.target.value)}
              placeholder="e.g. Bharat Nirguda"
              className="w-full px-3 py-2 rounded-lg bg-[#071240] border border-[#3B82F6]/35 focus:border-[#60A5FA] focus:outline-none text-xs text-white"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-[#93C5FD]">
              Workspace UID (optional)
            </label>
            <input
              type="text"
              value={uid}
              onChange={(e) => setUid(e.target.value.toUpperCase())}
              placeholder="Same as Login ID if blank"
              className="w-full px-3 py-2 rounded-lg bg-[#071240] border border-[#3B82F6]/35 focus:border-[#60A5FA] focus:outline-none text-xs font-mono text-white uppercase"
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <label className="block text-[11px] font-semibold text-[#93C5FD]">
              Valid Until (optional — leave blank for no expiry)
            </label>
            <input
              type="date"
              value={validUntilDate}
              onChange={(e) => setValidUntilDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#071240] border border-[#3B82F6]/35 focus:border-[#60A5FA] focus:outline-none text-xs font-mono text-white"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1A75FF] hover:bg-[#2580FF] disabled:opacity-60 text-white font-display font-bold text-xs uppercase tracking-wide shadow-[0_6px_20px_rgba(26,117,255,0.35)]"
        >
          <Plus className="w-4 h-4 text-white" />
          <span>{saving ? 'Saving to Database...' : 'Create User ID & Password'}</span>
        </button>
      </form>

      <div className="space-y-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
          Authorized Overlay Accounts ({accounts.length})
        </h4>

        {loading && accounts.length === 0 ? (
          <div className="rounded-xl bg-[#09090D] border border-white/10 p-5 text-center text-xs text-zinc-400">
            Loading saved user accounts from database...
          </div>
        ) : accounts.length === 0 ? (
          <div className="rounded-xl bg-[#09090D] border border-white/10 p-5 text-center text-xs text-zinc-400">
            No Overlay Controller accounts created yet. Create a dedicated controller account above for operators.
          </div>
        ) : (
          <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
            {accounts.map((acct) => {
              const expired = isAccessAccountExpired({ expiresAt: acct.expiresAtMs });
              const urls = getAccountScoreboardUrls({
                accessId: acct.loginId,
                workspaceUid: acct.uid,
              });
              const isBusy = busyId === acct.loginId;
              return (
              <div
                key={acct.loginId}
                className="rounded-xl border border-white/12 bg-[#0D0D13] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <KeyRound className="w-3.5 h-3.5 text-[#FFE600] shrink-0" />
                    <span className="font-mono text-sm font-black text-[#FFE600]">
                      {acct.loginId}
                    </span>
                    <span className="text-xs text-zinc-400">·</span>
                    <span className="text-xs font-semibold text-zinc-200">
                      {acct.assignedUser}
                    </span>
                    <span className="text-xs text-zinc-400">·</span>
                    <span
                      className={`text-[11px] font-bold ${
                        !acct.isActive || expired ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {!acct.isActive ? 'Revoked / Inactive' : expired ? 'Expired' : 'Active'}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-zinc-400 break-all">
                    UID: {urls.workspaceUid} · Overlay: /overlay?id={urls.workspaceUid}
                    {acct.expiresAtMs ? ` · Valid until ${new Date(acct.expiresAtMs).toLocaleDateString()}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => copyLoginId(acct.loginId)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-bold text-white"
                  >
                    {copiedId === acct.loginId ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3 text-[#FFE600]" />
                    )}
                    Copy ID
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setEditingAccount(acct);
                      setEditAssignedUser(acct.assignedUser);
                      setEditUid(acct.uid);
                      setEditValidUntilDate(msToDateInput(acct.expiresAtMs));
                      setEditNewPassword('');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FF8C00]/20 hover:bg-[#FF8C00]/30 border border-[#FF8C00]/40 text-[11px] font-bold text-orange-200 disabled:opacity-50"
                  >
                    <Edit3 className="w-3 h-3" />
                    Edit / Reset Pass
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleToggleActive(acct)}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold disabled:opacity-50 ${
                      acct.isActive
                        ? 'bg-amber-950/60 hover:bg-amber-900/70 border-amber-500/40 text-amber-200'
                        : 'bg-emerald-950/60 hover:bg-emerald-900/70 border-emerald-500/40 text-emerald-200'
                    }`}
                  >
                    {acct.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                  {confirmDeleteId !== acct.loginId ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmDeleteId(acct.loginId)}
                      aria-label={`Revoke ${acct.loginId}`}
                      className="p-1.5 rounded-lg bg-red-950/60 hover:bg-red-900/80 border border-red-500/35 text-red-200 disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDelete(acct)}
                        className="px-2 py-1.5 rounded-lg bg-red-600 text-[11px] font-bold text-white disabled:opacity-50"
                      >
                        Revoke
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1.5 rounded-lg bg-white/10 text-[11px] font-bold text-zinc-200"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>
              );
            })}
          </div>
        )}
      </div>

      {editingAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-md rounded-2xl bg-[#111116] border border-[#FFE600]/40 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h4 className="font-display font-bold text-sm text-white">
                Edit Account · {editingAccount.loginId}
              </h4>
              <button
                type="button"
                onClick={() => setEditingAccount(null)}
                className="p-1 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="block text-xs text-zinc-400">Assigned User</label>
                <input
                  type="text"
                  value={editAssignedUser}
                  onChange={(e) => setEditAssignedUser(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#09090D] border border-white/15 text-xs text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs text-zinc-400">Assigned Workspace UID</label>
                <input
                  type="text"
                  value={editUid}
                  onChange={(e) => setEditUid(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 rounded-lg bg-[#09090D] border border-white/15 text-xs font-mono text-white uppercase"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs text-zinc-400">
                  Valid Until (leave blank for no expiry)
                </label>
                <input
                  type="date"
                  value={editValidUntilDate}
                  onChange={(e) => setEditValidUntilDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#09090D] border border-white/15 text-xs font-mono text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs text-zinc-400">
                  Reset Password (leave blank to keep current)
                </label>
                <input
                  type="password"
                  value={editNewPassword}
                  onChange={(e) => setEditNewPassword(e.target.value)}
                  placeholder="Enter new password (min 4 chars)"
                  className="w-full px-3 py-2 rounded-lg bg-[#09090D] border border-white/15 text-xs text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingAccount(null)}
                className="px-4 py-2 rounded-lg bg-white/10 text-xs font-bold text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 rounded-lg bg-[#FFE600] text-[#09090D] text-xs font-black disabled:opacity-60"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/**
 * Strictly Locked Owner-Only Admin Route (`/owner-admin`).
 * Never linked or exposed to public visitors or non-owner Client Access IDs.
 * First-Run Setup / Claim Owner Access is permanently removed.
 * Admin Bearer session token is kept strictly in React memory (never localStorage/sessionStorage).
 */
export function OwnerAdminPage({ ownerGateToken, onBackHome }: OwnerAdminPageProps) {
  const [sessionChecking, setSessionChecking] = useState(true);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<
    | 'overlay-accounts'
    | 'access-keys'
    | 'tournament-codes'
    | 'generate-users'
    | 'payments'
    | 'auction-rentals'
  >(() => {
    if (typeof window === 'undefined') return 'overlay-accounts';
    try {
      const saved = window.sessionStorage.getItem('starevent_owner_admin_tab_v1');
      if (
        saved === 'overlay-accounts' ||
        saved === 'access-keys' ||
        saved === 'tournament-codes' ||
        saved === 'generate-users' ||
        saved === 'payments' ||
        saved === 'auction-rentals'
      ) {
        return saved;
      }
    } catch {
      // ignore storage read error
    }
    return 'overlay-accounts';
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem('starevent_owner_admin_tab_v1', activeTab);
    } catch {
      // ignore storage write error
    }
  }, [activeTab]);

  const [accessIdInput, setAccessIdInput] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Restore server admin session cookie if present
  useEffect(() => {
    let active = true;
    const restoreAdminSession = async () => {
      setSessionChecking(true);
      try {
        const headers: Record<string, string> = {};
        if (ownerGateToken) {
          headers['Authorization'] = `Bearer ${ownerGateToken}`;
        }
        const res = await fetch('/api/admin/session', {
          cache: 'no-store',
          credentials: 'include',
          headers,
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          token?: string;
        } | null;
        if (!active) return;
        if (res.ok && data?.ok && data.token) {
          setAdminToken(data.token);
        }
      } catch {
        // Non-fatal: owner can verify credentials inline
      } finally {
        if (active) setSessionChecking(false);
      }
    };
    void restoreAdminSession();
    return () => {
      active = false;
    };
  }, [ownerGateToken]);

  const handleOwnerLogin = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmedAccessId = accessIdInput.trim();
    const trimmedPassword = password.trim();

    if (!trimmedAccessId || !trimmedPassword) {
      setErrorMsg('Please enter your Admin ID and Password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          accessId: trimmedAccessId,
          password: trimmedPassword,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        token?: string;
        error?: string;
      } | null;

      if (!res.ok || !data?.ok || !data.token) {
        setErrorMsg(data?.error || 'Access denied. Invalid Owner Admin ID or Password.');
        return;
      }
      setAdminToken(data.token);
      setPassword('');
    } catch {
      setErrorMsg('Network error while verifying Owner Admin credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLockAdmin = async () => {
    const token = adminToken;
    setAdminToken(null);
    setAccessIdInput('');
    setPassword('');
    if (token) {
      try {
        await fetch('/api/admin/logout', {
          method: 'POST',
          credentials: 'include',
          headers: {
            Authorization: `Bearer ${token}`,
            'X-Requested-With': 'XMLHttpRequest',
          },
        });
      } catch {
        // Ignore network errors on logout
      }
    }
  };

  return (
    <div className="site-animated-ui owner-admin-navy min-h-screen bg-gradient-to-br from-[#030A2B] via-[#050E36] to-[#071240] text-white py-8 sm:py-14 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl overlay-home-btn text-xs sm:text-sm font-semibold transition-all"
          >
            <ArrowLeft className="w-4 h-4 text-[#60A5FA]" aria-hidden="true" />
            <span>Back to Star Event Live</span>
          </button>

          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#60A5FA]">
            Star Event Live · Owner Admin Panel
          </span>
        </div>

        <div className="rounded-2xl overlay-home-card overflow-hidden">
          <div className="h-1 w-full bg-gradient-to-r from-[#1460E0] via-[#1A75FF] to-[#60A5FA]" />

          <div className="p-5 sm:p-8 space-y-5">
            {sessionChecking ? (
              <div className="py-12 text-center space-y-2">
                <RefreshCw className="w-6 h-6 text-[#60A5FA] animate-spin mx-auto" aria-hidden="true" />
                <p className="text-xs sm:text-sm text-blue-100/85 font-semibold">
                  Restoring Owner Admin session...
                </p>
              </div>
            ) : adminToken ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 p-1.5 rounded-xl bg-[#040B2D]/90 border border-[#3B82F6]/30">
                  <button
                    type="button"
                    onClick={() => setActiveTab('overlay-accounts')}
                    className={`flex-1 min-w-[130px] sm:min-w-[185px] px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-lg text-[11px] sm:text-xs font-extrabold transition-all ${
                      activeTab === 'overlay-accounts'
                        ? 'overlay-home-btn-active text-white'
                        : 'overlay-home-btn'
                    }`}
                  >
                    Generate User ID &amp; Pass
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('access-keys')}
                    className={`flex-1 min-w-[130px] sm:min-w-[170px] px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-lg text-[11px] sm:text-xs font-extrabold transition-all ${
                      activeTab === 'access-keys'
                        ? 'overlay-home-btn-active text-white'
                        : 'overlay-home-btn'
                    }`}
                  >
                    Firebase Access Keys
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('tournament-codes')}
                    className={`flex-1 min-w-[130px] sm:min-w-[165px] px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-lg text-[11px] sm:text-xs font-extrabold transition-all ${
                      activeTab === 'tournament-codes'
                        ? 'overlay-home-btn-active text-white'
                        : 'overlay-home-btn'
                    }`}
                  >
                    Tournament Codes
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('generate-users')}
                    className={`flex-1 min-w-[130px] sm:min-w-[155px] px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-lg text-[11px] sm:text-xs font-extrabold transition-all ${
                      activeTab === 'generate-users'
                        ? 'overlay-home-btn-active text-white'
                        : 'overlay-home-btn'
                    }`}
                  >
                    Email Auth Users
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('payments')}
                    className={`flex-1 min-w-[130px] sm:min-w-[155px] px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-lg text-[11px] sm:text-xs font-extrabold transition-all ${
                      activeTab === 'payments'
                        ? 'overlay-home-btn-active text-white'
                        : 'overlay-home-btn'
                    }`}
                  >
                    Payments Ledger
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('auction-rentals')}
                    className={`flex-1 min-w-[130px] sm:min-w-[155px] px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-lg text-[11px] sm:text-xs font-extrabold transition-all ${
                      activeTab === 'auction-rentals'
                        ? 'bg-gradient-to-r from-[#dc2626] to-[#991b1b] border border-[#facc15] text-white'
                        : 'overlay-home-btn text-[#fde047]'
                    }`}
                  >
                    Auction Rentals
                  </button>
                </div>

                {activeTab === 'overlay-accounts' ? (
                  <OverlayAccountsManager
                    adminToken={adminToken}
                    onLockAdmin={() => void handleLockAdmin()}
                  />
                ) : activeTab === 'access-keys' ? (
                  <AdminAccessKeysPanel onLockAdmin={() => void handleLockAdmin()} />
                ) : activeTab === 'tournament-codes' ? (
                  <AdminTournamentCodesPanel
                    adminToken={adminToken}
                    onLockAdmin={() => void handleLockAdmin()}
                  />
                ) : activeTab === 'payments' ? (
                  <AdminPaymentsPanel
                    adminToken={adminToken}
                    onLockAdmin={() => void handleLockAdmin()}
                  />
                ) : activeTab === 'auction-rentals' ? (
                  <AuctionRentalAdminPanel
                    adminToken={adminToken}
                    onLockAdmin={() => void handleLockAdmin()}
                  />
                ) : (
                  <GenerateUserPanel
                    adminToken={adminToken}
                    onLockAdmin={() => void handleLockAdmin()}
                  />
                )}
              </div>
            ) : (
              <div className="max-w-md mx-auto space-y-5">
                <div className="text-center space-y-2">
                  <div className="w-12 h-12 mx-auto rounded-xl bg-[#0A1852] border border-[#3B82F6]/45 flex items-center justify-center">
                    <ShieldCheck className="w-6 h-6 text-[#60A5FA]" aria-hidden="true" />
                  </div>
                  <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#60A5FA]">
                    STAR EVENT LIVE · OWNER ADMIN
                  </p>
                  <h1 className="font-display text-2xl font-black text-white">
                    Owner Admin Login
                  </h1>
                  <p className="text-xs sm:text-sm text-[#93C5FD]/80">
                    Enter your Owner Admin ID and Password to open the Admin Panel and generate client Login IDs.
                  </p>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="rounded-xl bg-red-950/75 border border-red-500/50 px-4 py-2.5 text-xs font-semibold text-red-100 text-center"
                  >
                    {errorMsg}
                  </div>
                )}

                <form onSubmit={handleOwnerLogin} className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="owner-admin-access-id"
                      className="block text-xs font-bold uppercase tracking-wider text-[#BFDBFE]"
                    >
                      Admin ID
                    </label>
                    <input
                      id="owner-admin-access-id"
                      type="text"
                      autoComplete="username"
                      value={accessIdInput}
                      onChange={(e) => setAccessIdInput(e.target.value)}
                      placeholder="Enter Owner Admin ID"
                      className="w-full px-4 py-3 rounded-xl bg-[#EDF2FA] border border-[#3B82F6]/40 focus:border-[#1A75FF] focus:ring-2 focus:ring-[#1A75FF]/30 focus:outline-none text-sm font-mono font-semibold uppercase text-[#0B132B] placeholder:text-slate-400"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="owner-admin-password"
                      className="block text-xs font-bold uppercase tracking-wider text-[#BFDBFE]"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="owner-admin-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter Owner Admin Password"
                        className="w-full pl-4 pr-11 py-3 rounded-xl bg-[#EDF2FA] border border-[#3B82F6]/40 focus:border-[#1A75FF] focus:ring-2 focus:ring-[#1A75FF]/30 focus:outline-none text-sm font-semibold text-[#0B132B] placeholder:text-slate-400"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-900"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#1A75FF] hover:bg-[#2580FF] disabled:opacity-60 text-white font-display font-black text-sm uppercase tracking-wide shadow-[0_8px_24px_rgba(26,117,255,0.4)] transition-colors"
                  >
                    <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{submitting ? 'Verifying...' : 'Open Admin Panel'}</span>
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
