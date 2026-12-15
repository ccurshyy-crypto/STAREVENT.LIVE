import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { OverlayThemeId } from '../../types/cricketSuite';
import {
  createThemeUpiQr,
  isThemeUnlockActive,
  type ThemeUnlockDays,
  type ThemeUnlockRecord,
  type UserUnlockedThemesMap,
} from '../../lib/themeQrUnlock';

interface ThemeUpiQrModalProps {
  open: boolean;
  userId: string;
  themeId: OverlayThemeId;
  themeName: string;
  days: ThemeUnlockDays;
  currentUnlockEntry: ThemeUnlockRecord | null;
  refreshUnlocks: (qrCodeId?: string) => Promise<UserUnlockedThemesMap>;
  onClose: () => void;
  onUnlocked: (themeId: OverlayThemeId, entry: ThemeUnlockRecord) => void;
}

interface ActiveQrState {
  qrCodeId: string;
  imageUrl: string;
  amountInr: number;
  expiresAtMs: number;
  createdAtMs: number;
}

function formatQrCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return '00:00';
  const totalSec = Math.ceil(msRemaining / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ThemeUpiQrModal({
  open,
  userId,
  themeId,
  themeName,
  days,
  currentUnlockEntry,
  refreshUnlocks,
  onClose,
  onUnlocked,
}: ThemeUpiQrModalProps) {
  const [loadingQr, setLoadingQr] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [configRequired, setConfigRequired] = useState(false);
  const [activeQr, setActiveQr] = useState<ActiveQrState | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [unlockSuccess, setUnlockSuccess] = useState(false);

  const initialExpiresRef = useRef<number>(0);
  const unlockedNotifiedRef = useRef<boolean>(false);

  const generateQr = useCallback(async () => {
    setLoadingQr(true);
    setErrorMsg('');
    setConfigRequired(false);
    setUnlockSuccess(false);
    unlockedNotifiedRef.current = false;

    try {
      const res = await createThemeUpiQr({ userId, themeId, days });
      if (!res.ok || !res.qrCodeId || !res.imageUrl) {
        setActiveQr(null);
        setConfigRequired(Boolean(res.configRequired));
        setErrorMsg(res.error || 'Could not generate Razorpay UPI QR code.');
        return;
      }

      setActiveQr({
        qrCodeId: res.qrCodeId,
        imageUrl: res.imageUrl,
        amountInr: res.amountInr ?? days,
        expiresAtMs: res.expiresAtMs ?? Date.now() + 10 * 60 * 1000,
        createdAtMs: Date.now(),
      });
      setNowMs(Date.now());
    } catch {
      setActiveQr(null);
      setErrorMsg('Network error while generating UPI QR code. Please try again.');
    } finally {
      setLoadingQr(false);
    }
  }, [userId, themeId, days]);

  // Generate fresh single-use UPI QR every time modal opens
  useEffect(() => {
    if (!open) {
      setActiveQr(null);
      setErrorMsg('');
      setConfigRequired(false);
      setUnlockSuccess(false);
      unlockedNotifiedRef.current = false;
      return;
    }
    initialExpiresRef.current = currentUnlockEntry?.expiresAt || 0;
    void generateQr();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, themeId, days, userId]);

  // 1-second countdown ticker while QR is displayed
  useEffect(() => {
    if (!open || !activeQr || unlockSuccess) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, activeQr, unlockSuccess]);

  // Real-time detection when Firestore onSnapshot / SSE updates currentUnlockEntry
  useEffect(() => {
    if (!open || !activeQr || unlockedNotifiedRef.current) return;
    if (!currentUnlockEntry || !isThemeUnlockActive(currentUnlockEntry, Date.now())) return;

    const isFreshUnlock =
      currentUnlockEntry.qrCodeId === activeQr.qrCodeId ||
      currentUnlockEntry.expiresAt > initialExpiresRef.current ||
      currentUnlockEntry.unlockedAt >= activeQr.createdAtMs - 10_000;

    if (isFreshUnlock) {
      unlockedNotifiedRef.current = true;
      setUnlockSuccess(true);
      const entrySnapshot = currentUnlockEntry;
      const closeTimer = window.setTimeout(() => {
        onUnlocked(themeId, entrySnapshot);
        onClose();
      }, 900);
      return () => window.clearTimeout(closeTimer);
    }
  }, [open, activeQr, currentUnlockEntry, themeId, onUnlocked, onClose]);

  // Background real-time reconciliation poll every 2.5s while QR is active
  // (guarantees instant auto-unlock on Cloudflare KV even if Firestore listener is not configured)
  useEffect(() => {
    if (!open || !activeQr || unlockSuccess) return;
    if (Date.now() >= activeQr.expiresAtMs) return;

    let cancelled = false;
    const poll = async () => {
      if (cancelled || unlockedNotifiedRef.current) return;
      const updatedMap = await refreshUnlocks(activeQr.qrCodeId);
      if (cancelled || unlockedNotifiedRef.current) return;
      const entry = updatedMap[themeId];
      if (
        entry &&
        isThemeUnlockActive(entry, Date.now()) &&
        (entry.qrCodeId === activeQr.qrCodeId ||
          entry.expiresAt > initialExpiresRef.current ||
          entry.unlockedAt >= activeQr.createdAtMs - 10_000)
      ) {
        unlockedNotifiedRef.current = true;
        setUnlockSuccess(true);
        window.setTimeout(() => {
          onUnlocked(themeId, entry);
          onClose();
        }, 900);
      }
    };

    const interval = window.setInterval(() => {
      void poll();
    }, 2500);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [open, activeQr, unlockSuccess, refreshUnlocks, themeId, onUnlocked, onClose]);

  if (!open) return null;

  const remainingMs = activeQr ? Math.max(0, activeQr.expiresAtMs - nowMs) : 0;
  const qrExpired = Boolean(activeQr && remainingMs <= 0 && !unlockSuccess);
  const amountInr = activeQr?.amountInr ?? days;
  const durationTitle =
    days === 1 ? '1 Day (24 Hours)' : days === 3 ? '3 Days (72 Hours)' : '7 Days (168 Hours)';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="theme-upi-qr-title"
    >
      <div className="relative w-full max-w-md rounded-2xl bg-[#0B0B0F] border border-[#D4AF37]/35 shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden text-white">
        {/* Signature Crimson Red & Metallic Gold Top Accent Bar */}
        <div
          className="h-1 w-full"
          style={{
            background: 'linear-gradient(90deg, #DC2626 0%, #D32F2F 45%, #F59E0B 80%, #D4AF37 100%)',
          }}
        />

        {/* Header */}
        <div className="px-5 pt-4 pb-3.5 border-b border-white/10 flex items-start justify-between gap-3 bg-[#111117]">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#F59E0B]">
              Star Event Live · Dynamic UPI QR
            </p>
            <h3
              id="theme-upi-qr-title"
              className="mt-0.5 font-display text-lg font-extrabold text-white truncate"
            >
              Unlock {themeName}
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              {durationTitle} · Instant Auto-Unlock
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close UPI QR modal"
            className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-zinc-300 hover:text-white transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Amount & Countdown Strip */}
          <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#14141C] border border-white/10 p-3.5">
            <div>
              <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Exact Amount
              </span>
              <span className="mt-0.5 block font-display text-2xl font-black text-[#F59E0B] tabular-nums">
                ₹{amountInr}
              </span>
            </div>
            <div className="text-right">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                QR Expires In
              </span>
              <span
                className={`mt-1 inline-flex items-center justify-end gap-1.5 font-mono text-lg font-bold tabular-nums ${
                  qrExpired || remainingMs <= 60_000 ? 'text-[#DC2626]' : 'text-zinc-100'
                }`}
              >
                <Clock className="w-4 h-4" aria-hidden="true" />
                {activeQr ? formatQrCountdown(remainingMs) : '--:--'}
              </span>
            </div>
          </div>

          {/* QR Stage */}
          {unlockSuccess ? (
            <div className="rounded-xl bg-[#101C16] border border-emerald-500/40 p-6 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" aria-hidden="true" />
              </div>
              <h4 className="font-display text-base font-extrabold text-white">
                Payment Received · Theme Unlocked!
              </h4>
              <p className="text-xs text-emerald-200/80">
                Activating {themeName} on your scoreboard now...
              </p>
            </div>
          ) : loadingQr ? (
            <div className="rounded-xl bg-[#13131A] border border-[#D4AF37]/25 p-8 flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-8 h-8 text-[#F59E0B] animate-spin" aria-hidden="true" />
              <p className="text-xs font-semibold text-zinc-300">
                Generating single-use ₹{amountInr} UPI QR code...
              </p>
            </div>
          ) : errorMsg ? (
            <div className="rounded-xl bg-[#1A0D10] border border-[#DC2626]/45 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-bold text-red-200">
                    {configRequired
                      ? 'Cloudflare / Razorpay Credentials Required'
                      : 'Unable to Generate UPI QR'}
                  </p>
                  <p className="text-xs text-zinc-300 leading-relaxed">{errorMsg}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void generateQr()}
                className="w-full py-2.5 px-4 rounded-lg bg-[#D32F2F] hover:bg-[#DC2626] border border-[#D4AF37]/40 text-white text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Retry QR Generation</span>
              </button>
            </div>
          ) : activeQr ? (
            <div className="space-y-3.5">
              <div className="relative rounded-xl bg-[#13131A] border border-[#D4AF37]/30 p-4 flex flex-col items-center">
                {qrExpired ? (
                  <div className="py-8 text-center space-y-3">
                    <QrCode className="w-10 h-10 text-[#DC2626] mx-auto" aria-hidden="true" />
                    <p className="text-sm font-bold text-white">This UPI QR code has expired</p>
                    <p className="text-xs text-zinc-400">
                      Single-use QR codes remain valid for 10 minutes. Generate a fresh code below.
                    </p>
                    <button
                      type="button"
                      onClick={() => void generateQr()}
                      className="px-4 py-2.5 rounded-lg bg-[#D32F2F] hover:bg-[#DC2626] border border-[#F59E0B]/40 text-white text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-2 transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Generate Fresh ₹{amountInr} QR</span>
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="bg-white rounded-xl p-3 shadow-[0_0_32px_rgba(212,175,55,0.18)] border-2 border-[#D4AF37]/60">
                      <img
                        src={activeQr.imageUrl}
                        alt={`Scan to pay ₹${amountInr} via UPI for ${themeName}`}
                        className="w-56 h-56 sm:w-60 sm:h-60 object-contain block"
                      />
                    </div>
                    <p className="mt-3 text-[11px] font-medium text-zinc-400 text-center">
                      Scan with GPay, PhonePe, Paytm, or any UPI app · Fixed amount ₹{amountInr}
                    </p>
                  </>
                )}
              </div>

              {!qrExpired && (
                <div className="rounded-xl bg-[#171112] border border-[#DC2626]/40 px-4 py-3 flex items-center justify-center gap-2.5">
                  <span className="relative flex h-2.5 w-2.5 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#DC2626] opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#F59E0B]" />
                  </span>
                  <span className="text-xs font-bold text-zinc-100 tracking-wide">
                    Waiting for payment... Do not close window
                  </span>
                </div>
              )}
            </div>
          ) : null}

          {/* Footer Note */}
          <div className="pt-1 flex items-center justify-between text-[11px] text-zinc-500">
            <span className="inline-flex items-center gap-1.5 text-zinc-400">
              <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
              Auto-unlocks via verified Razorpay webhook
            </span>
            <span className="font-mono text-[10px] text-zinc-500">No UTR needed</span>
          </div>
        </div>
      </div>
    </div>
  );
}
