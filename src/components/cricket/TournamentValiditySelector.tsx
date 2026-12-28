import { CalendarClock, Sparkles } from 'lucide-react';
import {
  clampTournamentDays,
  TOURNAMENT_MAX_DAYS,
  TOURNAMENT_MIN_DAYS,
  TOURNAMENT_TICKET_PRICE_INR,
  TOURNAMENT_VALIDITY_PRESETS,
} from '../../lib/tournamentQuota';

interface TournamentValiditySelectorProps {
  selectedDays: number;
  onChange: (days: number) => void;
  title?: string;
  subtitle?: string;
  compact?: boolean;
  darkSurface?: boolean;
  disabled?: boolean;
}

export function TournamentValiditySelector({
  selectedDays,
  onChange,
  title = 'Select Tournament Validity',
  subtitle = '₹99 per day · Valid from 1 to 30 days',
  compact = false,
  darkSurface = false,
  disabled = false,
}: TournamentValiditySelectorProps) {
  const safeDays = clampTournamentDays(selectedDays, 1);
  const totalAmount = safeDays * TOURNAMENT_TICKET_PRICE_INR;

  const handleNumberChange = (raw: string) => {
    if (raw === '') {
      onChange(1);
      return;
    }
    onChange(clampTournamentDays(Number(raw), 1));
  };

  return (
    <div
      className={
        darkSurface
          ? 'rounded-xl bg-white/12 border border-white/20 p-3 space-y-2.5 text-white'
          : 'rounded-xl bg-orange-50/70 border border-orange-200 p-3.5 sm:p-4 space-y-3 text-slate-900'
      }
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <CalendarClock
              className={`w-4 h-4 shrink-0 ${darkSurface ? 'text-orange-100' : 'text-[#EA580C]'}`}
              aria-hidden="true"
            />
            <p
              className={`font-display font-bold leading-tight ${
                compact ? 'text-xs' : 'text-sm'
              } ${darkSurface ? 'text-white' : 'text-slate-900'}`}
            >
              {title}
            </p>
          </div>
          {!compact && (
            <p className={`text-[11px] mt-0.5 ${darkSurface ? 'text-orange-100/90' : 'text-slate-600'}`}>
              {subtitle}
            </p>
          )}
        </div>
        <div
          className={`shrink-0 px-2.5 py-1 rounded-lg font-mono font-black tabular-nums ${
            compact ? 'text-xs' : 'text-sm'
          } ${
            darkSurface
              ? 'bg-white text-[#C2410C]'
              : 'bg-white border border-orange-300 text-[#C2410C] shadow-xs'
          }`}
        >
          ₹{totalAmount}
        </div>
      </div>

      {/* Quick Preset Buttons: 1, 2, 3, 7, 15, 30 Days */}
      <div className={`grid gap-1.5 ${compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'}`}>
        {TOURNAMENT_VALIDITY_PRESETS.map((days) => {
          const active = safeDays === days;
          const price = days * TOURNAMENT_TICKET_PRICE_INR;
          return (
            <button
              key={days}
              type="button"
              disabled={disabled}
              onClick={() => onChange(days)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold transition-all border text-center tabular-nums disabled:opacity-50 ${
                active
                  ? darkSurface
                    ? 'bg-white text-[#C2410C] border-white shadow-sm'
                    : 'bg-[#EA580C] text-white border-[#EA580C] shadow-xs'
                  : darkSurface
                    ? 'bg-white/10 text-white border-white/25 hover:bg-white/20'
                    : 'bg-white text-slate-700 border-orange-200 hover:border-orange-400 hover:bg-orange-50'
              }`}
            >
              {days} {days === 1 ? 'Day' : 'Days'} - ₹{price}
            </button>
          );
        })}
      </div>

      {/* Custom Slider + Exact Number Input (1 to 30 Days) */}
      <div className="space-y-1.5 pt-1">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={compact ? 'validity-days-compact' : 'validity-days-input'}
            className={`text-[11px] font-bold ${darkSurface ? 'text-orange-100' : 'text-slate-700'}`}
          >
            Custom Days ({TOURNAMENT_MIN_DAYS}–{TOURNAMENT_MAX_DAYS})
          </label>
          <div className="flex items-center gap-1.5">
            <input
              id={compact ? 'validity-days-compact' : 'validity-days-input'}
              type="number"
              min={TOURNAMENT_MIN_DAYS}
              max={TOURNAMENT_MAX_DAYS}
              step={1}
              disabled={disabled}
              value={safeDays}
              onChange={(e) => handleNumberChange(e.target.value)}
              className={`w-16 px-2 py-1 rounded-md text-xs font-mono font-black text-center tabular-nums focus:outline-none ${
                darkSurface
                  ? 'bg-white text-slate-900 border border-white'
                  : 'bg-white text-slate-900 border border-orange-300 focus:border-[#EA580C]'
              }`}
            />
            <span className={`text-[11px] font-bold ${darkSurface ? 'text-orange-100' : 'text-slate-600'}`}>
              {safeDays === 1 ? 'Day' : 'Days'}
            </span>
          </div>
        </div>

        <input
          type="range"
          min={TOURNAMENT_MIN_DAYS}
          max={TOURNAMENT_MAX_DAYS}
          step={1}
          disabled={disabled}
          value={safeDays}
          onChange={(e) => onChange(clampTournamentDays(e.target.value, 1))}
          aria-label="Tournament validity in days"
          className={`w-full h-2 rounded-lg cursor-pointer ${
            darkSurface ? 'accent-white bg-white/25' : 'accent-[#EA580C] bg-orange-200'
          }`}
        />

        <div
          className={`flex items-center justify-between text-[11px] font-semibold ${
            darkSurface ? 'text-orange-100' : 'text-slate-700'
          }`}
        >
          <span className="inline-flex items-center gap-1">
            <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>
              Total Amount: <strong className="font-mono">₹{totalAmount}</strong>
            </span>
          </span>
          <span className="font-mono text-[10px] opacity-90">
            {safeDays} × ₹{TOURNAMENT_TICKET_PRICE_INR}/day
          </span>
        </div>
      </div>
    </div>
  );
}
