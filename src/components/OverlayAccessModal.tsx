import {
  KeyRound,
  LockOpen,
  LogOut,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useOverlayAccess } from '../context/OverlayAccessContext';
import { AuthLoginSignupForm } from './AuthLoginSignupForm';

interface OverlayAccessModalProps {
  open: boolean;
  onClose: () => void;
  onUnlockedSuccess?: () => void;
  onOpenOwnerAdmin?: () => void;
}

export function OverlayAccessModal({
  open,
  onClose,
  onUnlockedSuccess,
  onOpenOwnerAdmin,
}: OverlayAccessModalProps) {
  const { session, isUnlocked, isOwnerAccount, lockAndLogout } = useOverlayAccess();

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Login"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto"
    >
      <div
        className={`relative w-full max-w-md rounded-2xl overflow-hidden my-auto shadow-2xl border ${
          isUnlocked && session
            ? 'keep-light-surface bg-white border-slate-200 text-black'
            : 'bg-gradient-to-b from-[#07113E] to-[#040926] border-white/15 text-white'
        }`}
      >
        {/* Header */}
        <div
          className={`px-5 py-4 flex items-center justify-between gap-3 border-b ${
            isUnlocked && session
              ? 'bg-[#060E38] border-white/10 text-white'
              : 'bg-[#050B2E] border-white/10 text-white'
          }`}
        >
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#3B82F6]" aria-hidden="true" />
            <span className="font-display font-bold text-sm sm:text-base text-white tracking-wide">
              {isUnlocked && session ? 'Dashboard Access' : 'Login'}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-white/90 hover:text-white hover:bg-white/15 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 sm:p-7">
          {isUnlocked && session ? (
            <div className="space-y-5 text-center">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                <LockOpen className="w-7 h-7 text-emerald-700" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="font-mono text-xs font-bold uppercase tracking-widest text-[#1677FF]">
                  Dashboard Unlocked
                </p>
                <h2 className="font-display text-2xl font-black text-black">
                  {session.accessId}
                </h2>
                {session.label && (
                  <p className="text-sm font-medium text-slate-900">{session.label}</p>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                {onUnlockedSuccess && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onUnlockedSuccess();
                    }}
                    className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#1677FF] hover:bg-[#0958D9] text-white font-display font-bold text-sm tracking-wide transition-colors"
                  >
                    Open Dashboard
                  </button>
                )}
                <button
                  type="button"
                  onClick={lockAndLogout}
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white font-display font-bold text-sm tracking-wide transition-colors"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  Logout
                </button>
              </div>

              {isOwnerAccount && onOpenOwnerAdmin && (
                <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3 text-left">
                  <span className="text-[11px] font-semibold text-black">
                    Owner Admin Controls
                  </span>
                  <button
                    type="button"
                    onClick={onOpenOwnerAdmin}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-bold text-[#1677FF] whitespace-nowrap transition-colors"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-[#1677FF]" aria-hidden="true" />
                    <span>Open Admin Panel</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-baseline justify-center gap-x-2 gap-y-1 text-center">
                <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                  Login
                </h2>
                <span className="text-sm sm:text-base font-semibold text-[#3B82F6]">
                  Access Your Dashboard
                </span>
              </div>

              <AuthLoginSignupForm
                theme="navy"
                idPrefix="modal-auth"
                onLoginSuccess={() => {
                  onClose();
                  onUnlockedSuccess?.();
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
