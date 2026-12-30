import { type CSSProperties, useLayoutEffect, useRef, useState } from 'react';

interface RollingScoreTextProps {
  value: string | number;
  className?: string;
  style?: CSSProperties;
  animated?: boolean;
}

interface RollTransitionState {
  prev: string | null;
  curr: string;
  seq: number;
}

/**
 * Broadcast score text component.
 * - Default (`animated = false`): instant 0ms update for zero-latency scoreboards.
 * - Opt-in (`animated = true`): TV-broadcast vertical slot-roll animation whenever
 *   runs, wickets, overs, or player stats update (without animating on initial mount).
 */
export function RollingScoreText({
  value,
  className = '',
  style,
  animated = false,
}: RollingScoreTextProps) {
  const nextText = String(value);
  const lastCommittedRef = useRef<string>(nextText);
  const seqRef = useRef<number>(0);
  const [roll, setRoll] = useState<RollTransitionState>({
    prev: null,
    curr: nextText,
    seq: 0,
  });

  useLayoutEffect(() => {
    if (!animated) {
      lastCommittedRef.current = nextText;
      return;
    }

    if (nextText === lastCommittedRef.current) {
      return;
    }

    const previousText = lastCommittedRef.current;
    lastCommittedRef.current = nextText;
    seqRef.current += 1;
    const currentSeq = seqRef.current;

    setRoll({
      prev: previousText,
      curr: nextText,
      seq: currentSeq,
    });

    const timer = window.setTimeout(() => {
      setRoll((state) =>
        state.seq === currentSeq ? { prev: null, curr: state.curr, seq: state.seq } : state
      );
    }, 420);

    return () => window.clearTimeout(timer);
  }, [nextText, animated]);

  if (!animated) {
    return (
      <span
        className={`inline-flex items-center justify-center align-middle whitespace-nowrap tabular-nums ${className}`}
        style={{ lineHeight: 1.08, ...style }}
      >
        {nextText}
      </span>
    );
  }

  const displayCurr = roll.curr === nextText ? roll.curr : nextText;
  const isAnimating = roll.prev !== null && roll.curr === nextText;

  return (
    <span
      className={`inline-grid items-center justify-items-center overflow-hidden align-middle whitespace-nowrap tabular-nums ${className}`}
      style={{ lineHeight: 1.12, ...style }}
    >
      {/* Hidden spacer locks exact width/height to prevent horizontal jitter */}
      <span
        aria-hidden="true"
        className="col-start-1 row-start-1 invisible pointer-events-none select-none"
      >
        {displayCurr}
      </span>

      {isAnimating && roll.prev !== null && (
        <span
          key={`out-${roll.seq}`}
          aria-hidden="true"
          className="col-start-1 row-start-1 cr-anim-roll-out pointer-events-none select-none"
        >
          {roll.prev}
        </span>
      )}

      <span
        key={isAnimating ? `in-${roll.seq}` : 'static'}
        className={`col-start-1 row-start-1 ${isAnimating ? 'cr-anim-roll-in' : ''}`}
      >
        {displayCurr}
      </span>
    </span>
  );
}
