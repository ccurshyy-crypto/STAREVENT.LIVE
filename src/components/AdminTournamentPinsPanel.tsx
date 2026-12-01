import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  KeyRound,
  Lock,
  LogOut,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trophy,
  Unlock,
} from 'lucide-react';
import {
  auth,
  getGoogleRedirectResult,
  signInWithGooglePopup,
  signOutFirebaseAuth,
  subscribeFirebaseAuth,
} from '../firebase';
import {
  buildTournamentPinWhatsAppUrl,
  clearTournamentPinSessionUnlock,
  extractFirebaseError,
  fetchAllTournamentsForAdminOnce,
  generateSixDigitPin,
  isPinAdminUser,
  isValidSixDigitPin,
  PIN_ADMIN_EMAIL,
  sanitizeSixDigitPin,
  updateTournamentPinInFirestore,
  type FirestoreTournamentRecord,
} from '../lib/tournamentPin';

interface AdminTournamentPinsPanelProps {
  onLockAdmin?: () => void;
}

export function AdminTournamentPinsPanel({
  onLockAdmin: _onLockAdmin,
}: AdminTournamentPinsPanelProps) {
  const [fbUser, setFbUser] = useState<User | null>(() => auth.currentUser);
  const [fbAuthReady, setFbAuthReady] = useState(false);
  const [signingInFb, setSigningInFb] = useState(false);

  const [tournaments, setTournaments] = useState<FirestoreTournamentRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [pinDrafts, setPinDrafts] = useState<Record<string, string>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const isAdmin = isPinAdminUser(fbUser);

  useEffect(() => {
    let active = true;
    let authInitialized = false;
    let redirectSettled = false;

    const markReady = () => {
      if (active && authInitialized && redirectSettled) {
        setFbAuthReady(true);
      }
    };

    const unsub = subscribeFirebaseAuth((user) => {
      if (!active) return;
      setFbUser(user);
      if (user && !isPinAdminUser(user)) {
        setErrorMsg(
          `Signed in as ${user.email || 'unknown account'}. Tournament PIN Admin controls require ${PIN_ADMIN_EMAIL}.`
        );
      } else if (user && isPinAdminUser(user)) {
        setErrorMsg(null);
      }
      authInitialized = true;
      markReady();
    });

    void getGoogleRedirectResult().then((outcome) => {
      if (!active) return;
      if (outcome.error) {
        setErrorMsg(`Google Sign-In failed: ${outcome.error.message}`);
      } else if (outcome.user) {
        setFbUser(outcome.user);
      }
      redirectSettled = true;
      setSigningInFb(false);
      markReady();
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const loadTournaments = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await fetchAllTournamentsForAdminOnce();
      setTournaments(list);
      const drafts: Record<string, string> = {};
      for (const t of list) {
        drafts[t.id] = t.pinCode || '';
      }
      setPinDrafts(drafts);
    } catch (err) {
      const details = extractFirebaseError(err);
      setErrorMsg(`Could not load tournaments from Firestore (${details.code}): ${details.message}`);
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (fbAuthReady && isAdmin) {
      void loadTournaments();
    }
  }, [fbAuthReady, isAdmin, loadTournaments]);

  const handleAdminSignIn = async () => {
    setErrorMsg(null);
    setFeedbackMsg(null);
    setSigningInFb(true);
    try {
      const user = await signInWithGooglePopup();
      setFbUser(user);
      if (!isPinAdminUser(user)) {
        setErrorMsg(
          `Signed in as ${user.email || 'unknown account'}. Admin PIN management is restricted to ${PIN_ADMIN_EMAIL}.`
        );
      } else {
        setFeedbackMsg(`Connected to STAREVENTLIVE Firebase as ${user.email}.`);
      }
    } catch (err) {
      const details = extractFirebaseError(err);
      if (details.code === 'auth/popup-closed-by-user') {
        setErrorMsg('Google sign-in popup was closed. Please try again.');
      } else {
        setErrorMsg(`Google sign-in failed (${details.code}): ${details.message}`);
      }
    } finally {
      setSigningInFb(false);
    }
  };

  const applyPinPatch = async (
    t: FirestoreTournamentRecord,
    patch: {
      pinCode?: string;
      isPinEnabled?: boolean;
      isPinLocked?: boolean;
      failedAttempts?: number;
    },
    successText: string
  ) => {
    setSavingId(t.id);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      const res = await updateTournamentPinInFirestore(t.id, patch, t);
      if (!res.ok) {
        setErrorMsg(res.error || 'Failed to update tournament PIN in Firestore.');
        return;
      }
      if (patch.pinCode !== undefined) {
        clearTournamentPinSessionUnlock(t.id);
      }
      setTournaments((prev) =>
        prev.map((item) =>
          item.id === t.id
            ? {
                ...item,
                ...patch,
              }
            : item
        )
      );
      if (patch.pinCode !== undefined) {
        setPinDrafts((prev) => ({ ...prev, [t.id]: patch.pinCode || '' }));
      }
      setFeedbackMsg(successText);
    } finally {
      setSavingId(null);
    }
  };

  const handleTogglePin = async (t: FirestoreTournamentRecord) => {
    const nextEnabled = !t.isPinEnabled;
    const nextPin =
      nextEnabled && !isValidSixDigitPin(pinDrafts[t.id] || t.pinCode)
        ? generateSixDigitPin()
        : sanitizeSixDigitPin(pinDrafts[t.id] || t.pinCode);

    await applyPinPatch(
      t,
      {
        isPinEnabled: nextEnabled,
        pinCode: nextPin,
        ...(nextEnabled ? {} : { isPinLocked: false, failedAttempts: 0 }),
      },
      nextEnabled
        ? `PIN enabled for "${t.name}" (6-Digit PIN: ${nextPin}).`
        : `PIN disabled for "${t.name}".`
    );
  };

  const handleGenerateAndSavePin = async (t: FirestoreTournamentRecord) => {
    const freshPin = generateSixDigitPin();
    setPinDrafts((prev) => ({ ...prev, [t.id]: freshPin }));
    await applyPinPatch(
      t,
      {
        pinCode: freshPin,
        isPinEnabled: true,
        isPinLocked: false,
        failedAttempts: 0,
      },
      `Generated new 6-Digit PIN (${freshPin}) for "${t.name}" and enabled PIN lock.`
    );
  };

  const handleSaveManualPin = async (t: FirestoreTournamentRecord) => {
    const draft = sanitizeSixDigitPin(pinDrafts[t.id] || '');
    if (!isValidSixDigitPin(draft)) {
      setErrorMsg(`Please enter an exact 6-digit numeric PIN for "${t.name}".`);
      return;
    }
    await applyPinPatch(
      t,
      {
        pinCode: draft,
        isPinLocked: false,
        failedAttempts: 0,
      },
      `Saved 6-Digit PIN (${draft}) for "${t.name}".`
    );
  };

  const handleUnlockAndReset = async (t: FirestoreTournamentRecord) => {
    await applyPinPatch(
      t,
      {
        isPinLocked: false,
        failedAttempts: 0,
      },
      `Unlocked & reset failed attempts for "${t.name}".`
    );
  };

  const handleCopyPin = async (t: FirestoreTournamentRecord) => {
    const pin = sanitizeSixDigitPin(pinDrafts[t.id] || t.pinCode);
    if (!pin) return;
    try {
      await navigator.clipboard.writeText(pin);
      setCopiedId(t.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tournaments;
    return tournaments.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.shortName.toLowerCase().includes(q) ||
        t.location.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q)
    );
  }, [tournaments, searchQuery]);

  const activePinCount = useMemo(
    () => tournaments.filter((t) => t.isPinEnabled && !t.isPinLocked).length,
    [tournaments]
  );
  const lockedCount = useMemo(
    () => tournaments.filter((t) => t.isPinLocked).length,
    [tournaments]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-black text-lg sm:text-xl text-white flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-[#FFE600]" aria-hidden="true" />
            <span>Tournament 6-Digit PIN Control</span>
          </h2>
          <p className="text-xs text-rose-100/75 mt-0.5">
            Admin-only 6-digit PIN enable/disable, 3-attempt auto-lock reset, and WhatsApp share (STAREVENTLIVE Firebase).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && fbUser?.email && (
            <button
              type="button"
              onClick={() => void signOutFirebaseAuth()}
              title={`Connected as ${fbUser.email}`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-950/70 border border-emerald-500/40 text-emerald-200 text-[11px] font-bold hover:bg-emerald-900/60"
            >
              <Database className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span className="max-w-[175px] truncate">{fbUser.email}</span>
              <LogOut className="w-3 h-3 opacity-75" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadTournaments()}
            disabled={loading || !isAdmin}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg overlay-home-btn text-xs font-bold disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#FFE600] ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {fbAuthReady && !isAdmin && (
        <div className="rounded-2xl bg-[#0B0618]/90 border-2 border-[#FFE600]/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Database className="w-5 h-5 text-[#FFE600] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-xs sm:text-sm font-extrabold text-white">
                Sign in as Admin ({PIN_ADMIN_EMAIL})
              </p>
              <p className="text-[11px] text-zinc-300 mt-0.5">
                Only <span className="font-mono text-[#FFE600]">{PIN_ADMIN_EMAIL}</span> can enable/disable 6-digit tournament PINs, generate PINs, or unlock 3-attempt lockouts.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={signingInFb}
            onClick={() => void handleAdminSignIn()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl btn-gold-pro disabled:opacity-60 text-[#070B28] font-display font-black text-xs uppercase tracking-wider shrink-0"
          >
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>{signingInFb ? 'Signing in...' : 'Sign in with Google'}</span>
          </button>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl bg-[#0B0618]/85 border border-[#FFE600]/25 p-3.5">
          <p className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
            Tournaments
          </p>
          <p className="font-mono font-black text-xl text-white mt-1 tabular-nums">
            {tournaments.length}
          </p>
        </div>
        <div className="rounded-xl bg-[#0B0618]/85 border border-emerald-500/25 p-3.5">
          <p className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
            PIN Active
          </p>
          <p className="font-mono font-black text-xl text-emerald-400 mt-1 tabular-nums">
            {activePinCount}
          </p>
        </div>
        <div className="rounded-xl bg-[#0B0618]/85 border border-red-500/30 p-3.5">
          <p className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
            Locked (3 Wrong)
          </p>
          <p className="font-mono font-black text-xl text-red-400 mt-1 tabular-nums">
            {lockedCount}
          </p>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-red-950/75 border border-red-500/50 px-4 py-3 text-xs font-semibold text-red-100 flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 text-red-300" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {feedbackMsg && (
        <div
          role="status"
          className="rounded-xl bg-emerald-950/75 border border-emerald-500/45 px-4 py-3 text-xs font-semibold text-emerald-100 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-300" aria-hidden="true" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search tournament by name or venue..."
          className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#0B0618]/85 border border-white/15 focus:border-[#FFE600] focus:outline-none text-xs sm:text-sm text-white placeholder:text-zinc-500"
        />
      </div>

      {/* Tournament PIN Cards */}
      {!isAdmin ? (
        <div className="rounded-2xl bg-[#0B0618]/80 border border-white/10 p-8 text-center text-xs text-zinc-400">
          Sign in with <strong className="text-[#FFE600]">{PIN_ADMIN_EMAIL}</strong> above to view and manage tournament 6-digit PIN locks.
        </div>
      ) : loading && tournaments.length === 0 ? (
        <div className="rounded-2xl bg-[#0B0618]/80 border border-white/10 p-8 text-center text-xs text-zinc-400">
          Loading tournaments from Firestore...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#0B0618]/80 border border-white/10 p-8 text-center space-y-2">
          <Trophy className="w-6 h-6 text-[#FFE600] mx-auto" />
          <p className="text-xs text-zinc-300">
            No tournaments found in Firestore yet. Create a tournament in the Dashboard and it will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((t) => {
            const draftPin = pinDrafts[t.id] ?? t.pinCode ?? '';
            const hasValidPin = isValidSixDigitPin(draftPin);
            const busy = savingId === t.id;
            const badgeText = t.isPinLocked
              ? 'LOCKED (3 Wrong Attempts)'
              : t.isPinEnabled
                ? 'PIN Active'
                : 'PIN Disabled';
            const badgeClass = t.isPinLocked
              ? 'bg-red-600/25 border-red-500/60 text-red-200'
              : t.isPinEnabled
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                : 'bg-zinc-700/40 border-zinc-500/40 text-zinc-300';

            return (
              <div
                key={t.id}
                className="rounded-2xl bg-[#0B0618]/90 border border-white/15 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display font-bold text-sm sm:text-base text-white">
                      {t.name}
                    </h3>
                    <p className="text-[11px] text-zinc-400">
                      {t.shortName || 'Tournament'} · {t.location || 'Main Ground'} · {t.matchFormat} · {t.oversPerInnings} Overs
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-extrabold uppercase tracking-wider ${badgeClass}`}
                    >
                      {t.isPinLocked ? (
                        <Lock className="w-3 h-3" aria-hidden="true" />
                      ) : t.isPinEnabled ? (
                        <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                      ) : (
                        <Unlock className="w-3 h-3" aria-hidden="true" />
                      )}
                      <span>{badgeText}</span>
                    </span>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleTogglePin(t)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-extrabold uppercase tracking-wider transition-colors disabled:opacity-50 ${
                        t.isPinEnabled
                          ? 'bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200'
                          : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      }`}
                    >
                      {t.isPinEnabled ? 'Disable PIN' : 'Enable PIN'}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={draftPin}
                    onChange={(e) =>
                      setPinDrafts((prev) => ({
                        ...prev,
                        [t.id]: sanitizeSixDigitPin(e.target.value),
                      }))
                    }
                    placeholder="6-Digit PIN"
                    aria-label={`6-Digit PIN for ${t.name}`}
                    className="w-36 px-3 py-2 rounded-lg bg-[#151524] border border-white/20 focus:border-[#FFE600] focus:outline-none font-mono font-black text-sm tracking-[0.3em] text-center text-[#FFE600]"
                  />

                  <button
                    type="button"
                    disabled={busy || !hasValidPin || draftPin === t.pinCode}
                    onClick={() => void handleSaveManualPin(t)}
                    className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-45 text-white text-xs font-bold"
                  >
                    Save PIN
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleGenerateAndSavePin(t)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg btn-gold-pro disabled:opacity-50 text-[#070B28] text-xs font-black uppercase tracking-wide"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Generate 6-Digit PIN</span>
                  </button>

                  {hasValidPin && (
                    <button
                      type="button"
                      onClick={() => void handleCopyPin(t)}
                      className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-200 text-xs font-bold"
                    >
                      {copiedId === t.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-300" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === t.id ? 'Copied' : 'Copy'}</span>
                    </button>
                  )}

                  {hasValidPin && (
                    <a
                      href={buildTournamentPinWhatsAppUrl(t.name, draftPin)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#25D366] hover:bg-[#20BD5A] text-slate-950 text-xs font-extrabold"
                    >
                      <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>WhatsApp Share</span>
                    </a>
                  )}

                  {(t.isPinLocked || t.failedAttempts > 0) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUnlockAndReset(t)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-extrabold uppercase tracking-wide"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Unlock &amp; Reset PIN</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
