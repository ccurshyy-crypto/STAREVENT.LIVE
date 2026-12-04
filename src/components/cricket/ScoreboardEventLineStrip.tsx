import { motion } from 'motion/react';

export interface ScoreboardEventLineStripProps {
  eventId?: number;
  label: string;
  badge?: string;
  caption?: string;
  textColor?: string;
  accentColor?: string;
  badgeBg?: string;
  badgeText?: string;
  fontSize?: number;
  compact?: boolean;
}

/**
 * Broadcast-grade horizontal gliding line strip rendered strictly INSIDE a scoreboard bar.
 * Used when SIX, FOUR, NO BALL, WIDE (or WICKET / FREE HIT) occur so bold text glides
 * smoothly in a continuous line right across the inside of the scoreboard.
 */
export function ScoreboardEventLineStrip({
  eventId,
  label,
  badge,
  caption,
  textColor = '#FEF08A',
  accentColor = '#FACC15',
  badgeBg = '#FEF08A',
  badgeText = '#09090B',
  fontSize = 36,
  compact = false,
}: ScoreboardEventLineStripProps) {
  const cleanLabel = String(label || 'LIVE').replace(/!+/g, '').trim().toUpperCase();
  const cleanBadge = badge ? String(badge).replace(/!+/g, '').trim().toUpperCase() : '';
  const cleanCaption = caption ? String(caption).replace(/!+/g, '').trim().toUpperCase() : '';
  const resolvedFontSize = compact ? Math.max(18, Math.round(fontSize * 0.62)) : fontSize;
  const subFontSize = compact ? 10 : 13;

  const isDarkText =
    textColor.toLowerCase() === '#09090b' ||
    textColor.toLowerCase() === '#070b28' ||
    textColor.toLowerCase() === '#09154a';

  const items = [0, 1, 2, 3];

  return (
    <div
      key={`evt-line-${eventId ?? cleanLabel}`}
      className="relative w-full h-full flex items-center overflow-hidden select-none"
      style={{
        WebkitMaskImage:
          'linear-gradient(90deg, transparent 0%, #000 5%, #000 95%, transparent 100%)',
        maskImage:
          'linear-gradient(90deg, transparent 0%, #000 5%, #000 95%, transparent 100%)',
      }}
      role="status"
      aria-live="polite"
    >
      {/* Top glowing laser streak inside scoreboard */}
      <motion.div
        aria-hidden="true"
        initial={{ x: '-100%' }}
        animate={{ x: '220%' }}
        transition={{ duration: 1.05, repeat: Infinity, ease: 'linear' }}
        className="pointer-events-none absolute top-0 left-0 h-[2px] w-1/2"
        style={{
          background: `linear-gradient(90deg, transparent 0%, ${accentColor} 50%, transparent 100%)`,
          boxShadow: `0 0 10px ${accentColor}`,
        }}
      />

      {/* Bottom glowing laser streak inside scoreboard */}
      <motion.div
        aria-hidden="true"
        initial={{ x: '220%' }}
        animate={{ x: '-100%' }}
        transition={{ duration: 1.05, repeat: Infinity, ease: 'linear' }}
        className="pointer-events-none absolute bottom-0 left-0 h-[2px] w-1/2"
        style={{
          background: `linear-gradient(90deg, transparent 0%, ${accentColor} 50%, transparent 100%)`,
          boxShadow: `0 0 10px ${accentColor}`,
        }}
      />

      {/* Continuous bold running line gliding right-to-left inside the scoreboard */}
      <motion.div
        initial={{ x: '28%' }}
        animate={{ x: '-65%' }}
        transition={{ duration: 3.55, ease: 'linear' }}
        className="flex items-center whitespace-nowrap will-change-transform"
        style={{ gap: compact ? 22 : 34 }}
      >
        {items.map((idx) => (
          <div
            key={idx}
            className="inline-flex items-center shrink-0"
            style={{ gap: compact ? 12 : 18 }}
          >
            {cleanBadge && (
              <span
                className="px-2.5 py-0.5 rounded font-black uppercase tracking-wider shrink-0 shadow-sm"
                style={{
                  background: badgeBg,
                  color: badgeText,
                  fontSize: subFontSize,
                  lineHeight: 1.15,
                }}
              >
                {cleanBadge}
              </span>
            )}

            <span
              className="font-black italic uppercase tracking-[0.14em] shrink-0"
              style={{
                fontSize: resolvedFontSize,
                lineHeight: 1,
                color: textColor,
                textShadow: isDarkText
                  ? '0 1px 0 rgba(255,255,255,0.55)'
                  : '0 3px 12px rgba(0,0,0,0.75)',
              }}
            >
              {cleanLabel}
            </span>

            {cleanCaption && (
              <span
                className="font-extrabold uppercase tracking-wider shrink-0"
                style={{
                  fontSize: subFontSize,
                  lineHeight: 1,
                  color: isDarkText ? 'rgba(9,9,11,0.85)' : 'rgba(255,255,255,0.95)',
                  background: isDarkText
                    ? 'rgba(255,255,255,0.45)'
                    : 'rgba(5,10,30,0.48)',
                  border: `1px solid ${accentColor}66`,
                  padding: compact ? '2px 7px' : '4px 11px',
                  borderRadius: 4,
                }}
              >
                {cleanCaption}
              </span>
            )}

            <span
              aria-hidden="true"
              className="inline-block rounded-full shrink-0"
              style={{
                width: compact ? 6 : 8,
                height: compact ? 6 : 8,
                background: accentColor,
                boxShadow: `0 0 8px ${accentColor}`,
              }}
            />
          </div>
        ))}
      </motion.div>
    </div>
  );
}
