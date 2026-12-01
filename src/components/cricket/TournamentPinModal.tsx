import { FormEvent, useEffect, useState } from 'react';
import {
  AlertTriangle,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  getTournamentPinState,
  MAX_PIN_FAILED_ATTEMPTS,
  markTournamentPinUnlockedInSession,
  sanitizeSixDigitPin,
  updateTournamentPinInFirestore,
  type TournamentPinState,
} from '../../lib/tournamentPin';
import type { Tournament } from '../../types/cricketSuite';

interface TournamentPinModalProps {
  tournament: Tournament;
  onClose: () => void;
  onPinStateChange: (tournamentId: string, patch: Partial<TournamentPinState>) => void;
  onUnlocked: (tournament: Tournament) => void;
}

export function TournamentPinModal({
  tournament,
  onClose,
  onPinStateChange,
  onUnlocked,
}: TournamentPinModalProps) {
  const [pinInput, setPinInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const pinState = getTournamentPinState(tournament);
  const isLocked = pinState.isPinLocked;
  const attemptsUsed = pinState.failedAttempts;
  const attemptsLeft = Math.max(0, MAX_PIN_FAILED_ATTEMPTS - attemptsUsed);

  useEffect(() => {
    setPinInput('');
    setErrorMsg(null);
  }, [tournament.id]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isLocked || submitting) return;

    const cleanPin = sanitizeSixDigitPin(pinInput);
    if (cleanPin.length !== 6) {
      setErrorMsg('Please enter the exact 6-digit numeric PIN.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      if (cleanPin === pinState.pinCode && pinState.pinCode.length === 6) {
        // Correct PIN: reset failedAttempts to 0 only if needed (avoids redundant writes)
        if (pinState.failedAttempts > 0 || pinState.isPinLocked) {
          const resetPatch: Partial<TournamentPinState> = {
            failedAttempts: 0,
            isPinLocked: false,
          };
          onPinStateChange(tournament.id, resetPatch);
          void updateTournamentPinInFirestore(tournament.id, resetPatch, tournament);
        }

        // Persist unlocked session so live scoring & overlay updates never re-prompt
        markTournamentPinUnlockedInSession(tournament.id, pinState.pinCode);
        onUnlocked({
          ...tournament,
          failedAttempts: 0,
          isPinLocked: false,
        });
        return;
      }

      // Wrong PIN: increment failedAttempts and auto-lock immediately on 3rd wrong attempt
      const nextAttempts = Math.min(MAX_PIN_FAILED_ATTEMPTS, attemptsUsed + 1);
      const shouldLock = nextAttempts >= MAX_PIN_FAILED_ATTEMPTS;
      const patch: Partial<TournamentPinState> = {
        failedAttempts: nextAttempts,
        isPinLocked: shouldLock,
      };

      onPinStateChange(tournament.id, patch);
      void updateTournamentPinInFirestore(tournament.id, patch, tournament);
      setPinInput('');

      if (shouldLock) {
        setErrorMsg(
          'Tournament PIN locked after 3 wrong attempts. Only Admin (Star Event Live) can unlock it.'
        );
      } else {
        const remaining = MAX_PIN_FAILED_ATTEMPTS - nextAttempts;
        setErrorMsg(
          remaining === 1
            ? 'Incorrect 6-digit PIN. 1 attempt remaining — next wrong attempt will lock this tournament.'
            : `Incorrect 6-digit PIN. ${remaining} attempts remaining before lock.`
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tournament-pin-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white border-2 border-[#FF8C00] shadow-2xl overflow-hidden my-auto">
        <div
          className={`px-5 py-4 text-white flex items-start justify-between gap-3 ${
            isLocked ? 'bg-red-700' : 'wo-header'
          }`}
        >
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-widest text-white/90">
              {isLocked ? (
                <ShieldAlert className="w-4 h-4 text-yellow-200 shrink-0" aria-hidden="true" />
              ) : (
                <KeyRound className="w-4 h-4 text-[#FFE600] shrink-0" aria-hidden="true" />
              )}
              <span>{isLocked ? 'PIN Locked' : '6-Digit Tournament PIN'}</span>
            </div>
            <h3
              id="tournament-pin-modal-title"
              className="font-display font-black text-lg text-white leading-tight truncate"
            >
              {tournament.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close PIN modal"
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isLocked ? (
          <div className="p-5 space-y-4">
            <div
              role="alert"
              className="rounded-xl bg-red-50 border-2 border-red-300 p-4 space-y-2 text-center"
            >
              <div className="w-12 h-12 mx-auto rounded-full bg-red-100 border border-red-300 flex items-center justify-center">
                <Lock className="w-6 h-6 text-red-600" aria-hidden="true" />
              </div>
              <p className="font-display font-black text-base text-red-900">
                LOCKED (3 Wrong Attempts)
              </p>
              <p className="text-xs sm:text-sm font-medium text-red-800 leading-relaxed">
                This tournament PIN has been locked after 3 wrong attempts. Only Admin (
                <strong>Star Event Live</strong>) can unlock and reset the PIN.
              </p>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold uppercase tracking-wider"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Enter the <strong>6-digit numeric PIN</strong> shared by Star Event Live Admin to
              open this tournament.
            </p>

            {attemptsUsed > 0 && (
              <div className="rounded-lg bg-amber-50 border border-amber-300 px-3.5 py-2 text-xs font-bold text-amber-900 flex items-center justify-between gap-2">
                <span>Failed attempts: {attemptsUsed} / {MAX_PIN_FAILED_ATTEMPTS}</span>
                <span className="text-red-700">
                  {attemptsLeft} attempt{attemptsLeft === 1 ? '' : 's'} remaining
                </span>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700 flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="tournament-6digit-pin-input"
                className="block text-xs font-bold uppercase tracking-wider text-slate-700"
              >
                6-Digit PIN *
              </label>
              <input
                id="tournament-6digit-pin-input"
                type="password"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                autoFocus
                autoComplete="one-time-code"
                value={pinInput}
                onChange={(e) => {
                  setErrorMsg(null);
                  setPinInput(sanitizeSixDigitPin(e.target.value));
                }}
                placeholder="● ● ● ● ● ●"
                className="w-full px-4 py-3 rounded-xl bg-slate-50 border-2 border-slate-300 focus:border-[#FF8C00] focus:bg-white focus:outline-none font-mono font-black text-2xl tracking-[0.55em] text-center text-slate-900"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || pinInput.length !== 6}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg wo-btn-primary disabled:opacity-55 text-xs font-extrabold uppercase tracking-wider"
              >
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>{submitting ? 'Checking...' : 'Unlock Tournament'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
