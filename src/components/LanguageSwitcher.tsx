import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { Language, LANGUAGE_OPTIONS } from '../data/content';

interface LanguageSwitcherProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  variant?: 'dropdown' | 'inline';
  theme?: 'orange-white' | 'navy';
}

export function LanguageSwitcher({
  lang,
  onChangeLang,
  variant = 'dropdown',
  theme = 'navy',
}: LanguageSwitcherProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const isLight = theme === 'orange-white';

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const currentOption =
    LANGUAGE_OPTIONS.find((opt) => opt.id === lang) ?? LANGUAGE_OPTIONS[0];

  if (variant === 'inline') {
    return (
      <div
        role="group"
        aria-label="Language selection"
        className={`inline-flex flex-wrap items-center gap-0.5 p-1 border rounded-lg shrink-0 ${
          isLight
            ? 'bg-orange-50 border-orange-200'
            : 'bg-black/55 border-white/15'
        }`}
      >
        {LANGUAGE_OPTIONS.map((opt) => {
          const isActive = opt.id === lang;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeLang(opt.id)}
              aria-pressed={isActive}
              className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 ${
                isLight
                  ? isActive
                    ? 'bg-[#EA580C] text-white focus-visible:ring-[#FF8C00]'
                    : 'text-slate-700 hover:text-[#EA580C] focus-visible:ring-[#FF8C00]'
                  : isActive
                    ? 'bg-[#DC2626] text-white focus-visible:ring-[#FACC15]'
                    : 'text-zinc-300 hover:text-white focus-visible:ring-[#FACC15]'
              }`}
            >
              {opt.nativeLabel}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Change language"
        className={`min-h-[34px] sm:min-h-[40px] inline-flex items-center gap-0.5 sm:gap-1.5 px-1.5 sm:px-3 py-1 sm:py-2 text-[11px] sm:text-sm font-semibold border rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 ${
          isLight
            ? 'text-slate-800 hover:text-[#EA580C] bg-white hover:bg-[#FFF7ED] border-orange-200 hover:border-[#FF8C00] focus-visible:ring-[#FF8C00]'
            : 'text-zinc-100 hover:text-white bg-black/55 hover:bg-white/10 border-white/15 hover:border-[#FACC15]/50 focus-visible:ring-[#FACC15]'
        }`}
      >
        <Globe
          className={`w-3.5 h-3.5 shrink-0 ${isLight ? 'text-[#EA580C]' : 'text-[#FACC15]'}`}
          aria-hidden="true"
        />
        <span className="sm:hidden uppercase font-mono text-[10px] font-bold">
          {currentOption.id}
        </span>
        <span className="hidden sm:inline">{currentOption.nativeLabel}</span>
        <ChevronDown
          className={`hidden min-[400px]:block w-3 h-3 sm:w-3.5 sm:h-3.5 transition-transform duration-150 shrink-0 ${
            isLight ? 'text-slate-500' : 'text-zinc-400'
          } ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Select language"
          className={`absolute right-0 mt-2 w-44 rounded-xl py-1.5 z-50 border ${
            isLight
              ? 'bg-white border-orange-200 shadow-[0_14px_34px_rgba(234,88,12,0.16)]'
              : 'bg-[#121216] border-[#FACC15]/30 shadow-[0_18px_40px_rgba(0,0,0,0.7)]'
          }`}
        >
          {LANGUAGE_OPTIONS.map((opt) => {
            const isActive = opt.id === lang;
            return (
              <button
                key={opt.id}
                type="button"
                role="menuitemradio"
                aria-checked={isActive}
                onClick={() => {
                  onChangeLang(opt.id);
                  setOpen(false);
                }}
                className={`w-full px-3.5 py-2 text-left text-xs sm:text-sm flex items-center justify-between gap-2 transition-colors ${
                  isLight
                    ? isActive
                      ? 'bg-[#FFF3E0] text-[#EA580C] font-bold'
                      : 'text-slate-700 hover:text-[#EA580C] hover:bg-[#FFF7ED]'
                    : isActive
                      ? 'bg-[#DC2626]/20 text-white font-semibold'
                      : 'text-zinc-300 hover:text-white hover:bg-white/8'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span>{opt.nativeLabel}</span>
                  {opt.id !== 'en' && (
                    <span
                      className={`text-[11px] font-normal ${
                        isLight ? 'text-slate-500' : 'text-zinc-500'
                      }`}
                    >
                      {opt.label}
                    </span>
                  )}
                </span>
                {isActive && (
                  <Check
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isLight ? 'text-[#EA580C]' : 'text-[#FACC15]'
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
