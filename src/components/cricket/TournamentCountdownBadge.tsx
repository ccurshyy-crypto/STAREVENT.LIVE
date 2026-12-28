import { memo, useEffect, useState } from 'react';
import { Clock, Lock, RefreshCw } from 'lucide-react';
import {
  formatTournamentCountdown,
  isTournamentExpired,
} from '../../data/cricketSampleData';
import type { Tournament } from '../../types/cricketSuite';

interface ScoringCountdownProps {
  tournament?: Tournament;
  onOpenRenew: () => void;
}

export const ScoringTournamentCountdown = memo(function ScoringTournamentCountdown({
  tournament,
  onOpenRenew,
}: ScoringCountdownProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const countdown = formatTournamentCountdown(tournament, nowMs);

  useEffect(() => {
    if (!tournament || !countdown.hasExpiry || countdown.isExpired) return;
    const tickMs = countdown.remainingMs <= 60 * 60 * 1000 ? 1000 : 15_000;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [tournament, countdown.hasExpiry, countdown.isExpired, countdown.remainingMs <= 60 * 60 * 1000]);

  if (!tournament || !countdown.hasExpiry) return null;

  return (
    <>
      <span
        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] sm:text-[11px] font-extrabold tabular-nums border ${
          countdown.isExpired
            ? 'bg-red-600 text-white border-red-300/60'
            : countdown.urgency === 'critical'
              ? 'bg-amber-300 text-slate-950 border-amber-200'
              : 'bg-black/20 text-white border-white/25'
        }`}
      >
        <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>{countdown.label}</span>
      </span>
      {(countdown.isExpired || countdown.urgency === 'critical') && (
        <button
          type="button"
          onClick={onOpenRenew}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white text-[#C2410C] hover:bg-orange-50 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wide shadow-xs transition-colors cursor-pointer"
        >
          <RefreshCw className="w-3 h-3" aria-hidden="true" />
          <span>{countdown.isExpired ? 'Renew ₹99/Day' : 'Extend'}</span>
        </button>
      )}
    </>
  );
});

interface MatchListCountdownProps {
  tournament?: Tournament;
  onSelectRenew: (tournamentId: string) => void;
}

export const MatchListTournamentCountdown = memo(function MatchListTournamentCountdown({
  tournament,
  onSelectRenew,
}: MatchListCountdownProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const countdown = formatTournamentCountdown(tournament, nowMs);
  const expired = isTournamentExpired(tournament, new Date(nowMs));

  useEffect(() => {
    if (!tournament || !countdown.hasExpiry || expired) return;
    const tickMs = countdown.remainingMs <= 60 * 60 * 1000 ? 1000 : 15_000;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [tournament, countdown.hasExpiry, expired, countdown.remainingMs <= 60 * 60 * 1000]);

  if (!tournament || !countdown.hasExpiry || expired) return null;

  return (
    <button
      type="button"
      onClick={() => onSelectRenew(tournament.id)}
      title="Click to extend tournament validity (₹99/Day)"
      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-bold tabular-nums border transition-colors cursor-pointer ${
        countdown.urgency === 'critical'
          ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
          : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
      }`}
    >
      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{countdown.label}</span>
    </button>
  );
});

interface TournamentRowCountdownProps {
  tournament: Tournament;
  wrapInFlex?: boolean;
}

export const TournamentRowCountdownBadge = memo(function TournamentRowCountdownBadge({
  tournament,
  wrapInFlex = false,
}: TournamentRowCountdownProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const countdown = formatTournamentCountdown(tournament, nowMs);

  useEffect(() => {
    if (!countdown.hasExpiry || countdown.isExpired) return;
    const tickMs = countdown.remainingMs <= 60 * 60 * 1000 ? 1000 : 15_000;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [countdown.hasExpiry, countdown.isExpired, countdown.remainingMs <= 60 * 60 * 1000]);

  if (!countdown.hasExpiry) return null;

  const badge = (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono font-bold border ${
        countdown.isExpired
          ? 'bg-red-100 text-red-700 border-red-300'
          : countdown.urgency === 'critical'
            ? 'bg-orange-100 text-orange-800 border-orange-300'
            : countdown.urgency === 'warning'
              ? 'bg-amber-100 text-amber-800 border-amber-300'
              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
      }`}
    >
      {countdown.isExpired ? (
        <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
      ) : (
        <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
      )}
      <span>{countdown.label}</span>
    </span>
  );

  if (!wrapInFlex) return badge;

  return <div className="mt-1.5 flex flex-wrap items-center gap-1.5">{badge}</div>;
});
