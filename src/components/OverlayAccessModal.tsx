import {
  KeyRound,
  Lock,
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
      aria-label="Login and Sign Up"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto"
    >
      <div className="relative w-full max-w-lg rounded-2xl wo-card text-slate-900 overflow-hidden my-auto shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 wo-header flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-white" aria-hidden="true" />
            <span className="font-display font-black text-sm sm:text-base text-white tracking-wide uppercase">
              Login / Sign Up
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-white/90 hover:text-white hover:bg-white/15"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6">
          {isUnlocked && session ? (
            <div className="space-y-5 text-center">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                <LockOpen className="w-7 h-7 text-emerald-600" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="font-mono text-xs font-bold uppercase tracking-widest text-[#FF8C00]">
                  Full Overlays Unlocked
                </p>
                <h2 className="font-display text-2xl font-black text-slate-900">
                  {session.accessId}
                </h2>
                {session.label && (
                  <p className="text-sm text-slate-500">{session.label}</p>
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
                    className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl wo-btn-primary text-white font-display font-black text-sm uppercase tracking-wide"
                  >
                    Open Overlays Workspace
                  </button>
                )}
                <button
                  type="button"
                  onClick={lockAndLogout}
                  className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-display font-bold text-sm uppercase tracking-wide transition-colors"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  Lock / Logout
                </button>
              </div>

              {isOwnerAccount && onOpenOwnerAdmin && (
                <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3 text-left">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Owner Admin Controls
                  </span>
                  <button
                    type="button"
                    onClick={onOpenOwnerAdmin}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg wo-btn-soft text-xs font-bold whitespace-nowrap"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-[#FF8C00]" aria-hidden="true" />
                    <span>Open Admin Panel</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="text-center space-y-1.5">
                <div className="w-11 h-11 mx-auto rounded-xl bg-[#FFF3E0] border border-[#FF8C00]/30 flex items-center justify-center">
                  <Lock className="w-5 h-5 text-[#FF8C00]" aria-hidden="true" />
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-black text-slate-900">
                  Star Event Live Account
                </h2>
                <p className="text-xs sm:text-sm text-slate-500">
                  Sign up with Mobile Number or Gmail ID, then log in with your ID &amp; Password.
                </p>
              </div>

              <AuthLoginSignupForm
                theme="light"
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
