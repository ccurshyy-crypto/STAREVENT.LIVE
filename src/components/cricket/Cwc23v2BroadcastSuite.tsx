import { memo, useEffect, useState, type ReactNode } from 'react';
import {
  calcRunRate,
  computeBattingCard,
  computeBowlingCard,
  formatOvers,
} from '../../data/cricketSampleData';
import type { CricketMatch, InningsState, Team, Tournament } from '../../types/cricketSuite';
import {
  CWC23V2_COLORS,
  CWC23V2_SANS,
  CWC23V2_SERIF,
  CwcSawtoothEdge,
  getCwc23v2BallStyle,
  resolveCwc23v2Palette,
} from './Cwc23v2ScoreboardBar';
import { STAR_EVENT_LIVE_LOGO } from './StarPulseThemePalette';

/* ============================================================================
 * Flat Matte CWC 23 2.0 Companion Broadcast Suite
 * Zero chrome shine · Zero metallic sheen · Deep Indigo (#26075A) ·
 * Pure White (#FFFFFF) · Bright Magenta-Pink (#F20F85) · Dynamic Team Colors
 * ============================================================================ */

function useStageScale(baseW = 1920, baseH = 1080) {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const update = () => {
      const vw = window.innerWidth || baseW;
      const vh = window.innerHeight || baseH;
      setScale(Math.min(vw / baseW, vh / baseH));
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [baseW, baseH]);
  return scale;
}

function CwcStripStage({ height = 96, children }: { height?: number; children: ReactNode }) {
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 16,
        height,
        width: '100%',
        overflow: 'hidden',
        pointerEvents: 'none',
      }}
    >
      {children}
    </div>
  );
}

function CwcLowerThirdStage({
  width = 960,
  height = 160,
  bottomOffset = 30,
  children,
}: {
  width?: number;
  height?: number;
  bottomOffset?: number;
  children: ReactNode;
}) {
  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        bottom: bottomOffset,
        transform: 'translateX(-50%)',
        width: `min(${width}px, 94vw)`,
        height,
        pointerEvents: 'none',
      }}
    >
      {children}
    </div>
  );
}

function CwcTag({
  label,
  bg = CWC23V2_COLORS.pink,
  color = '#FFFFFF',
  fontSize = 20,
}: {
  label: string;
  bg?: string;
  color?: string;
  fontSize?: number;
}) {
  return (
    <div
      style={{
        background: bg,
        color,
        padding: '6px 26px',
        clipPath: 'polygon(12px 0%, calc(100% - 12px) 0%, 100% 50%, calc(100% - 12px) 100%, 12px 100%, 0% 50%)',
        fontFamily: CWC23V2_SERIF,
        fontWeight: 900,
        fontSize,
        letterSpacing: '0.07em',
        lineHeight: 1,
        textTransform: 'uppercase',
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </div>
  );
}

/* ============================================================================
 * #1 TOURNAMENT NAME BANNER
 * ============================================================================ */
export const Cwc23v2TournamentBanner = memo(function Cwc23v2TournamentBanner({
  tournamentName,
  seasonText,
  matchLabel,
  teamsText,
  venueText,
  leftColor,
  rightColor,
}: {
  tournamentName: string;
  seasonText?: string;
  matchLabel?: string;
  teamsText?: string;
  venueText?: string;
  leftColor?: string;
  rightColor?: string;
}) {
  const palette = resolveCwc23v2Palette(leftColor, rightColor);
  const subLine = [seasonText, matchLabel, teamsText, venueText]
    .filter(Boolean)
    .map((s) => String(s).toUpperCase())
    .join('  •  ');

  return (
    <CwcStripStage height={96}>
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'stretch',
          background: '#FFFFFF',
          borderTop: `2px solid ${palette.indigo}`,
          borderBottom: `2px solid ${palette.indigo}`,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: 214,
            background: palette.leftMain,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            padding: '0 14px',
          }}
        >
          <img
            src={STAR_EVENT_LIVE_LOGO}
            alt="Star Event Live"
            referrerPolicy="no-referrer"
            style={{ width: 62, height: 62, objectFit: 'contain' }}
          />
        </div>

        <CwcSawtoothEdge direction="right" height={96} color={palette.indigo} />

        <div
          style={{
            flex: 1,
            background: palette.indigo,
            clipPath: 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 40px',
            gap: 24,
            minWidth: 0,
          }}
        >
          <CwcTag label="TOURNAMENT" bg={palette.pink} fontSize={22} />

          <div
            style={{
              flex: 1,
              textAlign: 'center',
              minWidth: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <div
              style={{
                fontFamily: CWC23V2_SERIF,
                fontWeight: 900,
                fontSize: 38,
                lineHeight: 1,
                color: '#FFFFFF',
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {tournamentName}
            </div>
            {subLine && (
              <div
                style={{
                  fontFamily: CWC23V2_SANS,
                  fontWeight: 700,
                  fontSize: 17,
                  color: '#FDE047',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {subLine}
              </div>
            )}
          </div>

          <CwcTag label="LIVE" bg="#FFFFFF" color={palette.indigo} fontSize={20} />
        </div>

        <CwcSawtoothEdge direction="left" height={96} color={palette.indigo} />

        <div
          style={{
            width: 214,
            background: palette.rightMain,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <span
            style={{
              fontFamily: CWC23V2_SERIF,
              fontWeight: 900,
              fontSize: 28,
              color: palette.rightText,
            }}
          >
            LIVE
          </span>
        </div>
      </div>
    </CwcStripStage>
  );
});

/* ============================================================================
 * #2 BOTTOM NEED STRIP
 * ============================================================================ */
export const Cwc23v2BottomNeedStrip = memo(function Cwc23v2BottomNeedStrip({
  batTeam,
  bowlTeam,
  needRuns,
  needBalls,
  target,
  reqRr,
  crr,
  runs = 0,
  wickets = 0,
  oversText = '0.0',
  maxOvers = 20,
  batter1Name,
  batter1Runs = 0,
  batter1Balls = 0,
  batter2Name,
  batter2Runs = 0,
  batter2Balls = 0,
  strikerIndex = 1,
  leftColor,
  rightColor,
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
  runs?: number;
  wickets?: number;
  oversText?: string;
  maxOvers?: number;
  batter1Name?: string;
  batter1Runs?: number | string;
  batter1Balls?: number | string;
  batter2Name?: string;
  batter2Runs?: number | string;
  batter2Balls?: number | string;
  strikerIndex?: 1 | 2;
  leftColor?: string;
  rightColor?: string;
  winnerHeadline?: string;
  isMatchCompleted?: boolean;
}) {
  const palette = resolveCwc23v2Palette(leftColor, rightColor);
  const batCode = (batTeam?.shortName || 'BAT').toUpperCase().slice(0, 6);
  const bowlCode = (bowlTeam?.shortName || 'BWL').toUpperCase().slice(0, 6);
  const isWon = Boolean(isMatchCompleted || winnerHeadline?.trim());

  return (
    <CwcStripStage height={96}>
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'stretch',
          background: '#FFFFFF',
          borderTop: `2px solid ${palette.indigo}`,
          borderBottom: `2px solid ${palette.indigo}`,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: 214,
            background: palette.leftMain,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <span style={{ fontFamily: CWC23V2_SERIF, fontWeight: 900, fontSize: 40, color: palette.leftText }}>
            {batCode}
          </span>
        </div>

        <CwcSawtoothEdge direction="right" height={96} color={palette.indigo} />

        {/* Left White Panel: Two Batters */}
        <div
          style={{
            width: 444,
            background: '#FFFFFF',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 10,
            padding: '0 34px 0 18px',
            flexShrink: 0,
            marginRight: -34,
          }}
        >
          {[
            { name: batter1Name || 'BATTER 1', r: batter1Runs, b: batter1Balls, active: strikerIndex === 1 },
            { name: batter2Name || 'BATTER 2', r: batter2Runs, b: batter2Balls, active: strikerIndex === 2 },
          ].map((bat, idx) => (
            <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                <span style={{ width: 16, flexShrink: 0 }}>
                  {bat.active ? (
                    <svg width="14" height="16" viewBox="0 0 16 18" aria-hidden="true">
                      <polygon points="1,1 15,9 1,17" fill={palette.pink} />
                    </svg>
                  ) : null}
                </span>
                <span
                  style={{
                    fontFamily: CWC23V2_SANS,
                    fontWeight: 800,
                    fontSize: 28,
                    color: palette.ink,
                    textTransform: 'uppercase',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {bat.name}
                </span>
              </div>
              <div className="tabular-nums" style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={{ fontWeight: 800, fontSize: 30, color: palette.ink }}>{bat.r}</span>
                <span style={{ fontWeight: 600, fontSize: 22, color: CWC23V2_COLORS.mutedInk }}>{bat.b}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Center Indigo Chevron: Score + CRR/RRR */}
        <div
          style={{
            flex: 1,
            background: palette.indigo,
            clipPath: 'polygon(36px 0%, calc(100% - 36px) 0%, 100% 50%, calc(100% - 36px) 100%, 36px 100%, 0% 50%)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 44px',
            gap: 6,
            zIndex: 3,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
            <span style={{ fontFamily: CWC23V2_SERIF, fontWeight: 900, fontSize: 34, color: '#FFFFFF' }}>
              {batCode}
            </span>
            <div
              className="tabular-nums"
              style={{
                background: palette.pink,
                color: '#FFFFFF',
                padding: '4px 26px',
                clipPath:
                  'polygon(14px 0%, calc(100% - 14px) 0%, 100% 50%, calc(100% - 14px) 100%, 14px 100%, 0% 50%)',
                fontFamily: CWC23V2_SANS,
                fontWeight: 900,
                fontSize: 36,
                lineHeight: 1,
              }}
            >
              {runs}-{wickets}
            </div>
            <span className="tabular-nums" style={{ fontFamily: CWC23V2_SANS, fontWeight: 800, fontSize: 28, color: '#FFFFFF' }}>
              {oversText}({maxOvers})
            </span>
          </div>
          <div
            className="tabular-nums"
            style={{
              fontFamily: CWC23V2_SERIF,
              fontWeight: 700,
              fontSize: 18,
              color: '#FFFFFF',
              letterSpacing: '0.03em',
            }}
          >
            {target ? `TARGET ${target}  ·  CRR ${crr}  ·  RRR ${reqRr}` : `CURRENT RUN RATE ${crr}`}
          </div>
        </div>

        {/* Right White Panel: TO WIN NEED */}
        <div
          style={{
            width: 458,
            background: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 22px 0 46px',
            flexShrink: 0,
            marginLeft: -34,
            gap: 24,
          }}
        >
          {isWon ? (
            <span
              style={{
                fontFamily: CWC23V2_SERIF,
                fontWeight: 900,
                fontSize: 24,
                color: palette.indigo,
                textTransform: 'uppercase',
                textAlign: 'center',
              }}
            >
              {winnerHeadline || 'MATCH COMPLETED'}
            </span>
          ) : (
            <>
              <span style={{ fontFamily: CWC23V2_SERIF, fontWeight: 900, fontSize: 22, color: palette.indigo }}>
                NEED
              </span>
              <div className="tabular-nums" style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                <span style={{ fontWeight: 900, fontSize: 42, color: palette.pink, lineHeight: 1 }}>
                  {needRuns ?? 0}
                </span>
                <span style={{ fontWeight: 800, fontSize: 18, color: palette.ink }}>RUNS</span>
              </div>
              <div className="tabular-nums" style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                <span style={{ fontWeight: 900, fontSize: 42, color: palette.indigo, lineHeight: 1 }}>
                  {needBalls}
                </span>
                <span style={{ fontWeight: 800, fontSize: 18, color: palette.ink }}>BALLS</span>
              </div>
            </>
          )}
        </div>

        <CwcSawtoothEdge direction="left" height={96} color={palette.indigo} />

        <div
          style={{
            width: 214,
            background: palette.rightMain,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <span style={{ fontFamily: CWC23V2_SERIF, fontWeight: 900, fontSize: 40, color: palette.rightText }}>
            {bowlCode}
          </span>
        </div>
      </div>
    </CwcStripStage>
  );
});

/* ============================================================================
 * #3 LAST WICKET CARD
 * ============================================================================ */
export const Cwc23v2LastWicketCard = memo(function Cwc23v2LastWicketCard({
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
  leftColor,
  rightColor,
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
  leftColor?: string;
  rightColor?: string;
}) {
  const palette = resolveCwc23v2Palette(leftColor, rightColor);
  const code = (batTeam?.shortName || 'BAT').toUpperCase().slice(0, 5);

  return (
    <CwcLowerThirdStage width={920} height={154} bottomOffset={30}>
      <div style={{ position: 'absolute', top: -15, left: 26, zIndex: 10 }}>
        <CwcTag label="LAST WICKET" bg={CWC23V2_COLORS.red} fontSize={18} />
      </div>

      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'stretch',
          background: '#FFFFFF',
          border: `2.5px solid ${palette.indigo}`,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: 120,
            background: palette.leftMain,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <span style={{ fontFamily: CWC23V2_SERIF, fontWeight: 900, fontSize: 32, color: palette.leftText }}>
            {code}
          </span>
        </div>

        <CwcSawtoothEdge direction="right" height={154} color={palette.indigo} />

        {/* Left White Batter Details */}
        <div
          style={{
            flex: 1,
            background: '#FFFFFF',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            padding: '16px 22px 10px',
            minWidth: 0,
          }}
        >
          <div
            style={{
              fontFamily: CWC23V2_SANS,
              fontWeight: 900,
              fontSize: 32,
              color: palette.ink,
              textTransform: 'uppercase',
              lineHeight: 1,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {batterName || 'NO WICKET YET'}
          </div>
          <div
            style={{
              fontSize: 16,
              fontWeight: 700,
              color: palette.pink,
              marginTop: 5,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {dismissalText}
          </div>
          <div className="tabular-nums" style={{ display: 'flex', gap: 18, marginTop: 8, fontSize: 16, fontWeight: 800, color: palette.ink }}>
            <span>4s: {fours}</span>
            <span>6s: {sixes}</span>
            <span>SR: {sr}</span>
          </div>
        </div>

        {/* Center Indigo Chevron Score Block */}
        <div
          style={{
            width: 240,
            background: palette.indigo,
            clipPath: 'polygon(26px 0%, calc(100% - 26px) 0%, 100% 50%, calc(100% - 26px) 100%, 26px 100%, 0% 50%)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <div
            className="tabular-nums"
            style={{
              background: palette.pink,
              color: '#FFFFFF',
              padding: '4px 22px',
              clipPath:
                'polygon(10px 0%, calc(100% - 10px) 0%, 100% 50%, calc(100% - 10px) 100%, 10px 100%, 0% 50%)',
              fontFamily: CWC23V2_SANS,
              fontWeight: 900,
              fontSize: 40,
              lineHeight: 1,
            }}
          >
            {runs}
            <span style={{ fontSize: 22, fontWeight: 700, marginLeft: 4 }}>({balls})</span>
          </div>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#FFFFFF', marginTop: 8, letterSpacing: '0.06em' }}>
            FOW · {fowText}
          </div>
        </div>

        {/* Right Team Color Bowler Credit */}
        {bowlerName && (
          <div
            style={{
              width: 196,
              background: palette.rightMain,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 14px',
              textAlign: 'center',
              flexShrink: 0,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.1em', color: palette.rightText, opacity: 0.85 }}>
              WICKET TAKER
            </div>
            <div style={{ fontFamily: CWC23V2_SERIF, fontWeight: 900, fontSize: 22, color: palette.rightText, textTransform: 'uppercase', marginTop: 2 }}>
              {bowlerName}
            </div>
            {bowlerFigs && (
              <div className="tabular-nums" style={{ fontSize: 17, fontWeight: 800, color: palette.rightText, marginTop: 2 }}>
                {bowlerFigs}
              </div>
            )}
          </div>
        )}
      </div>
    </CwcLowerThirdStage>
  );
});

/* ============================================================================
 * #4 LAST BOWLER CARD
 * ============================================================================ */
export const Cwc23v2LastBowlerCard = memo(function Cwc23v2LastBowlerCard({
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
  leftColor,
  rightColor,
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
  leftColor?: string;
  rightColor?: string;
}) {
  const palette = resolveCwc23v2Palette(leftColor, rightColor);
  const bCode = (bowlTeam?.shortName || 'BWL').toUpperCase().slice(0, 5);
  const oCode = (oppTeam?.shortName || 'OPP').toUpperCase().slice(0, 5);
  const displayBalls = recentBalls.slice(-6);

  return (
    <CwcLowerThirdStage width={960} height={158} bottomOffset={30}>
      <div style={{ position: 'absolute', top: -15, left: 26, zIndex: 10 }}>
        <CwcTag label="LAST BOWLER" bg={palette.pink} fontSize={18} />
      </div>

      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'stretch',
          background: '#FFFFFF',
          border: `2.5px solid ${palette.indigo}`,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: 118,
            background: palette.leftMain,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <span style={{ fontFamily: CWC23V2_SERIF, fontWeight: 900, fontSize: 30, color: palette.leftText }}>
            {bCode}
          </span>
        </div>

        <CwcSawtoothEdge direction="right" height={158} color={palette.indigo} />

        {/* Center White Bowler Stats */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '14px 20px 10px', gap: 10, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontFamily: CWC23V2_SANS, fontWeight: 900, fontSize: 32, color: palette.ink, textTransform: 'uppercase', lineHeight: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {bowlerName || 'BOWLER'}
              </div>
              <div style={{ fontSize: 13, fontWeight: 800, color: palette.pink, letterSpacing: '0.06em', marginTop: 3, textTransform: 'uppercase' }}>
                {bowlingStyle || `${bowlTeam?.name || 'BOWLING'} · vs ${oCode}`}
              </div>
            </div>

            <div
              className="tabular-nums"
              style={{
                background: palette.indigo,
                color: '#FFFFFF',
                padding: '6px 22px',
                clipPath:
                  'polygon(10px 0%, calc(100% - 10px) 0%, 100% 50%, calc(100% - 10px) 100%, 10px 100%, 0% 50%)',
                fontFamily: CWC23V2_SANS,
                fontWeight: 900,
                fontSize: 34,
                lineHeight: 1,
                flexShrink: 0,
              }}
            >
              {wickets} - {runs}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
            <div className="tabular-nums" style={{ display: 'flex', gap: 18, background: palette.indigo, padding: '6px 16px', color: '#FFFFFF' }}>
              {[
                { l: 'OV', v: overs },
                { l: 'MDN', v: maidens },
                { l: 'ECON', v: economy },
                { l: 'DOTS', v: dots },
              ].map((s) => (
                <div key={s.l} style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#FDE047' }}>{s.l}</div>
                  <div style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.05 }}>{s.v}</div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {displayBalls.map((ball, idx) => {
                const st = getCwc23v2BallStyle(ball.label, ball);
                return (
                  <div
                    key={ball.id || idx}
                    className="tabular-nums"
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: '9999px',
                      background: st.bg,
                      border: `2px solid ${st.border}`,
                      color: st.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 800,
                      fontSize: ball.label.length > 2 ? 10 : 15,
                    }}
                  >
                    {st.isDot ? (
                      <span style={{ width: 9, height: 9, borderRadius: '9999px', background: CWC23V2_COLORS.dotGreen, display: 'block' }} />
                    ) : (
                      ball.label
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <CwcSawtoothEdge direction="left" height={158} color={palette.indigo} />

        <div
          style={{
            width: 112,
            background: palette.rightMain,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <span style={{ fontFamily: CWC23V2_SERIF, fontWeight: 900, fontSize: 28, color: palette.rightText }}>
            {oCode}
          </span>
        </div>
      </div>
    </CwcLowerThirdStage>
  );
});

/* ============================================================================
 * #5 MATCH SUMMARY FULL-SCREEN OVERLAY
 * ============================================================================ */
export const Cwc23v2MatchSummaryOverlay = memo(function Cwc23v2MatchSummaryOverlay({
  match,
  tournament,
  teamMap,
  channelTitle = 'STAR EVENT LIVE',
  leftColor,
  rightColor,
}: {
  match: CricketMatch;
  tournament?: Tournament;
  teamMap: Map<string, Team>;
  channelTitle?: string;
  leftColor?: string;
  rightColor?: string;
}) {
  const scale = useStageScale(1920, 1080);
  const inn1 = match.innings[0];
  const inn2 = match.innings[1];
  const team1 = teamMap.get(inn1.battingTeamId) ?? teamMap.get(match.team1Id);
  const team2 = teamMap.get(inn2.battingTeamId) ?? teamMap.get(match.team2Id);
  const palette = resolveCwc23v2Palette(leftColor, rightColor);

  const t1Bat = computeBattingCard(inn1, team1).filter((r) => r.balls > 0 || r.runs > 0 || r.isOut).sort((a, b) => b.runs - a.runs).slice(0, 3);
  const t1Bowl = computeBowlingCard(inn1, team2).sort((a, b) => b.wickets - a.wickets || a.runs - b.runs).slice(0, 3);
  const t2Bat = computeBattingCard(inn2, team2).filter((r) => r.balls > 0 || r.runs > 0 || r.isOut).sort((a, b) => b.runs - a.runs).slice(0, 3);
  const t2Bowl = computeBowlingCard(inn2, team1).sort((a, b) => b.wickets - a.wickets || a.runs - b.runs).slice(0, 3);

  const potmId = match.playerOfMatchId;
  const potmPlayer =
    team1?.players.find((p) => p.id === potmId) || team2?.players.find((p) => p.id === potmId);

  const headline = (
    match.resultText?.trim() ||
    (match.status === 'completed'
      ? `${inn2.runs > inn1.runs ? team2?.name || 'TEAM 2' : team1?.name || 'TEAM 1'} WON`
      : `${(team1?.shortName || 'T1').toUpperCase()} v ${(team2?.shortName || 'T2').toUpperCase()} — MATCH SUMMARY`)
  ).toUpperCase();

  const tourTitle = (tournament?.name || channelTitle || 'STAR EVENT LIVE').toUpperCase();

  const renderPanel = (
    isLeft: boolean,
    team: Team | undefined,
    inn: InningsState,
    batRows: ReturnType<typeof computeBattingCard>,
    bowlRows: ReturnType<typeof computeBowlingCard>
  ) => {
    const teamBg = isLeft ? palette.leftMain : palette.rightMain;
    const teamText = isLeft ? palette.leftText : palette.rightText;
    return (
      <div
        style={{
          flex: 1,
          background: '#FFFFFF',
          border: `3px solid ${palette.indigo}`,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Flat Team Header */}
        <div
          style={{
            background: teamBg,
            color: teamText,
            padding: '20px 30px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: `4px solid ${palette.indigo}`,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontFamily: CWC23V2_SERIF, fontWeight: 900, fontSize: 38, lineHeight: 1, textTransform: 'uppercase' }}>
              {team?.name || (isLeft ? 'TEAM 1' : 'TEAM 2')}
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, opacity: 0.9, marginTop: 6 }}>
              INNINGS {isLeft ? 1 : 2} · RR {calcRunRate(inn.runs, inn.legalBalls)}
            </div>
          </div>
          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <div
              className="tabular-nums"
              style={{
                background: palette.indigo,
                color: '#FFFFFF',
                padding: '6px 24px',
                clipPath:
                  'polygon(12px 0%, calc(100% - 12px) 0%, 100% 50%, calc(100% - 12px) 100%, 12px 100%, 0% 50%)',
                fontFamily: CWC23V2_SANS,
                fontWeight: 900,
                fontSize: 48,
                lineHeight: 1,
              }}
            >
              {inn.runs}-{inn.wickets}
            </div>
            <div className="tabular-nums" style={{ fontSize: 20, fontWeight: 800, marginTop: 6 }}>
              ({formatOvers(inn.legalBalls)} / {inn.maxOvers} OV)
            </div>
          </div>
        </div>

        {/* Crisp White Stat Tables */}
        <div style={{ padding: '20px 28px', display: 'flex', flexDirection: 'column', gap: 18, flex: 1 }}>
          <div>
            <div style={{ fontFamily: CWC23V2_SERIF, fontWeight: 900, fontSize: 18, color: palette.indigo, borderBottom: `2px solid ${palette.pink}`, paddingBottom: 5, marginBottom: 10 }}>
              TOP BATTERS
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {[0, 1, 2].map((idx) => {
                const b = batRows[idx];
                return (
                  <div
                    key={`bat-${idx}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 16px',
                      background: idx % 2 === 0 ? '#F3F4F6' : '#FFFFFF',
                      borderLeft: `5px solid ${palette.pink}`,
                    }}
                  >
                    <span style={{ fontSize: 26, fontWeight: 800, color: palette.ink, textTransform: 'uppercase' }}>
                      {b ? `${b.playerName}${!b.isOut ? '*' : ''}` : '—'}
                    </span>
                    <span className="tabular-nums" style={{ fontSize: 28, fontWeight: 900, color: palette.indigo }}>
                      {b ? `${b.runs} (${b.balls})` : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <div style={{ fontFamily: CWC23V2_SERIF, fontWeight: 900, fontSize: 18, color: palette.indigo, borderBottom: `2px solid ${palette.indigo}`, paddingBottom: 5, marginBottom: 10 }}>
              TOP BOWLERS
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {[0, 1, 2].map((idx) => {
                const bw = bowlRows[idx];
                return (
                  <div
                    key={`bowl-${idx}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 16px',
                      background: idx % 2 === 0 ? '#F3F4F6' : '#FFFFFF',
                      borderLeft: `5px solid ${palette.indigo}`,
                    }}
                  >
                    <span style={{ fontSize: 25, fontWeight: 800, color: palette.ink, textTransform: 'uppercase' }}>
                      {bw ? bw.playerName : '—'}
                    </span>
                    <span className="tabular-nums" style={{ fontSize: 26, fontWeight: 900, color: palette.pink }}>
                      {bw ? `${bw.wickets}-${bw.runs} (${bw.overs})` : ''}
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
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', pointerEvents: 'none' }}>
      <div
        style={{
          width: 1920,
          height: 1080,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          padding: '48px 80px',
          display: 'flex',
          flexDirection: 'column',
          gap: 22,
          background: 'rgba(18, 4, 46, 0.94)',
        }}
      >
        {/* Top Header */}
        <div
          style={{
            background: palette.indigo,
            borderBottom: `4px solid ${palette.pink}`,
            padding: '14px 34px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ fontFamily: CWC23V2_SERIF, fontWeight: 900, fontSize: 34, color: '#FFFFFF', letterSpacing: '0.05em' }}>
            {tourTitle}
          </span>
          <CwcTag
            label={`MATCH SUMMARY${match.matchLabel ? ` · ${match.matchLabel.toUpperCase()}` : ''}`}
            bg={palette.pink}
            fontSize={22}
          />
        </div>

        {/* Dual Panels */}
        <div style={{ display: 'flex', gap: 28, flex: 1, minHeight: 0 }}>
          {renderPanel(true, team1, inn1, t1Bat, t1Bowl)}
          {renderPanel(false, team2, inn2, t2Bat, t2Bowl)}
        </div>

        {/* Result Banner */}
        <div
          style={{
            background: palette.pink,
            color: '#FFFFFF',
            padding: '16px 36px',
            clipPath: 'polygon(30px 0%, calc(100% - 30px) 0%, 100% 50%, calc(100% - 30px) 100%, 30px 100%, 0% 50%)',
            textAlign: 'center',
            fontFamily: CWC23V2_SERIF,
            fontWeight: 900,
            fontSize: 38,
            letterSpacing: '0.05em',
          }}
        >
          {headline}
        </div>

        {/* POTM Footer */}
        <div
          style={{
            alignSelf: 'center',
            background: '#FFFFFF',
            border: `2.5px solid ${palette.indigo}`,
            padding: '10px 44px',
            display: 'flex',
            alignItems: 'center',
            gap: 18,
          }}
        >
          <span style={{ fontFamily: CWC23V2_SERIF, fontWeight: 900, fontSize: 20, color: palette.pink, letterSpacing: '0.08em' }}>
            PLAYER OF THE MATCH
          </span>
          <span style={{ color: palette.indigo, fontWeight: 900 }}>|</span>
          <span style={{ fontFamily: CWC23V2_SANS, fontWeight: 900, fontSize: 28, color: palette.ink, textTransform: 'uppercase' }}>
            {potmPlayer?.name || t1Bat[0]?.playerName || t2Bat[0]?.playerName || 'TBD'}
          </span>
        </div>
      </div>
    </div>
  );
});

/* ============================================================================
 * #6 SHARED COMPACT CWC STRIPS (Toss / Result / Last 15 Balls / Boundaries / Partnership / POM / Versus)
 * ============================================================================ */
export const Cwc23v2SimpleStrip = memo(function Cwc23v2SimpleStrip({
  leftCode,
  rightCode,
  badge,
  headline,
  subline,
  leftColor,
  rightColor,
  balls,
}: {
  leftCode: string;
  rightCode: string;
  badge: string;
  headline: string;
  subline?: string;
  leftColor?: string;
  rightColor?: string;
  balls?: { id: string; label: string; isWicket?: boolean; isBoundary4?: boolean; isBoundary6?: boolean; isExtra?: boolean }[];
}) {
  const palette = resolveCwc23v2Palette(leftColor, rightColor);
  return (
    <CwcStripStage height={96}>
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'stretch',
          background: '#FFFFFF',
          borderTop: `2px solid ${palette.indigo}`,
          borderBottom: `2px solid ${palette.indigo}`,
          overflow: 'hidden',
        }}
      >
        <div style={{ width: 214, background: palette.leftMain, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <span style={{ fontFamily: CWC23V2_SERIF, fontWeight: 900, fontSize: 38, color: palette.leftText }}>
            {leftCode.toUpperCase().slice(0, 6)}
          </span>
        </div>
        <CwcSawtoothEdge direction="right" height={96} color={palette.indigo} />
        <div
          style={{
            flex: 1,
            background: palette.indigo,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 36px',
            gap: 24,
            minWidth: 0,
          }}
        >
          <CwcTag label={badge} bg={palette.pink} fontSize={20} />
          <div style={{ flex: 1, textAlign: 'center', minWidth: 0 }}>
            {balls && balls.length > 0 ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, flexWrap: 'nowrap', overflow: 'hidden' }}>
                {balls.slice(-15).map((b, idx) => {
                  const st = getCwc23v2BallStyle(b.label, b);
                  return (
                    <div
                      key={b.id || idx}
                      className="tabular-nums"
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: '9999px',
                        background: st.bg,
                        border: `2px solid ${st.border}`,
                        color: st.color,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        fontSize: b.label.length > 2 ? 10 : 15,
                        flexShrink: 0,
                      }}
                    >
                      {st.isDot ? (
                        <span style={{ width: 9, height: 9, borderRadius: '9999px', background: CWC23V2_COLORS.dotGreen, display: 'block' }} />
                      ) : (
                        b.label
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ fontFamily: CWC23V2_SERIF, fontWeight: 900, fontSize: 32, color: '#FFFFFF', textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {headline}
              </div>
            )}
            {subline && (
              <div style={{ fontFamily: CWC23V2_SANS, fontWeight: 700, fontSize: 16, color: '#FDE047', marginTop: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {subline}
              </div>
            )}
          </div>
          <span style={{ fontFamily: CWC23V2_SERIF, fontWeight: 900, fontSize: 22, color: '#FFFFFF', whiteSpace: 'nowrap' }}>
            {leftCode.toUpperCase().slice(0, 4)} v {rightCode.toUpperCase().slice(0, 4)}
          </span>
        </div>
        <CwcSawtoothEdge direction="left" height={96} color={palette.indigo} />
        <div style={{ width: 214, background: palette.rightMain, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <span style={{ fontFamily: CWC23V2_SERIF, fontWeight: 900, fontSize: 38, color: palette.rightText }}>
            {rightCode.toUpperCase().slice(0, 6)}
          </span>
        </div>
      </div>
    </CwcStripStage>
  );
});

/* ============================================================================
 * #7 PLAYING XI FULL-SCREEN OVERLAY
 * ============================================================================ */
export const Cwc23v2PlayingXIOverlay = memo(function Cwc23v2PlayingXIOverlay({
  mode,
  match,
  leftTeam,
  rightTeam,
  tournament,
  leftColor,
  rightColor,
}: {
  mode: 'Both Playing XI' | 'Batting Playing XI' | 'Bowling Playing XI';
  match: CricketMatch;
  leftTeam?: Team;
  rightTeam?: Team;
  tournament?: Tournament;
  leftColor?: string;
  rightColor?: string;
}) {
  const scale = useStageScale(1920, 1080);
  const palette = resolveCwc23v2Palette(leftColor, rightColor);
  const listForTeam = (team: Team | undefined, xiIds: string[]) => {
    if (!team) return [];
    const byId = new Map(team.players.map((p) => [p.id, p]));
    const picked = xiIds.map((id) => byId.get(id)).filter(Boolean) as Team['players'];
    return (picked.length > 0 ? picked : team.players).slice(0, 11);
  };

  const renderTeamCol = (team: Team | undefined, players: Team['players'], isLeft: boolean) => (
    <div style={{ flex: 1, background: '#FFFFFF', border: `3px solid ${palette.indigo}`, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div style={{ background: isLeft ? palette.leftMain : palette.rightMain, color: isLeft ? palette.leftText : palette.rightText, padding: '18px 28px', borderBottom: `4px solid ${palette.indigo}` }}>
        <div style={{ fontFamily: CWC23V2_SERIF, fontWeight: 900, fontSize: 36, textTransform: 'uppercase' }}>
          {team?.name || (isLeft ? 'TEAM 1' : 'TEAM 2')}
        </div>
      </div>
      <div style={{ padding: '16px 22px', display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
        {players.map((p, idx) => (
          <div
            key={p.id || idx}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '8px 14px',
              background: idx % 2 === 0 ? '#F3F4F6' : '#FFFFFF',
              borderLeft: `4px solid ${isLeft ? palette.leftMain : palette.rightMain}`,
            }}
          >
            <span style={{ fontSize: 22, fontWeight: 800, color: palette.ink, textTransform: 'uppercase' }}>
              {idx + 1}. {p.name}
              {p.isCaptain ? ' (C)' : ''}
              {p.isWicketKeeper ? ' (WK)' : ''}
            </span>
            <span style={{ fontSize: 16, fontWeight: 700, color: palette.pink, textTransform: 'uppercase' }}>
              {p.role}
            </span>
          </div>
        ))}
      </div>
    </div>
  );

  const leftList = listForTeam(leftTeam, leftTeam?.id === match.team1Id ? match.playingXI1 : match.playingXI2);
  const rightList = listForTeam(rightTeam, rightTeam?.id === match.team2Id ? match.playingXI2 : match.playingXI1);

  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', pointerEvents: 'none' }}>
      <div
        style={{
          width: 1920,
          height: 1080,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          padding: '48px 80px',
          display: 'flex',
          flexDirection: 'column',
          gap: 22,
          background: 'rgba(18, 4, 46, 0.94)',
        }}
      >
        <div style={{ background: palette.indigo, borderBottom: `4px solid ${palette.pink}`, padding: '14px 34px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontFamily: CWC23V2_SERIF, fontWeight: 900, fontSize: 34, color: '#FFFFFF' }}>
            {(tournament?.name || 'MATCH PLAYING XI').toUpperCase()}
          </span>
          <CwcTag label={mode.toUpperCase()} bg={palette.pink} fontSize={22} />
        </div>
        <div style={{ display: 'flex', gap: 28, flex: 1, minHeight: 0 }}>
          {mode !== 'Bowling Playing XI' && renderTeamCol(leftTeam, leftList, true)}
          {mode !== 'Batting Playing XI' && renderTeamCol(rightTeam, rightList, false)}
        </div>
      </div>
    </div>
  );
});
