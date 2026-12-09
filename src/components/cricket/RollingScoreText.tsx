import { type CSSProperties } from 'react';

interface RollingScoreTextProps {
  value: string | number;
  className?: string;
  style?: CSSProperties;
}

/**
 * Instant, non-blocking broadcast score text component.
 * Updates live score, overs, and batter digits immediately on the next frame
 * with tabular numerals and zero heavy transition/timer overhead in vMix/OBS.
 */
export function RollingScoreText({ value, className = '', style }: RollingScoreTextProps) {
  return (
    <span
      className={`inline-flex items-center justify-center align-middle whitespace-nowrap tabular-nums ${className}`}
      style={{ lineHeight: 1.08, ...style }}
    >
      {String(value)}
    </span>
  );
}

