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
 * Instant 0ms broadcast event strip rendered strictly INSIDE a scoreboard bar.
 * Displays SIX, FOUR, NO BALL, WIDE, WICKET, or FREE HIT immediately with zero motion delay.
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

  return (
    <div
      key={`evt-line-${eventId ?? cleanLabel}`}
      className="relative w-full h-full flex items-center justify-center overflow-hidden select-none px-4"
      role="status"
      aria-live="polite"
    >
      <div
        className="inline-flex items-center justify-center whitespace-nowrap max-w-full overflow-hidden"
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
            className="font-extrabold uppercase tracking-wider truncate"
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
      </div>
    </div>
  );
}
