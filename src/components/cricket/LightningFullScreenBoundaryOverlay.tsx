import { memo, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { isTournamentExpired } from '../../data/cricketSampleData';
import type { CricketSuiteState, OverlayThemeId } from '../../types/cricketSuite';

/**
 * Exact canonical theme ID for "Lightning Premier Theme" in the theme selector.
 * Full-screen 4 and 6 boundary overlays MUST NEVER trigger for any other theme.
 */
export const LIGHTNING_PREMIER_THEME_ID: OverlayThemeId = 'lightning-pro';

const LIGHTNING_FULLSCREEN_BOUNDARY_ASSETS = {
  Four: '/assets/aistudio/four_7834f587.webm',
  Six: '/assets/aistudio/sixer_9f26e523.webm',
} as const;

const SAFETY_AUTO_HIDE_MS = 4000;
const MOUNT_HYDRATION_GUARD_MS = 2500;
const STATE_HYDRATION_GUARD_MS = 1500;
const SEEN_BOUNDARY_STORAGE_KEY = 'starevent_seen_boundary_keys_v1';
const MAX_SEEN_KEYS = 60;

function readSeenBoundaryKeys(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw =
      window.localStorage.getItem(SEEN_BOUNDARY_STORAGE_KEY) ??
      window.sessionStorage.getItem(SEEN_BOUNDARY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string')
      : [];
  } catch {
    return [];
  }
}

function hasSeenBoundaryKey(eventKey: string): boolean {
  if (!eventKey) return false;
  return readSeenBoundaryKeys().includes(eventKey);
}

function markSeenBoundaryKey(eventKey: string): void {
  if (typeof window === 'undefined' || !eventKey) return;
  try {
    const existing = readSeenBoundaryKeys().filter((k) => k !== eventKey);
    existing.push(eventKey);
    const trimmed = existing.slice(-MAX_SEEN_KEYS);
    const serialized = JSON.stringify(trimmed);
    window.localStorage.setItem(SEEN_BOUNDARY_STORAGE_KEY, serialized);
    window.sessionStorage.setItem(SEEN_BOUNDARY_STORAGE_KEY, serialized);
  } catch {
    // Ignore storage quota / private-mode restrictions
  }
}

export function isLightningPremierTheme(
  state: CricketSuiteState | null | undefined
): boolean {
  if (!state) return false;
  if (state.user?.customThemeColors?.enabled) return false;
  return state.user?.userTheme === LIGHTNING_PREMIER_THEME_ID;
}

interface ActiveBoundaryPlayback {
  key: string;
  type: 'Four' | 'Six';
  videoSrc: string;
}

interface LightningFullScreenBoundaryOverlayProps {
  state: CricketSuiteState | null;
  matchId?: string;
  /**
   * When `false` (default in vMix / OBS `/overlay`), renders `fixed inset-0 w-screen h-screen`
   * (100vw x 100vh / 1920x1080) at the highest z-index above the bottom scorebar.
   * When `true` (inside Dashboard 16:9 preview box), renders `absolute inset-0 w-full h-full`.
   */
  contained?: boolean;
}

export const LightningFullScreenBoundaryOverlay = memo(
  function LightningFullScreenBoundaryOverlay({
    state,
    matchId,
    contained = false,
  }: LightningFullScreenBoundaryOverlayProps) {
    const [playback, setPlayback] = useState<ActiveBoundaryPlayback | null>(null);
    const mountedAtRef = useRef<number>(Date.now());
    const stateHydratedAtRef = useRef<number | null>(null);
    const lastEventKeyRef = useRef<string>('');
    const hideTimerRef = useRef<number | null>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);

    const activeMatch = state
      ? (matchId ? state.matches.find((m) => m.id === matchId) : undefined) ??
        state.matches.find((m) => m.id === state.activeMatchId) ??
        state.matches[0]
      : undefined;

    const activeTournament =
      state && activeMatch
        ? state.tournaments.find((t) => t.id === activeMatch.tournamentId)
        : undefined;
    const isExpired = Boolean(activeTournament && isTournamentExpired(activeTournament));

    // Strict theme gate: active synced theme MUST be "Lightning Premier Theme" (`lightning-pro`)
    const isLightningActive = !isExpired && isLightningPremierTheme(state);

    const hasState = Boolean(state);
    const activeTransition = state?.overlay?.activeTransition ?? null;
    const hasActiveTransition = Boolean(activeTransition);
    const transitionType = activeTransition?.type;
    const transitionId = activeTransition?.id ?? 0;
    const transitionNonce = activeTransition?.nonce ?? '';
    const transitionThemeId = activeTransition?.themeId;

    useEffect(() => {
      return () => {
        if (hideTimerRef.current !== null) {
          window.clearTimeout(hideTimerRef.current);
          hideTimerRef.current = null;
        }
      };
    }, []);

    useEffect(() => {
      const clearTimer = () => {
        if (hideTimerRef.current !== null) {
          window.clearTimeout(hideTimerRef.current);
          hideTimerRef.current = null;
        }
      };

      const now = Date.now();
      const isFirstHydratedState = hasState && stateHydratedAtRef.current === null;
      if (isFirstHydratedState) {
        stateHydratedAtRef.current = now;
      }

      // If theme switches away from Lightning Premier Theme, immediately hide and do not trigger
      if (!isLightningActive) {
        clearTimer();
        setPlayback(null);
        if (hasActiveTransition) {
          const eventKey = `${transitionId}:${transitionNonce}:${transitionType ?? ''}`;
          lastEventKeyRef.current = eventKey;
          markSeenBoundaryKey(eventKey);
        }
        return;
      }

      if (!hasActiveTransition) {
        return;
      }

      const eventKey = `${transitionId}:${transitionNonce}:${transitionType ?? ''}`;

      // Gate: only trigger for 4 or 6 boundary events
      if (transitionType !== 'Four' && transitionType !== 'Six') {
        lastEventKeyRef.current = eventKey;
        return;
      }

      // Secondary theme guard: if the event payload explicitly stamped a non-Lightning theme, ignore it
      if (transitionThemeId && transitionThemeId !== LIGHTNING_PREMIER_THEME_ID) {
        lastEventKeyRef.current = eventKey;
        markSeenBoundaryKey(eventKey);
        return;
      }

      // Deduplicate already-seen/played events in memory AND across page refreshes
      if (eventKey === lastEventKeyRef.current || hasSeenBoundaryKey(eventKey)) {
        lastEventKeyRef.current = eventKey;
        return;
      }

      lastEventKeyRef.current = eventKey;
      markSeenBoundaryKey(eventKey);

      // Never replay a pre-existing boundary event present on initial load/refresh
      if (isFirstHydratedState) {
        return;
      }

      const withinMountHydration = now - mountedAtRef.current < MOUNT_HYDRATION_GUARD_MS;
      const withinInitialStateHydration =
        stateHydratedAtRef.current === null ||
        now - stateHydratedAtRef.current < STATE_HYDRATION_GUARD_MS;
      const isFreshSameDevicePostMountEvent =
        transitionId >= mountedAtRef.current + 150 && transitionId <= now + 1500;

      if ((withinMountHydration || withinInitialStateHydration) && !isFreshSameDevicePostMountEvent) {
        return;
      }

      const videoSrc = LIGHTNING_FULLSCREEN_BOUNDARY_ASSETS[transitionType];
      clearTimer();
      setPlayback({
        key: eventKey,
        type: transitionType,
        videoSrc,
      });

      // Fallback auto-hide safety timer (primary auto-hide happens immediately on video `onEnded`)
      hideTimerRef.current = window.setTimeout(() => {
        hideTimerRef.current = null;
        setPlayback((prev) => (prev?.key === eventKey ? null : prev));
      }, SAFETY_AUTO_HIDE_MS);
    }, [
      hasState,
      isLightningActive,
      hasActiveTransition,
      transitionId,
      transitionNonce,
      transitionType,
      transitionThemeId,
    ]);

    // Ensure video starts cleanly from frame 0 in vMix CEF / Chromium
    useEffect(() => {
      if (!playback || !videoRef.current) return;
      const vid = videoRef.current;
      try {
        vid.currentTime = 0;
        const playPromise = vid.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            // Autoplay muted fallback already active
          });
        }
      } catch {
        // Ignore media reset errors
      }
    }, [playback]);

    // Never render anything for any theme other than Lightning Premier Theme (`lightning-pro`)
    if (!isLightningActive) {
      return null;
    }

    const handlePlaybackEnded = (endedKey: string) => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      setPlayback((prev) => (prev?.key === endedKey ? null : prev));
    };

    const wrapperClass = contained
      ? 'absolute inset-0 w-full h-full z-[9999] flex items-center justify-center pointer-events-none select-none overflow-hidden bg-transparent'
      : 'fixed inset-0 w-screen h-screen z-[9999] flex items-center justify-center pointer-events-none select-none overflow-hidden bg-transparent';

    return (
      <>
        {/* Silent preload of Lightning Premier full-screen 4/6 WebM assets ONLY while Lightning Premier Theme is active */}
        <div className="hidden" aria-hidden="true">
          <video
            src={LIGHTNING_FULLSCREEN_BOUNDARY_ASSETS.Four}
            preload="auto"
            muted
            playsInline
          />
          <video
            src={LIGHTNING_FULLSCREEN_BOUNDARY_ASSETS.Six}
            preload="auto"
            muted
            playsInline
          />
        </div>

        <AnimatePresence>
          {playback && (
            <motion.div
              key={playback.key}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className={wrapperClass}
              style={{ background: 'transparent' }}
              aria-label={
                playback.type === 'Six'
                  ? 'Lightning Premier full-screen sixer boundary overlay'
                  : 'Lightning Premier full-screen four boundary overlay'
              }
            >
              <video
                ref={videoRef}
                key={`vid-${playback.key}`}
                src={playback.videoSrc}
                autoPlay
                muted
                playsInline
                preload="auto"
                onEnded={() => handlePlaybackEnded(playback.key)}
                onError={() => handlePlaybackEnded(playback.key)}
                className="w-full h-full object-contain block pointer-events-none bg-transparent"
                style={{ background: 'transparent' }}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </>
    );
  }
);
