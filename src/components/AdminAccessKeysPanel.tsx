import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Lock,
  LogIn,
  MessageCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  auth,
  signInWithGooglePopup,
  subscribeFirebaseAuth,
  waitForFirebaseAuthReady,
} from '../firebase';
import {
  createFirebaseAccessAccount,
  deleteFirebaseAccessAccount,
  getAccountScoreboardUrls,
  isAccessAccountExpired,
  listFirebaseAccessAccounts,
  normalizeAccessAccountId,
  resetFirebaseAccessAccountPassword,
  toggleFirebaseAccessAccount,
  toEpochMillis,
  type FirebaseAccessAccount,
} from '../lib/firebaseAccessAccounts';

interface AdminAccessKeysPanelProps {
  onLockAdmin: () => void;
}

interface NewlyCreatedCredential {
  accessId: string;
  password: string;
  label: string;
  workspaceUid?: string;
}

function secureRandomInt(maxExclusive: number): number {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    return arr[0] % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

function generateRandomAccessId(): string {
  const digits = 1000 + secureRandomInt(9000);
  return `STAR-${digits}`;
}

function generateRandomPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += chars[secureRandomInt(chars.length)];
  }
  return out;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export function AdminAccessKeysPanel({ onLockAdmin }: AdminAccessKeysPanelProps) {
  const [fbUser, setFbUser] = useState<User | null>(() => auth.currentUser);
  const [fbAuthReady, setFbAuthReady] = useState<boolean>(() => Boolean(auth.currentUser));
  const [connectingGoogle, setConnectingGoogle] = useState(false);

  const [accounts, setAccounts] = useState<FirebaseAccessAccount[]>([]);
  const [loadingKeys, setLoadingKeys] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Generator fields
  const [labelInput, setLabelInput] = useState('');
  const [accessIdInput, setAccessIdInput] = useState(() => generateRandomAccessId());
  const [passwordInput, setPasswordInput] = useState(() => generateRandomPassword());
  const [justCreated, setJustCreated] = useState<NewlyCreatedCredential | null>(null);

  // Reset password modal state
  const [resetTarget, setResetTarget] = useState<FirebaseAccessAccount | null>(null);
  const [resetPasswordInput, setResetPasswordInput] = useState('');
  const [resetting, setResetting] = useState(false);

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

  const fetchKeys = useCallback(async () => {
    if (!auth.currentUser) {
      setAccounts([]);
      return;
    }
    setLoadingKeys(true);
    setErrorMsg(null);
    try {
      const list = await listFirebaseAccessAccounts();
      setAccounts(list);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not load Firebase Access IDs.';
      if (msg.toLowerCase().includes('permission')) {
        setErrorMsg(
          'Sign in with your Owner Google account (ccurshyy@gmail.com) to manage Firebase Access IDs.'
        );
      } else {
        setErrorMsg(`Could not load Access IDs from Firebase: ${msg}`);
      }
    } finally {
      setLoadingKeys(false);
    }
  }, []);

  useEffect(() => {
    if (fbUser) {
      void fetchKeys();
    }
  }, [fbUser, fetchKeys]);

  const handleConnectGoogleAdmin = async () => {
    setErrorMsg(null);
    setConnectingGoogle(true);
    try {
      await signInWithGooglePopup();
    } catch {
      setErrorMsg('Google sign-in was cancelled or blocked. Please allow popups and try again.');
    } finally {
      setConnectingGoogle(false);
    }
  };

  const handleRandomize = () => {
    setAccessIdInput(generateRandomAccessId());
    setPasswordInput(generateRandomPassword());
  };

  const handleCreateKey = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!auth.currentUser) {
      setErrorMsg('Connect your Owner Google account above first to save Access IDs in Firebase.');
      return;
    }

    const cleanId = normalizeAccessAccountId(accessIdInput);
    const cleanPass = passwordInput.trim().slice(0, 64);
    const cleanLabel = labelInput.trim().slice(0, 80);

    if (cleanId.length < 3) {
      setErrorMsg('Access ID must be at least 3 characters (letters, numbers, - or _).');
      return;
    }
    if (cleanPass.length < 4) {
      setErrorMsg('Password must be at least 4 characters.');
      return;
    }

    setSaving(true);
    try {
      const created = await createFirebaseAccessAccount({
        accessId: cleanId,
        password: cleanPass,
        label: cleanLabel || 'Client Access',
      });
      setJustCreated({
        accessId: created.accessId,
        password: cleanPass,
        label: created.label,
        workspaceUid: created.workspaceUid,
      });
      setLabelInput('');
      setAccessIdInput(generateRandomAccessId());
      setPasswordInput(generateRandomPassword());
      await fetchKeys();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save Access ID in Firebase.';
      setErrorMsg(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (row: FirebaseAccessAccount) => {
    setBusyId(row.accessId);
    setErrorMsg(null);
    try {
      const nextActive = !row.isActive;
      await toggleFirebaseAccessAccount(row.accessId, nextActive);
      setAccounts((prev) =>
        prev.map((item) =>
          item.accessId === row.accessId ? { ...item, isActive: nextActive } : item
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update account status.';
      setErrorMsg(msg);
    } finally {
      setBusyId(null);
    }
  };

  const handleResetPasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    const cleanPass = resetPasswordInput.trim().slice(0, 64);
    if (cleanPass.length < 4) {
      setErrorMsg('New password must be at least 4 characters.');
      return;
    }

    setResetting(true);
    setErrorMsg(null);
    try {
      await resetFirebaseAccessAccountPassword(resetTarget.accessId, cleanPass);
      setJustCreated({
        accessId: resetTarget.accessId,
        password: cleanPass,
        label: resetTarget.label,
        workspaceUid: resetTarget.workspaceUid,
      });
      setResetTarget(null);
      setResetPasswordInput('');
      await fetchKeys();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to reset password.';
      setErrorMsg(msg);
    } finally {
      setResetting(false);
    }
  };

  const handleDeleteKey = async (accessId: string) => {
    setBusyId(accessId);
    setErrorMsg(null);
    try {
      await deleteFirebaseAccessAccount(accessId);
      setAccounts((prev) => prev.filter((item) => item.accessId !== accessId));
      setConfirmDeleteId(null);
      if (justCreated?.accessId === accessId) {
        setJustCreated(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete Access ID.';
      setErrorMsg(msg);
    } finally {
      setBusyId(null);
    }
  };

  const formatShareBundle = (cred: NewlyCreatedCredential) => {
    const urls = getAccountScoreboardUrls({
      accessId: cred.accessId,
      workspaceUid: cred.workspaceUid,
    });
    return [
      'STAR EVENT LIVE — Overlay Access',
      cred.label ? `Client: ${cred.label}` : null,
      `Access ID: ${cred.accessId}`,
      `Password: ${cred.password}`,
      `Scoreboard Control: ${urls.controlUrl}`,
      `vMix / OBS Overlay URL (1920x1080): ${urls.overlayUrl}`,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleCopyBundle = async (cred: NewlyCreatedCredential, key: string) => {
    const ok = await copyText(formatShareBundle(cred));
    if (ok) {
      setCopiedId(key);
      window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
    }
  };

  const handleCopyIdOnly = async (accessId: string) => {
    const ok = await copyText(accessId);
    if (ok) {
      setCopiedId(accessId);
      window.setTimeout(() => setCopiedId((prev) => (prev === accessId ? null : prev)), 1500);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#FFE600] shrink-0" aria-hidden="true" />
          <div>
            <h3 className="font-display text-base sm:text-lg font-black text-white leading-tight">
              Access ID Generator
            </h3>
            <p className="text-[11px] font-mono text-zinc-400">
              Firebase Firestore · Permanent Hashed Credentials
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchKeys()}
            disabled={loadingKeys || !fbUser}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-50 border border-white/12 text-xs font-semibold text-zinc-200 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingKeys ? 'animate-spin' : ''}`} />
            Refresh
          </button>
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

      {/* Owner Firebase Auth Connection Banner */}
      {fbAuthReady && !fbUser && (
        <div className="rounded-xl bg-amber-950/50 border border-[#FFE600]/45 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-bold text-[#FFE600] uppercase tracking-wider">
              Connect Owner Google Account
            </p>
            <p className="text-xs text-zinc-300">
              Sign in with Google once to create, activate, and manage permanent Login IDs in Firebase.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleConnectGoogleAdmin()}
            disabled={connectingGoogle}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl btn-gold-pro text-[#070B28] font-display font-black text-xs uppercase tracking-wide whitespace-nowrap shrink-0"
          >
            <LogIn className="w-4 h-4" />
            <span>{connectingGoogle ? 'Connecting...' : 'Sign in with Google'}</span>
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-red-950/75 border border-red-500/50 px-4 py-2.5 text-xs font-medium text-red-100"
        >
          {errorMsg}
        </div>
      )}

      {/* One-Click Generator Form */}
      <form
        onSubmit={handleCreateKey}
        className="rounded-xl bg-[#09090D] border border-[#FFE600]/30 p-4 space-y-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[#FFE600]">
            Create or Re-Activate Client Access ID
          </span>
          <button
            type="button"
            onClick={handleRandomize}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-bold text-white whitespace-nowrap"
          >
            <RefreshCw className="w-3 h-3 text-[#FFE600]" />
            Random Pair
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-zinc-400">
              Client / Event Label
            </label>
            <input
              type="text"
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              placeholder="e.g. Bharat Nirguda"
              maxLength={80}
              className="w-full px-3 py-2 rounded-lg bg-[#15151C] border border-white/15 focus:border-[#FFE600] focus:outline-none text-xs text-white placeholder:text-zinc-500"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-zinc-400">
              Access ID
            </label>
            <input
              type="text"
              value={accessIdInput}
              onChange={(e) => setAccessIdInput(e.target.value.toUpperCase())}
              placeholder="STAR-1001"
              maxLength={32}
              className="w-full px-3 py-2 rounded-lg bg-[#15151C] border border-white/15 focus:border-[#FFE600] focus:outline-none text-xs font-mono font-bold text-[#FFE600] uppercase"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-zinc-400">
              Password
            </label>
            <input
              type="text"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Password"
              maxLength={64}
              className="w-full px-3 py-2 rounded-lg bg-[#15151C] border border-white/15 focus:border-[#FFE600] focus:outline-none text-xs font-mono font-bold text-white"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving || !fbUser}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl btn-primary-pro disabled:opacity-60 text-white font-display font-black text-xs sm:text-sm uppercase tracking-wide"
        >
          <Plus className="w-4 h-4 text-[#FFE600]" />
          <span>{saving ? 'Saving to Firebase...' : 'Generate & Save User ID & Password'}</span>
        </button>
      </form>

      {/* Newly Created / Reset Copy-Ready Banner (shown once in memory) */}
      {justCreated && (
        <div className="rounded-xl bg-emerald-950/55 border border-emerald-400/45 p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 text-xs">
            <p className="font-bold text-emerald-300">
              User ID &amp; Password Saved &amp; Active (Copy Now)
            </p>
            <p className="font-mono text-white">
              ID: <strong className="text-[#FFE600]">{justCreated.accessId}</strong> · Pass:{' '}
              <strong>{justCreated.password}</strong>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyBundle(justCreated, 'created')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg btn-gold-pro text-[#070B28] font-display font-black text-xs whitespace-nowrap"
            >
              {copiedId === 'created' ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Copied for User
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy ID &amp; Pass
                </>
              )}
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(formatShareBundle(justCreated))}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-display font-bold text-xs whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Share WhatsApp
            </a>
          </div>
        </div>
      )}

      {/* Existing Access Accounts List */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
            Saved Firebase Access IDs ({accounts.length})
          </h4>
        </div>

        {loadingKeys && accounts.length === 0 ? (
          <p className="text-xs text-zinc-400 py-6 text-center">
            Loading Access IDs from Firebase...
          </p>
        ) : accounts.length === 0 ? (
          <div className="rounded-xl bg-[#09090D] border border-white/10 p-5 text-center text-xs text-zinc-400">
            No Firebase Access IDs yet. Enter any previous or new ID &amp; Password above and click{' '}
            <strong>Generate &amp; Save</strong> to activate it immediately.
          </div>
        ) : (
          <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
            {accounts.map((row) => {
              const isBusy = busyId === row.accessId;
              const isConfirmingDelete = confirmDeleteId === row.accessId;

              return (
                <div
                  key={row.accessId}
                  className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    row.isActive
                      ? 'bg-[#0D0D13] border-white/12'
                      : 'bg-[#0A0A0E] border-red-500/25 opacity-75'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <KeyRound className="w-3.5 h-3.5 text-[#FFE600] shrink-0" />
                      <span className="font-mono text-sm font-black text-[#FFE600]">
                        {row.accessId}
                      </span>
                      <span
                        className={`text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded ${
                          row.isActive
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                            : 'bg-red-500/20 text-red-300 border border-red-500/35'
                        }`}
                      >
                        {row.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                      {row.label && <span className="text-zinc-200 font-medium">{row.label}</span>}
                      <span className="font-mono text-[11px] text-zinc-500">
                        Overlay: /overlay?id={getAccountScoreboardUrls(row).workspaceUid}
                      </span>
                      {toEpochMillis(row.expiresAt) !== null && (
                        <span
                          className={`font-mono text-[11px] ${
                            isAccessAccountExpired(row) ? 'text-red-400' : 'text-sky-300'
                          }`}
                        >
                          {isAccessAccountExpired(row) ? 'Expired ' : 'Valid until '}
                          {new Date(toEpochMillis(row.expiresAt)!).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyIdOnly(row.accessId)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-bold text-white whitespace-nowrap"
                    >
                      {copiedId === row.accessId ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          Copied ID
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3 text-[#FFE600]" />
                          Copy ID
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setResetTarget(row);
                        setResetPasswordInput(generateRandomPassword());
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FF8C00]/20 hover:bg-[#FF8C00]/30 border border-[#FF8C00]/40 text-[11px] font-bold text-orange-200 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset Pass
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleActive(row)}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold whitespace-nowrap ${
                        row.isActive
                          ? 'bg-amber-950/60 hover:bg-amber-900/70 border-amber-500/40 text-amber-200'
                          : 'bg-emerald-950/60 hover:bg-emerald-900/70 border-emerald-500/40 text-emerald-200'
                      }`}
                    >
                      {row.isActive ? 'Disable' : 'Activate'}
                    </button>

                    {!isConfirmingDelete ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(row.accessId)}
                        aria-label={`Delete ${row.accessId}`}
                        className="inline-flex items-center justify-center p-1.5 rounded-lg bg-red-950/60 hover:bg-red-900/80 border border-red-500/35 text-red-200"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteKey(row.accessId)}
                          className="px-2 py-1.5 rounded-lg bg-[#DC2626] hover:bg-[#EF4444] text-[11px] font-black text-white whitespace-nowrap"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 rounded-lg bg-white/10 text-[11px] font-bold text-zinc-200 whitespace-nowrap"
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

      {/* Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
          <form
            onSubmit={handleResetPasswordSubmit}
            className="w-full max-w-md rounded-2xl bg-[#111116] border border-[#FFE600]/40 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h4 className="font-display font-bold text-sm text-white">
                Reset Password · {resetTarget.accessId}
              </h4>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2">
              <label className="block text-xs text-zinc-400">
                New Password (min 4 characters)
              </label>
              <input
                type="text"
                required
                value={resetPasswordInput}
                onChange={(e) => setResetPasswordInput(e.target.value)}
                maxLength={64}
                className="w-full px-3 py-2.5 rounded-lg bg-[#09090D] border border-white/15 focus:border-[#FFE600] focus:outline-none text-xs font-mono text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 rounded-lg bg-white/10 text-xs font-bold text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetting}
                className="px-4 py-2 rounded-lg bg-[#FFE600] text-[#09090D] text-xs font-black disabled:opacity-60"
              >
                {resetting ? 'Updating...' : 'Save & Activate'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
