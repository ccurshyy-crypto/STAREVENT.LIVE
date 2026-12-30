import type { CSSProperties } from 'react';

interface RollingScoreTextProps {
  value: string | number;
  className?: string;
  style?: CSSProperties;
  animated?: boolean;
}

/**
 * Zero-latency broadcast score text component.
 * Renders score digits instantaneously on the very next frame with no CSS roll
 * transitions or delayed setTimeout swaps so vMix/OBS scoreboards update instantly.
 */
export function RollingScoreText({
  value,
  className = '',
  style,
}: RollingScoreTextProps) {
  return (
    <span
      className={`inline-flex items-center justify-center align-middle whitespace-nowrap tabular-nums ${className}`}
      style={{ lineHeight: 1.08, ...style }}
    >
      {String(value)}
    </span>
  );
}
