import { type ReactNode, memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  calcRunRate,
  computeBattingCard,
  computeBowlingCard,
  formatOvers,
} from '../../data/cricketSampleData';
import type {
  BallEvent,
  CricketMatch,
  InningsState,
  Team,
  Tournament,
} from '../../types/cricketSuite';
import {
  GOLD_BORDER_COLOR,
  GOLD_GRADIENT,
  GOLD_HORIZONTAL_GRADIENT,
  SP_CONSTANTS,
  SP_FONT_CONDENSED,
  SP_FONT_DISPLAY,
  STAR_EVENT_LIVE_LOGO,
  type StarPulseColorVariant,
  type StarPulseDynamicPalette,
  getBroadcastBallVisual,
  hexWithAlpha,
  resolveStarPulsePalette,
  resolveTeamBrandHex,
  shadeHex,
} from './StarPulseThemePalette';

/* ============================================================================
 * Shared Responsive Broadcast Scaling Helpers (1920x1080 reference canvas)
 * ============================================================================ */

const FULL_W = 1920;
const FULL_H = 1080;
const STRIP_W = 1920;

function useContainerScale(baseW: number, baseH?: number) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0) {
        const sx = w / baseW;
        const sy = baseH && h > 0 ? h / baseH : sx;
        setScale(Math.max(0.15, Math.min(sx, sy)));
      }
    };
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [baseW, baseH]);

  return { ref, scale };
}

function SpStripStage({
  height = 104,
  children,
  animClass = 'sep-anim-strip-in',
}: {
  height?: number;
  children: ReactNode;
  animClass?: string;
}) {
  const { ref, scale } = useContainerScale(STRIP_W);
  return (
    <div
      ref={ref}
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 16,
        height: Math.round(height * scale),
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        background: 'transparent',
        pointerEvents: 'none',
        overflow: 'visible',
        zIndex: 25,
      }}
    >
      <div
        style={{
          width: STRIP_W,
          height,
          transform: `scale(${scale})`,
          transformOrigin: 'bottom center',
          position: 'relative',
          flexShrink: 0,
          fontFamily: SP_FONT_CONDENSED,
        }}
      >
        <div
          className={animClass}
          style={{
            width: '100%',
            height: '100%',
            position: 'relative',
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

function SpLowerThirdStage({
  width = 1140,
  height = 240,
  bottomOffset = 40,
  children,
}: {
  width?: number;
  height?: number;
  bottomOffset?: number;
  children: ReactNode;
}) {
  const { ref, scale } = useContainerScale(FULL_W, FULL_H);
  return (
    <div
      ref={ref}
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        background: 'transparent',
        pointerEvents: 'none',
        overflow: 'hidden',
        zIndex: 26,
      }}
    >
      <div
        style={{
          width: FULL_W,
          height: FULL_H,
          transform: `scale(${scale})`,
          transformOrigin: 'center bottom',
          position: 'relative',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
          paddingBottom: bottomOffset,
          fontFamily: SP_FONT_CONDENSED,
        }}
      >
        <div
          className="sep-anim-lower-third"
          style={{
            width,
            height,
            position: 'relative',
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

function SpFullScreenStage({ children }: { children: ReactNode }) {
  const { ref, scale } = useContainerScale(FULL_W, FULL_H);
  return (
    <div
      ref={ref}
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'transparent',
        pointerEvents: 'none',
        overflow: 'hidden',
        zIndex: 30,
      }}
    >
      <div
        style={{
          width: FULL_W,
          height: FULL_H,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          position: 'relative',
          flexShrink: 0,
          fontFamily: SP_FONT_CONDENSED,
        }}
      >
        <div
          className="sep-anim-card-fade"
          style={{
            width: '100%',
            height: '100%',
            position: 'relative',
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

function SpTeamLogoBadge({
  logoUrl,
  code,
  bg,
  size = 76,
  showTeamLogo = true,
  hexagonal = false,
  goldBorder = true,
  fallbackLogo,
}: {
  logoUrl?: string;
  code: string;
  bg: string;
  size?: number;
  showTeamLogo?: boolean;
  hexagonal?: boolean;
  goldBorder?: boolean;
  fallbackLogo?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [logoUrl]);

  const effectiveUrl =
    showTeamLogo && logoUrl && logoUrl.trim() && !failed
      ? logoUrl
      : fallbackLogo && !failed
        ? fallbackLogo
        : STAR_EVENT_LIVE_LOGO;

  return (
    <img
      src={effectiveUrl}
      alt={code || 'Team Logo'}
      referrerPolicy="no-referrer"
      onError={() => {
        if (!failed) setFailed(true);
      }}
      className="sep-anim-logo-zoom"
      style={{
        width: size,
        height: size,
        objectFit: 'contain',
        display: 'block',
        flexShrink: 0,
        border: 'none',
        borderRadius: 0,
        background: 'transparent',
      }}
    />
  );
}

function GoldSlantedTag({
  label,
  minWidth = 220,
  fontSize = 30,
  maroon = false,
}: {
  label: string;
  minWidth?: number;
  fontSize?: number;
  maroon?: boolean;
}) {
  return (
    <div
      style={{
        minWidth,
        padding: '8px 34px',
        background: maroon
          ? `linear-gradient(135deg, #B91C1C 0%, ${SP_CONSTANTS.wicketMaroon} 60%, #4C0519 100%)`
          : GOLD_HORIZONTAL_GRADIENT,
        border: `2px solid ${maroon ? '#FDA4AF' : '#FFF3B0'}`,
        clipPath: 'polygon(10px 0%, 100% 0%, calc(100% - 10px) 100%, 0% 100%)',
        boxShadow: '0 6px 18px rgba(0,0,0,0.48)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <span
        style={{
          fontFamily: SP_FONT_DISPLAY,
          fontWeight: 600,
          fontSize,
          letterSpacing: '0.07em',
          color: maroon ? '#FFFFFF' : '#050A14',
          textTransform: 'uppercase',
          lineHeight: 1,
          whiteSpace: 'nowrap',
        }}
      >
        {label}
      </span>
    </div>
  );
}

function SpSheenSweepOverlay({ every7s = true }: { every7s?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={every7s ? 'sep-anim-sheen-7s' : 'sep-anim-sheen'}
      style={{
        position: 'absolute',
        top: -20,
        bottom: -20,
        left: 0,
        width: '18%',
        background:
          'linear-gradient(90deg, rgba(255,243,176,0) 0%, rgba(255,243,176,0.22) 50%, rgba(255,243,176,0) 100%)',
        pointerEvents: 'none',
        zIndex: 12,
      }}
    />
  );
}

function resolvePaletteFromTeams(
  leftTeam?: Team | null,
  rightTeam?: Team | null,
  leftColor?: string,
  rightColor?: string,
  variant: StarPulseColorVariant = 'blue-pink'
): StarPulseDynamicPalette {
  return resolveStarPulsePalette(
    leftColor ?? resolveTeamBrandHex(leftTeam),
    rightColor ?? resolveTeamBrandHex(rightTeam),
    variant
  );
}

/* ============================================================================
 * #2 MATCH SUMMARY (Full-screen 1920x1080 centered)
 * ============================================================================ */
export const StarPulseMatchSummaryOverlay = memo(function StarPulseMatchSummaryOverlay({
  match,
  tournament,
  teamMap,
  channelTitle = 'STAR EVENT LIVE',
  showTeamLogo = true,
  leftColor,
  rightColor,
  colorVariant = 'blue-pink',
}: {
  match: CricketMatch;
  tournament?: Tournament;
  teamMap: Map<string, Team>;
  channelTitle?: string;
  showTeamLogo?: boolean;
  leftColor?: string;
  rightColor?: string;
  colorVariant?: StarPulseColorVariant;
}) {
  const inn1 = match.innings[0];
  const inn2 = match.innings[1];
  const team1 = teamMap.get(inn1.battingTeamId) ?? teamMap.get(match.team1Id);
  const team2 = teamMap.get(inn2.battingTeamId) ?? teamMap.get(match.team2Id);
  const palette = resolvePaletteFromTeams(team1, team2, leftColor, rightColor, colorVariant);

  const t1Bat = computeBattingCard(inn1, team1)
    .filter((r) => r.balls > 0 || r.runs > 0 || r.isOut)
    .sort((a, b) => b.runs - a.runs)
    .slice(0, 3);
  const t1Bowl = computeBowlingCard(inn1, team2)
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
    .slice(0, 3);

  const t2Bat = computeBattingCard(inn2, team2)
    .filter((r) => r.balls > 0 || r.runs > 0 || r.isOut)
    .sort((a, b) => b.runs - a.runs)
    .slice(0, 3);
  const t2Bowl = computeBowlingCard(inn2, team1)
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
    .slice(0, 3);

  const potmId = match.playerOfMatchId;
  const potmPlayer =
    team1?.players.find((p) => p.id === potmId) ||
    team2?.players.find((p) => p.id === potmId);
  const potmBat =
    t1Bat.find((r) => r.playerId === potmId) ||
    t2Bat.find((r) => r.playerId === potmId) ||
    computeBattingCard(inn1, team1).find((r) => r.playerId === potmId) ||
    computeBattingCard(inn2, team2).find((r) => r.playerId === potmId);
  const potmBowl =
    computeBowlingCard(inn1, team2).find((r) => r.playerId === potmId) ||
    computeBowlingCard(inn2, team1).find((r) => r.playerId === potmId);

  const headline = (
    match.resultText?.trim() ||
    (match.status === 'completed'
      ? `${inn2.runs > inn1.runs ? team2?.name || 'TEAM 2' : team1?.name || 'TEAM 1'} WON`
      : `${(team1?.shortName || 'T1').toUpperCase()} VS ${(team2?.shortName || 'T2').toUpperCase()} — MATCH SUMMARY`)
  ).toUpperCase();

  const tourTitle = (tournament?.name || channelTitle || 'STAR EVENT LIVE').toUpperCase();

  const renderPanel = (
    side: 'left' | 'right',
    team: Team | undefined,
    inn: InningsState,
    batRows: ReturnType<typeof computeBattingCard>,
    bowlRows: ReturnType<typeof computeBowlingCard>
  ) => {
    const isLeft = side === 'left';
    const base = isLeft ? palette.leftBase : palette.rightBase;
    const dark = isLeft ? palette.leftDark : palette.rightDark;
    const textCol = isLeft ? palette.leftText : palette.rightText;
    return (
      <div
        className={isLeft ? 'sep-anim-slide-left' : 'sep-anim-slide-right'}
        style={{
          flex: 1,
          borderRadius: 18,
          overflow: 'hidden',
          border: `3px solid ${GOLD_BORDER_COLOR}`,
          background: `linear-gradient(180deg, ${base} 0%, ${dark} 44%, #050A14 100%)`,
          boxShadow: `0 24px 60px rgba(0,0,0,0.75), 0 0 38px ${hexWithAlpha(base, 0.35)}`,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Team Header */}
        <div
          style={{
            padding: '22px 30px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: `2px solid ${hexWithAlpha(GOLD_BORDER_COLOR, 0.7)}`,
            background: `linear-gradient(90deg, ${hexWithAlpha(dark, 0.9)} 0%, ${hexWithAlpha(base, 0.65)} 100%)`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, minWidth: 0 }}>
            <SpTeamLogoBadge
              logoUrl={team?.logoUrl}
              code={team?.shortName || (isLeft ? 'T1' : 'T2')}
              bg={isLeft ? palette.leftBg : palette.rightBg}
              size={84}
              showTeamLogo={showTeamLogo}
            />
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontFamily: SP_FONT_DISPLAY,
                  fontWeight: 600,
                  fontSize: 38,
                  lineHeight: 0.95,
                  color: textCol,
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {team?.name || (isLeft ? 'TEAM A' : 'TEAM B')}
              </div>
              <div
                style={{
                  fontSize: 20,
                  fontWeight: 600,
                  color: SP_CONSTANTS.goldLight,
                  letterSpacing: '0.08em',
                  marginTop: 4,
                }}
              >
                INNINGS {isLeft ? 1 : 2} · RR {calcRunRate(inn.runs, inn.legalBalls)}
              </div>
            </div>
          </div>

          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <div
              className="tabular-nums"
              style={{
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 600,
                fontSize: 64,
                lineHeight: 0.9,
                color: SP_CONSTANTS.goldLight,
                textShadow: '0 4px 12px rgba(0,0,0,0.65)',
              }}
            >
              {inn.runs}-{inn.wickets}
            </div>
            <div
              className="tabular-nums"
              style={{ fontSize: 22, fontWeight: 500, color: '#FFFFFF', marginTop: 4 }}
            >
              ({formatOvers(inn.legalBalls)} / {inn.maxOvers} OV)
            </div>
          </div>
        </div>

        {/* Top 3 Batters & Top 3 Bowlers */}
        <div style={{ padding: '22px 28px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div>
            <div
              style={{
                fontSize: 18,
                fontWeight: 600,
                letterSpacing: '0.14em',
                color: SP_CONSTANTS.goldMid,
                borderBottom: `1.5px solid ${hexWithAlpha(GOLD_BORDER_COLOR, 0.35)}`,
                paddingBottom: 6,
                marginBottom: 10,
              }}
            >
              TOP BATTERS
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {[0, 1, 2].map((idx) => {
                const b = batRows[idx];
                return (
                  <div
                    key={`bat-${idx}`}
                    className="sep-anim-row-in"
                    style={{
                      animationDelay: `${idx * 70}ms`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 16px',
                      borderRadius: 10,
                      background: 'rgba(255,255,255,0.08)',
                      border: '1px solid rgba(255,255,255,0.12)',
                    }}
                  >
                    <span
                      style={{
                        fontSize: 27,
                        fontWeight: 500,
                        color: '#FFFFFF',
                        textTransform: 'uppercase',
                      }}
                    >
                      {b ? `${b.playerName}${!b.isOut ? '*' : ''}` : '—'}
                    </span>
                    <span
                      className="tabular-nums"
                      style={{ fontSize: 29, fontWeight: 600, color: SP_CONSTANTS.goldLight }}
                    >
                      {b ? `${b.runs} (${b.balls})` : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <div
              style={{
                fontSize: 18,
                fontWeight: 600,
                letterSpacing: '0.14em',
                color: SP_CONSTANTS.goldMid,
                borderBottom: `1.5px solid ${hexWithAlpha(GOLD_BORDER_COLOR, 0.35)}`,
                paddingBottom: 6,
                marginBottom: 10,
              }}
            >
              TOP BOWLERS
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {[0, 1, 2].map((idx) => {
                const bw = bowlRows[idx];
                return (
                  <div
                    key={`bowl-${idx}`}
                    className="sep-anim-row-in"
                    style={{
                      animationDelay: `${160 + idx * 70}ms`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 16px',
                      borderRadius: 10,
                      background: 'rgba(5,10,20,0.62)',
                      border: `1px solid ${hexWithAlpha(GOLD_BORDER_COLOR, 0.25)}`,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 26,
                        fontWeight: 500,
                        color: '#FFFFFF',
                        textTransform: 'uppercase',
                      }}
                    >
                      {bw ? bw.playerName : '—'}
                    </span>
                    <span
                      className="tabular-nums"
                      style={{ fontSize: 27, fontWeight: 600, color: '#FFFFFF' }}
                    >
                      {bw ? (
                        <>
                          <span style={{ color: SP_CONSTANTS.goldLight }}>
                            {bw.wickets}-{bw.runs}
                          </span>{' '}
                          <span style={{ fontSize: 21, color: 'rgba(255,255,255,0.75)' }}>
                            ({bw.overs})
                          </span>
                        </>
                      ) : (
                        ''
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <SpFullScreenStage>
      <div
        style={{
          width: '100%',
          height: '100%',
          padding: '54px 86px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 24,
          background:
            'radial-gradient(circle at 50% 45%, rgba(5,10,20,0.92) 0%, rgba(5,10,20,0.82) 70%, rgba(5,10,20,0.68) 100%)',
        }}
      >
        {/* Top Gold Header */}
        <div
          style={{
            width: '100%',
            padding: '14px 36px',
            borderRadius: 14,
            background: GOLD_HORIZONTAL_GRADIENT,
            border: '2px solid #FFF3B0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxShadow: '0 10px 32px rgba(0,0,0,0.55)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <img
              src={STAR_EVENT_LIVE_LOGO}
              alt="Star Event Live"
              referrerPolicy="no-referrer"
              style={{ width: 42, height: 42, objectFit: 'contain' }}
            />
            <span
              style={{
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 600,
                fontSize: 34,
                letterSpacing: '0.07em',
                color: '#050A14',
              }}
            >
              {tourTitle}
            </span>
          </div>
          <span
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontWeight: 600,
              fontSize: 30,
              letterSpacing: '0.09em',
              color: '#050A14',
            }}
          >
            MATCH SUMMARY {match.matchLabel ? `· ${match.matchLabel.toUpperCase()}` : ''}
          </span>
        </div>

        {/* Dual Split Team Panels */}
        <div style={{ width: '100%', display: 'flex', gap: 32, flex: 1, minHeight: 0 }}>
          {renderPanel('left', team1, inn1, t1Bat, t1Bowl)}
          {renderPanel('right', team2, inn2, t2Bat, t2Bowl)}
        </div>

        {/* Winning Result Strip */}
        <div
          className="sep-anim-strip-in"
          style={{
            position: 'relative',
            width: '100%',
            padding: '16px 36px',
            borderRadius: 14,
            background: palette.cardHeaderBg,
            border: `2.5px solid ${GOLD_BORDER_COLOR}`,
            overflow: 'hidden',
            textAlign: 'center',
            boxShadow: '0 12px 34px rgba(0,0,0,0.65)',
          }}
        >
          <SpSheenSweepOverlay every7s />
          <span
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontWeight: 600,
              fontSize: 40,
              letterSpacing: '0.06em',
              color: SP_CONSTANTS.goldLight,
              textShadow: '0 3px 10px rgba(0,0,0,0.6)',
            }}
          >
            {headline}
          </span>
        </div>

        {/* POTM Footer Bar */}
        <div
          style={{
            padding: '10px 44px',
            borderRadius: 999,
            background: 'rgba(5,10,20,0.92)',
            border: `2px solid ${GOLD_BORDER_COLOR}`,
            display: 'flex',
            alignItems: 'center',
            gap: 18,
            boxShadow: '0 10px 28px rgba(0,0,0,0.6)',
          }}
        >
          <span
            style={{
              fontSize: 21,
              fontWeight: 600,
              letterSpacing: '0.12em',
              color: SP_CONSTANTS.goldMid,
            }}
          >
            PLAYER OF THE MATCH
          </span>
          <span style={{ color: 'rgba(255,255,255,0.35)' }}>|</span>
          <span
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontSize: 28,
              fontWeight: 600,
              color: '#FFFFFF',
              textTransform: 'uppercase',
            }}
          >
            {potmPlayer?.name || (t1Bat[0]?.playerName ?? t2Bat[0]?.playerName ?? 'TBD')}
          </span>
          {(potmBat || potmBowl) && (
            <span
              className="tabular-nums"
              style={{ fontSize: 24, fontWeight: 500, color: SP_CONSTANTS.goldLight }}
            >
              {potmBat && potmBat.runs > 0 ? `${potmBat.runs} (${potmBat.balls})` : ''}
              {potmBat && potmBat.runs > 0 && potmBowl && potmBowl.wickets > 0 ? ' · ' : ''}
              {potmBowl && potmBowl.wickets > 0 ? `${potmBowl.wickets}-${potmBowl.runs}` : ''}
            </span>
          )}
        </div>
      </div>
    </SpFullScreenStage>
  );
});

/* ============================================================================
 * #3 LAST WICKET BOX (Lower-third centered bottom: 40px)
 * ============================================================================ */
export const StarPulseLastWicketCard = memo(function StarPulseLastWicketCard({
  batterName,
  dismissalText,
  runs,
  balls,
  fours,
  sixes,
  sr,
  fowText,
  bowlerName,
  bowlerFigs,
  batTeam,
  bowlTeam,
  showTeamLogo = true,
  leftColor,
  rightColor,
  colorVariant = 'blue-pink',
}: {
  batterName: string;
  dismissalText: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  sr: string | number;
  fowText: string;
  bowlerName?: string;
  bowlerFigs?: string;
  batTeam?: Team;
  bowlTeam?: Team;
  showTeamLogo?: boolean;
  leftColor?: string;
  rightColor?: string;
  colorVariant?: StarPulseColorVariant;
}) {
  const palette = resolvePaletteFromTeams(batTeam, bowlTeam, leftColor, rightColor, colorVariant);

  return (
    <SpLowerThirdStage width={880} height={160} bottomOffset={34}>
      {/* Top-Left Maroon/Gold Tab */}
      <div
        className="sep-anim-wicket-pulse"
        style={{
          position: 'absolute',
          top: -16,
          left: 26,
          zIndex: 10,
          borderRadius: 5,
          overflow: 'hidden',
        }}
      >
        <GoldSlantedTag label="LAST WICKET" maroon minWidth={168} fontSize={20} />
      </div>

      {/* Main Card */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          borderRadius: 12,
          overflow: 'hidden',
          border: `2.5px solid ${GOLD_BORDER_COLOR}`,
          background: palette.stripBg,
          boxShadow: `0 16px 38px rgba(0,0,0,0.74), 0 0 24px rgba(122,0,38,0.42)`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '20px 24px 12px',
          gap: 18,
        }}
      >
        <SpSheenSweepOverlay every7s />

        {/* Left Logo + Dismissed Batter Info */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flex: 1, minWidth: 0 }}>
          <SpTeamLogoBadge
            logoUrl={batTeam?.logoUrl}
            code={batTeam?.shortName || 'BAT'}
            bg={palette.leftBg}
            size={74}
            showTeamLogo={showTeamLogo}
          />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 600,
                fontSize: 34,
                lineHeight: 0.96,
                color: palette.leftText,
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {batterName || 'NO WICKET YET'}
            </div>
            <div
              style={{
                fontSize: 18,
                fontWeight: 500,
                color: palette.isLightLeft ? '#1E293B' : '#FDE68A',
                marginTop: 4,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {dismissalText}
            </div>
            <div
              className="tabular-nums"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 15,
                marginTop: 6,
                fontSize: 17,
                fontWeight: 500,
                color: '#FFFFFF',
              }}
            >
              <span>
                4s: <strong style={{ color: SP_CONSTANTS.goldLight, fontWeight: 600 }}>{fours}</strong>
              </span>
              <span>
                6s: <strong style={{ color: SP_CONSTANTS.goldLight, fontWeight: 600 }}>{sixes}</strong>
              </span>
              <span>
                SR: <strong style={{ color: SP_CONSTANTS.goldLight, fontWeight: 600 }}>{sr}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Center Gold Runs (Balls) Block */}
        <div
          style={{
            background: 'rgba(5,10,20,0.88)',
            border: `2px solid ${GOLD_BORDER_COLOR}`,
            borderRadius: 10,
            padding: '8px 20px',
            textAlign: 'center',
            flexShrink: 0,
            boxShadow: '0 6px 16px rgba(0,0,0,0.5)',
          }}
        >
          <div
            className="tabular-nums sep-anim-gold-pulse"
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontWeight: 600,
              fontSize: 48,
              lineHeight: 0.9,
              color: SP_CONSTANTS.goldLight,
            }}
          >
            {runs}
            <span style={{ fontSize: 24, color: '#FFFFFF', marginLeft: 5, fontWeight: 500 }}>({balls})</span>
          </div>
          <div
            style={{
              fontSize: 13,
              fontWeight: 500,
              letterSpacing: '0.08em',
              color: '#FDA4AF',
              marginTop: 4,
            }}
          >
            FOW · {fowText}
          </div>
        </div>

        {/* Right Bowler Credit */}
        {bowlerName && (
          <div
            style={{
              textAlign: 'right',
              minWidth: 148,
              flexShrink: 0,
            }}
          >
            <div
              style={{
                fontSize: 12,
                fontWeight: 600,
                letterSpacing: '0.1em',
                color: SP_CONSTANTS.goldLight,
              }}
            >
              WICKET TAKER
            </div>
            <div
              style={{
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 600,
                fontSize: 22,
                color: palette.rightText,
                textTransform: 'uppercase',
                marginTop: 2,
              }}
            >
              {bowlerName}
            </div>
            {bowlerFigs && (
              <div
                className="tabular-nums"
                style={{ fontSize: 19, fontWeight: 600, color: '#FFFFFF' }}
              >
                {bowlerFigs}
              </div>
            )}
          </div>
        )}
      </div>
    </SpLowerThirdStage>
  );
});

/* ============================================================================
 * #4 LAST BOWLER BOX (Lower-third centered bottom: 40px, hexagonal team frames)
 * ============================================================================ */
export const StarPulseLastBowlerCard = memo(function StarPulseLastBowlerCard({
  bowlerName,
  bowlingStyle,
  wickets,
  runs,
  overs,
  maidens,
  economy,
  dots,
  recentBalls,
  bowlTeam,
  oppTeam,
  showTeamLogo = true,
  leftColor,
  rightColor,
  colorVariant = 'blue-pink',
}: {
  bowlerName: string;
  bowlingStyle?: string;
  wickets: number;
  runs: number;
  overs: string;
  maidens: number;
  economy: string;
  dots: number;
  recentBalls: { id: string; label: string; isWicket?: boolean; isBoundary4?: boolean; isBoundary6?: boolean; isExtra?: boolean }[];
  bowlTeam?: Team;
  oppTeam?: Team;
  showTeamLogo?: boolean;
  leftColor?: string;
  rightColor?: string;
  colorVariant?: StarPulseColorVariant;
}) {
  const palette = resolvePaletteFromTeams(bowlTeam, oppTeam, leftColor, rightColor, colorVariant);
  const displayBalls = recentBalls.slice(-6);

  return (
    <SpLowerThirdStage width={940} height={168} bottomOffset={34}>
      {/* Top-Left Gold Tab */}
      <div style={{ position: 'absolute', top: -16, left: 32, zIndex: 10 }}>
        <GoldSlantedTag label="LAST BOWLER" minWidth={168} fontSize={20} />
      </div>

      {/* Main Card with Hexagonal Side Frames */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          borderRadius: 13,
          border: `2.5px solid ${GOLD_BORDER_COLOR}`,
          background: palette.stripBg,
          boxShadow: '0 16px 40px rgba(0,0,0,0.74)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '18px 22px 12px',
          gap: 18,
          overflow: 'hidden',
        }}
      >
        <SpSheenSweepOverlay every7s />

        {/* Left Hex Team Frame */}
        <SpTeamLogoBadge
          logoUrl={bowlTeam?.logoUrl}
          code={bowlTeam?.shortName || 'BWL'}
          bg={palette.leftBg}
          size={86}
          showTeamLogo={showTeamLogo}
          hexagonal
        />

        {/* Center Bowler Stats & Over Balls */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontFamily: SP_FONT_DISPLAY,
                  fontWeight: 600,
                  fontSize: 34,
                  lineHeight: 0.94,
                  color: '#FFFFFF',
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {bowlerName || 'BOWLER'}
              </div>
              <div
                style={{
                  fontSize: 15,
                  fontWeight: 500,
                  color: SP_CONSTANTS.goldLight,
                  letterSpacing: '0.07em',
                  marginTop: 3,
                  textTransform: 'uppercase',
                }}
              >
                {bowlingStyle || `${bowlTeam?.name || 'BOWLING TEAM'} · vs ${oppTeam?.shortName || 'OPP'}`}
              </div>
            </div>

            <div
              className="tabular-nums"
              style={{
                background: 'rgba(5,10,20,0.88)',
                border: `2px solid ${GOLD_BORDER_COLOR}`,
                borderRadius: 10,
                padding: '4px 18px',
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 600,
                fontSize: 40,
                lineHeight: 0.94,
                color: SP_CONSTANTS.goldLight,
              }}
            >
              {wickets}-{runs}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 14,
            }}
          >
            {/* 4-column Summary Stat Grid */}
            <div
              className="tabular-nums"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, auto)',
                gap: '3px 16px',
                background: 'rgba(5,10,20,0.68)',
                padding: '7px 14px',
                borderRadius: 8,
                border: `1px solid ${hexWithAlpha(GOLD_BORDER_COLOR, 0.4)}`,
              }}
            >
              {[
                { l: 'OV', v: overs },
                { l: 'MDN', v: maidens },
                { l: 'ECON', v: economy },
                { l: 'DOTS', v: dots },
              ].map((s) => (
                <div key={s.l} style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 12, fontWeight: 500, color: SP_CONSTANTS.goldMid }}>
                    {s.l}
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 600, color: '#FFFFFF', lineHeight: 1 }}>
                    {s.v}
                  </div>
                </div>
              ))}
            </div>

            {/* Sequential Over Ball Boxes */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {displayBalls.map((ball, idx) => {
                const box = getBroadcastBallVisual(ball, palette.leftBase);
                return (
                  <div
                    key={ball.id || idx}
                    className="sep-anim-ball-pop tabular-nums"
                    style={{
                      animationDelay: `${idx * 65}ms`,
                      width: 36,
                      height: 36,
                      borderRadius: 6,
                      background: box.bg,
                      border: `1.8px solid ${box.border}`,
                      color: box.color,
                      fontFamily: SP_FONT_CONDENSED,
                      fontWeight: 600,
                      fontSize: ball.label.length > 2 ? 12 : 20,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: box.glow || '0 3px 8px rgba(0,0,0,0.4)',
                    }}
                  >
                    {box.isDot ? (
                      <span
                        style={{
                          width: 11,
                          height: 11,
                          borderRadius: '9999px',
                          background: SP_CONSTANTS.dotGreen,
                          display: 'block',
                        }}
                      />
                    ) : (
                      ball.label
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Hex Opponent Frame */}
        <SpTeamLogoBadge
          logoUrl={oppTeam?.logoUrl}
          code={oppTeam?.shortName || 'OPP'}
          bg={palette.rightBg}
          size={78}
          showTeamLogo={showTeamLogo}
          hexagonal
          fallbackLogo={STAR_EVENT_LIVE_LOGO}
        />
      </div>
    </SpLowerThirdStage>
  );
});

/* ============================================================================
 * #5 NEED BOX (Lower-third centered bottom: 40px, chevron logo panels)
 * ============================================================================ */
export const StarPulseNeedBoxCard = memo(function StarPulseNeedBoxCard({
  batTeam,
  bowlTeam,
  needRuns,
  needBalls,
  target,
  reqRr,
  crr,
  scoreText,
  showTeamLogo = true,
  leftColor,
  rightColor,
  colorVariant = 'blue-pink',
}: {
  batTeam?: Team;
  bowlTeam?: Team;
  needRuns: number | null;
  needBalls: number;
  target: number | null;
  reqRr: string;
  crr: string;
  scoreText: string;
  showTeamLogo?: boolean;
  leftColor?: string;
  rightColor?: string;
  colorVariant?: StarPulseColorVariant;
}) {
  const palette = resolvePaletteFromTeams(batTeam, bowlTeam, leftColor, rightColor, colorVariant);

  return (
    <SpLowerThirdStage width={1140} height={240} bottomOffset={40}>
      <div style={{ position: 'absolute', top: -20, left: 40, zIndex: 10 }}>
        <GoldSlantedTag
          label={needRuns !== null ? `NEED > ${batTeam?.shortName || 'CHASE'}` : 'TARGET WATCH'}
          minWidth={250}
          fontSize={27}
        />
      </div>

      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          borderRadius: 16,
          border: `3px solid ${GOLD_BORDER_COLOR}`,
          background: palette.stripBg,
          boxShadow: '0 22px 52px rgba(0,0,0,0.78)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '22px 34px 16px',
          overflow: 'hidden',
        }}
      >
        <SpSheenSweepOverlay every7s />

        {/* Left Chevron Panel */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '10px 26px',
            clipPath: 'polygon(0 0, 82% 0, 100% 50%, 82% 100%, 0 100%)',
            background: palette.leftBg,
            borderRight: `3px solid ${GOLD_BORDER_COLOR}`,
          }}
        >
          <SpTeamLogoBadge
            logoUrl={batTeam?.logoUrl}
            code={batTeam?.shortName || 'BAT'}
            bg={palette.leftBg}
            size={96}
            showTeamLogo={showTeamLogo}
          />
        </div>

        {/* Center Need Callout */}
        <div style={{ flex: 1, textAlign: 'center', padding: '0 24px' }}>
          <div
            className="tabular-nums sep-anim-gold-pulse"
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontWeight: 600,
              fontSize: 64,
              lineHeight: 0.94,
              color: SP_CONSTANTS.goldLight,
              textShadow: '0 4px 16px rgba(245,197,66,0.45)',
            }}
          >
            {needRuns !== null ? `${needRuns} RUNS` : scoreText}
          </div>
          <div
            className="tabular-nums"
            style={{
              fontSize: 32,
              fontWeight: 500,
              color: '#FFFFFF',
              letterSpacing: '0.06em',
              marginTop: 4,
            }}
          >
            {needRuns !== null ? `FROM ${needBalls} BALLS` : `CRR ${crr} · ${needBalls} BALLS LEFT`}
          </div>
          <div
            className="tabular-nums"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 26,
              marginTop: 10,
              fontSize: 22,
              fontWeight: 500,
              color: SP_CONSTANTS.goldLight,
            }}
          >
            <span>TARGET {target ?? '—'}</span>
            <span style={{ color: 'rgba(255,255,255,0.4)' }}>|</span>
            <span>REQ. RR {reqRr}</span>
            <span style={{ color: 'rgba(255,255,255,0.4)' }}>|</span>
            <span>CRR {crr}</span>
          </div>
        </div>

        {/* Right Chevron Panel */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '10px 26px',
            clipPath: 'polygon(18% 0, 100% 0, 100% 100%, 18% 100%, 0 50%)',
            background: palette.rightBg,
            borderLeft: `3px solid ${GOLD_BORDER_COLOR}`,
          }}
        >
          <SpTeamLogoBadge
            logoUrl={bowlTeam?.logoUrl}
            code={bowlTeam?.shortName || 'BWL'}
            bg={palette.rightBg}
            size={96}
            showTeamLogo={showTeamLogo}
            fallbackLogo={STAR_EVENT_LIVE_LOGO}
          />
        </div>
      </div>
    </SpLowerThirdStage>
  );
});

/* ============================================================================
 * #6 BOTTOM NEED STRIP (IPL 25 exact video layout — 1920x114 full-width)
 * ============================================================================ */
function isNeedStripHex(value?: string): value is string {
  return typeof value === 'string' && /^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})$/.test(value.trim());
}

function getNeedStripLuminance(hex: string): number {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function resolveIpl25NeedStripColors(_leftTeamColor?: string, _rightTeamColor?: string) {
  // Exact broadcast styling from reference video:
  // Deep obsidian black bar -> crisp white divider -> vibrant glowing magenta/purple TO WIN NEED edge -> deep black behind RUNS & BALLS
  return {
    leftMain: '#060608',
    rightMain: '#08050A',
    isLeftLight: false,
    isRightLight: false,
    scoreColor: '#FDE047',
    leftPrimaryText: '#FFFFFF',
    leftSecondaryText: 'rgba(255, 255, 255, 0.92)',
    leftDivider: 'rgba(255, 255, 255, 0.9)',
    rightPrimaryText: '#FFFFFF',
    rightDividerGlow: 'rgba(217, 70, 239, 0.9)',
    barGradient:
      'linear-gradient(90deg, #060608 0%, #050507 52%, #08040B 60%, #17041F 64.5%, #22042B 67.5%, #7E009E 69.8%, #C026D3 70.6%, #6B0084 72.2%, #1D0425 75.5%, #07050A 80%, #060508 100%)',
    winnerBarGradient:
      'linear-gradient(90deg, #060608 0%, #050507 52%, #09040C 60%, #1A0422 65%, #7E009E 69.6%, #C026D3 70.6%, #5B0070 73%, #14031B 79%, #060508 100%)',
    topBevelGradient:
      'linear-gradient(90deg, #3A3218 0%, #1F1F24 45%, #3B1248 68%, #A21CAF 70.5%, #2B0B36 78%, #16141A 100%)',
    topInnerHighlight:
      'linear-gradient(90deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.08) 55%, rgba(232,121,249,0.55) 70.5%, rgba(255,255,255,0.12) 84%, rgba(255,255,255,0.08) 100%)',
    botBevelGradient:
      'linear-gradient(90deg, #4A411B 0%, #26231B 50%, #3E0F4B 69%, #9333EA 70.6%, #24192C 78%, #161A10 100%)',
  };
}

function Ipl25NeedDottedHalo({ isLightBg = false }: { isLightBg?: boolean }) {
  const rings = [47, 54, 61, 68, 75, 82];
  return (
    <svg
      width={176}
      height={176}
      viewBox="0 0 176 176"
      className="ipl25-anim-halo-spin"
      style={{
        position: 'absolute',
        left: '50%',
        top: '50%',
        marginLeft: -88,
        marginTop: -88,
        pointerEvents: 'none',
      }}
    >
      {rings.map((r, idx) => (
        <circle
          key={r}
          cx={88}
          cy={88}
          r={r}
          fill="none"
          stroke={
            isLightBg
              ? idx < 2
                ? '#8A670C'
                : idx < 4
                  ? '#A88318'
                  : '#C6B06A'
              : idx < 2
                ? 'rgba(255,255,255,0.62)'
                : idx < 4
                  ? 'rgba(255,230,130,0.46)'
                  : 'rgba(255,255,255,0.28)'
          }
          strokeWidth={idx < 3 ? 2.4 : 1.8}
          strokeDasharray={idx % 2 === 0 ? '2.4 5.2' : '2 6.4'}
          strokeLinecap="round"
          opacity={Math.max(0.28, 0.85 - idx * 0.11)}
        />
      ))}
    </svg>
  );
}

function Ipl25CricketBatIcon() {
  return (
    <svg
      width={22}
      height={26}
      viewBox="0 0 24 28"
      style={{ display: 'block', flexShrink: 0 }}
      aria-hidden="true"
    >
      {/* Bat blade angled right-down to left-up like broadcast image */}
      <g transform="rotate(30 12 14)">
        <rect x="9.5" y="1.5" width="4.4" height="8" rx="1.6" fill="#C97366" stroke="#2D1B18" strokeWidth="0.9" />
        <path
          d="M7.8 9.2h7.8c0.8 0 1.4 0.6 1.4 1.4v12.8c0 1.1-0.9 2-2 2H8.4c-1.1 0-2-0.9-2-2V10.6c0-0.8 0.6-1.4 1.4-1.4z"
          fill="#EBB29B"
          stroke="#2D1B18"
          strokeWidth="1"
        />
        <line x1="11.7" y1="9.6" x2="11.7" y2="24.2" stroke="#B67B67" strokeWidth="0.9" />
      </g>
    </svg>
  );
}

function splitIpl25WinnerLines(
  winnerTeamName?: string,
  winnerHeadline?: string,
): { top: string; bottom: string } {
  const cleanHeadline = (winnerHeadline || '').replace(/!+/g, '').trim().toUpperCase();
  const cleanTeam = (winnerTeamName || '').replace(/!+/g, '').trim().toUpperCase();

  if (cleanHeadline) {
    const wonByIdx = cleanHeadline.indexOf(' WON BY ');
    if (wonByIdx > 0) {
      return {
        top: cleanTeam || cleanHeadline.slice(0, wonByIdx).trim(),
        bottom: cleanHeadline.slice(wonByIdx + 1).trim(),
      };
    }
    if (cleanHeadline.includes('MATCH TIED')) {
      return { top: 'MATCH RESULT', bottom: 'MATCH TIED' };
    }
    if (cleanHeadline.endsWith(' WON') && !cleanTeam) {
      return { top: cleanHeadline.slice(0, -4).trim(), bottom: 'WON THE MATCH' };
    }
    if (cleanTeam && cleanHeadline.startsWith(cleanTeam) && cleanHeadline.length > cleanTeam.length) {
      return { top: cleanTeam, bottom: cleanHeadline.slice(cleanTeam.length).trim() };
    }
    return { top: cleanTeam || 'WINNER', bottom: cleanHeadline };
  }

  return { top: cleanTeam || 'WINNER', bottom: 'WON THE MATCH' };
}

export const StarPulseBottomNeedStrip = memo(function StarPulseBottomNeedStrip({
  batTeam,
  bowlTeam,
  needRuns,
  needBalls,
  target,
  reqRr,
  crr,
  partnershipText,
  showTeamLogo = true,
  leftColor,
  rightColor,
  runs,
  wickets,
  oversText,
  maxOvers,
  batter1Name,
  batter1Runs,
  batter1Balls,
  batter1Dimmed = false,
  batter2Name,
  batter2Runs,
  batter2Balls,
  batter2Dimmed = false,
  strikerIndex = 1,
  tournamentName,
  winnerTeamName,
  winnerHeadline,
  isMatchCompleted = false,
}: {
  batTeam?: Team;
  bowlTeam?: Team;
  needRuns: number | null;
  needBalls: number;
  target: number | null;
  reqRr: string;
  crr: string;
  partnershipText?: string;
  showTeamLogo?: boolean;
  leftColor?: string;
  rightColor?: string;
  colorVariant?: StarPulseColorVariant;
  runs?: number;
  wickets?: number;
  oversText?: string;
  maxOvers?: number;
  batter1Name?: string;
  batter1Runs?: number | string;
  batter1Balls?: number | string;
  batter1Dimmed?: boolean;
  batter2Name?: string;
  batter2Runs?: number | string;
  batter2Balls?: number | string;
  batter2Dimmed?: boolean;
  strikerIndex?: 1 | 2;
  tournamentName?: string;
  winnerTeamName?: string;
  winnerHeadline?: string;
  isMatchCompleted?: boolean;
}) {
  const [logoFailed, setLogoFailed] = useState(false);
  const [subtitleIdx, setSubtitleIdx] = useState(0);
  const [statIdx, setStatIdx] = useState(0);
  // Keep active batter rows locked in slot order so the cricket bat icon moves cleanly
  // between top and bottom row when strike rotates (matching the reference video at 00:09 -> 00:10).
  const batterOrderRef = useRef<[string, string]>(['', '']);

  useEffect(() => {
    setLogoFailed(false);
  }, [batTeam?.logoUrl]);

  // Smooth auto-rotating bottom-left subtitle (every 4.5s) matching the video
  useEffect(() => {
    const id = window.setInterval(() => {
      setSubtitleIdx((prev) => (prev + 1) % 4);
    }, 4500);
    return () => window.clearInterval(id);
  }, []);

  // Smooth auto-rotating center stat box (every 4.5s) matching the video
  useEffect(() => {
    const id = window.setInterval(() => {
      setStatIdx((prev) => (prev + 1) % 3);
    }, 4500);
    return () => window.clearInterval(id);
  }, []);

  const batTeamFullName = (batTeam?.name || batTeam?.shortName || 'BATTING XI').toUpperCase();
  const bowlTeamFullName = (bowlTeam?.name || bowlTeam?.shortName || 'BOWLING XI').toUpperCase();
  const cleanTournament = (tournamentName || 'TOURNAMENT LIVE').toUpperCase();

  const scoreText =
    typeof runs === 'number' && typeof wickets === 'number'
      ? `${runs}-${wickets}`
      : '0-0';

  const displayTarget = target !== null && target > 0 ? target : '—';
  const isWon = Boolean(isMatchCompleted || winnerHeadline?.trim());
  const winnerLines = splitIpl25WinnerLines(winnerTeamName, winnerHeadline);

  // Rotating subtitle slides in exact video order:
  // 1. TARGET : X  Required RR : Y  ->  2. Batting : TEAM  ->  3. Bowling : TEAM  ->  4. Tournament Name
  const subtitleSlides = [
    <span
      key="target-rrr"
      style={{ display: 'inline-flex', alignItems: 'center', gap: 26, whiteSpace: 'nowrap' }}
    >
      <span>{`TARGET : ${displayTarget}`}</span>
      <span>{isWon ? `Required RR :` : `Required RR : ${reqRr}`}</span>
    </span>,
    <span key="batting" style={{ whiteSpace: 'nowrap' }}>{`Batting : ${batTeamFullName}`}</span>,
    <span key="bowling" style={{ whiteSpace: 'nowrap' }}>{`Bowling : ${bowlTeamFullName}`}</span>,
    <span key="tourney" style={{ whiteSpace: 'nowrap' }}>
      {partnershipText && !cleanTournament ? partnershipText : cleanTournament}
    </span>,
  ];

  // Rotating center stat slides in exact video order:
  // 1. Required RR  ->  2. TARGET  ->  3. CRR
  const statSlides = [
    { label: 'Required RR', value: isWon ? '' : reqRr, labelSize: 22, valSize: 38 },
    { label: 'TARGET', value: String(displayTarget), labelSize: 22, valSize: 40 },
    { label: 'CRR', value: crr, labelSize: 22, valSize: 38 },
  ];
  const activeStat = statSlides[statIdx % statSlides.length];

  const needColors = useMemo(
    () => resolveIpl25NeedStripColors(leftColor, rightColor),
    [leftColor, rightColor]
  );

  const effectiveLogo =
    showTeamLogo && batTeam?.logoUrl && batTeam.logoUrl.trim() && !logoFailed
      ? batTeam.logoUrl
      : STAR_EVENT_LIVE_LOGO;

  const showBatterSection = Boolean(batter1Name || batter2Name);
  const rawB1 = {
    name: (batter1Name || 'NEXT BATTER').toUpperCase(),
    runs: batter1Runs ?? 0,
    balls: batter1Balls ?? 0,
    dimmed: batter1Dimmed,
    isStriker: strikerIndex === 1 && !batter1Dimmed,
  };
  const rawB2 = {
    name: (batter2Name || 'NEXT BATTER').toUpperCase(),
    runs: batter2Runs ?? 0,
    balls: batter2Balls ?? 0,
    dimmed: batter2Dimmed,
    isStriker: strikerIndex === 2 && !batter2Dimmed,
  };

  // Preserve visual slot ordering when the same two batters simply swap strike
  const [prevTop, prevBot] = batterOrderRef.current;
  let topBatter = rawB1;
  let botBatter = rawB2;
  if (prevTop && prevBot && prevTop === rawB2.name && prevBot === rawB1.name) {
    topBatter = rawB2;
    botBatter = rawB1;
  } else {
    batterOrderRef.current = [rawB1.name, rawB2.name];
  }

  const textResetStyle = {
    fontSynthesis: 'none' as const,
    WebkitFontSmoothing: 'antialiased' as const,
    WebkitTextStroke: '0px transparent',
  };

  return (
    <SpStripStage height={114} animClass="ipl25-anim-sweep-in">
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          overflow: 'hidden',
          background: isWon ? needColors.winnerBarGradient : needColors.barGradient,
          boxShadow: '0 -8px 26px rgba(0,0,0,0.52)',
          ...textResetStyle,
        }}
      >
        {/* Glossy Top & Bottom Bevel Edges matching scoreboard */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 2,
            background: needColors.topBevelGradient,
            zIndex: 6,
            pointerEvents: 'none',
          }}
        />
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 2,
            left: 0,
            right: 0,
            height: 2,
            background: needColors.topInnerHighlight,
            opacity: 0.45,
            zIndex: 6,
            pointerEvents: 'none',
          }}
        />
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            height: 3,
            background: needColors.botBevelGradient,
            zIndex: 6,
            pointerEvents: 'none',
          }}
        />
        {/* Subtle bottom edge vignette */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(0,0,0,0) 24%, rgba(0,0,0,0.16) 100%)',
            pointerEvents: 'none',
          }}
        />

        {/* ===== 1. FAR-LEFT CIRCULAR LOGO + DOTTED GOLD HALO ===== */}
        <div
          style={{
            position: 'relative',
            width: 176,
            height: '100%',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
            zIndex: 2,
          }}
        >
          <Ipl25NeedDottedHalo isLightBg={needColors.isLeftLight} />
          <div
            style={{
              position: 'relative',
              width: 88,
              height: 88,
              borderRadius: 0,
              background: 'transparent',
              border: 'none',
              boxShadow: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'visible',
              zIndex: 2,
            }}
          >
            <img
              src={effectiveLogo}
              alt={batTeamFullName}
              referrerPolicy="no-referrer"
              onError={() => {
                if (!logoFailed) setLogoFailed(true);
              }}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                border: 'none',
                borderRadius: 0,
                background: 'transparent',
              }}
            />
          </div>
        </div>

        {/* ===== 2. TEAM NAME + BIG NAVY-BLUE SCORE + OVERS + ROTATING SUBTITLE ===== */}
        <div
          style={{
            position: 'relative',
            width: 472,
            height: '100%',
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            paddingLeft: 12,
            paddingRight: 20,
            gap: 4,
            zIndex: 2,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 14,
              height: 60,
            }}
          >
            <span
              style={{
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 700,
                fontSize: 33,
                lineHeight: 1,
                color: needColors.leftPrimaryText,
                letterSpacing: '0.015em',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                flex: 1,
                textAlign: 'right',
                paddingRight: 4,
              }}
            >
              {batTeamFullName}
            </span>

            <span
              key={`score-${scoreText}`}
              className="tabular-nums ipl25-anim-need-num-pop"
              style={{
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 700,
                fontSize: 58,
                lineHeight: 0.96,
                color: needColors.scoreColor,
                letterSpacing: '-0.01em',
                whiteSpace: 'nowrap',
                flexShrink: 0,
                display: 'inline-block',
              }}
            >
              {scoreText}
            </span>

            <div
              className="tabular-nums"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                lineHeight: 1.02,
                minWidth: 58,
                flexShrink: 0,
              }}
            >
              <span
                style={{
                  fontFamily: SP_FONT_DISPLAY,
                  fontWeight: 700,
                  fontSize: 30,
                  color: needColors.leftPrimaryText,
                }}
              >
                {oversText || '0.0'}
              </span>
              {maxOvers ? (
                <span
                  style={{
                    fontFamily: SP_FONT_DISPLAY,
                    fontWeight: 600,
                    fontSize: 19,
                    color: needColors.leftSecondaryText,
                  }}
                >
                  {`(${maxOvers})`}
                </span>
              ) : null}
            </div>
          </div>

          {/* Rotating Bottom-Left Subtitle */}
          <div
            style={{
              height: 30,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
            }}
          >
            <div
              key={subtitleIdx}
              className="ipl25-anim-need-text tabular-nums"
              style={{
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 700,
                fontSize: 21,
                lineHeight: 1.1,
                color: needColors.leftPrimaryText,
                letterSpacing: '0.015em',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {subtitleSlides[subtitleIdx]}
            </div>
          </div>
        </div>

        {/* Crisp Vertical Divider #1 */}
        <div
          style={{
            width: 2,
            height: 82,
            background: needColors.leftDivider,
            flexShrink: 0,
            zIndex: 2,
          }}
        />

        {/* ===== 3. TWO BATTERS WITH STRIKER CRICKET BAT ICON ===== */}
        <div
          style={{
            position: 'relative',
            width: 446,
            height: '100%',
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            paddingLeft: 18,
            paddingRight: 22,
            gap: 8,
            zIndex: 2,
          }}
        >
          {showBatterSection ? (
            <>
              {/* Batter 1 (stable row slot) */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  height: 38,
                  opacity: topBatter.dimmed ? 0.42 : 1,
                  transition: 'opacity 220ms ease',
                }}
              >
                <div style={{ width: 30, display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                  {topBatter.isStriker ? (
                    <div key={`bat-top-${topBatter.name}`} className="ipl25-anim-need-bat">
                      <Ipl25CricketBatIcon />
                    </div>
                  ) : null}
                </div>
                <span
                  style={{
                    flex: 1,
                    fontFamily: SP_FONT_DISPLAY,
                    fontWeight: 700,
                    fontSize: 30,
                    lineHeight: 1,
                    color: needColors.leftPrimaryText,
                    letterSpacing: '0.01em',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    paddingRight: 12,
                  }}
                >
                  {topBatter.name}
                </span>
                <div
                  className="tabular-nums"
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    justifyContent: 'flex-end',
                    gap: 10,
                    minWidth: 92,
                    flexShrink: 0,
                  }}
                >
                  <span
                    key={`b1r-${topBatter.name}-${topBatter.runs}`}
                    className="ipl25-anim-need-num-pop"
                    style={{
                      fontFamily: SP_FONT_DISPLAY,
                      fontWeight: 700,
                      fontSize: 38,
                      lineHeight: 1,
                      color: needColors.leftPrimaryText,
                      display: 'inline-block',
                    }}
                  >
                    {topBatter.runs}
                  </span>
                  <span
                    style={{
                      fontFamily: SP_FONT_DISPLAY,
                      fontWeight: 600,
                      fontSize: 25,
                      lineHeight: 1,
                      color: needColors.leftSecondaryText,
                      minWidth: 26,
                      textAlign: 'right',
                    }}
                  >
                    {topBatter.balls}
                  </span>
                </div>
              </div>

              {/* Batter 2 (stable row slot) */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  height: 38,
                  opacity: botBatter.dimmed ? 0.42 : 1,
                  transition: 'opacity 220ms ease',
                }}
              >
                <div style={{ width: 30, display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                  {botBatter.isStriker ? (
                    <div key={`bat-bot-${botBatter.name}`} className="ipl25-anim-need-bat">
                      <Ipl25CricketBatIcon />
                    </div>
                  ) : null}
                </div>
                <span
                  style={{
                    flex: 1,
                    fontFamily: SP_FONT_DISPLAY,
                    fontWeight: 700,
                    fontSize: 30,
                    lineHeight: 1,
                    color: needColors.leftPrimaryText,
                    letterSpacing: '0.01em',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    paddingRight: 12,
                  }}
                >
                  {botBatter.name}
                </span>
                <div
                  className="tabular-nums"
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    justifyContent: 'flex-end',
                    gap: 10,
                    minWidth: 92,
                    flexShrink: 0,
                  }}
                >
                  <span
                    key={`b2r-${botBatter.name}-${botBatter.runs}`}
                    className="ipl25-anim-need-num-pop"
                    style={{
                      fontFamily: SP_FONT_DISPLAY,
                      fontWeight: 700,
                      fontSize: 38,
                      lineHeight: 1,
                      color: needColors.leftPrimaryText,
                      display: 'inline-block',
                    }}
                  >
                    {botBatter.runs}
                  </span>
                  <span
                    style={{
                      fontFamily: SP_FONT_DISPLAY,
                      fontWeight: 600,
                      fontSize: 25,
                      lineHeight: 1,
                      color: needColors.leftSecondaryText,
                      minWidth: 26,
                      textAlign: 'right',
                    }}
                  >
                    {botBatter.balls}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 700,
                fontSize: 28,
                color: needColors.leftPrimaryText,
                letterSpacing: '0.03em',
              }}
            >
              {partnershipText || `TARGET : ${displayTarget}`}
            </div>
          )}
        </div>

        {/* Soft Vertical Divider #2 fading into black center */}
        <div
          style={{
            width: 2,
            height: 82,
            background: needColors.leftDivider,
            flexShrink: 0,
            zIndex: 2,
          }}
        />

        {/* ===== 4. CENTER PURE-BLACK ROTATING STAT BOX ===== */}
        <div
          style={{
            position: 'relative',
            width: 192,
            height: '100%',
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'transparent',
            overflow: 'hidden',
            zIndex: 2,
          }}
        >
          <div
            key={statIdx}
            className="ipl25-anim-need-stat tabular-nums"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              textAlign: 'center',
            }}
          >
            <span
              style={{
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 700,
                fontSize: activeStat.labelSize,
                lineHeight: 1.05,
                color: '#FFFFFF',
                letterSpacing: activeStat.label === 'TARGET' || activeStat.label === 'CRR' ? '0.03em' : '0.01em',
                whiteSpace: 'nowrap',
              }}
            >
              {activeStat.label}
            </span>
            <span
              style={{
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 700,
                fontSize: activeStat.valSize,
                lineHeight: 1.02,
                color: '#FFFFFF',
                minHeight: 39,
                whiteSpace: 'nowrap',
              }}
            >
              {activeStat.value}
            </span>
          </div>
        </div>

        {/* Crisp Glowing Pure White + Magenta Vertical Divider #3 */}
        <div
          className="ipl25-anim-need-magenta-pulse"
          style={{
            width: 3,
            height: 82,
            background: '#FFFFFF',
            boxShadow:
              '0 0 12px rgba(217, 70, 239, 0.95), 0 0 28px rgba(168, 0, 200, 0.72), 0 0 42px rgba(147, 51, 234, 0.45)',
            flexShrink: 0,
            zIndex: 4,
          }}
        />

        {/* ===== 5. RIGHT MAGENTA-EDGE DARK-PLUM PANEL: TO WIN NEED OR WINNER TAKEOVER ===== */}
        <div
          style={{
            position: 'relative',
            flex: 1,
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: isWon ? 'center' : 'space-between',
            paddingLeft: 30,
            paddingRight: 48,
            zIndex: 2,
            overflow: 'hidden',
          }}
        >
          {/* Ambient Magenta Glow Wash + Animated Diagonal Light Shimmer */}
          <div
            aria-hidden="true"
            className="ipl25-anim-need-magenta-pulse"
            style={{
              position: 'absolute',
              inset: 0,
              background:
                'linear-gradient(90deg, rgba(192, 38, 211, 0.58) 0%, rgba(134, 25, 143, 0.42) 18%, rgba(46, 16, 62, 0.24) 44%, rgba(6, 5, 8, 0) 76%)',
              pointerEvents: 'none',
              zIndex: 0,
            }}
          />
          <div
            aria-hidden="true"
            className="ipl25-anim-need-shimmer"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: 0,
              width: 190,
              background:
                'linear-gradient(90deg, rgba(232, 121, 249, 0) 0%, rgba(232, 121, 249, 0.28) 50%, rgba(232, 121, 249, 0) 100%)',
              pointerEvents: 'none',
              zIndex: 1,
            }}
          />

          {isWon ? (
            <div
              key={`${winnerLines.top}-${winnerLines.bottom}`}
              className="ipl25-anim-result-in"
              style={{
                position: 'relative',
                zIndex: 2,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                gap: 6,
                width: '100%',
              }}
            >
              <span
                style={{
                  fontFamily: SP_FONT_DISPLAY,
                  fontWeight: 700,
                  fontSize: 31,
                  lineHeight: 1.05,
                  color: '#FFFFFF',
                  letterSpacing: '0.03em',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '100%',
                }}
              >
                {winnerLines.top}
              </span>
              <span
                style={{
                  fontFamily: SP_FONT_DISPLAY,
                  fontWeight: 700,
                  fontSize: 34,
                  lineHeight: 1.05,
                  color: '#FFFFFF',
                  letterSpacing: '0.04em',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '100%',
                }}
              >
                {winnerLines.bottom}
              </span>
            </div>
          ) : (
            <div
              style={{
                position: 'relative',
                zIndex: 2,
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 24,
              }}
            >
              <span
                style={{
                  fontFamily: SP_FONT_DISPLAY,
                  fontWeight: 700,
                  fontSize: 31,
                  lineHeight: 1,
                  color: needColors.rightPrimaryText,
                  letterSpacing: '0.025em',
                  whiteSpace: 'nowrap',
                }}
              >
                TO WIN NEED
              </span>

              <div
                className="tabular-nums"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 64,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minWidth: 92,
                    gap: 4,
                  }}
                >
                  <span
                    style={{
                      fontFamily: SP_FONT_DISPLAY,
                      fontWeight: 600,
                      fontSize: 25,
                      lineHeight: 1,
                      color: needColors.rightPrimaryText,
                      letterSpacing: '0.03em',
                    }}
                  >
                    RUNS
                  </span>
                  <span
                    key={`runs-${needRuns ?? 0}`}
                    className="ipl25-anim-need-num-pop"
                    style={{
                      fontFamily: SP_FONT_DISPLAY,
                      fontWeight: 700,
                      fontSize: 48,
                      lineHeight: 0.96,
                      color: needColors.rightPrimaryText,
                      display: 'inline-block',
                    }}
                  >
                    {needRuns !== null ? needRuns : 0}
                  </span>
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minWidth: 92,
                    gap: 4,
                  }}
                >
                  <span
                    style={{
                      fontFamily: SP_FONT_DISPLAY,
                      fontWeight: 600,
                      fontSize: 25,
                      lineHeight: 1,
                      color: needColors.rightPrimaryText,
                      letterSpacing: '0.03em',
                    }}
                  >
                    BALLS
                  </span>
                  <span
                    key={`balls-${needBalls}`}
                    className="ipl25-anim-need-num-pop"
                    style={{
                      fontFamily: SP_FONT_DISPLAY,
                      fontWeight: 700,
                      fontSize: 48,
                      lineHeight: 0.96,
                      color: needColors.rightPrimaryText,
                      display: 'inline-block',
                    }}
                  >
                    {needBalls}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </SpStripStage>
  );
});

/* ============================================================================
 * #7 TOSS UPDATE STRIP (Docked bottom: 0, full width, left-to-right wipe)
 * ============================================================================ */
export const StarPulseTossUpdateStrip = memo(function StarPulseTossUpdateStrip({
  team1,
  team2,
  tossWinnerName,
  decision,
  matchLabel,
  noteText,
  showTeamLogo = true,
  leftColor,
  rightColor,
  colorVariant = 'blue-pink',
}: {
  team1?: Team;
  team2?: Team;
  tossWinnerName: string;
  decision: string;
  matchLabel?: string;
  noteText?: string;
  showTeamLogo?: boolean;
  leftColor?: string;
  rightColor?: string;
  colorVariant?: StarPulseColorVariant;
}) {
  const palette = resolvePaletteFromTeams(team1, team2, leftColor, rightColor, colorVariant);

  return (
    <SpStripStage height={96} animClass="sep-anim-wipe-ltr">
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          background: palette.stripBg,
          borderTop: `3px solid ${GOLD_BORDER_COLOR}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 44px',
          gap: 26,
          overflow: 'hidden',
        }}
      >
        <SpSheenSweepOverlay every7s />

        <SpTeamLogoBadge
          logoUrl={team1?.logoUrl}
          code={team1?.shortName || 'T1'}
          bg={palette.leftBg}
          size={68}
          showTeamLogo={showTeamLogo}
        />

        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: 0,
          }}
        >
          <span
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontWeight: 600,
              fontSize: 38,
              color: SP_CONSTANTS.goldLight,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {tossWinnerName.toUpperCase()} WON THE TOSS &amp; ELECTED TO {decision.toUpperCase()}
          </span>
        </div>

        <SpTeamLogoBadge
          logoUrl={team2?.logoUrl}
          code={team2?.shortName || 'T2'}
          bg={palette.rightBg}
          size={68}
          showTeamLogo={showTeamLogo}
          fallbackLogo={STAR_EVENT_LIVE_LOGO}
        />
      </div>
    </SpStripStage>
  );
});

/* ============================================================================
 * #8 VERSUS STRIP (Docked bottom: 0, top match hood + gold VS trapezoid)
 * ============================================================================ */
export const StarPulseVersusStrip = memo(function StarPulseVersusStrip({
  team1,
  team2,
  matchLabel,
  tournamentName,
  venueText,
  showTeamLogo = true,
  leftColor,
  rightColor,
  colorVariant = 'blue-pink',
}: {
  team1?: Team;
  team2?: Team;
  matchLabel?: string;
  tournamentName?: string;
  venueText?: string;
  showTeamLogo?: boolean;
  leftColor?: string;
  rightColor?: string;
  colorVariant?: StarPulseColorVariant;
}) {
  const palette = resolvePaletteFromTeams(team1, team2, leftColor, rightColor, colorVariant);

  return (
    <SpStripStage height={140}>
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'flex-end',
        }}
      >
        {/* Top Angled Match Hood */}
        <div
          style={{
            padding: '4px 44px',
            background: 'linear-gradient(180deg, #0F172A 0%, #050A14 100%)',
            border: `2px solid ${GOLD_BORDER_COLOR}`,
            borderBottom: 'none',
            clipPath: 'polygon(18px 0, calc(100% - 18px) 0, 100% 100%, 0 100%)',
            marginBottom: -2,
            zIndex: 5,
          }}
        >
          <span
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontWeight: 500,
              fontSize: 22,
              letterSpacing: '0.1em',
              color: SP_CONSTANTS.goldLight,
              whiteSpace: 'nowrap',
            }}
          >
            {`${matchLabel ? `${matchLabel} • ` : ''}${tournamentName || 'STAR EVENT LIVE'}`.toUpperCase()}
          </span>
        </div>

        {/* Main Split Versus Bar */}
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: 92,
            background: palette.stripBg,
            borderTop: `3px solid ${GOLD_BORDER_COLOR}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 64px',
            overflow: 'hidden',
          }}
        >
          <SpSheenSweepOverlay every7s />

          {/* Left Team */}
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 22, minWidth: 0 }}>
            <SpTeamLogoBadge
              logoUrl={team1?.logoUrl}
              code={team1?.shortName || 'T1'}
              bg={palette.leftBg}
              size={72}
              showTeamLogo={showTeamLogo}
            />
            <span
              style={{
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 600,
                fontSize: 46,
                color: palette.leftText,
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {team1?.name || 'TEAM A'}
            </span>
          </div>

          {/* Center Pulsing Metallic Gold VS Trapezoid */}
          <div
            className="sep-anim-vs-zoom"
            style={{
              width: 148,
              height: 82,
              background: GOLD_GRADIENT,
              clipPath: 'polygon(14% 0%, 86% 0%, 100% 100%, 0% 100%)',
              border: '2px solid #FFF3B0',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              boxShadow: '0 0 28px rgba(245,197,66,0.55)',
            }}
          >
            <span
              className="sep-anim-gold-pulse"
              style={{
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 600,
                fontSize: 48,
                lineHeight: 0.9,
                color: '#050A14',
              }}
            >
              VS
            </span>
            {venueText && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 500,
                  color: '#050A14',
                  letterSpacing: '0.06em',
                  whiteSpace: 'nowrap',
                }}
              >
                {venueText.toUpperCase().slice(0, 18)}
              </span>
            )}
          </div>

          {/* Right Team */}
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 22,
              minWidth: 0,
            }}
          >
            <span
              style={{
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 600,
                fontSize: 46,
                color: palette.rightText,
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {team2?.name || 'TEAM B'}
            </span>
            <SpTeamLogoBadge
              logoUrl={team2?.logoUrl}
              code={team2?.shortName || 'T2'}
              bg={palette.rightBg}
              size={72}
              showTeamLogo={showTeamLogo}
              fallbackLogo={STAR_EVENT_LIVE_LOGO}
            />
          </div>
        </div>
      </div>
    </SpStripStage>
  );
});

/* ============================================================================
 * #9 VERSUS WITH LOGO (Full-screen 1920x1080 diagonal split + giant 3D gold VS)
 * ============================================================================ */
export const StarPulseVersusWithLogoOverlay = memo(function StarPulseVersusWithLogoOverlay({
  team1,
  team2,
  tournament,
  match,
  channelTitle = 'STAR EVENT LIVE',
  showTeamLogo = true,
  leftColor,
  rightColor,
  colorVariant = 'blue-pink',
}: {
  team1?: Team;
  team2?: Team;
  tournament?: Tournament;
  match?: CricketMatch | null;
  channelTitle?: string;
  showTeamLogo?: boolean;
  leftColor?: string;
  rightColor?: string;
  colorVariant?: StarPulseColorVariant;
}) {
  const palette = resolvePaletteFromTeams(team1, team2, leftColor, rightColor, colorVariant);

  return (
    <SpFullScreenStage>
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          overflow: 'hidden',
          background: '#050A14',
        }}
      >
        {/* Left Diagonal Wing (Team A) */}
        <div
          className="sep-anim-slide-left"
          style={{
            position: 'absolute',
            inset: 0,
            clipPath: 'polygon(0 0, 56% 0, 44% 100%, 0 100%)',
            background: `linear-gradient(135deg, ${palette.leftBase} 0%, ${palette.leftDark} 65%, #050A14 100%)`,
          }}
        />
        {/* Right Diagonal Wing (Team B) */}
        <div
          className="sep-anim-slide-right"
          style={{
            position: 'absolute',
            inset: 0,
            clipPath: 'polygon(56% 0, 100% 0, 100% 100%, 44% 100%)',
            background: `linear-gradient(225deg, ${palette.rightBase} 0%, ${palette.rightDark} 65%, #050A14 100%)`,
          }}
        />
        {/* Diagonal Gold Slash Divider */}
        <svg
          viewBox="0 0 1920 1080"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
        >
          <line x1="1075" y1="0" x2="845" y2="1080" stroke={GOLD_BORDER_COLOR} strokeWidth="10" />
          <line x1="1085" y1="0" x2="855" y2="1080" stroke="#FFF3B0" strokeWidth="3" opacity="0.85" />
        </svg>

        {/* Top Tournament Bar */}
        <div
          style={{
            position: 'absolute',
            top: 48,
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '12px 54px',
            borderRadius: 999,
            background: 'rgba(5,10,20,0.86)',
            border: `2.5px solid ${GOLD_BORDER_COLOR}`,
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            boxShadow: '0 10px 30px rgba(0,0,0,0.65)',
          }}
        >
          <img
            src={STAR_EVENT_LIVE_LOGO}
            alt="Star Event Live"
            referrerPolicy="no-referrer"
            style={{ width: 38, height: 38, objectFit: 'contain' }}
          />
          <span
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontWeight: 600,
              fontSize: 32,
              letterSpacing: '0.1em',
              color: SP_CONSTANTS.goldLight,
            }}
          >
            {(tournament?.name || channelTitle).toUpperCase()}
            {match?.matchLabel ? ` • ${match.matchLabel.toUpperCase()}` : ''}
          </span>
        </div>

        {/* Team A Left Hero Block */}
        <div
          className="sep-anim-slide-left"
          style={{
            position: 'absolute',
            left: 110,
            top: '50%',
            transform: 'translateY(-50%)',
            width: 680,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 28,
          }}
        >
          <SpTeamLogoBadge
            logoUrl={team1?.logoUrl}
            code={team1?.shortName || 'T1'}
            bg={palette.leftBg}
            size={280}
            showTeamLogo={showTeamLogo}
          />
          <div>
            <div
              style={{
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 600,
                fontSize: 78,
                lineHeight: 0.94,
                color: palette.leftText,
                textTransform: 'uppercase',
                textShadow: palette.isLightLeft ? 'none' : '0 8px 24px rgba(0,0,0,0.65)',
              }}
            >
              {team1?.name || 'TEAM A'}
            </div>
            <div
              style={{
                fontSize: 28,
                fontWeight: 500,
                letterSpacing: '0.16em',
                color: SP_CONSTANTS.goldLight,
                marginTop: 10,
              }}
            >
              {team1?.shortName || 'TMA'}
            </div>
          </div>
        </div>

        {/* Center 3D Metallic Gold VS Emblem */}
        <div
          className="sep-anim-vs-zoom"
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            width: 240,
            height: 240,
            borderRadius: '9999px',
            background: GOLD_GRADIENT,
            border: '6px solid #FFF3B0',
            boxShadow: '0 0 65px rgba(245,197,66,0.72), 0 18px 46px rgba(0,0,0,0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10,
          }}
        >
          <span
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontWeight: 600,
              fontSize: 122,
              lineHeight: 1,
              color: '#050A14',
              textShadow: 'none',
            }}
          >
            VS
          </span>
        </div>

        {/* Team B Right Hero Block */}
        <div
          className="sep-anim-slide-right"
          style={{
            position: 'absolute',
            right: 110,
            top: '50%',
            transform: 'translateY(-50%)',
            width: 680,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 28,
          }}
        >
          <SpTeamLogoBadge
            logoUrl={team2?.logoUrl}
            code={team2?.shortName || 'T2'}
            bg={palette.rightBg}
            size={280}
            showTeamLogo={showTeamLogo}
            fallbackLogo={STAR_EVENT_LIVE_LOGO}
          />
          <div>
            <div
              style={{
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 600,
                fontSize: 78,
                lineHeight: 0.94,
                color: palette.rightText,
                textTransform: 'uppercase',
                textShadow: palette.isLightRight ? 'none' : '0 8px 24px rgba(0,0,0,0.65)',
              }}
            >
              {team2?.name || 'TEAM B'}
            </div>
            <div
              style={{
                fontSize: 28,
                fontWeight: 500,
                letterSpacing: '0.16em',
                color: SP_CONSTANTS.goldLight,
                marginTop: 10,
              }}
            >
              {team2?.shortName || 'TMB'}
            </div>
          </div>
        </div>

        {/* Venue Footer */}
        <div
          style={{
            position: 'absolute',
            bottom: 46,
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '10px 56px',
            borderRadius: 10,
            background: GOLD_HORIZONTAL_GRADIENT,
            border: '2px solid #FFF3B0',
            boxShadow: '0 8px 28px rgba(0,0,0,0.6)',
          }}
        >
          <span
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontWeight: 600,
              fontSize: 28,
              letterSpacing: '0.1em',
              color: '#050A14',
            }}
          >
            {`LIVE FROM ${(match?.venue || tournament?.location || channelTitle).toUpperCase()}`}
          </span>
        </div>
      </div>
    </SpFullScreenStage>
  );
});

/* ============================================================================
 * #10 TOURNAMENT NAME BANNER (Docked bottom: 0, full width)
 * ============================================================================ */
export const StarPulseTournamentBanner = memo(function StarPulseTournamentBanner({
  tournamentName,
  seasonText,
  matchLabel,
  teamsText,
  venueText,
  team1,
  team2,
  leftColor,
  rightColor,
  colorVariant = 'blue-pink',
}: {
  tournamentName: string;
  seasonText?: string;
  matchLabel?: string;
  teamsText?: string;
  venueText?: string;
  team1?: Team;
  team2?: Team;
  leftColor?: string;
  rightColor?: string;
  colorVariant?: StarPulseColorVariant;
}) {
  const palette = resolvePaletteFromTeams(team1, team2, leftColor, rightColor, colorVariant);

  return (
    <SpStripStage height={96}>
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          background: palette.stripBg,
          borderTop: `3px solid ${GOLD_BORDER_COLOR}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 44px',
          gap: 28,
          overflow: 'hidden',
        }}
      >
        <SpSheenSweepOverlay every7s />

        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <img
            src={STAR_EVENT_LIVE_LOGO}
            alt="Star Event Live"
            referrerPolicy="no-referrer"
            style={{ width: 64, height: 64, objectFit: 'contain' }}
          />
          <GoldSlantedTag label="TOURNAMENT" minWidth={210} fontSize={28} />
        </div>

        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 22,
            minWidth: 0,
          }}
        >
          <span
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontWeight: 600,
              fontSize: 44,
              color: '#FFFFFF',
              textTransform: 'uppercase',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {tournamentName}
          </span>
          {(seasonText || matchLabel || teamsText || venueText) && (
            <span
              style={{
                fontSize: 25,
                fontWeight: 600,
                color: SP_CONSTANTS.goldLight,
                whiteSpace: 'nowrap',
              }}
            >
              {[seasonText, matchLabel, teamsText, venueText]
                .filter(Boolean)
                .map((s) => String(s).toUpperCase())
                .join('  •  ')}
            </span>
          )}
        </div>

        <div
          style={{
            background: GOLD_GRADIENT,
            color: '#050A14',
            padding: '8px 26px',
            clipPath: 'polygon(12px 0%, 100% 0%, 100% 100%, 0% 100%)',
            fontFamily: SP_FONT_DISPLAY,
            fontWeight: 600,
            fontSize: 24,
            letterSpacing: '0.08em',
            whiteSpace: 'nowrap',
          }}
        >
          LIVE
        </div>
      </div>
    </SpStripStage>
  );
});

/* ============================================================================
 * #11 RESULT STRIP (Docked bottom: 0, full width)
 * ============================================================================ */
export const StarPulseResultStrip = memo(function StarPulseResultStrip({
  team1,
  team2,
  team1Score,
  team2Score,
  headline,
  potmShort,
  showTeamLogo = true,
  leftColor,
  rightColor,
  colorVariant = 'blue-pink',
}: {
  team1?: Team;
  team2?: Team;
  team1Score: string;
  team2Score: string;
  headline: string;
  potmShort?: string;
  showTeamLogo?: boolean;
  leftColor?: string;
  rightColor?: string;
  colorVariant?: StarPulseColorVariant;
}) {
  const palette = resolvePaletteFromTeams(team1, team2, leftColor, rightColor, colorVariant);

  return (
    <SpStripStage height={98}>
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          background: palette.stripBg,
          borderTop: `3px solid ${GOLD_BORDER_COLOR}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 40px',
          gap: 22,
          overflow: 'hidden',
        }}
      >
        <SpSheenSweepOverlay every7s />

        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <SpTeamLogoBadge
            logoUrl={team1?.logoUrl}
            code={team1?.shortName || 'T1'}
            bg={palette.leftBg}
            size={68}
            showTeamLogo={showTeamLogo}
          />
          <div className="tabular-nums">
            <div style={{ fontSize: 18, fontWeight: 500, color: palette.leftText }}>
              {team1?.shortName || 'T1'}
            </div>
            <div style={{ fontSize: 30, fontWeight: 600, color: SP_CONSTANTS.goldLight, lineHeight: 0.95 }}>
              {team1Score}
            </div>
          </div>
          <GoldSlantedTag label="RESULT" minWidth={145} fontSize={27} />
        </div>

        <div style={{ flex: 1, textAlign: 'center', minWidth: 0 }}>
          <div
            className="sep-anim-gold-pulse"
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontWeight: 600,
              fontSize: 40,
              color: SP_CONSTANTS.goldLight,
              lineHeight: 0.96,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {headline.toUpperCase()}
          </div>
          {potmShort && (
            <div
              style={{
                fontSize: 20,
                fontWeight: 600,
                color: '#FFFFFF',
                marginTop: 2,
                whiteSpace: 'nowrap',
              }}
            >
              {potmShort.toUpperCase()}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div className="tabular-nums" style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 18, fontWeight: 500, color: palette.rightText }}>
              {team2?.shortName || 'T2'}
            </div>
            <div style={{ fontSize: 30, fontWeight: 600, color: SP_CONSTANTS.goldLight, lineHeight: 0.95 }}>
              {team2Score}
            </div>
          </div>
          <SpTeamLogoBadge
            logoUrl={team2?.logoUrl}
            code={team2?.shortName || 'T2'}
            bg={palette.rightBg}
            size={68}
            showTeamLogo={showTeamLogo}
            fallbackLogo={STAR_EVENT_LIVE_LOGO}
          />
        </div>
      </div>
    </SpStripStage>
  );
});

/* ============================================================================
 * #12 LAST 15 BALLS STRIP (Docked bottom: 0, 15 rounded boxes + stagger pop)
 * ============================================================================ */
export const StarPulseLast15BallsStrip = memo(function StarPulseLast15BallsStrip({
  balls,
  batTeam,
  bowlTeam,
  scoreText,
  oversText,
  summaryText,
  showTeamLogo = true,
  leftColor,
  rightColor,
  colorVariant = 'blue-pink',
}: {
  balls: { id: string; label: string; isWicket?: boolean; isBoundary4?: boolean; isBoundary6?: boolean; isExtra?: boolean }[];
  batTeam?: Team;
  bowlTeam?: Team;
  scoreText: string;
  oversText: string;
  summaryText: string;
  showTeamLogo?: boolean;
  leftColor?: string;
  rightColor?: string;
  colorVariant?: StarPulseColorVariant;
}) {
  const palette = resolvePaletteFromTeams(batTeam, bowlTeam, leftColor, rightColor, colorVariant);
  const display = balls.slice(-15);

  return (
    <SpStripStage height={116}>
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          background: palette.stripBg,
          borderTop: `3px solid ${GOLD_BORDER_COLOR}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 38px',
          gap: 24,
          overflow: 'hidden',
        }}
      >
        <SpSheenSweepOverlay every7s />

        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <SpTeamLogoBadge
            logoUrl={batTeam?.logoUrl}
            code={batTeam?.shortName || 'BAT'}
            bg={palette.leftBg}
            size={80}
            showTeamLogo={showTeamLogo}
          />
          <GoldSlantedTag label="LAST 15 BALLS" minWidth={230} fontSize={28} />
        </div>

        {/* Summary Line + 15 Evenly Spaced Boxes */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          <div
            className="tabular-nums"
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontWeight: 600,
              fontSize: 25,
              letterSpacing: '0.07em',
              color: '#FFFFFF',
              whiteSpace: 'nowrap',
            }}
          >
            <span>{summaryText}</span>
            <span style={{ margin: '0 14px', color: 'rgba(255,255,255,0.45)' }}>|</span>
            <span>{batTeam?.shortName || 'TEAM'}</span>{' '}
            <span style={{ color: SP_CONSTANTS.goldLight }}>{scoreText}</span>{' '}
            <span>({oversText})</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {Array.from({ length: 15 }).map((_, idx) => {
              const ball = display[idx];
              if (!ball) {
                return (
                  <div
                    key={`empty-15-${idx}`}
                    style={{
                      width: 50,
                      height: 50,
                      borderRadius: 9,
                      background: 'rgba(255,255,255,0.12)',
                      border: '1.5px dashed rgba(255,255,255,0.38)',
                    }}
                  />
                );
              }
              const box = getBroadcastBallVisual(ball, palette.leftBase);
              return (
                <div
                  key={ball.id || `b15-${idx}`}
                  className={`sep-anim-ball-pop tabular-nums ${box.isWicket ? 'sep-anim-wicket-pulse' : ''}`}
                  style={{
                    animationDelay: `${idx * 40}ms`,
                    width: 50,
                    height: 50,
                    borderRadius: 9,
                    background: box.bg,
                    border: `2px solid ${box.border}`,
                    color: box.color,
                    fontFamily: SP_FONT_CONDENSED,
                    fontWeight: 600,
                    fontSize: ball.label.length > 2 ? 15 : ball.label.length > 1 ? 18 : 28,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: box.glow || '0 4px 10px rgba(0,0,0,0.42)',
                  }}
                >
                  {box.isDot ? (
                    <span
                      style={{
                        width: 16,
                        height: 16,
                        borderRadius: '9999px',
                        background: SP_CONSTANTS.dotGreen,
                        display: 'block',
                      }}
                    />
                  ) : (
                    ball.label
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <SpTeamLogoBadge
          logoUrl={bowlTeam?.logoUrl}
          code={bowlTeam?.shortName || 'BWL'}
          bg={palette.rightBg}
          size={80}
          showTeamLogo={showTeamLogo}
          fallbackLogo={STAR_EVENT_LIVE_LOGO}
        />
      </div>
    </SpStripStage>
  );
});

/* ============================================================================
 * #13 MATCH SIXES (6s) / FOURS (4s) STRIP (Docked bottom: 0)
 * ============================================================================ */
export const StarPulseMatchSixesStrip = memo(function StarPulseMatchSixesStrip({
  kind = 'SIXES',
  team1,
  team2,
  team1Count,
  team2Count,
  topHitters,
  showTeamLogo = true,
  leftColor,
  rightColor,
  colorVariant = 'blue-pink',
}: {
  kind?: 'SIXES' | 'FOURS';
  team1?: Team;
  team2?: Team;
  team1Count: number;
  team2Count: number;
  topHitters: { name: string; count: number }[];
  showTeamLogo?: boolean;
  leftColor?: string;
  rightColor?: string;
  colorVariant?: StarPulseColorVariant;
}) {
  const palette = resolvePaletteFromTeams(team1, team2, leftColor, rightColor, colorVariant);
  const total = team1Count + team2Count;

  return (
    <SpStripStage height={102}>
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          background: palette.stripBg,
          borderTop: `3px solid ${GOLD_BORDER_COLOR}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 44px',
          gap: 28,
          overflow: 'hidden',
        }}
      >
        <SpSheenSweepOverlay every7s />

        {/* Team A Count */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <SpTeamLogoBadge
            logoUrl={team1?.logoUrl}
            code={team1?.shortName || 'T1'}
            bg={palette.leftBg}
            size={70}
            showTeamLogo={showTeamLogo}
          />
          <div className="tabular-nums">
            <div style={{ fontSize: 18, fontWeight: 500, color: palette.leftText }}>
              {team1?.shortName || 'TEAM A'} {kind}
            </div>
            <div style={{ fontSize: 44, fontWeight: 600, color: SP_CONSTANTS.goldLight, lineHeight: 0.9 }}>
              {team1Count}
            </div>
          </div>
        </div>

        {/* Center Gold Total Badge */}
        <div
          className="sep-anim-gold-pulse"
          style={{
            background: GOLD_GRADIENT,
            border: '2px solid #FFF3B0',
            borderRadius: 12,
            padding: '6px 34px',
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            boxShadow: '0 8px 26px rgba(245,197,66,0.45)',
          }}
        >
          <span
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontWeight: 600,
              fontSize: 28,
              color: '#050A14',
              letterSpacing: '0.08em',
            }}
          >
            TOTAL MATCH {kind}
          </span>
          <span
            className="tabular-nums"
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontWeight: 600,
              fontSize: 54,
              lineHeight: 0.9,
              color: '#050A14',
            }}
          >
            {total}
          </span>
        </div>

        {/* Top Hitters */}
        <div
          className="tabular-nums"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 20,
            color: '#FFFFFF',
            fontSize: 23,
            fontWeight: 500,
          }}
        >
          {topHitters.slice(0, 3).map((h, i) => (
            <span key={i} style={{ whiteSpace: 'nowrap' }}>
              {h.name.toUpperCase()}{' '}
              <strong style={{ color: SP_CONSTANTS.goldLight }}>({h.count})</strong>
            </span>
          ))}
        </div>

        {/* Team B Count */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div className="tabular-nums" style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 18, fontWeight: 500, color: palette.rightText }}>
              {team2?.shortName || 'TEAM B'} {kind}
            </div>
            <div style={{ fontSize: 44, fontWeight: 600, color: SP_CONSTANTS.goldLight, lineHeight: 0.9 }}>
              {team2Count}
            </div>
          </div>
          <SpTeamLogoBadge
            logoUrl={team2?.logoUrl}
            code={team2?.shortName || 'T2'}
            bg={palette.rightBg}
            size={70}
            showTeamLogo={showTeamLogo}
            fallbackLogo={STAR_EVENT_LIVE_LOGO}
          />
        </div>
      </div>
    </SpStripStage>
  );
});

/* ============================================================================
 * #14 BOTH PLAYING XI (Full-screen 1920x1080, 11 rows + (c)/(wk) + Impact Sub)
 * ============================================================================ */
export const StarPulseBothPlayingXIOverlay = memo(function StarPulseBothPlayingXIOverlay({
  mode = 'Both Playing XI',
  match,
  leftTeam,
  rightTeam,
  tournament,
  channelTitle = 'STAR EVENT LIVE',
  showTeamLogo = true,
  leftColor,
  rightColor,
  colorVariant = 'blue-pink',
}: {
  mode?: 'Both Playing XI' | 'Batting Playing XI' | 'Bowling Playing XI';
  match: CricketMatch;
  leftTeam?: Team;
  rightTeam?: Team;
  tournament?: Tournament;
  channelTitle?: string;
  showTeamLogo?: boolean;
  leftColor?: string;
  rightColor?: string;
  colorVariant?: StarPulseColorVariant;
}) {
  const palette = resolvePaletteFromTeams(leftTeam, rightTeam, leftColor, rightColor, colorVariant);
  const showLeft = mode === 'Both Playing XI' || mode === 'Batting Playing XI';
  const showRight = mode === 'Both Playing XI' || mode === 'Bowling Playing XI';

  const renderSquadCard = (team: Team | undefined, side: 'left' | 'right') => {
    const isLeft = side === 'left';
    const base = isLeft ? palette.leftBase : palette.rightBase;
    const dark = isLeft ? palette.leftDark : palette.rightDark;
    const textCol = isLeft ? palette.leftText : palette.rightText;
    const players = Array.isArray(team?.players) ? team!.players : [];
    const xi = players.slice(0, 11);
    const impactSub = players[11]?.name;
    const captain = players.find((p) => p.isCaptain)?.name;

    return (
      <div
        className={isLeft ? 'sep-anim-slide-left' : 'sep-anim-slide-right'}
        style={{
          flex: 1,
          borderRadius: 18,
          overflow: 'hidden',
          border: `3px solid ${GOLD_BORDER_COLOR}`,
          background: `linear-gradient(180deg, ${base} 0%, ${dark} 46%, #050A14 100%)`,
          boxShadow: `0 22px 54px rgba(0,0,0,0.78), 0 0 32px ${hexWithAlpha(base, 0.34)}`,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div
          style={{
            padding: '18px 28px',
            display: 'flex',
            alignItems: 'center',
            gap: 18,
            borderBottom: `2.5px solid ${GOLD_BORDER_COLOR}`,
            background: `linear-gradient(90deg, ${dark} 0%, ${base} 100%)`,
          }}
        >
          <SpTeamLogoBadge
            logoUrl={team?.logoUrl}
            code={team?.shortName || (isLeft ? 'T1' : 'T2')}
            bg={isLeft ? palette.leftBg : palette.rightBg}
            size={76}
            showTeamLogo={showTeamLogo}
          />
          <div>
            <div
              style={{
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 600,
                fontSize: 40,
                lineHeight: 0.95,
                color: textCol,
                textTransform: 'uppercase',
              }}
            >
              {team?.name || (isLeft ? 'TEAM A' : 'TEAM B')}
            </div>
            <div
              style={{
                fontSize: 19,
                fontWeight: 500,
                color: SP_CONSTANTS.goldLight,
                letterSpacing: '0.08em',
                marginTop: 3,
              }}
            >
              {captain ? `CAPTAIN: ${captain.toUpperCase()}` : 'PLAYING XI SQUAD'}
            </div>
          </div>
        </div>

        <div style={{ padding: '14px 24px', display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
          {Array.from({ length: 11 }).map((_, idx) => {
            const p = xi[idx];
            return (
              <div
                key={p?.id || `xi-${side}-${idx}`}
                className="sep-anim-row-in"
                style={{
                  animationDelay: `${idx * 50}ms`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 16,
                  padding: '8px 16px',
                  borderRadius: 8,
                  background: idx % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(5,10,20,0.48)',
                  borderLeft: `4px solid ${GOLD_BORDER_COLOR}`,
                }}
              >
                <span
                  className="tabular-nums"
                  style={{
                    width: 32,
                    fontSize: 22,
                    fontWeight: 600,
                    color: SP_CONSTANTS.goldLight,
                  }}
                >
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <span
                  style={{
                    fontSize: 26,
                    fontWeight: 500,
                    color: p ? '#FFFFFF' : 'rgba(255,255,255,0.35)',
                    textTransform: 'uppercase',
                    flex: 1,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {p ? p.name : '—'}
                </span>
                {p && (p.isCaptain || p.isWicketKeeper) && (
                  <span
                    style={{
                      fontSize: 20,
                      fontWeight: 600,
                      color: SP_CONSTANTS.goldLight,
                    }}
                  >
                    {p.isCaptain ? '(c)' : ''}
                    {p.isWicketKeeper ? ' (wk)' : ''}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div
          style={{
            padding: '10px 26px',
            background: 'rgba(5,10,20,0.88)',
            borderTop: `1.5px solid ${hexWithAlpha(GOLD_BORDER_COLOR, 0.55)}`,
            fontSize: 20,
            fontWeight: 500,
            color: SP_CONSTANTS.goldLight,
            letterSpacing: '0.06em',
          }}
        >
          IMPACT SUB:{' '}
          <span style={{ color: '#FFFFFF' }}>
            {impactSub ? impactSub.toUpperCase() : 'TO BE ANNOUNCED'}
          </span>
        </div>
      </div>
    );
  };

  return (
    <SpFullScreenStage>
      <div
        style={{
          width: '100%',
          height: '100%',
          padding: '44px 86px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 20,
          background:
            'radial-gradient(circle at 50% 45%, rgba(5,10,20,0.94) 0%, rgba(5,10,20,0.82) 72%, rgba(5,10,20,0.7) 100%)',
        }}
      >
        {/* Top Title */}
        <div
          style={{
            width: '100%',
            padding: '12px 36px',
            borderRadius: 12,
            background: GOLD_HORIZONTAL_GRADIENT,
            border: '2px solid #FFF3B0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontWeight: 600,
              fontSize: 32,
              color: '#050A14',
              letterSpacing: '0.08em',
            }}
          >
            {(tournament?.name || channelTitle).toUpperCase()}
            {match.matchLabel ? ` • ${match.matchLabel.toUpperCase()}` : ''}
          </span>
          <span
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontWeight: 600,
              fontSize: 32,
              color: '#050A14',
              letterSpacing: '0.1em',
            }}
          >
            {mode.toUpperCase()}
          </span>
        </div>

        {/* Squad Cards */}
        <div
          style={{
            width: '100%',
            maxWidth: showLeft && showRight ? '100%' : 980,
            flex: 1,
            display: 'flex',
            gap: 32,
            minHeight: 0,
          }}
        >
          {showLeft && renderSquadCard(leftTeam, 'left')}
          {showRight && renderSquadCard(rightTeam, 'right')}
        </div>

        {/* Venue Footer */}
        <div
          style={{
            padding: '8px 46px',
            borderRadius: 10,
            background: GOLD_HORIZONTAL_GRADIENT,
            border: '2px solid #FFF3B0',
            fontFamily: SP_FONT_DISPLAY,
            fontWeight: 600,
            fontSize: 24,
            letterSpacing: '0.1em',
            color: '#050A14',
          }}
        >
          {(match.venue || tournament?.location || channelTitle).toUpperCase()}
        </div>
      </div>
    </SpFullScreenStage>
  );
});

/* ============================================================================
 * #15 CURRENT PARTNERSHIP STRIP (Docked bottom: 0, full width)
 * ============================================================================ */
export const StarPulsePartnershipStrip = memo(function StarPulsePartnershipStrip({
  batTeam,
  bowlTeam,
  batter1Name,
  batter1Runs,
  batter1Balls,
  batter2Name,
  batter2Runs,
  batter2Balls,
  partnershipRuns,
  partnershipBalls,
  subtitle,
  showTeamLogo = true,
  leftColor,
  rightColor,
  colorVariant = 'blue-pink',
}: {
  batTeam?: Team;
  bowlTeam?: Team;
  batter1Name: string;
  batter1Runs: number;
  batter1Balls: number;
  batter2Name: string;
  batter2Runs: number;
  batter2Balls: number;
  partnershipRuns: number;
  partnershipBalls: number;
  subtitle?: string;
  showTeamLogo?: boolean;
  leftColor?: string;
  rightColor?: string;
  colorVariant?: StarPulseColorVariant;
}) {
  const palette = resolvePaletteFromTeams(batTeam, bowlTeam, leftColor, rightColor, colorVariant);

  return (
    <SpStripStage height={102}>
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          background: palette.stripBg,
          borderTop: `3px solid ${GOLD_BORDER_COLOR}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 44px',
          gap: 24,
          overflow: 'hidden',
        }}
      >
        <SpSheenSweepOverlay every7s />

        <div style={{ display: 'flex', alignItems: 'center', gap: 18, minWidth: 0, flex: 1 }}>
          <SpTeamLogoBadge
            logoUrl={batTeam?.logoUrl}
            code={batTeam?.shortName || 'BAT'}
            bg={palette.leftBg}
            size={70}
            showTeamLogo={showTeamLogo}
          />
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 600,
                fontSize: 32,
                color: palette.leftText,
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {batter1Name}
            </div>
            <div
              className="tabular-nums"
              style={{ fontSize: 28, fontWeight: 600, color: SP_CONSTANTS.goldLight, lineHeight: 0.95 }}
            >
              {batter1Runs} <span style={{ fontSize: 20, color: '#FFFFFF' }}>({batter1Balls})</span>
            </div>
          </div>
        </div>

        {/* Center Partnership Badge */}
        <div
          style={{
            background: GOLD_GRADIENT,
            border: '2px solid #FFF3B0',
            borderRadius: 12,
            padding: '6px 40px',
            textAlign: 'center',
            flexShrink: 0,
            boxShadow: '0 8px 26px rgba(245,197,66,0.45)',
          }}
        >
          <div
            style={{
              fontSize: 15,
              fontWeight: 600,
              letterSpacing: '0.14em',
              color: '#050A14',
              lineHeight: 1,
            }}
          >
            CURRENT PARTNERSHIP
          </div>
          <div
            className="tabular-nums"
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontWeight: 600,
              fontSize: 44,
              lineHeight: 0.96,
              color: '#050A14',
            }}
          >
            {partnershipRuns}{' '}
            <span style={{ fontSize: 26, fontWeight: 500 }}>({partnershipBalls})</span>
          </div>
          {subtitle && (
            <div style={{ fontSize: 13, fontWeight: 500, color: '#1E293B', lineHeight: 1 }}>
              {subtitle.toUpperCase()}
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 18,
            minWidth: 0,
            flex: 1,
            textAlign: 'right',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 600,
                fontSize: 32,
                color: palette.rightText,
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {batter2Name}
            </div>
            <div
              className="tabular-nums"
              style={{ fontSize: 28, fontWeight: 600, color: SP_CONSTANTS.goldLight, lineHeight: 0.95 }}
            >
              {batter2Runs} <span style={{ fontSize: 20, color: '#FFFFFF' }}>({batter2Balls})</span>
            </div>
          </div>
          <SpTeamLogoBadge
            logoUrl={bowlTeam?.logoUrl}
            code={bowlTeam?.shortName || 'BWL'}
            bg={palette.rightBg}
            size={70}
            showTeamLogo={showTeamLogo}
            fallbackLogo={STAR_EVENT_LIVE_LOGO}
          />
        </div>
      </div>
    </SpStripStage>
  );
});

/* ============================================================================
 * #16 PLAYER OF THE MATCH STRIP (Docked bottom: 0, full width)
 * ============================================================================ */
export const StarPulsePlayerOfMatchStrip = memo(function StarPulsePlayerOfMatchStrip({
  playerName,
  teamName,
  mainStat,
  subStats,
  matchLabel,
  team,
  oppTeam,
  showTeamLogo = true,
  leftColor,
  rightColor,
  colorVariant = 'blue-pink',
}: {
  playerName: string;
  teamName: string;
  mainStat: string;
  subStats?: string;
  matchLabel?: string;
  team?: Team;
  oppTeam?: Team;
  showTeamLogo?: boolean;
  leftColor?: string;
  rightColor?: string;
  colorVariant?: StarPulseColorVariant;
}) {
  const palette = resolvePaletteFromTeams(team, oppTeam, leftColor, rightColor, colorVariant);

  return (
    <SpStripStage height={102}>
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          background: palette.stripBg,
          borderTop: `3px solid ${GOLD_BORDER_COLOR}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 46px',
          gap: 28,
          overflow: 'hidden',
        }}
      >
        <SpSheenSweepOverlay every7s />

        {/* Gold Shield POTM Badge */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div
            className="sep-anim-vs-zoom"
            style={{
              width: 72,
              height: 76,
              background: GOLD_GRADIENT,
              clipPath: 'polygon(50% 0%, 100% 18%, 88% 78%, 50% 100%, 12% 78%, 0% 18%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 24px rgba(245,197,66,0.55)',
              flexShrink: 0,
            }}
          >
            <img
              src={STAR_EVENT_LIVE_LOGO}
              alt="Star Event Live"
              referrerPolicy="no-referrer"
              style={{ width: 42, height: 42, objectFit: 'contain' }}
            />
          </div>
          <GoldSlantedTag label="PLAYER OF THE MATCH" minWidth={270} fontSize={26} />
        </div>

        <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 30 }}>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 600,
                fontSize: 42,
                lineHeight: 0.96,
                color: '#FFFFFF',
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {playerName}
            </div>
            <div style={{ fontSize: 20, fontWeight: 500, color: SP_CONSTANTS.goldLight, letterSpacing: '0.08em' }}>
              {teamName.toUpperCase()}
              {matchLabel ? ` • ${matchLabel.toUpperCase()}` : ''}
            </div>
          </div>

          <div
            className="tabular-nums sep-anim-gold-pulse"
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontWeight: 600,
              fontSize: 52,
              color: SP_CONSTANTS.goldLight,
              whiteSpace: 'nowrap',
            }}
          >
            {mainStat}
          </div>

          {subStats && (
            <div
              className="tabular-nums"
              style={{
                fontSize: 24,
                fontWeight: 500,
                color: '#FFFFFF',
                whiteSpace: 'nowrap',
              }}
            >
              {subStats.toUpperCase()}
            </div>
          )}
        </div>

        <SpTeamLogoBadge
          logoUrl={team?.logoUrl}
          code={team?.shortName || 'POTM'}
          bg={palette.rightBg}
          size={72}
          showTeamLogo={showTeamLogo}
          fallbackLogo={STAR_EVENT_LIVE_LOGO}
        />
      </div>
    </SpStripStage>
  );
});

/** Utility to map a BallEvent[] into compact ball-box objects */
export function mapBallEventsForStarPulse(
  balls: BallEvent[],
  labelFn: (b: BallEvent) => string
) {
  return balls.map((b) => ({
    id: b.id,
    label: labelFn(b),
    isBoundary4: b.isBoundary4,
    isBoundary6: b.isBoundary6,
    isWicket: b.isWicket,
    isExtra: b.extraType !== 'none',
  }));
}
