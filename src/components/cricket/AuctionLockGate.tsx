import { useState } from 'react';
import {
  CheckCircle2,
  Gavel,
  Loader2,
  Lock,
  MessageCircle,
  QrCode,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { STUDIO_CONTACT } from '../../data/content';
import {
  AUCTION_UNLOCK_PRICE_INR,
  AUCTION_UNLOCK_THEME_ID,
  type ThemeUnlockRecord,
  type UserUnlockedThemesMap,
} from '../../lib/themeQrUnlock';
import { ThemeUpiQrModal } from './ThemeUpiQrModal';

interface AuctionLockGateProps {
  userId: string;
  loading?: boolean;
  currentUnlockEntry: ThemeUnlockRecord | null;
  refreshUnlocks: (qrCodeId?: string) => Promise<UserUnlockedThemesMap>;
  onUnlocked?: (entry: ThemeUnlockRecord) => void;
  onToast?: (msg: string) => void;
  compact?: boolean;
}

const AUCTION_INCLUDED_FEATURES = [
  'Live Player Auction Operator Console (Bid, Sold, Unsold, Re-Auction)',
  'Team Purse Balance Tracker, Squad 15 & Top 5 Bids Graphics',
  'Excel Roster Import, Player Photo Folder Sync & PDF Summary Reports',
  'Transparent vMix / OBS Auction Overlay & Fullscreen LED TV Display',
] as const;

export function AuctionLockGate({
  userId,
  loading = false,
  currentUnlockEntry,
  refreshUnlocks,
  onUnlocked,
  onToast,
  compact = false,
}: AuctionLockGateProps) {
  const [qrOpen, setQrOpen] = useState(false);
  const [checking, setChecking] = useState(false);

  const formattedPrice = `₹${AUCTION_UNLOCK_PRICE_INR.toLocaleString('en-IN')}`;
  const whatsappHref = `https://wa.me/${STUDIO_CONTACT.whatsappNumber}?text=${encodeURIComponent(
    `Hello Star Event Live, I want to unlock the Auction Scoreboard Studio (${formattedPrice}) for my account ID: ${userId}.`
  )}`;

  const handleRefreshCheck = async () => {
    setChecking(true);
    try {
      const updated = await refreshUnlocks();
      const entry = updated[AUCTION_UNLOCK_THEME_ID];
      if (entry && Date.now() < entry.expiresAt) {
        onToast?.('Auction Scoreboard unlocked! Opening console...');
        onUnlocked?.(entry);
      } else {
        onToast?.(`Auction is still locked. Pay ${formattedPrice} to unlock instantly.`);
      }
    } finally {
      setChecking(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[380px] rounded-2xl bg-[#070E2B] border border-[#3B82F6]/35 flex flex-col items-center justify-center gap-3 p-8 text-center text-white">
        <Loader2 className="w-8 h-8 text-[#FBBF24] animate-spin" aria-hidden="true" />
        <p className="text-sm font-bold tracking-wide">Checking Auction Unlock Status...</p>
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden rounded-2xl bg-[#070E2B] border border-[#F59E0B]/50 shadow-[0_24px_70px_rgba(2,6,23,0.65)] text-white ${
        compact ? 'max-w-lg w-full mx-auto' : 'w-full'
      }`}
    >
      {/* Top gold-crimson accent bar */}
      <div
        className="h-1.5 w-full"
        style={{
          background: 'linear-gradient(90deg, #F59E0B 0%, #EF4444 50%, #F59E0B 100%)',
        }}
      />

      <div className={`${compact ? 'p-6 space-y-5' : 'p-6 sm:p-10 space-y-7'}`}>
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div className="flex items-start gap-4 min-w-0">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-400/60 flex items-center justify-center shrink-0 shadow-[0_0_24px_rgba(245,158,11,0.22)]">
              <Lock className="w-7 h-7 text-[#FBBF24]" aria-hidden="true" />
            </div>
            <div className="min-w-0 space-y-1">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.16em] text-[#FBBF24]">
                <Gavel className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Premium Locked Module</span>
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">
                Auction Scoreboard Locked
              </h2>
              <p className="text-xs sm:text-sm text-blue-100/80 max-w-xl leading-relaxed">
                Complete a one-time payment of{' '}
                <strong className="text-[#FBBF24]">{formattedPrice}</strong> to permanently unlock
                the Auction Scoreboard Studio, Live OBS/vMix Overlay, and TV Wall Display for
                account <span className="font-mono font-bold text-white">{userId}</span>.
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-[#0D1A4A] border border-[#F59E0B]/55 px-5 py-3.5 text-left sm:text-right shrink-0">
            <span className="block text-[10px] font-bold uppercase tracking-widest text-amber-200/85">
              One-Time Unlock
            </span>
            <span className="block font-display text-3xl sm:text-4xl font-black text-[#FBBF24] tabular-nums leading-tight mt-0.5">
              {formattedPrice}
            </span>
            <span className="block text-[11px] font-semibold text-blue-100/80">
              Lifetime Access · Instant Auto-Unlock
            </span>
          </div>
        </div>

        {/* Included Features */}
        {!compact && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {AUCTION_INCLUDED_FEATURES.map((feat) => (
              <div
                key={feat}
                className="flex items-start gap-2.5 rounded-xl bg-white/[0.04] border border-white/10 px-4 py-3"
              >
                <CheckCircle2
                  className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span className="text-xs sm:text-sm font-medium text-blue-50/90 leading-snug">
                  {feat}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            className="w-full sm:w-auto sm:flex-1 sm:min-w-[220px] min-h-[48px] sm:min-h-[50px] px-4 sm:px-6 py-3 rounded-xl bg-gradient-to-r from-[#F59E0B] via-[#FBBF24] to-[#F59E0B] hover:from-[#FBBF24] hover:to-[#FDE047] text-slate-950 font-display text-sm sm:text-base font-black uppercase tracking-wider inline-flex items-center justify-center gap-2.5 shadow-[0_10px_28px_rgba(245,158,11,0.35)] transition-transform active:scale-[0.99] cursor-pointer"
          >
            <QrCode className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>Unlock Auction · {formattedPrice}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleRefreshCheck()}
            disabled={checking}
            className="min-h-[50px] px-5 py-3 rounded-xl bg-[#0D1A4A] hover:bg-[#14276B] border border-[#3B82F6]/45 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw
              className={`w-4 h-4 text-[#60A5FA] shrink-0 ${checking ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{checking ? 'Checking...' : 'I Already Paid · Verify'}</span>
          </button>

          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[50px] px-5 py-3 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-400/50 text-emerald-200 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>WhatsApp Help</span>
          </a>
        </div>

        {/* Security Note */}
        <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-blue-100/75">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#FBBF24]" aria-hidden="true" />
            Verified via Razorpay Dynamic UPI QR · Unlocks automatically after payment
          </span>
          <span className="font-mono text-[11px] text-amber-200/90">
            All saved auction data stays safe
          </span>
        </div>
      </div>

      <ThemeUpiQrModal
        open={qrOpen}
        userId={userId}
        themeId={AUCTION_UNLOCK_THEME_ID}
        themeName="Auction Scoreboard Studio"
        days={1}
        fixedAmountInr={AUCTION_UNLOCK_PRICE_INR}
        lifetime
        currentUnlockEntry={currentUnlockEntry}
        refreshUnlocks={refreshUnlocks}
        onClose={() => setQrOpen(false)}
        onUnlocked={(_id, entry) => {
          onToast?.('Payment verified! Auction Scoreboard is now unlocked.');
          onUnlocked?.(entry);
        }}
      />
    </div>
  );
}
