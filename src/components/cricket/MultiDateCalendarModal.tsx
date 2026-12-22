import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface MultiDateCalendarModalProps {
  open: boolean;
  selectedDates: string[];
  onCancel: () => void;
  onConfirm: (dates: string[]) => void;
}

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function toYmd(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseYmd(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return new Date();
  }
  return new Date(y, m - 1, d);
}

/**
 * Material-style multi-date calendar picker allowing users to click
 * individual tournament dates (e.g. Dec 17, Dec 18, Dec 19) with live count.
 */
export function MultiDateCalendarModal({
  open,
  selectedDates,
  onCancel,
  onConfirm,
}: MultiDateCalendarModalProps) {
  const [draftDates, setDraftDates] = useState<string[]>(selectedDates);
  const [focusedDate, setFocusedDate] = useState<string>(() => {
    if (selectedDates.length > 0) return selectedDates[selectedDates.length - 1];
    const now = new Date();
    return toYmd(now.getFullYear(), now.getMonth(), now.getDate());
  });
  const [viewYear, setViewYear] = useState<number>(() => parseYmd(focusedDate).getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => parseYmd(focusedDate).getMonth());

  useEffect(() => {
    if (!open) return;
    const sorted = [...selectedDates].sort();
    setDraftDates(sorted);
    const seed =
      sorted[sorted.length - 1] ||
      (() => {
        const now = new Date();
        return toYmd(now.getFullYear(), now.getMonth(), now.getDate());
      })();
    setFocusedDate(seed);
    const dt = parseYmd(seed);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  }, [open, selectedDates]);

  const draftSet = useMemo(() => new Set(draftDates), [draftDates]);

  const calendarCells = useMemo(() => {
    const firstDayWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<number | null> = [];
    for (let i = 0; i < firstDayWeekday; i += 1) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push(d);
    }
    return cells;
  }, [viewYear, viewMonth]);

  if (!open) return null;

  const focusedDt = parseYmd(focusedDate);
  const headerYear = focusedDt.getFullYear();
  const headerDateLabel = `${SHORT_DAYS[focusedDt.getDay()]}, ${SHORT_MONTHS[focusedDt.getMonth()]} ${focusedDt.getDate()}`;

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const toggleDate = (day: number) => {
    const ymd = toYmd(viewYear, viewMonth, day);
    setFocusedDate(ymd);
    setDraftDates((prev) => {
      if (prev.includes(ymd)) {
        return prev.filter((item) => item !== ymd);
      }
      return [...prev, ymd].sort();
    });
  };

  const today = new Date();
  const todayYmd = toYmd(today.getFullYear(), today.getMonth(), today.getDate());

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Select Tournament Dates"
      onClick={onCancel}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[540px] rounded-lg bg-white shadow-2xl overflow-hidden flex flex-col sm:flex-row border border-slate-200"
      >
        {/* Left Teal/Orange Material Header Panel */}
        <div className="sm:w-[190px] bg-gradient-to-b from-[#00897B] to-[#00695C] text-white p-5 flex flex-col justify-between shrink-0">
          <div>
            <p className="text-sm font-semibold text-white/80 tabular-nums">{headerYear}</p>
            <p className="mt-1 font-display text-2xl sm:text-[26px] font-bold leading-tight">
              {headerDateLabel}
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-white/20 text-xs font-semibold text-white/90 tabular-nums">
            {draftDates.length} {draftDates.length === 1 ? 'date' : 'dates'} selected
          </div>
        </div>

        {/* Right Calendar Grid */}
        <div className="flex-1 p-4 sm:p-5 bg-white">
          {/* Month Navigation */}
          <div className="flex items-center justify-between gap-2 mb-3">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Previous month"
              className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600 transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
              <span>{MONTH_NAMES[viewMonth]}</span>
              <span className="tabular-nums text-slate-600">{viewYear}</span>
            </div>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Next month"
              className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600 transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {/* Weekday Labels */}
          <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
            {WEEKDAYS.map((wd, idx) => (
              <span
                key={`${wd}-${idx}`}
                className="text-[11px] font-bold text-slate-400 py-1"
              >
                {wd}
              </span>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {calendarCells.map((day, idx) => {
              if (day === null) {
                return <span key={`empty-${idx}`} className="h-9" />;
              }
              const ymd = toYmd(viewYear, viewMonth, day);
              const isSelected = draftSet.has(ymd);
              const isToday = ymd === todayYmd;
              return (
                <button
                  key={ymd}
                  type="button"
                  onClick={() => toggleDate(day)}
                  aria-pressed={isSelected}
                  className={`h-9 w-9 mx-auto rounded-full text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#00897B] text-white font-bold shadow-xs'
                      : isToday
                        ? 'text-[#00897B] font-extrabold ring-1 ring-[#00897B]/50 hover:bg-teal-50'
                        : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {/* Footer Buttons */}
          <div className="mt-4 pt-3 flex items-center justify-between gap-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setDraftDates([])}
              className="px-2.5 py-1.5 rounded text-xs font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
            >
              CLEAR
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="px-3.5 py-1.5 rounded text-xs font-bold uppercase tracking-wider text-slate-600 hover:bg-slate-100 transition-colors"
              >
                CANCEL
              </button>
              <button
                type="button"
                onClick={() => onConfirm(draftDates.length > 0 ? [...draftDates].sort() : [todayYmd])}
                className="px-4 py-1.5 rounded bg-[#00897B] hover:bg-[#00796B] text-white text-xs font-bold uppercase tracking-wider transition-colors shadow-xs"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
