import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  createThemeRazorpayOrder,
  isThemeUnlockActive,
  verifyThemeRazorpayOrder,
  type ThemeUnlockDays,
  type ThemeUnlockRecord,
  type UnlockItemId,
  type UserUnlockedThemesMap,
} from '../../lib/themeQrUnlock';
import {
  getWindowRazorpay,
  loadRazorpayCheckoutScript,
  sanitizeRazorpayPrefill,
} from '../../lib/razorpayCheckout';

interface ThemeUpiQrModalProps {
  open: boolean;
  userId: string;
  themeId: UnlockItemId;
  themeName: string;
  days: ThemeUnlockDays;
  fixedAmountInr?: number;
  lifetime?: boolean;
  currentUnlockEntry: ThemeUnlockRecord | null;
  refreshUnlocks: (qrCodeId?: string) => Promise<UserUnlockedThemesMap>;
  onClose: () => void;
  onUnlocked: (themeId: UnlockItemId, entry: ThemeUnlockRecord) => void;
}

export function ThemeUpiQrModal({
  open,
  userId,
  themeId,
  themeName,
  days,
  fixedAmountInr,
  lifetime = false,
  currentUnlockEntry,
  refreshUnlocks,
  onClose,
  onUnlocked,
}: ThemeUpiQrModalProps) {
  const [launchingCheckout, setLaunchingCheckout] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [unlockSuccess, setUnlockSuccess] = useState(false);

  const initialExpiresRef = useRef<number>(0);
  const unlockedNotifiedRef = useRef<boolean>(false);

  useEffect(() => {
    if (!open) {
      setLaunchingCheckout(false);
      setVerifying(false);
      setErrorMsg('');
      setUnlockSuccess(false);
      unlockedNotifiedRef.current = false;
      return;
    }
    initialExpiresRef.current = currentUnlockEntry?.expiresAt || 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, themeId, days, userId]);

  // Real-time detection if unlock updates from server while modal is open
  useEffect(() => {
    if (!open || unlockedNotifiedRef.current) return;
    if (!currentUnlockEntry || !isThemeUnlockActive(currentUnlockEntry, Date.now())) return;
    if (currentUnlockEntry.expiresAt > initialExpiresRef.current) {
      unlockedNotifiedRef.current = true;
      setUnlockSuccess(true);
      const entrySnapshot = currentUnlockEntry;
      const closeTimer = window.setTimeout(() => {
        onUnlocked(themeId, entrySnapshot);
        onClose();
      }, 900);
      return () => window.clearTimeout(closeTimer);
    }
  }, [open, currentUnlockEntry, themeId, onUnlocked, onClose]);

  const startRazorpayCheckout = useCallback(async () => {
    setLaunchingCheckout(true);
    setErrorMsg('');
    try {
      const orderRes = await createThemeRazorpayOrder({ userId, themeId, days });
      if (!orderRes.ok || !orderRes.keyId || !orderRes.orderId || !orderRes.amountPaise) {
        setErrorMsg(orderRes.error || 'Unable to start checkout. Please try again.');
        return;
      }

      const loaded = await loadRazorpayCheckoutScript();
      const RazorpayCtor = getWindowRazorpay();
      if (!loaded || !RazorpayCtor) {
        setErrorMsg('Could not load Razorpay Checkout. Check your internet connection.');
        return;
      }

      const prefill = sanitizeRazorpayPrefill({
        name: 'Star Event Live',
      });

      const checkout = new RazorpayCtor({
        key: orderRes.keyId,
        amount: orderRes.amountPaise,
        currency: orderRes.currency || 'INR',
        name: 'Star Event Live',
        description: lifetime
          ? `Unlock ${themeName} (Lifetime Access)`
          : `Unlock ${themeName} (${days} ${days === 1 ? 'Day' : 'Days'})`,
        order_id: orderRes.orderId,
        prefill,
        theme: { color: '#DC2626' },
        notes: {
          userId,
          themeId,
          days: String(days),
        },
        handler: async (paymentResp) => {
          if (
            !paymentResp.razorpay_order_id ||
            !paymentResp.razorpay_payment_id ||
            !paymentResp.razorpay_signature
          ) {
            setErrorMsg('Incomplete payment response received.');
            return;
          }
          setVerifying(true);
          try {
            const verifyRes = await verifyThemeRazorpayOrder({
              userId,
              razorpayOrderId: paymentResp.razorpay_order_id,
              razorpayPaymentId: paymentResp.razorpay_payment_id,
              razorpaySignature: paymentResp.razorpay_signature,
            });
            if (!verifyRes.ok || !verifyRes.unlocked) {
              setErrorMsg(verifyRes.error || 'Payment verification failed.');
              return;
            }
            unlockedNotifiedRef.current = true;
            setUnlockSuccess(true);
            await refreshUnlocks();
            const entry = verifyRes.entry ?? {
              themeId,
              unlockedAt: Date.now(),
              expiresAt: Date.now() + (lifetime ? 3650 : days) * 86_400_000,
              days: lifetime ? 3650 : days,
              amountInr: orderRes.amountInr ?? fixedAmountInr ?? days,
              paymentId: paymentResp.razorpay_payment_id,
              source: 'razorpay_order_checkout',
            };
            window.setTimeout(() => {
              onUnlocked(themeId, entry);
              onClose();
            }, 900);
          } finally {
            setVerifying(false);
          }
        },
        modal: {
          escape: true,
          backdropclose: false,
          ondismiss: () => {
            setLaunchingCheckout(false);
          },
        },
      });

      checkout.on?.('payment.failed', (failure) => {
        const desc =
          failure?.error && typeof failure.error === 'object'
            ? (failure.error as { description?: unknown }).description
            : undefined;
        setErrorMsg(
          typeof desc === 'string' && desc.trim()
            ? desc.trim()
            : 'Payment was declined or cancelled.'
        );
        setLaunchingCheckout(false);
      });

      checkout.open();
    } catch {
      setErrorMsg('Unable to open checkout right now. Please try again.');
    } finally {
      setLaunchingCheckout(false);
    }
  }, [userId, themeId, days, themeName, lifetime, fixedAmountInr, refreshUnlocks, onUnlocked, onClose]);

  if (!open) return null;

  const amountInr = fixedAmountInr ?? days;
  const durationTitle = lifetime
    ? 'One-Time Payment · Lifetime Unlock'
    : days === 1
      ? '1 Day (24 Hours)'
      : days === 3
        ? '3 Days (72 Hours)'
        : '7 Days (168 Hours)';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="theme-upi-qr-title"
    >
      <div className="relative w-full max-w-md rounded-2xl bg-[#09090D] border border-[#DC2626]/55 shadow-[0_24px_80px_rgba(0,0,0,0.92)] overflow-hidden text-white">
        {/* Crimson Red & Metallic Gold Top Accent Bar */}
        <div
          className="h-1.5 w-full"
          style={{
            background: 'linear-gradient(90deg, #DC2626 0%, #F59E0B 50%, #DC2626 100%)',
          }}
        />

        {/* Header */}
        <div className="px-5 pt-4 pb-3.5 border-b border-red-900/50 flex items-start justify-between gap-3 bg-[#111116]">
          <div className="min-w-0">
            <h3
              id="theme-upi-qr-title"
              className="font-display text-lg font-extrabold text-white truncate"
            >
              Unlock {themeName}
            </h3>
            <p className="text-xs text-white/80 mt-0.5">
              {durationTitle} · Instant Auto-Unlock
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment modal"
            className="w-8 h-8 rounded-lg bg-[#1A1A22] hover:bg-[#DC2626] border border-red-500/40 flex items-center justify-center text-white transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Amount Strip */}
          <div className="rounded-xl bg-[#111116] border border-red-500/35 px-4 py-3.5 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-white/75">
              Exact Amount
            </span>
            <span className="font-display text-2xl font-black text-[#FBBF24] tabular-nums">
              ₹{amountInr.toLocaleString('en-IN')}
            </span>
          </div>

          {unlockSuccess ? (
            <div className="rounded-xl bg-[#0B1C14] border border-emerald-400/50 p-6 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" aria-hidden="true" />
              </div>
              <h4 className="font-display text-base font-extrabold text-white">
                {lifetime
                  ? 'Payment Received · Auction Unlocked!'
                  : 'Payment Received · Theme Unlocked!'}
              </h4>
              <p className="text-xs text-emerald-200">
                {lifetime
                  ? `Opening ${themeName} now...`
                  : `Activating ${themeName} on your scoreboard now...`}
              </p>
            </div>
          ) : verifying ? (
            <div className="rounded-xl bg-[#111116] border border-red-500/35 p-6 flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-7 h-7 text-[#FBBF24] animate-spin" aria-hidden="true" />
              <p className="text-xs font-semibold text-white">
                Verifying payment &amp; unlocking...
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <button
                type="button"
                disabled={launchingCheckout}
                onClick={() => void startRazorpayCheckout()}
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#F59E0B] via-[#FBBF24] to-[#F59E0B] hover:from-[#FBBF24] hover:to-[#FDE047] text-slate-950 text-xs sm:text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-[0_10px_28px_rgba(245,158,11,0.3)] transition-colors disabled:opacity-60 cursor-pointer"
              >
                {launchingCheckout ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                )}
                <span>
                  {launchingCheckout
                    ? 'Opening Razorpay Checkout...'
                    : `Pay ₹${amountInr.toLocaleString('en-IN')} via UPI / QR / Card`}
                </span>
              </button>

              {errorMsg && (
                <p className="text-xs text-red-300 text-center leading-snug">{errorMsg}</p>
              )}
            </div>
          )}

          {/* Footer Note */}
          <div className="pt-1 flex items-center justify-between text-[11px] text-white/80">
            <span className="inline-flex items-center gap-1.5 text-white/90">
              <ShieldCheck className="w-3.5 h-3.5 text-[#FBBF24]" aria-hidden="true" />
              Verified Razorpay Instant Unlock
            </span>
            <span className="font-mono text-[10px] text-[#FBBF24]">No UTR needed</span>
          </div>
        </div>
      </div>
    </div>
  );
}
