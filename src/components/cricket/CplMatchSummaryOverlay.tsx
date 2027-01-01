import { memo, useLayoutEffect, useRef, useState } from 'react';
import {
  computeBattingCard,
  computeBowlingCard,
  formatOvers,
  getCustomTeamColorHex,
} from '../../data/cricketSampleData';
import type { CricketMatch, InningsState, Team, Tournament } from '../../types/cricketSuite';
import {
  buildCplPanelGradient,
  getCplContrastTextColor,
  normalizeCplHex,
} from './CplScoreboardBar';

export interface CplMatchSummaryOverlayProps {
  match: CricketMatch;
  teamMap: Map<string, Team>;
  tournament?: Tournament;
  channelTitle?: string;
  showTeamLogo?: boolean;
}

const STAGE_W = 1920;
const STAGE_H = 1080;
const CPL_FONT =
  "'Roboto Condensed', 'Oswald', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif";

function useStageScale(ref: React.RefObject<HTMLDivElement | null>) {
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || STAGE_W;
      const h = el.clientHeight || STAGE_H;
      setScale(Math.min(w / STAGE_W, h / STAGE_H));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return scale;
}

function cleanOversCompact(oversStr: string): string {
  const s = String(oversStr || '0.0').trim();
  return s.endsWith('.0') ? s.slice(0, -2) || '0' : s;
}

function CplSummaryLogo({ logoUrl, alt }: { logoUrl?: string; alt: string }) {
  if (!logoUrl || !logoUrl.trim()) return null;
  return (
    <img
      src={logoUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      className="object-contain block pointer-events-none select-none"
      style={{
        width: 214,
        height: 214,
        filter: 'drop-shadow(0 12px 24px rgba(0, 0, 0, 0.55))',
      }}
    />
  );
}

function CplSummaryInningsSection({
  team,
  inn,
  batColorHex,
  bowlColorHex,
  wonToss,
  batRows,
  bowlRows,
}: {
  team?: Team;
  inn: InningsState;
  batColorHex: string;
  bowlColorHex: string;
  wonToss: boolean;
  batRows: ReturnType<typeof computeBattingCard>;
  bowlRows: ReturnType<typeof computeBowlingCard>;
}) {
  const headerTextColor = getCplContrastTextColor(batColorHex);
  const headerIsDarkText = headerTextColor === '#0A0A0C';
  const headerSubColor = headerIsDarkText ? 'rgba(10,10,12,0.82)' : 'rgba(255,255,255,0.9)';
  const headerTextShadow = headerIsDarkText ? 'none' : '0 2px 6px rgba(0,0,0,0.3)';

  const batRowText = getCplContrastTextColor(batColorHex);
  const batRowShadow = batRowText === '#0A0A0C' ? 'none' : '0 1px 4px rgba(0,0,0,0.28)';

  const bowlRowText = getCplContrastTextColor(bowlColorHex);
  const bowlRowShadow = bowlRowText === '#0A0A0C' ? 'none' : '0 1px 4px rgba(0,0,0,0.28)';

  const teamLabel = (team?.name || team?.shortName || 'TEAM').toUpperCase();
  const oversDisplay = cleanOversCompact(formatOvers(inn.legalBalls));

  return (
    <div className="flex flex-col" style={{ gap: 4 }}>
      {/* Full-Width Team Header Bar */}
      <div
        className="flex items-center justify-between px-4"
        style={{
          height: 54,
          background: buildCplPanelGradient(batColorHex, 'left'),
        }}
      >
        <div className="flex items-baseline gap-4 min-w-0">
          <span
            className="truncate uppercase"
            style={{
              fontSize: teamLabel.length > 26 ? 30 : 35,
              fontWeight: 800,
              color: headerTextColor,
              letterSpacing: '0.02em',
              lineHeight: 1,
              textShadow: headerTextShadow,
            }}
          >
            {teamLabel}
          </span>
          {wonToss && (
            <span
              className="uppercase shrink-0"
              style={{
                fontSize: 19,
                fontWeight: 800,
                color: headerSubColor,
                letterSpacing: '0.04em',
              }}
            >
              TOSS
            </span>
          )}
        </div>

        <div className="flex items-baseline gap-7 shrink-0 tabular-nums">
          <div className="flex items-baseline gap-2">
            <span
              className="uppercase"
              style={{
                fontSize: 18,
                fontWeight: 700,
                color: headerSubColor,
                letterSpacing: '0.03em',
              }}
            >
              OVERS
            </span>
            <span
              style={{
                fontSize: 27,
                fontWeight: 900,
                color: headerTextColor,
                lineHeight: 1,
                textShadow: headerTextShadow,
              }}
            >
              {oversDisplay}
            </span>
          </div>
          <span
            style={{
              fontSize: 44,
              fontWeight: 900,
              color: headerTextColor,
              lineHeight: 0.96,
              letterSpacing: '-0.01em',
              textShadow: headerTextShadow,
            }}
          >
            {`${inn.runs}-${inn.wickets}`}
          </span>
        </div>
      </div>

      {/* Two-Column Stat Grid: Top 4 Batters | Top 4 Opposing Bowlers */}
      <div className="grid grid-cols-2" style={{ gap: 4 }}>
        {/* Left Column: Top 4 Batters */}
        <div className="flex flex-col" style={{ gap: 4 }}>
          {Array.from({ length: 4 }).map((_, i) => {
            const b = batRows[i];
            if (!b) {
              return (
                <div
                  key={`bat-empty-${i}`}
                  style={{
                    height: 46,
                    background: 'rgba(13, 8, 48, 0.38)',
                  }}
                />
              );
            }
            return (
              <div
                key={`bat-${b.playerId || i}`}
                className="flex items-stretch overflow-hidden"
                style={{
                  height: 46,
                  background: buildCplPanelGradient(batColorHex, 'left'),
                }}
              >
                <div className="flex-1 min-w-0 flex items-center px-4">
                  <span
                    className="truncate uppercase"
                    style={{
                      fontSize: 26,
                      fontWeight: 800,
                      color: batRowText,
                      letterSpacing: '0.01em',
                      lineHeight: 1,
                      textShadow: batRowShadow,
                    }}
                  >
                    {b.playerName}
                  </span>
                </div>
                <div
                  className="flex items-baseline justify-end gap-2 px-3.5 shrink-0 tabular-nums"
                  style={{
                    width: 118,
                    background: '#090E23',
                    paddingTop: 9,
                  }}
                >
                  <span
                    style={{
                      fontSize: 28,
                      fontWeight: 900,
                      color: '#FFFFFF',
                      lineHeight: 1,
                    }}
                  >
                    {b.isOut ? `${b.runs}` : `${b.runs}*`}
                  </span>
                  <span
                    style={{
                      fontSize: 16,
                      fontWeight: 700,
                      color: 'rgba(255,255,255,0.88)',
                      lineHeight: 1,
                      minWidth: 20,
                      textAlign: 'left',
                    }}
                  >
                    {b.balls}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Column: Top 4 Bowlers */}
        <div className="flex flex-col" style={{ gap: 4 }}>
          {Array.from({ length: 4 }).map((_, i) => {
            const bw = bowlRows[i];
            if (!bw) {
              return (
                <div
                  key={`bowl-empty-${i}`}
                  style={{
                    height: 46,
                    background: 'rgba(13, 8, 48, 0.38)',
                  }}
                />
              );
            }
            return (
              <div
                key={`bowl-${bw.playerId || i}`}
                className="flex items-stretch overflow-hidden"
                style={{
                  height: 46,
                  background: buildCplPanelGradient(bowlColorHex, 'right'),
                }}
              >
                <div className="flex-1 min-w-0 flex items-center px-4">
                  <span
                    className="truncate uppercase"
                    style={{
                      fontSize: 26,
                      fontWeight: 800,
                      color: bowlRowText,
                      letterSpacing: '0.01em',
                      lineHeight: 1,
                      textShadow: bowlRowShadow,
                    }}
                  >
                    {bw.playerName}
                  </span>
                </div>
                <div
                  className="flex items-baseline justify-end gap-2 px-3.5 shrink-0 tabular-nums"
                  style={{
                    width: 118,
                    background: '#090E23',
                    paddingTop: 9,
                  }}
                >
                  <span
                    style={{
                      fontSize: 28,
                      fontWeight: 900,
                      color: '#FFFFFF',
                      lineHeight: 1,
                    }}
                  >
                    {`${bw.wickets}-${bw.runs}`}
                  </span>
                  <span
                    style={{
                      fontSize: 16,
                      fontWeight: 700,
                      color: 'rgba(255,255,255,0.88)',
                      lineHeight: 1,
                      minWidth: 18,
                      textAlign: 'left',
                    }}
                  >
                    {cleanOversCompact(bw.overs)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * Exact CPL Match Summary Broadcast Graphic (`image_6c310edd.png`):
 * Deep royal indigo/purple frame with oversized faint T20 watermark,
 * pure borderless stacked Team 1 & Team 2 logos on left rail,
 * #7457EB tournament & result ribbons, and dynamic team colors with
 * automatic opposite contrast text (dark bg -> white text, light bg -> black text).
 */
export const CplMatchSummaryOverlay = memo(function CplMatchSummaryOverlay({
  match,
  teamMap,
  tournament,
  channelTitle = 'STAR EVENT LIVE',
  showTeamLogo = true,
}: CplMatchSummaryOverlayProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const scale = useStageScale(ref);

  const inn1 = match.innings[0];
  const inn2 = match.innings[1];
  const inn1Team = teamMap.get(inn1.battingTeamId) ?? teamMap.get(match.team1Id);
  const inn2Team = teamMap.get(inn2.battingTeamId) ?? teamMap.get(match.team2Id);

  // Team colors with classic CPL Emerald Green / Crimson Red fallback
  const inn1Color = normalizeCplHex(getCustomTeamColorHex(inn1Team), '#009900');
  const inn2Color = normalizeCplHex(getCustomTeamColorHex(inn2Team), '#CC0000');

  const t1Bat = computeBattingCard(inn1, inn1Team)
    .filter((r) => r.balls > 0 || r.runs > 0 || r.isOut)
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
    .slice(0, 4);
  const t1Bowl = computeBowlingCard(inn1, inn2Team)
    .filter((r) => (r.overs && r.overs !== '0.0') || r.runs > 0 || r.wickets > 0)
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
    .slice(0, 4);

  const t2Bat = computeBattingCard(inn2, inn2Team)
    .filter((r) => r.balls > 0 || r.runs > 0 || r.isOut)
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
    .slice(0, 4);
  const t2Bowl = computeBowlingCard(inn2, inn1Team)
    .filter((r) => (r.overs && r.overs !== '0.0') || r.runs > 0 || r.wickets > 0)
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
    .slice(0, 4);

  const inn1WonToss = Boolean(match.tossWinnerId && match.tossWinnerId === inn1Team?.id);
  const inn2WonToss = Boolean(match.tossWinnerId && match.tossWinnerId === inn2Team?.id);

  const tournamentLabel = (
    tournament?.name ||
    tournament?.shortName ||
    channelTitle ||
    'MATCH SUMMARY'
  ).toUpperCase();

  const resultLine = (
    match.resultText?.trim() ||
    (match.status === 'completed'
      ? inn2.runs > inn1.runs
        ? `${inn2Team?.name || 'TEAM 2'} WON BY ${Math.max(1, 10 - inn2.wickets)} WICKETS`
        : inn1.runs > inn2.runs
          ? `${inn1Team?.name || 'TEAM 1'} WON BY ${inn1.runs - inn2.runs} RUNS`
          : 'MATCH TIED'
      : `${(inn1Team?.shortName || 'T1').toUpperCase()} VS ${(inn2Team?.shortName || 'T2').toUpperCase()} — MATCH SUMMARY`)
  ).toUpperCase();

  const hasT1Logo = Boolean(showTeamLogo && inn1Team?.logoUrl && inn1Team.logoUrl.trim());
  const hasT2Logo = Boolean(showTeamLogo && inn2Team?.logoUrl && inn2Team.logoUrl.trim());

  return (
    <div
      ref={ref}
      className="absolute inset-0 pointer-events-none select-none flex items-center justify-center overflow-hidden"
    >
      {/* Scale wrapper kept strictly separate from animated child */}
      <div
        className="shrink-0 relative flex items-center justify-center"
        style={{
          width: STAGE_W,
          height: STAGE_H,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          fontFamily: CPL_FONT,
        }}
      >
        <div
          className="cpl-anim-rise relative overflow-hidden flex"
          style={{
            width: 1524,
            height: 778,
            background: 'linear-gradient(155deg, #1E1459 0%, #261B70 46%, #140D40 100%)',
            boxShadow: '0 26px 72px rgba(0, 0, 0, 0.72)',
          }}
        >
          {/* Decorative oversized indigo T20 watermark & curved swirl shapes */}
          <svg
            viewBox="0 0 420 778"
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 h-full"
            style={{ width: 420 }}
          >
            <path
              d="M0 0 H420 V778 H0 Z"
              fill="transparent"
            />
            <circle
              cx="120"
              cy="430"
              r="290"
              fill="none"
              stroke="rgba(116, 87, 235, 0.14)"
              strokeWidth="92"
            />
            <path
              d="M-40 240 C120 180, 260 280, 310 500 C335 615, 290 730, 220 780"
              fill="none"
              stroke="rgba(102, 74, 225, 0.16)"
              strokeWidth="48"
            />
            <text
              x="-6"
              y="76"
              fill="rgba(122, 92, 240, 0.56)"
              fontSize="128"
              fontWeight="900"
              letterSpacing="-2"
              fontFamily="'Oswald', 'Roboto Condensed', sans-serif"
            >
              T20
            </text>
          </svg>

          {/* Left Pure Borderless Team Logos Rail */}
          <div
            className="relative z-10 flex flex-col items-center shrink-0"
            style={{
              width: 318,
              paddingTop: 146,
              paddingBottom: 60,
              justifyContent: 'space-between',
            }}
          >
            <div className="flex items-center justify-center" style={{ width: 224, height: 224 }}>
              {hasT1Logo && <CplSummaryLogo logoUrl={inn1Team?.logoUrl} alt={inn1Team?.shortName || 'T1'} />}
            </div>
            <div className="flex items-center justify-center" style={{ width: 224, height: 224 }}>
              {hasT2Logo && <CplSummaryLogo logoUrl={inn2Team?.logoUrl} alt={inn2Team?.shortName || 'T2'} />}
            </div>
          </div>

          {/* Right Main Summary Area */}
          <div
            className="relative z-10 flex-1 min-w-0 flex flex-col"
            style={{ padding: '20px 26px 18px 0' }}
          >
            {/* Header Title */}
            <div className="flex items-end" style={{ height: 64, paddingBottom: 8 }}>
              <span
                className="uppercase"
                style={{
                  fontSize: 54,
                  fontWeight: 800,
                  color: '#FFFFFF',
                  letterSpacing: '0.07em',
                  lineHeight: 0.92,
                }}
              >
                MATCH SUMMARY
              </span>
            </div>

            {/* Purple-Lavender Tournament Ribbon */}
            <div
              className="flex items-center px-4"
              style={{
                height: 44,
                background: 'linear-gradient(90deg, #7457EB 0%, #6A4CE6 65%, #7B60EF 100%)',
                marginBottom: 10,
              }}
            >
              <span
                className="truncate uppercase"
                style={{
                  fontSize: tournamentLabel.length > 42 ? 22 : 26,
                  fontWeight: 800,
                  color: '#FFFFFF',
                  letterSpacing: '0.03em',
                  lineHeight: 1,
                }}
              >
                {tournamentLabel}
              </span>
            </div>

            {/* Two Innings Sections */}
            <div className="flex-1 flex flex-col justify-between" style={{ gap: 22 }}>
              <CplSummaryInningsSection
                team={inn1Team}
                inn={inn1}
                batColorHex={inn1Color}
                bowlColorHex={inn2Color}
                wonToss={inn1WonToss}
                batRows={t1Bat}
                bowlRows={t1Bowl}
              />
              <CplSummaryInningsSection
                team={inn2Team}
                inn={inn2}
                batColorHex={inn2Color}
                bowlColorHex={inn1Color}
                wonToss={inn2WonToss}
                batRows={t2Bat}
                bowlRows={t2Bowl}
              />
            </div>

            {/* Bottom Purple-Lavender Result Ribbon */}
            <div
              className="flex items-center px-4"
              style={{
                height: 48,
                background: 'linear-gradient(90deg, #7457EB 0%, #6A4CE6 65%, #7B60EF 100%)',
                marginTop: 18,
              }}
            >
              <span
                className="truncate uppercase"
                style={{
                  fontSize: resultLine.length > 46 ? 24 : 30,
                  fontWeight: 800,
                  color: '#FFFFFF',
                  letterSpacing: '0.03em',
                  lineHeight: 1,
                }}
              >
                {resultLine}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
