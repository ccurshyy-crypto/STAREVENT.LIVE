import { ChangeEvent, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Calculator,
  Check,
  CreditCard,
  Crosshair,
  Edit3,
  History,
  Lock,
  Palette,
  QrCode,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  Sparkles,
  Table2,
  Upload,
  X,
} from 'lucide-react';
import {
  BROADCAST_THEMES,
  calcRunRate,
  calcStrikeRate,
  computePlayerBattingPositions,
  computePointTableRows,
  computeTournamentStats,
  formatOvers,
  getActiveTournament,
  getThemePalette,
} from '../../data/cricketSampleData';
import {
  CricketSuiteState,
  OverlayThemeId,
  PointTableAuditEntry,
  PointTableEntry,
} from '../../types/cricketSuite';
import { toSafeText, toSafeTimestampMs } from '../../lib/safeRender';
import { LightningProScoreboardBar } from './LightningProScoreboardBar';
import { CarbonRedScoreboardBar } from './CarbonRedScoreboardBar';
import { StarPulseScoreboardBar } from './StarPulseScoreboardBar';
import {
  StarPulseBottomNeedStrip,
  StarPulseLast15BallsStrip,
  StarPulseLastBowlerCard,
  StarPulseLastWicketCard,
  StarPulseMatchSixesStrip,
  StarPulseNeedBoxCard,
  StarPulsePartnershipStrip,
  StarPulsePlayerOfMatchStrip,
  StarPulseResultStrip,
  StarPulseTossUpdateStrip,
  StarPulseTournamentBanner,
  StarPulseVersusStrip,
} from './StarPulseBroadcastSuite';
import {
  type AccountSectionTab,
  UserAccountBillingView,
} from './UserAccountBillingView';

import {
  CARBON_RED_DURATION_OPTIONS,
  CARBON_RED_PRICE_PER_DAY_INR,
  formatThemeRemainingTime,
  getCustomThemeFixedPriceInr,
  hasCarbonRedEarlyAccess,
  hasIsplThemeAccess,
  hasStarPulseThemeAccess,
  type ThemeUnlockDays,
  type ThemeUnlockRecord,
  type UnlockItemId,
  type UserUnlockedThemesMap,
} from '../../lib/themeQrUnlock';
import { ThemeUpiQrModal } from './ThemeUpiQrModal';
import type { CloudSaveResult } from '../../hooks/useCricketSuiteStore';

interface SidebarToolsViewsProps {
  route:
    | 'point-table'
    | 'runrate'
    | 'player-position'
    | 'theme'
    | 'statistics'
    | 'setting'
    | 'account';
  state: CricketSuiteState;
  roomUserId?: string;
  themeUnlockUserId?: string;
  themeUnlockLoading?: boolean;
  isThemeUnlocked?: (themeId: UnlockItemId) => boolean;
  getThemeUnlockEntry?: (themeId: UnlockItemId) => ThemeUnlockRecord | null;
  refreshThemeUnlocks?: (qrCodeId?: string) => Promise<UserUnlockedThemesMap>;
  initialAccountTab?: AccountSectionTab;
  updateState: (updater: (prev: CricketSuiteState) => CricketSuiteState) => void;
  onResetDemoData: () => void;
  onOpenScoringPanel?: () => void;
  onFlushCloudSave?: () => Promise<CloudSaveResult>;
  onToast: (msg: string) => void;
}

export function SidebarToolsViews({
  route,
  state,
  roomUserId,
  themeUnlockUserId,
  themeUnlockLoading = false,
  isThemeUnlocked,
  getThemeUnlockEntry,
  refreshThemeUnlocks,
  initialAccountTab,
  updateState,
  onResetDemoData,
  onOpenScoringPanel,
  onFlushCloudSave,
  onToast,
}: SidebarToolsViewsProps) {
  const activeTour = getActiveTournament(state.tournaments, state.activeTournamentId);
  const activeOnlyTournaments = activeTour ? [activeTour] : [];
  const activeTourId = activeTour?.id || '';

  // ===== EDIT POINT TABLE STATE =====
  const [ptTournamentId, setPtTournamentId] = useState<string>(activeTourId);
  const [ptGroupFilter, setPtGroupFilter] = useState<string>('ALL');
  const [editingPtRow, setEditingPtRow] = useState<
    (PointTableEntry & { teamName: string }) | null
  >(null);
  const [ptReason, setPtReason] = useState('');

  // ===== RUNRATE PREDICTOR STATE =====
  const [customRpo, setCustomRpo] = useState('9.5');
  const [calcTarget, setCalcTarget] = useState('120');
  const [calcTotalOvers, setCalcTotalOvers] = useState('10');
  const [calcCurrentRuns, setCalcCurrentRuns] = useState('45');
  const [calcOversPlayed, setCalcOversPlayed] = useState('4.3');

  // ===== PLAYER POSITION STATE =====
  const [posTab, setPosTab] = useState<'batting' | 'fielding'>('batting');
  const [posTeamFilter, setPosTeamFilter] = useState<string>('ALL');

  // ===== STATISTICS STATE =====
  const [statsTourFilter, setStatsTourFilter] = useState<string>(activeTourId);

  // ===== SETTING / ACCOUNT STATE =====
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  // ===== THEME UNLOCK STATE =====
  const [carbonQrOpen, setCarbonQrOpen] = useState(false);
  const [carbonDays, setCarbonDays] = useState<ThemeUnlockDays>(1);
  const [lightningQrOpen, setLightningQrOpen] = useState(false);
  const [starPulseDemoEvent, setStarPulseDemoEvent] = useState<{ id: number; type: string } | null>(
    null
  );
  const [starPulseDemoVariant, setStarPulseDemoVariant] = useState<'blue-pink' | 'orange-white'>(
    'blue-pink'
  );
  const [starPulseDemoMode, setStarPulseDemoMode] = useState<string>('main');

  const activeTournamentId =
    activeTourId && ptTournamentId === activeTourId ? ptTournamentId : activeTourId;
  const effectiveStatsTourId =
    activeTourId && statsTourFilter === activeTourId ? statsTourFilter : activeTourId;
  const activeTourTeams = useMemo(
    () => (activeTourId ? state.teams.filter((t) => t.tournamentId === activeTourId) : []),
    [state.teams, activeTourId]
  );
  const activeMatch = useMemo(
    () =>
      state.matches.find(
        (m) => m.id === state.activeMatchId && (!activeTourId || m.tournamentId === activeTourId)
      ) ?? state.matches.find((m) => m.tournamentId === activeTourId),
    [state.matches, state.activeMatchId, activeTourId]
  );

  const teamMap = useMemo(
    () => new Map(state.teams.map((t) => [t.id, t])),
    [state.teams]
  );

  // ================= 1. EDIT POINT TABLE =================
  if (route === 'point-table') {
    const groups = state.groups.filter(
      (g) => !activeTournamentId || g.tournamentId === activeTournamentId
    );
    const allRows = computePointTableRows(state, activeTournamentId || undefined);
    const filteredRows =
      ptGroupFilter === 'ALL'
        ? allRows
        : allRows.filter((r) => r.groupId === ptGroupFilter);

    const handleSavePtEdit = () => {
      if (!editingPtRow) return;
      const reason = ptReason.trim();
      if (!reason) {
        onToast('Please enter an audit reason for this manual points table edit.');
        return;
      }

      const nextEntry: PointTableEntry = {
        teamId: editingPtRow.teamId,
        tournamentId: editingPtRow.tournamentId,
        groupId: editingPtRow.groupId,
        played: Math.max(0, Number(editingPtRow.played) || 0),
        won: Math.max(0, Number(editingPtRow.won) || 0),
        lost: Math.max(0, Number(editingPtRow.lost) || 0),
        tied: Math.max(0, Number(editingPtRow.tied) || 0),
        nr: Math.max(0, Number(editingPtRow.nr) || 0),
        points: Number(editingPtRow.points) || 0,
        nrr: Number(Number(editingPtRow.nrr || 0).toFixed(3)),
      };

      const auditEntry: PointTableAuditEntry = {
        id: `pta_${Date.now()}`,
        timestamp: Date.now(),
        tournamentId: nextEntry.tournamentId,
        teamId: nextEntry.teamId,
        teamName: editingPtRow.teamName,
        actor: state.user.userName || state.uid,
        summary: `P:${nextEntry.played} W:${nextEntry.won} L:${nextEntry.lost} T:${nextEntry.tied} NR:${nextEntry.nr} Pts:${nextEntry.points} NRR:${nextEntry.nrr}`,
        reason,
      };

      updateState((prev) => ({
        ...prev,
        pointTableOverrides: [
          ...prev.pointTableOverrides.filter(
            (o) =>
              !(
                o.teamId === nextEntry.teamId &&
                o.tournamentId === nextEntry.tournamentId
              )
          ),
          nextEntry,
        ],
        pointTableAuditLog: [auditEntry, ...prev.pointTableAuditLog].slice(0, 50),
      }));

      setEditingPtRow(null);
      setPtReason('');
      onToast(`Points table updated for ${editingPtRow.teamName} (logged in audit history).`);
    };

    const handleResetOverrides = () => {
      updateState((prev) => ({
        ...prev,
        pointTableOverrides: prev.pointTableOverrides.filter(
          (o) => activeTournamentId && o.tournamentId !== activeTournamentId
        ),
        pointTableAuditLog: [
          {
            id: `pta_${Date.now()}`,
            timestamp: Date.now(),
            tournamentId: activeTournamentId,
            teamId: 'ALL',
            teamName: 'All Teams',
            actor: state.user.userName || state.uid,
            summary: 'Restored auto-calculated standings',
            reason: 'Manual overrides cleared',
          },
          ...prev.pointTableAuditLog,
        ].slice(0, 50),
      }));
      onToast('Manual overrides cleared — standings restored to auto-calculation.');
    };

    return (
      <div className="space-y-5">
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-lg bg-[#FFF3E0] text-[#FF8C00] flex items-center justify-center">
              <Table2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Edit Point Table
              </h2>
              <p className="text-xs text-slate-500">
                Auto-calculated from completed matches with authorized manual overrides &amp; audit trail.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeOnlyTournaments.length > 0 && (
              <select
                value={activeTournamentId}
                onChange={(e) => {
                  setPtTournamentId(e.target.value);
                  setPtGroupFilter('ALL');
                }}
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
              >
                {activeOnlyTournaments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}

            <select
              value={ptGroupFilter}
              onChange={(e) => setPtGroupFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
            >
              <option value="ALL">All Groups (Tournament-wise)</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>

            {state.pointTableOverrides.length > 0 && (
              <button
                type="button"
                onClick={handleResetOverrides}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset Auto</span>
              </button>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="wo-header text-white text-[11px] uppercase">
                <tr>
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Team</th>
                  <th className="px-3 py-3">Group</th>
                  <th className="px-3 py-3 text-right">P</th>
                  <th className="px-3 py-3 text-right">W</th>
                  <th className="px-3 py-3 text-right">L</th>
                  <th className="px-3 py-3 text-right">T</th>
                  <th className="px-3 py-3 text-right">NR</th>
                  <th className="px-3 py-3 text-right">NRR</th>
                  <th className="px-3 py-3 text-right">Pts</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-10 text-center text-slate-400">
                      No teams registered for this tournament yet. Add teams in the Team section.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row, idx) => (
                    <tr key={row.teamId} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-bold text-slate-500">{idx + 1}</td>
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {row.teamName}{' '}
                        <span className="text-xs font-normal text-slate-500">
                          ({row.teamShort})
                        </span>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-600">{row.groupName}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{row.played}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-emerald-700 font-semibold">
                        {row.won}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-red-600">
                        {row.lost}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">{row.tied}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{row.nr}</td>
                      <td className="px-3 py-3 text-right tabular-nums font-medium">
                        {row.nrr >= 0 ? `+${row.nrr.toFixed(3)}` : row.nrr.toFixed(3)}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums font-black text-[#FF8C00]">
                        {row.points}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPtRow({ ...row });
                            setPtReason('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md wo-btn-soft text-xs font-bold"
                        >
                          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Audit History */}
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
            <History className="w-4 h-4 text-[#FF8C00]" aria-hidden="true" />
            <h3 className="font-display font-bold text-sm text-slate-900">
              Points Table Audit History
            </h3>
          </div>
          {state.pointTableAuditLog.length === 0 ? (
            <p className="px-4 py-6 text-xs text-slate-400 text-center">
              No manual edits have been recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {state.pointTableAuditLog.map((log, idx) => {
                const tsMs = toSafeTimestampMs(log.timestamp, NaN);
                const formattedTs = Number.isFinite(tsMs)
                  ? new Date(tsMs).toLocaleString()
                  : '—';
                return (
                  <div
                    key={toSafeText(log.id, String(idx))}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-900">
                        {toSafeText(log.teamName, 'Team')}
                      </span>
                      <span className="text-slate-500"> · {toSafeText(log.summary, '')}</span>
                      <p className="text-slate-600 mt-0.5">
                        Reason:{' '}
                        <span className="font-medium text-slate-800">
                          {toSafeText(log.reason, '—')}
                        </span>
                      </p>
                    </div>
                    <div className="text-right text-[11px] text-slate-500">
                      <p className="font-semibold text-slate-700">
                        {toSafeText(log.actor, 'Operator')}
                      </p>
                      <p>{formattedTs}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Manual Override Modal */}
        {editingPtRow && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-md rounded-xl bg-white border border-orange-200 shadow-2xl overflow-hidden">
              <div className="wo-header text-white px-4 py-3 flex items-center justify-between">
                <h3 className="font-display font-bold text-sm text-white tracking-wide">
                  Edit Standings — {editingPtRow.teamName}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingPtRow(null)}
                  className="p-1 rounded text-white/90 hover:text-white"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <div className="p-4 space-y-3">
                <div className="grid grid-cols-3 gap-2.5">
                  {(
                    [
                      ['played', 'Played'],
                      ['won', 'Won'],
                      ['lost', 'Lost'],
                      ['tied', 'Tied'],
                      ['nr', 'No Result'],
                      ['points', 'Points'],
                    ] as const
                  ).map(([field, label]) => (
                    <div key={field}>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        {label}
                      </label>
                      <input
                        type="number"
                        value={editingPtRow[field]}
                        onChange={(e) =>
                          setEditingPtRow({
                            ...editingPtRow,
                            [field]: Number(e.target.value),
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                  ))}
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Net Run Rate (NRR)
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    value={editingPtRow.nrr}
                    onChange={(e) =>
                      setEditingPtRow({
                        ...editingPtRow,
                        nrr: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Audit Reason (Required) *
                  </label>
                  <input
                    type="text"
                    value={ptReason}
                    onChange={(e) => setPtReason(e.target.value)}
                    placeholder="e.g., Rain-affected match washout adjustment"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingPtRow(null)}
                    className="px-4 py-2 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSavePtEdit}
                    className="px-4 py-2 rounded-lg wo-btn-primary text-xs font-extrabold uppercase tracking-wider"
                  >
                    Save Override
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ================= 2. RUNRATE PREDICTOR =================
  if (route === 'runrate') {
    const inn = activeMatch ? activeMatch.innings[activeMatch.currentInningsIndex] : null;
    const batTeam = inn ? teamMap.get(inn.battingTeamId) : undefined;
    const crrNum = inn && inn.legalBalls > 0 ? (inn.runs * 6) / inn.legalBalls : 0;
    const remBalls = inn ? Math.max(0, inn.maxOvers * 6 - inn.legalBalls) : 0;
    const target =
      activeMatch && activeMatch.currentInningsIndex === 1
        ? inn?.target ?? activeMatch.innings[0].runs + 1
        : null;
    const needRuns = target !== null && inn ? Math.max(0, target - inn.runs) : null;
    const rrrNum =
      needRuns !== null && remBalls > 0 ? (needRuns * 6) / remBalls : 0;

    // Interactive Win Target Calculator
    const parseOversToBalls = (val: string) => {
      const num = Number(val) || 0;
      const whole = Math.floor(num);
      const frac = Math.round((num - whole) * 10);
      return whole * 6 + Math.min(5, Math.max(0, frac));
    };
    const tGoal = Math.max(1, Number(calcTarget) || 0);
    const tTotalBalls = Math.max(6, Math.floor((Number(calcTotalOvers) || 1) * 6));
    const tCurRuns = Math.max(0, Number(calcCurrentRuns) || 0);
    const tBowledBalls = Math.min(tTotalBalls, parseOversToBalls(calcOversPlayed));
    const tRemBalls = Math.max(0, tTotalBalls - tBowledBalls);
    const tNeed = Math.max(0, tGoal - tCurRuns);
    const tReqRr = tRemBalls > 0 ? ((tNeed * 6) / tRemBalls).toFixed(2) : '0.00';
    const tRunsPerBall = tRemBalls > 0 ? (tNeed / tRemBalls).toFixed(2) : '0.00';

    return (
      <div className="space-y-5">
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-lg bg-[#FFF3E0] text-[#FF8C00] flex items-center justify-center">
              <Calculator className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Live Runrate Predictor
              </h2>
              <p className="text-xs text-slate-500">
                {activeMatch
                  ? `${activeMatch.matchLabel} · ${batTeam?.name || 'Batting Team'} (${inn?.runs}/${inn?.wickets} in ${formatOvers(inn?.legalBalls ?? 0)} ov)`
                  : 'Create and start a match to view live match projections, or use the Win Target Calculator below.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Current RR', value: crrNum.toFixed(2) },
              {
                label: 'Required RR',
                value: target !== null ? rrrNum.toFixed(2) : '--',
              },
              {
                label: 'Projected @ CRR',
                value: inn ? String(Math.round(inn.runs + (remBalls / 6) * crrNum)) : '0',
              },
              { label: 'Target', value: target !== null ? String(target) : '--' },
              {
                label: 'Runs Required',
                value: needRuns !== null ? String(needRuns) : '--',
              },
              { label: 'Balls Remaining', value: String(remBalls) },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-center"
              >
                <p className="text-[11px] font-bold uppercase text-slate-500">
                  {kpi.label}
                </p>
                <p className="font-display font-black text-2xl text-[#FF8C00] mt-1 tabular-nums">
                  {kpi.value}
                </p>
              </div>
            ))}
          </div>

          {inn && (
            <div className="pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Projected Final Score by Run Rate
                </h3>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-500 font-semibold">Custom RPO:</span>
                  <input
                    type="number"
                    step="0.5"
                    value={customRpo}
                    onChange={(e) => setCustomRpo(e.target.value)}
                    className="w-20 px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-bold"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {[6, 8, 10, 12, Number(customRpo) || 9.5].map((rpo, i) => (
                  <div
                    key={i}
                    className="rounded-lg bg-[#FFF3E0] border border-[#FF8C00]/30 p-3 text-center"
                  >
                    <p className="text-[11px] font-bold text-[#FF8C00]">
                      @ {rpo.toFixed(1)} RPO
                    </p>
                    <p className="font-display font-black text-xl text-slate-900 mt-0.5 tabular-nums">
                      {Math.round(inn.runs + (remBalls / 6) * rpo)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Interactive Win Target Calculator */}
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs p-5 space-y-4">
          <h3 className="font-display font-bold text-base text-slate-900">
            Win Target Calculator
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Target Runs
              </label>
              <input
                type="number"
                min={1}
                value={calcTarget}
                onChange={(e) => setCalcTarget(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Total Match Overs
              </label>
              <input
                type="number"
                min={1}
                value={calcTotalOvers}
                onChange={(e) => setCalcTotalOvers(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Current Runs
              </label>
              <input
                type="number"
                min={0}
                value={calcCurrentRuns}
                onChange={(e) => setCalcCurrentRuns(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Overs Completed (e.g. 4.3)
              </label>
              <input
                type="text"
                value={calcOversPlayed}
                onChange={(e) => setCalcOversPlayed(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-bold text-slate-500">RUNS NEEDED</p>
              <p className="text-xl font-black text-red-600 tabular-nums">{tNeed}</p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-bold text-slate-500">BALLS LEFT</p>
              <p className="text-xl font-black text-slate-900 tabular-nums">{tRemBalls}</p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-bold text-slate-500">REQUIRED RUN RATE</p>
              <p className="text-xl font-black text-[#FF8C00] tabular-nums">{tReqRr}</p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-bold text-slate-500">RUNS / BALL</p>
              <p className="text-xl font-black text-emerald-700 tabular-nums">
                {tRunsPerBall}
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ================= 3. PLAYER POSITION =================
  if (route === 'player-position') {
    const positionRows = activeTourId
      ? computePlayerBattingPositions(state, activeTourId).filter(
          (row) => posTeamFilter === 'ALL' || row.teamId === posTeamFilter
        )
      : [];

    const allPlayers = activeTourTeams.flatMap((t) =>
      t.players.map((p) => ({ ...p, teamShort: t.shortName }))
    );

    return (
      <div className="space-y-4">
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-lg bg-[#FFF3E0] text-[#FF8C00] flex items-center justify-center">
              <Crosshair className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Player Position
              </h2>
              <p className="text-xs text-slate-500">
                Auto-generated batting position performance table and live fielding chart.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPosTab('batting')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold ${
                posTab === 'batting'
                  ? 'wo-btn-active text-white'
                  : 'wo-btn-secondary'
              }`}
            >
              Batting Positions
            </button>
            <button
              type="button"
              onClick={() => setPosTab('fielding')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold ${
                posTab === 'fielding'
                  ? 'wo-btn-active text-white'
                  : 'wo-btn-secondary'
              }`}
            >
              Fielding Chart
            </button>
          </div>
        </div>

        {posTab === 'batting' ? (
          <div className="rounded-xl bg-white border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700">
                Auto-Generated from Saved Match Scorecards
              </span>
              <select
                value={posTeamFilter}
                onChange={(e) => setPosTeamFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
              >
                <option value="ALL">All Teams</option>
                {activeTourTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="wo-header text-white text-[11px] uppercase">
                  <tr>
                    <th className="px-4 py-3">Team</th>
                    <th className="px-4 py-3">Player</th>
                    <th className="px-3 py-3 text-center">Batting Position</th>
                    <th className="px-3 py-3 text-right">Innings</th>
                    <th className="px-3 py-3 text-right">Runs</th>
                    <th className="px-3 py-3 text-right">Balls</th>
                    <th className="px-3 py-3 text-right">Average</th>
                    <th className="px-4 py-3 text-right">Strike Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {positionRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                        No batting data recorded yet. Score deliveries in the Scoring Dashboard to populate batting positions automatically.
                      </td>
                    </tr>
                  ) : (
                    positionRows.map((row) => (
                      <tr key={row.key} className="hover:bg-slate-50">
                        <td className="px-4 py-3 text-slate-600 font-medium">
                          {row.teamName}
                        </td>
                        <td className="px-4 py-3 font-bold text-slate-900">
                          {row.playerName}
                        </td>
                        <td className="px-3 py-3 text-center">
                          <span className="px-2.5 py-0.5 rounded bg-[#FFF3E0] text-[#FF8C00] font-bold text-xs">
                            #{row.battingPosition}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">{row.innings}</td>
                        <td className="px-3 py-3 text-right font-bold text-slate-900 tabular-nums">
                          {row.runs}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">{row.balls}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{row.average}</td>
                        <td className="px-4 py-3 text-right font-semibold text-[#FF8C00] tabular-nums">
                          {row.strikeRate}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl bg-white border border-slate-200 shadow-xs p-5 flex flex-col items-center justify-center">
              <svg viewBox="0 0 260 220" className="w-full max-w-sm">
                <ellipse
                  cx="130"
                  cy="110"
                  rx="118"
                  ry="100"
                  fill="#15803D"
                  stroke="#0F172A"
                  strokeWidth="2"
                />
                <circle
                  cx="130"
                  cy="110"
                  r="52"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeDasharray="4 4"
                  opacity="0.7"
                />
                <rect x="125" y="92" width="10" height="36" rx="2" fill="#E5C07B" />
                {state.fieldPositions.map((spot) => (
                  <g key={spot.id}>
                    <circle
                      cx={spot.x * 2.6}
                      cy={spot.y * 2.2}
                      r="5.5"
                      fill="#FACC15"
                      stroke="#0F172A"
                      strokeWidth="1.5"
                    />
                    <text
                      x={spot.x * 2.6}
                      y={spot.y * 2.2 - 8}
                      textAnchor="middle"
                      fontSize="7.5"
                      fill="#FFFFFF"
                      fontWeight="700"
                    >
                      {spot.label}
                    </text>
                  </g>
                ))}
              </svg>
            </div>

            <div className="rounded-xl bg-white border border-slate-200 shadow-xs p-4 space-y-2.5">
              <h3 className="font-display font-bold text-sm text-slate-900">
                Assign Fielders (Syncs to Overlay)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-96 overflow-y-auto pr-1">
                {state.fieldPositions.map((spot) => (
                  <div
                    key={spot.id}
                    className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1"
                  >
                    <label className="block text-[11px] font-bold text-[#FF8C00]">
                      {spot.label}
                    </label>
                    <select
                      value={spot.playerId || ''}
                      onChange={(e) => {
                        const val = e.target.value || null;
                        updateState((prev) => ({
                          ...prev,
                          fieldPositions: prev.fieldPositions.map((fp) =>
                            fp.id === spot.id ? { ...fp, playerId: val } : fp
                          ),
                        }));
                      }}
                      className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs bg-white"
                    >
                      <option value="">-- Unassigned --</option>
                      {allPlayers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.teamShort})
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ================= 4. THEME SETUP (LIGHTNING · CARBON RED PRO · ISPL) =================
  if (route === 'theme') {
    const customColors = state.user.customThemeColors;
    const hasCarbonEarlyAccess =
      hasCarbonRedEarlyAccess(themeUnlockUserId) ||
      hasCarbonRedEarlyAccess(roomUserId) ||
      hasCarbonRedEarlyAccess(state.uid);
    const carbonCustomPrice = hasCarbonEarlyAccess
      ? null
      : (getCustomThemeFixedPriceInr(themeUnlockUserId, 'carbon-red-pro') ??
          getCustomThemeFixedPriceInr(roomUserId, 'carbon-red-pro') ??
          getCustomThemeFixedPriceInr(state.uid, 'carbon-red-pro'));
    const lightningCustomPrice =
      getCustomThemeFixedPriceInr(themeUnlockUserId, 'lightning-pro') ??
      getCustomThemeFixedPriceInr(roomUserId, 'lightning-pro') ??
      getCustomThemeFixedPriceInr(state.uid, 'lightning-pro');
    const isCarbonRedUnlocked =
      hasCarbonEarlyAccess || (isThemeUnlocked ? isThemeUnlocked('carbon-red-pro') : false);
    const isLightningUnlocked =
      lightningCustomPrice === null || (isThemeUnlocked ? isThemeUnlocked('lightning-pro') : false);
    const carbonRedEntry = getThemeUnlockEntry ? getThemeUnlockEntry('carbon-red-pro') : null;
    const lightningEntry = getThemeUnlockEntry ? getThemeUnlockEntry('lightning-pro') : null;
    const resolvedThemeUserId = themeUnlockUserId || roomUserId || state.uid;
    const hasIsplAccess =
      hasIsplThemeAccess(themeUnlockUserId) ||
      hasIsplThemeAccess(roomUserId) ||
      hasIsplThemeAccess(state.uid);
    const hasStarPulseAccess =
      hasStarPulseThemeAccess(themeUnlockUserId) ||
      hasStarPulseThemeAccess(roomUserId) ||
      hasStarPulseThemeAccess(state.uid);
    const hasAnyCustomPricing = carbonCustomPrice !== null || lightningCustomPrice !== null;
    const effectiveActiveThemeId: OverlayThemeId =
      (state.user.userTheme === 'carbon-red-pro' && !isCarbonRedUnlocked) ||
      (state.user.userTheme === 'ispl-pro' && !hasIsplAccess) ||
      (state.user.userTheme === 'star-pulse-pro' && !hasStarPulseAccess)
        ? isLightningUnlocked
          ? 'lightning-pro'
          : state.user.userTheme
        : state.user.userTheme;
    const activePalette = getThemePalette(effectiveActiveThemeId, customColors);
    const isActiveThemeActuallyUnlocked =
      effectiveActiveThemeId === 'carbon-red-pro'
        ? isCarbonRedUnlocked
        : effectiveActiveThemeId === 'lightning-pro'
          ? isLightningUnlocked
          : effectiveActiveThemeId === 'star-pulse-pro'
            ? hasStarPulseAccess
            : hasIsplAccess;
    const unlockedCount = BROADCAST_THEMES.filter((t) => {
      if (t.id === 'carbon-red-pro') return isCarbonRedUnlocked;
      if (t.id === 'lightning-pro') return isLightningUnlocked;
      if (t.id === 'ispl-pro') return hasIsplAccess;
      if (t.id === 'star-pulse-pro') return hasStarPulseAccess;
      return true;
    }).length;
    const safeRefreshUnlocks =
      refreshThemeUnlocks ?? (async () => ({}) as UserUnlockedThemesMap);

    const applyThemeNow = (themeId: OverlayThemeId, themeName: string) => {
      if (themeId === 'carbon-red-pro' && !isCarbonRedUnlocked) {
        setCarbonQrOpen(true);
        onToast(`Unlock Carbon Red Pro for ₹${CARBON_RED_PRICE_PER_DAY_INR}/day to apply it live.`);
        return;
      }
      if (themeId === 'lightning-pro' && !isLightningUnlocked) {
        setLightningQrOpen(true);
        onToast(`Unlock Lightning Premier for ₹${lightningCustomPrice} to apply it live.`);
        return;
      }
      if (themeId === 'ispl-pro' && !hasIsplAccess) {
        onToast('ISPL Theme is Coming Soon (Early Access only).');
        return;
      }
      if (themeId === 'star-pulse-pro' && !hasStarPulseAccess) {
        onToast('IPL 25 is currently Work In Progress.');
        return;
      }
      updateState((prev) => ({
        ...prev,
        user: {
          ...prev.user,
          userTheme: themeId,
          customThemeColors: {
            ...prev.user.customThemeColors,
            enabled: false,
          },
        },
        overlay: {
          ...prev.overlay,
          bottomScoreMode:
            prev.overlay.bottomScoreMode === 'EMPTY'
              ? 'Score'
              : prev.overlay.bottomScoreMode,
        },
      }));
      onToast(`Theme applied live: ${themeName} (synced to OBS / vMix overlay).`);
    };

    const previewLightningBalls = [
      { id: 'lp-b1', label: 'W', isBoundary4: false, isBoundary6: false, isWicket: true, isExtra: false },
      { id: 'lp-b2', label: '0', isBoundary4: false, isBoundary6: false, isWicket: false, isExtra: false },
    ];

    return (
      <div className="rounded-2xl bg-[#040B2D] border border-[#3B82F6]/35 p-4 sm:p-6 space-y-6 text-white shadow-[0_20px_60px_rgba(2,6,28,0.65)]">
        {/* Deep Midnight Navy & Electric Royal Blue Header */}
        <div className="relative rounded-xl bg-[#071240] border border-[#3B82F6]/30 overflow-hidden">
          <div
            className="h-1 w-full"
            style={{
              background:
                'linear-gradient(90deg, #DC2626 0%, #F59E0B 45%, #1A75FF 100%)',
            }}
          />
          <div className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[#0A1852] border border-[#3B82F6]/45 text-[#60A5FA] flex items-center justify-center shrink-0">
                <Palette className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#60A5FA]">
                  Star Event Live · Broadcast Themes
                </p>
                <h2 className="font-display font-extrabold text-lg sm:text-xl text-white mt-0.5">
                  Scoreboard Themes
                </h2>
                <p className="text-xs text-white/85 mt-1">
                  {hasCarbonEarlyAccess ? (
                    <>
                      <span className="text-emerald-400 font-bold">Lightning Premier Theme</span> is{' '}
                      <span className="text-emerald-400 font-bold">
                        {lightningCustomPrice !== null
                          ? `₹${lightningCustomPrice}`
                          : hasIsplAccess
                            ? 'Free Early Access'
                            : '100% Free & Unlocked'}
                      </span>
                      .{' '}
                      <span className="text-sky-300 font-bold">Carbon Red Pro Theme (Black)</span> is{' '}
                      <span className="text-emerald-400 font-bold">Free Early Access</span>.{' '}
                      <span className="text-zinc-200 font-bold">ISPL</span> is{' '}
                      <span className="text-sky-300 font-bold">
                        {hasIsplAccess ? 'Free Early Access' : 'Coming Soon'}
                      </span>
                      .
                    </>
                  ) : hasAnyCustomPricing ? (
                    <>
                      <span className="text-[#FBBF24] font-bold">Carbon Red Pro Theme (Black)</span> is{' '}
                      <span className="text-[#FBBF24] font-bold">
                        ₹{CARBON_RED_PRICE_PER_DAY_INR} / Day
                      </span>
                      .{' '}
                      <span className="text-sky-300 font-bold">Lightning Premier Theme</span> is{' '}
                      <span className="text-emerald-400 font-bold">
                        {lightningCustomPrice !== null ? `₹${lightningCustomPrice}` : 'Free'}
                      </span>
                      .{' '}
                      <span className="text-zinc-200 font-bold">ISPL</span> is{' '}
                      <span className="text-sky-300 font-bold">
                        {hasIsplAccess ? 'Early Access (Unlocked)' : 'Coming Soon'}
                      </span>
                      .
                    </>
                  ) : (
                    <>
                      <span className="text-emerald-400 font-bold">Lightning Premier Theme</span> is{' '}
                      <span className="text-emerald-400 font-bold">100% Free &amp; Unlocked</span>.{' '}
                      <span className="text-[#FBBF24] font-bold">Carbon Red Pro Theme (Black)</span> is{' '}
                      <span className="text-[#FBBF24] font-bold">₹{CARBON_RED_PRICE_PER_DAY_INR} / Day</span> — instant auto-unlock via UPI / Razorpay.{' '}
                      <span className="text-zinc-200 font-bold">ISPL</span> is{' '}
                      <span className="text-sky-300 font-bold">Coming Soon</span>.
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div className="px-3.5 py-2 rounded-lg bg-[#050E36] border border-[#3B82F6]/35">
                <span className="block text-[10px] uppercase tracking-wider text-white/75 font-semibold">
                  Active On Overlay
                </span>
                <span className="font-display font-bold text-[#60A5FA]">
                  {isActiveThemeActuallyUnlocked ? activePalette.name : 'Locked'}
                </span>
              </div>
              <div className="px-3.5 py-2 rounded-lg bg-[#050E36] border border-[#3B82F6]/30">
                <span className="block text-[10px] uppercase tracking-wider text-white/75 font-semibold">
                  Unlocked Themes
                </span>
                <span className="font-display font-bold text-emerald-400 tabular-nums">
                  {unlockedCount} / {BROADCAST_THEMES.length} Active
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Scoreboard Theme Cards Grid */}
        <div className="space-y-5">
          {BROADCAST_THEMES.map((theme) => {
            const isLightningPro = theme.id === 'lightning-pro';
            const isCarbonRedPro = theme.id === 'carbon-red-pro';
            const isIsplPro = theme.id === 'ispl-pro';
            const isStarPulsePro = theme.id === 'star-pulse-pro';
            const isLocked =
              (isCarbonRedPro && !isCarbonRedUnlocked) ||
              (isLightningPro && !isLightningUnlocked) ||
              (isIsplPro && !hasIsplAccess) ||
              (isStarPulsePro && !hasStarPulseAccess);
            const isAppliedLive = !isLocked && effectiveActiveThemeId === theme.id;

            return (
              <div
                key={theme.id}
                className={`rounded-xl border overflow-hidden flex flex-col transition-all ${
                  isStarPulsePro
                    ? isAppliedLive
                      ? 'bg-[#081226] border-[#E8B92C] shadow-[0_0_30px_rgba(22,101,218,0.4)]'
                      : 'bg-[#081226] border-[#1665DA]/60 hover:border-[#E8B92C]/85 shadow-[0_12px_36px_rgba(0,0,0,0.65)]'
                    : isIsplPro
                      ? isAppliedLive
                        ? 'bg-[#121316] border-white/80 shadow-[0_0_28px_rgba(255,255,255,0.22)]'
                        : 'bg-[#121316] border-zinc-500/55 hover:border-zinc-300/80 shadow-[0_12px_36px_rgba(0,0,0,0.62)]'
                      : isCarbonRedPro
                        ? isAppliedLive
                          ? 'bg-[#09090D] border-[#F59E0B] shadow-[0_0_30px_rgba(220,38,38,0.34)]'
                          : 'bg-[#09090D] border-[#DC2626]/55 hover:border-[#F59E0B]/80 shadow-[0_12px_36px_rgba(0,0,0,0.65)]'
                        : isAppliedLive
                          ? 'bg-[#071240] border-[#1A75FF] shadow-[0_0_28px_rgba(26,117,255,0.28)]'
                          : 'bg-[#071240] border-[#3B82F6]/50 hover:border-[#60A5FA]'
                }`}
              >
                {isCarbonRedPro && (
                  <div
                    className="h-1 w-full"
                    style={{
                      background:
                        'linear-gradient(90deg, #DC2626 0%, #F59E0B 50%, #DC2626 100%)',
                    }}
                  />
                )}
                {isIsplPro && (
                  <div
                    className="h-1 w-full"
                    style={{
                      background:
                        'linear-gradient(90deg, #3F3F46 0%, #E4E4E7 50%, #3F3F46 100%)',
                    }}
                  />
                )}
                {isStarPulsePro && (
                  <div
                    className="h-1 w-full"
                    style={{
                      background:
                        'linear-gradient(90deg, #1665DA 0%, #000000 50%, #E8B92C 100%)',
                    }}
                  />
                )}

                {/* Top Metadata Strip */}
                <div
                  className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${
                    isStarPulsePro
                      ? 'bg-[#0B1730] border-[#1665DA]/45'
                      : isIsplPro
                        ? 'bg-[#1B1C20] border-zinc-600/45'
                        : isCarbonRedPro
                          ? 'bg-[#111116] border-red-900/50'
                          : 'bg-[#050E36] border-[#3B82F6]/25'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isStarPulsePro
                          ? isLocked
                            ? 'bg-orange-400'
                            : 'bg-emerald-400'
                          : isIsplPro
                            ? isLocked
                              ? 'bg-sky-400'
                              : 'bg-emerald-400'
                            : isLocked
                              ? 'bg-amber-400'
                              : 'bg-emerald-400'
                      }`}
                    />
                    <h3 className="font-display font-extrabold text-sm sm:text-base text-white tracking-wide truncate">
                      {theme.name}
                    </h3>
                    <span className="text-[11px] font-mono text-white/60 hidden sm:inline">
                      {theme.id}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 text-xs">
                    {isStarPulsePro ? (
                      hasStarPulseAccess ? (
                        <>
                          <span className="font-bold text-orange-300 uppercase tracking-wider text-[11px]">
                            Free Early Access
                          </span>
                          <span className="inline-flex items-center gap-1.5 font-bold text-emerald-400">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                            Unlocked
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="font-bold text-orange-300 uppercase tracking-wider text-[11px]">
                            Work In Progress
                          </span>
                          <span className="inline-flex items-center gap-1.5 font-bold text-zinc-300">
                            <Lock className="w-3.5 h-3.5 text-orange-300" aria-hidden="true" />
                            Locked
                          </span>
                        </>
                      )
                    ) : isIsplPro ? (
                      hasIsplAccess ? (
                        <>
                          <span className="font-bold text-sky-300 uppercase tracking-wider text-[11px]">
                            Free Early Access
                          </span>
                          <span className="inline-flex items-center gap-1.5 font-bold text-emerald-400">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                            Unlocked
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="font-bold text-sky-300 uppercase tracking-wider text-[11px]">
                            Coming Soon
                          </span>
                          <span className="inline-flex items-center gap-1.5 font-bold text-zinc-300">
                            <Lock className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                            Locked
                          </span>
                        </>
                      )
                    ) : isCarbonRedPro ? (
                      hasCarbonEarlyAccess ? (
                        <>
                          <span className="font-bold text-sky-300 uppercase tracking-wider text-[11px]">
                            Free Early Access
                          </span>
                          <span className="inline-flex items-center gap-1.5 font-bold text-emerald-400">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                            Unlocked
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="font-bold text-[#FBBF24] uppercase tracking-wider text-[11px]">
                            ₹{CARBON_RED_PRICE_PER_DAY_INR} / Day
                          </span>
                          {isLocked ? (
                            <span className="inline-flex items-center gap-1.5 font-bold text-amber-300">
                              <Lock className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                              {themeUnlockLoading ? 'Checking...' : 'Locked'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-400">
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                              Unlocked
                            </span>
                          )}
                        </>
                      )
                    ) : lightningCustomPrice !== null ? (
                      <>
                        <span className="font-bold text-[#FBBF24] uppercase tracking-wider text-[11px]">
                          ₹{lightningCustomPrice}
                        </span>
                        {isLocked ? (
                          <span className="inline-flex items-center gap-1.5 font-bold text-amber-300">
                            <Lock className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                            {themeUnlockLoading ? 'Checking...' : 'Locked'}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 font-bold text-emerald-400">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                            Unlocked
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="font-bold text-emerald-400 uppercase tracking-wider text-[11px]">
                          {hasCarbonEarlyAccess && hasIsplAccess ? 'Free Early Access' : 'Free'}
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-bold text-emerald-400">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                          Unlocked
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Live Broadcast Scoreboard Preview Stage (isolated from dashboard theme overrides) */}
                <div
                  data-scoreboard-preview="true"
                  className="p-3.5 sm:p-4"
                  style={{
                    background: isStarPulsePro
                      ? 'linear-gradient(135deg, #17100B 0%, #241811 55%, #0D0F17 100%)'
                      : isIsplPro
                        ? 'linear-gradient(135deg, #16171A 0%, #27282D 55%, #0F1013 100%)'
                        : isLightningPro
                          ? 'linear-gradient(135deg, #0D1633 0%, #172554 55%, #0A1128 100%)'
                          : 'linear-gradient(135deg, #09090D 0%, #16161D 55%, #060609 100%)',
                  }}
                >
                  {isStarPulsePro ? (
                    <div className="w-full space-y-2.5">
                      <div className="relative w-full overflow-hidden rounded-lg" style={{ minHeight: 150, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {starPulseDemoMode === 'main' && (
                          <StarPulseScoreboardBar
                            batTeamName="IND"
                            batTeamCode="IND"
                            bowlTeamName="AUS"
                            bowlTeamCode="AUS"
                            runs={0}
                            wickets={0}
                            oversText="0.0"
                            maxOvers={20}
                            projectedScore={0}
                            inningsNumber={1}
                            crr="0.00"
                            batter1Name="PAPYA"
                            batter1Runs={0}
                            batter1Balls={0}
                            batter2Name="SURAJ"
                            batter2Runs={0}
                            batter2Balls={0}
                            strikerIndex={1}
                            bowlerName="CRUSHYY"
                            bowlerFigs="0-0"
                            bowlerOvers="0.0"
                            balls={[
                              { id: 'sp-1', label: '0' },
                              { id: 'sp-2', label: '0', isExtra: true },
                              { id: 'sp-3', label: '0' },
                            ]}
                            tournamentName="IPL 25"
                            tossText="TOSS"
                            brandTitle={(state.user.channelTitle || 'STAR EVENT LIVE').toUpperCase()}
                            colorVariant={starPulseDemoVariant}
                            activeEvent={starPulseDemoEvent}
                            compact
                          />
                        )}
                        {starPulseDemoMode === 'last15' && (
                          <StarPulseLast15BallsStrip
                            balls={[
                              { id: 'l1', label: '1' },
                              { id: 'l2', label: 'W', isWicket: true },
                              { id: 'l3', label: '0' },
                              { id: 'l4', label: '1' },
                              { id: 'l5', label: '4', isBoundary4: true },
                              { id: 'l6', label: '0' },
                              { id: 'l7', label: '2' },
                              { id: 'l8', label: '6', isBoundary6: true },
                              { id: 'l9', label: '1' },
                              { id: 'l10', label: '0' },
                              { id: 'l11', label: 'W', isWicket: true },
                              { id: 'l12', label: '1' },
                              { id: 'l13', label: '0' },
                              { id: 'l14', label: '4', isBoundary4: true },
                              { id: 'l15', label: '1' },
                            ]}
                            scoreText="58-1"
                            oversText="0.5"
                            summaryText="LAST 15 BALLS: 21/1 (RR: 8.40)"
                            colorVariant={starPulseDemoVariant}
                          />
                        )}
                        {starPulseDemoMode === 'wicket' && (
                          <div className="relative w-full h-[180px]">
                            <StarPulseLastWicketCard
                              batterName="PAPYA"
                              dismissalText="C SURAJ B CRUSHYY"
                              runs={34}
                              balls={18}
                              fours={3}
                              sixes={2}
                              sr="188.9"
                              fowText="58-1 (0.5 OV)"
                              bowlerName="CRUSHYY"
                              bowlerFigs="1-16 (0.5)"
                              colorVariant={starPulseDemoVariant}
                            />
                          </div>
                        )}
                        {starPulseDemoMode === 'bowler' && (
                          <div className="relative w-full h-[180px]">
                            <StarPulseLastBowlerCard
                              bowlerName="CRUSHYY"
                              bowlingStyle="RIGHT-ARM FAST"
                              wickets={1}
                              runs={16}
                              overs="0.5"
                              maidens={0}
                              economy="19.20"
                              dots={1}
                              recentBalls={[
                                { id: 'b1', label: '1' },
                                { id: 'b2', label: '4', isBoundary4: true },
                                { id: 'b3', label: 'WD', isExtra: true },
                                { id: 'b4', label: '6', isBoundary6: true },
                                { id: 'b5', label: 'W', isWicket: true },
                                { id: 'b6', label: '0' },
                              ]}
                              colorVariant={starPulseDemoVariant}
                            />
                          </div>
                        )}
                        {starPulseDemoMode === 'needbox' && (
                          <div className="relative w-full h-[180px]">
                            <StarPulseNeedBoxCard
                              needRuns={59}
                              needBalls={55}
                              target={117}
                              reqRr="6.44"
                              crr="11.60"
                              scoreText="58-1"
                              colorVariant={starPulseDemoVariant}
                            />
                          </div>
                        )}
                        {starPulseDemoMode === 'bottomneed' && (
                          <StarPulseBottomNeedStrip
                            batTeam={{
                              id: 'demo-akash',
                              tournamentId: 'demo',
                              name: 'AKASH XI',
                              shortName: 'AKASH XI',
                              place: '',
                              colorTag: 'Blue',
                              customColor: '#1665DA',
                              players: [],
                            }}
                            bowlTeam={{
                              id: 'demo-asif',
                              tournamentId: 'demo',
                              name: 'ASIF XI',
                              shortName: 'ASIF XI',
                              place: '',
                              colorTag: 'Royal_purple',
                              customColor: '#9B00BA',
                              players: [],
                            }}
                            runs={48}
                            wickets={4}
                            oversText="3.5"
                            maxOvers={5}
                            batter1Name="AJAY DODDI"
                            batter1Runs={1}
                            batter1Balls={1}
                            batter2Name="MANOJ"
                            batter2Runs={16}
                            batter2Balls={5}
                            strikerIndex={2}
                            needRuns={8}
                            needBalls={7}
                            target={56}
                            reqRr="6.86"
                            crr="12.52"
                            tournamentName="IPL 25 PREMIER LEAGUE"
                            colorVariant={starPulseDemoVariant}
                          />
                        )}
                        {starPulseDemoMode === 'toss' && (
                          <StarPulseTossUpdateStrip
                            tossWinnerName="SARA XI"
                            decision="BAT"
                            matchLabel="FINAL"
                            noteText="1ST INN · 10 OV"
                            colorVariant={starPulseDemoVariant}
                          />
                        )}
                        {starPulseDemoMode === 'versus' && (
                          <StarPulseVersusStrip
                            matchLabel="FINAL"
                            tournamentName="STAR PREMIER LEAGUE"
                            venueText="STAR ARENA"
                            colorVariant={starPulseDemoVariant}
                          />
                        )}
                        {starPulseDemoMode === 'tournament' && (
                          <StarPulseTournamentBanner
                            tournamentName="STAR PREMIER LEAGUE"
                            seasonText="2026"
                            matchLabel="FINAL"
                            teamsText="SXI VS NER"
                            venueText="STAR ARENA"
                            colorVariant={starPulseDemoVariant}
                          />
                        )}
                        {starPulseDemoMode === 'result' && (
                          <StarPulseResultStrip
                            team1Score="116-5 (10.0)"
                            team2Score="119-3 (9.2)"
                            headline="SARA XI WON BY 7 WICKETS"
                            potmShort="POTM: PAPYA 34 (18)"
                            colorVariant={starPulseDemoVariant}
                          />
                        )}
                        {starPulseDemoMode === 'sixes' && (
                          <StarPulseMatchSixesStrip
                            kind="SIXES"
                            team1Count={6}
                            team2Count={4}
                            topHitters={[
                              { name: 'PAPYA', count: 3 },
                              { name: 'SURAJ', count: 2 },
                            ]}
                            colorVariant={starPulseDemoVariant}
                          />
                        )}
                        {starPulseDemoMode === 'partnership' && (
                          <StarPulsePartnershipStrip
                            batter1Name="PAPYA"
                            batter1Runs={34}
                            batter1Balls={18}
                            batter2Name="SURAJ"
                            batter2Runs={21}
                            batter2Balls={13}
                            partnershipRuns={55}
                            partnershipBalls={31}
                            subtitle="SXI 58-1 (0.5) • PROJ 116"
                            colorVariant={starPulseDemoVariant}
                          />
                        )}
                        {starPulseDemoMode === 'potm' && (
                          <StarPulsePlayerOfMatchStrip
                            playerName="PAPYA"
                            teamName="SARA XI"
                            mainStat="34 (18)"
                            subStats="4s: 3 · 6s: 2 · SR: 188.9"
                            matchLabel="FINAL"
                            colorVariant={starPulseDemoVariant}
                          />
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                        <div className="flex flex-wrap items-center gap-1">
                          {[
                            { id: 'main', label: 'Score' },
                            { id: 'last15', label: 'Last 15' },
                            { id: 'wicket', label: 'Wicket' },
                            { id: 'bowler', label: 'Bowler' },
                            { id: 'needbox', label: 'Need Box' },
                            { id: 'bottomneed', label: 'Need' },
                            { id: 'toss', label: 'Toss' },
                            { id: 'versus', label: 'VS' },
                            { id: 'tournament', label: 'Tour' },
                            { id: 'result', label: 'Result' },
                            { id: 'sixes', label: "6's" },
                            { id: 'partnership', label: 'P-Ship' },
                            { id: 'potm', label: 'POTM' },
                          ].map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setStarPulseDemoMode(opt.id)}
                              className={`px-1.5 py-0.5 rounded font-bold uppercase tracking-wide border cursor-pointer transition-colors ${
                                starPulseDemoMode === opt.id
                                  ? 'bg-[#F5C542] text-[#050A14] border-[#FFF3B0]'
                                  : 'bg-white/10 hover:bg-white/20 text-white/85 border-white/15'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          {starPulseDemoMode !== 'main' && (
                            <button
                              type="button"
                              onClick={() =>
                                setStarPulseDemoVariant((v) =>
                                  v === 'blue-pink' ? 'orange-white' : 'blue-pink'
                                )
                              }
                              className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-white/90 font-bold uppercase tracking-wider border border-white/20 cursor-pointer"
                            >
                              {starPulseDemoVariant === 'blue-pink'
                                ? 'Strips: Blue / Pink'
                                : 'Strips: Orange / White'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setStarPulseDemoMode('main');
                              setStarPulseDemoEvent({ id: Date.now(), type: 'FOUR' });
                            }}
                            className="px-2 py-1 rounded bg-[#EAB308] hover:bg-[#F5C542] text-[#050A14] font-extrabold uppercase tracking-wider cursor-pointer"
                          >
                            Demo 4
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setStarPulseDemoMode('main');
                              setStarPulseDemoEvent({ id: Date.now(), type: 'SIX' });
                            }}
                            className="px-2 py-1 rounded bg-white text-[#004BA0] hover:bg-blue-50 font-extrabold uppercase tracking-wider cursor-pointer"
                          >
                            Demo 6
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setStarPulseDemoMode('main');
                              setStarPulseDemoEvent({ id: Date.now(), type: 'FREE HIT' });
                            }}
                            className="px-2 py-1 rounded bg-[#1665DA] hover:bg-[#1D74F0] text-white font-extrabold uppercase tracking-wider cursor-pointer"
                          >
                            Demo Free Hit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setStarPulseDemoMode('main');
                              setStarPulseDemoEvent({ id: Date.now(), type: 'WICKET' });
                            }}
                            className="px-2 py-1 rounded bg-[#DC2626] hover:bg-[#EF4444] text-white font-extrabold uppercase tracking-wider cursor-pointer"
                          >
                            Demo Wicket
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : isIsplPro ? (
                    <div className="w-full flex items-center justify-center">
                      <img
                        src="/assets/ispl/ispl-preview-exact.png"
                        alt="ISPL Scoreboard Design"
                        className="w-full h-auto block select-none pointer-events-none"
                      />
                    </div>
                  ) : isLightningPro ? (
                    <LightningProScoreboardBar
                      batTeamName="MAMDAPURWADI"
                      batTeamCode="MDPW"
                      bowlTeamName="PETARWADI"
                      bowlTeamCode="PTRWD"
                      runs={0}
                      wickets={0}
                      oversText="0.0"
                      maxOvers={20}
                      batter1Name="PAPPYA"
                      batter1Runs={0}
                      batter1Balls={0}
                      batter2Name="SURAJ"
                      batter2Runs={0}
                      batter2Balls={0}
                      strikerIndex={1}
                      bowlerName="CRUSHYY"
                      bowlerFigs="0 - 0"
                      bowlerOvers="0.0"
                      balls={previewLightningBalls}
                      showBalls
                      crr="8.40"
                      rrr="9.20"
                      target={65}
                      topHoodText="CRR 8.40 • RR 9.20 • TARGET 65"
                      bottomTickerText="NEED 28 RUNS FROM 18 BALLS"
                      compact
                    />
                  ) : (
                    <CarbonRedScoreboardBar
                      batTeamName="SARA XI"
                      batTeamCode="SXI"
                      bowlTeamName="NERAL ROYALS"
                      bowlTeamCode="NER"
                      runs={58}
                      wickets={1}
                      oversText="0.5"
                      maxOvers={10}
                      inningsNumber={1}
                      projectedScore={116}
                      crr="11.60"
                      batter1Name="PAPYA"
                      batter1Runs={34}
                      batter1Balls={18}
                      batter2Name="SURAJ"
                      batter2Runs={21}
                      batter2Balls={13}
                      strikerIndex={1}
                      bowlerName="CRUSHYY"
                      bowlerFigs="1-16"
                      bowlerOvers="0.5"
                      balls={[
                        { id: 'cr-1', label: '1' },
                        { id: 'cr-2', label: '4', isBoundary4: true },
                        { id: 'cr-3', label: 'WD', isExtra: true },
                        { id: 'cr-4', label: '6', isBoundary6: true },
                        { id: 'cr-5', label: 'W', isWicket: true },
                        { id: 'cr-6', label: '0' },
                      ]}
                      tickerTitle="STAR PREMIER LEAGUE"
                      tournamentName="STAR PREMIER LEAGUE"
                      tossText="SARA XI WON (BAT)"
                      brandTitle="STAR EVENT LIVE"
                      compact
                    />
                  )}
                </div>

                {/* Action Bar */}
                <div
                  className={`p-4 border-t ${
                    isStarPulsePro
                      ? 'bg-[#1A130F] border-orange-500/35'
                      : isIsplPro
                        ? 'bg-[#1B1C20] border-zinc-600/45'
                        : isCarbonRedPro
                          ? 'bg-[#111116] border-red-900/50'
                          : 'bg-[#071240] border-[#3B82F6]/25'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      {isStarPulsePro && !hasStarPulseAccess ? (
                        <p className="text-xs font-bold text-orange-300 flex items-center gap-1.5">
                          <Lock className="w-4 h-4 text-orange-300 shrink-0" aria-hidden="true" />
                          <span>Work In Progress · Private testing only</span>
                        </p>
                      ) : isStarPulsePro && hasStarPulseAccess ? (
                        <p className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                          <span>Free Early Access · 16 Overlays · Dynamic Team Colors (1920x1080)</span>
                        </p>
                      ) : isIsplPro && !hasIsplAccess ? (
                        <p className="text-xs font-bold text-sky-300 flex items-center gap-1.5">
                          <Lock className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
                          <span>Coming Soon · Public release opening shortly</span>
                        </p>
                      ) : isIsplPro && hasIsplAccess ? (
                        <p className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                          <span>Free Early Access · Ready for Live Broadcast</span>
                        </p>
                      ) : isCarbonRedPro && hasCarbonEarlyAccess ? (
                        <p className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                          <span>Free Early Access · Ready for Live Broadcast</span>
                        </p>
                      ) : isCarbonRedPro && isLocked ? (
                        <p className="text-xs font-bold text-[#FBBF24] flex items-center gap-1.5">
                          <Lock className="w-4 h-4 text-[#FBBF24] shrink-0" aria-hidden="true" />
                          <span>
                            Unlock Black Scoreboard · ₹{CARBON_RED_PRICE_PER_DAY_INR} / Day via UPI / Razorpay
                          </span>
                        </p>
                      ) : isCarbonRedPro && carbonRedEntry ? (
                        <p className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                          <span>{formatThemeRemainingTime(carbonRedEntry.expiresAt)}</span>
                        </p>
                      ) : isLightningPro && lightningCustomPrice !== null && isLocked ? (
                        <p className="text-xs font-bold text-[#FBBF24] flex items-center gap-1.5">
                          <Lock className="w-4 h-4 text-[#FBBF24] shrink-0" aria-hidden="true" />
                          <span>Unlock Lightning Premier · ₹{lightningCustomPrice} One-Time</span>
                        </p>
                      ) : isLightningPro && lightningCustomPrice !== null ? (
                        <p className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                          <span>Unlocked · Lifetime Access Enabled</span>
                        </p>
                      ) : (
                        <p className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                          <span>
                            {hasCarbonEarlyAccess && hasIsplAccess
                              ? 'Free Early Access · Ready for Live Broadcast'
                              : 'Free & Ready for Live Broadcast'}
                          </span>
                        </p>
                      )}
                      <p className="text-xs text-white/80 truncate">{theme.subtitle}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isCarbonRedPro && !hasCarbonEarlyAccess && carbonCustomPrice === null && (
                        <div className="flex items-center gap-1 bg-[#09090D] p-1 rounded-lg border border-red-900/50">
                          {CARBON_RED_DURATION_OPTIONS.map((opt) => (
                            <button
                              key={opt.days}
                              type="button"
                              onClick={() => setCarbonDays(opt.days)}
                              className={`px-2.5 py-1.5 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                                carbonDays === opt.days
                                  ? 'bg-[#F59E0B] text-slate-950'
                                  : 'text-white/80 hover:text-white hover:bg-white/10'
                              }`}
                            >
                              {opt.days}D · ₹{opt.amountInr}
                            </button>
                          ))}
                        </div>
                      )}

                      {isStarPulsePro && !hasStarPulseAccess ? (
                        <button
                          type="button"
                          disabled
                          className="px-4 py-2.5 rounded-lg text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 bg-orange-950/60 text-orange-200 border border-orange-500/45 cursor-not-allowed opacity-90"
                        >
                          <Lock className="w-4 h-4" aria-hidden="true" />
                          <span>Work In Progress</span>
                        </button>
                      ) : isIsplPro && !hasIsplAccess ? (
                        <button
                          type="button"
                          disabled
                          className="px-4 py-2.5 rounded-lg text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 bg-zinc-700/70 text-zinc-200 border border-zinc-500/55 cursor-not-allowed opacity-90"
                        >
                          <Lock className="w-4 h-4" aria-hidden="true" />
                          <span>Coming Soon</span>
                        </button>
                      ) : isCarbonRedPro && isLocked ? (
                        <button
                          type="button"
                          onClick={() => setCarbonQrOpen(true)}
                          className="px-4 py-2.5 rounded-lg text-xs font-extrabold uppercase tracking-wider transition-all inline-flex items-center justify-center gap-2 bg-gradient-to-r from-[#F59E0B] via-[#FBBF24] to-[#F59E0B] hover:from-[#FBBF24] hover:to-[#FDE047] text-slate-950 shadow-[0_6px_20px_rgba(245,158,11,0.35)] cursor-pointer"
                        >
                          <QrCode className="w-4 h-4" aria-hidden="true" />
                          <span>
                            Unlock · ₹{carbonDays * CARBON_RED_PRICE_PER_DAY_INR}
                          </span>
                        </button>
                      ) : isLightningPro && isLocked && lightningCustomPrice !== null ? (
                        <button
                          type="button"
                          onClick={() => setLightningQrOpen(true)}
                          className="px-4 py-2.5 rounded-lg text-xs font-extrabold uppercase tracking-wider transition-all inline-flex items-center justify-center gap-2 bg-gradient-to-r from-[#F59E0B] via-[#FBBF24] to-[#F59E0B] hover:from-[#FBBF24] hover:to-[#FDE047] text-slate-950 shadow-[0_6px_20px_rgba(245,158,11,0.35)] cursor-pointer"
                        >
                          <QrCode className="w-4 h-4" aria-hidden="true" />
                          <span>Unlock · ₹{lightningCustomPrice}</span>
                        </button>
                      ) : (
                        <>
                          {isCarbonRedPro && !hasCarbonEarlyAccess && carbonCustomPrice === null && (
                            <button
                              type="button"
                              onClick={() => setCarbonQrOpen(true)}
                              className="px-3 py-2.5 rounded-lg text-xs font-bold bg-[#1B1B24] hover:bg-[#2A2A38] border border-amber-400/40 text-amber-300 transition-colors cursor-pointer"
                            >
                              Extend · ₹{carbonDays * CARBON_RED_PRICE_PER_DAY_INR}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => applyThemeNow(theme.id, theme.name)}
                            className={`px-4 py-2.5 rounded-lg text-xs font-extrabold uppercase tracking-wider transition-all inline-flex items-center justify-center gap-2 ${
                              isAppliedLive
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
                                : isStarPulsePro
                                  ? 'bg-gradient-to-r from-[#EA580C] via-[#FF7A1A] to-[#EA580C] hover:from-[#FF7A1A] hover:to-[#FF9E2C] text-white border border-white/75 shadow-[0_6px_20px_rgba(255,107,0,0.42)]'
                                  : isIsplPro
                                    ? 'bg-gradient-to-r from-zinc-200 via-white to-zinc-300 hover:from-white hover:to-zinc-200 text-zinc-950 border border-white/80 shadow-[0_6px_20px_rgba(255,255,255,0.22)]'
                                  : isCarbonRedPro
                                    ? 'bg-gradient-to-r from-[#B91C1C] via-[#DC2626] to-[#B91C1C] hover:from-[#DC2626] hover:to-[#EF4444] text-white border border-[#F59E0B]/60 shadow-[0_6px_20px_rgba(220,38,38,0.38)]'
                                    : 'bg-gradient-to-r from-[#1460E0] via-[#1A75FF] to-[#2580FF] hover:from-[#1A75FF] hover:to-[#3B91FF] text-white border border-[#60A5FA]/50 shadow-[0_6px_20px_rgba(26,117,255,0.35)]'
                            }`}
                          >
                            {isAppliedLive ? (
                              <>
                                <Check className="w-4 h-4" aria-hidden="true" />
                                <span>Applied Live</span>
                              </>
                            ) : (
                              <>
                                <Sparkles className="w-4 h-4" aria-hidden="true" />
                                <span>Apply Theme Now</span>
                              </>
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <ThemeUpiQrModal
          open={carbonQrOpen}
          userId={resolvedThemeUserId}
          themeId="carbon-red-pro"
          themeName="Carbon Red Pro Theme"
          days={carbonDays}
          fixedAmountInr={carbonDays * CARBON_RED_PRICE_PER_DAY_INR}
          lifetime={false}
          currentUnlockEntry={carbonRedEntry}
          refreshUnlocks={safeRefreshUnlocks}
          onClose={() => setCarbonQrOpen(false)}
          onUnlocked={() => {
            updateState((prev) => ({
              ...prev,
              user: {
                ...prev.user,
                userTheme: 'carbon-red-pro',
                customThemeColors: {
                  ...prev.user.customThemeColors,
                  enabled: false,
                },
              },
              overlay: {
                ...prev.overlay,
                bottomScoreMode:
                  prev.overlay.bottomScoreMode === 'EMPTY'
                    ? 'Score'
                    : prev.overlay.bottomScoreMode,
              },
            }));
            onToast('Carbon Red Pro Theme unlocked & applied live!');
          }}
        />

        <ThemeUpiQrModal
          open={lightningQrOpen}
          userId={resolvedThemeUserId}
          themeId="lightning-pro"
          themeName="Lightning Premier Theme"
          days={1}
          fixedAmountInr={lightningCustomPrice ?? undefined}
          lifetime={lightningCustomPrice !== null}
          currentUnlockEntry={lightningEntry}
          refreshUnlocks={safeRefreshUnlocks}
          onClose={() => setLightningQrOpen(false)}
          onUnlocked={() => {
            updateState((prev) => ({
              ...prev,
              user: {
                ...prev.user,
                userTheme: 'lightning-pro',
                customThemeColors: {
                  ...prev.user.customThemeColors,
                  enabled: false,
                },
              },
              overlay: {
                ...prev.overlay,
                bottomScoreMode:
                  prev.overlay.bottomScoreMode === 'EMPTY'
                    ? 'Score'
                    : prev.overlay.bottomScoreMode,
              },
            }));
            onToast('Lightning Premier Theme unlocked & applied live!');
          }}
        />
      </div>
    );
  }

  // ================= 5. STATISTICS (9 REAL-DATA CATEGORIES) =================
  if (route === 'statistics') {
    const stats = effectiveStatsTourId
      ? computeTournamentStats(state, effectiveStatsTourId)
      : [];

    const topRuns = [...stats].sort((a, b) => b.runs - a.runs)[0];
    const topWickets = [...stats].sort((a, b) => b.wickets - a.wickets)[0];
    const highestScore = [...stats].sort((a, b) => b.highestScore - a.highestScore)[0];
    const bestBowling = [...stats]
      .filter((s) => s.oversBowledBalls > 0)
      .sort(
        (a, b) =>
          b.bestBowlingWkts - a.bestBowlingWkts ||
          a.bestBowlingRuns - b.bestBowlingRuns
      )[0];
    const mostSixes = [...stats].sort((a, b) => b.sixes - a.sixes)[0];
    const mostFours = [...stats].sort((a, b) => b.fours - a.fours)[0];
    const bestSr = [...stats]
      .filter((s) => s.ballsFaced > 0)
      .sort(
        (a, b) =>
          b.runs / Math.max(1, b.ballsFaced) -
          a.runs / Math.max(1, a.ballsFaced)
      )[0];
    const bestEco = [...stats]
      .filter((s) => s.oversBowledBalls > 0)
      .sort(
        (a, b) =>
          a.runsConceded / Math.max(1, a.oversBowledBalls) -
          b.runsConceded / Math.max(1, b.oversBowledBalls)
      )[0];
    const topPom = [...stats]
      .filter((s) => s.pomCount > 0)
      .sort((a, b) => b.pomCount - a.pomCount)[0];

    const leaderCards = [
      {
        title: 'Highest Run Scorer',
        player: topRuns?.playerName,
        team: topRuns?.teamShort,
        metric: topRuns ? `${topRuns.runs} Runs` : '--',
      },
      {
        title: 'Highest Wicket Taker',
        player: topWickets?.playerName,
        team: topWickets?.teamShort,
        metric: topWickets ? `${topWickets.wickets} Wkts` : '--',
      },
      {
        title: 'Highest Individual Score',
        player: highestScore?.playerName,
        team: highestScore?.teamShort,
        metric: highestScore ? `${highestScore.highestScore}` : '--',
      },
      {
        title: 'Best Bowling Figures',
        player: bestBowling?.playerName,
        team: bestBowling?.teamShort,
        metric: bestBowling
          ? `${bestBowling.bestBowlingWkts}/${bestBowling.bestBowlingRuns}`
          : '--',
      },
      {
        title: 'Most Sixes',
        player: mostSixes?.playerName,
        team: mostSixes?.teamShort,
        metric: mostSixes ? `${mostSixes.sixes} Sixes` : '--',
      },
      {
        title: 'Most Fours',
        player: mostFours?.playerName,
        team: mostFours?.teamShort,
        metric: mostFours ? `${mostFours.fours} Fours` : '--',
      },
      {
        title: 'Best Strike Rate',
        player: bestSr?.playerName,
        team: bestSr?.teamShort,
        metric: bestSr ? calcStrikeRate(bestSr.runs, bestSr.ballsFaced) : '--',
      },
      {
        title: 'Best Economy',
        player: bestEco?.playerName,
        team: bestEco?.teamShort,
        metric: bestEco
          ? calcRunRate(bestEco.runsConceded, bestEco.oversBowledBalls)
          : '--',
      },
      {
        title: 'Player of the Match',
        player: topPom?.playerName,
        team: topPom?.teamShort,
        metric: topPom ? `${topPom.pomCount} Award(s)` : '--',
      },
    ];

    return (
      <div className="space-y-5">
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-lg bg-[#FFF3E0] text-[#FF8C00] flex items-center justify-center">
              <BarChart3 className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Tournament Statistics
              </h2>
              <p className="text-xs text-slate-500">
                100% calculated from real recorded match deliveries — zero dummy stats.
              </p>
            </div>
          </div>

          <select
            value={effectiveStatsTourId}
            onChange={(e) => setStatsTourFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
          >
            {activeOnlyTournaments.length === 0 ? (
              <option value="">No Active Tournament</option>
            ) : (
              activeOnlyTournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))
            )}
          </select>
        </div>

        {/* 9 Leader Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {leaderCards.map((c) => (
            <div
              key={c.title}
              className="rounded-xl bg-white border border-slate-200 shadow-xs p-4 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {c.title}
                </p>
                <p className="font-display font-bold text-base text-slate-900 truncate mt-1">
                  {c.player || 'No data yet'}
                </p>
                {c.team && (
                  <p className="text-xs text-slate-500">{c.team}</p>
                )}
              </div>
              <div className="px-3 py-2 rounded-lg bg-[#FFF3E0] text-[#FF8C00] font-display font-black text-base shrink-0 tabular-nums">
                {c.metric}
              </div>
            </div>
          ))}
        </div>

        {/* Complete Player Stats Table */}
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
            <Award className="w-4 h-4 text-[#FF8C00]" aria-hidden="true" />
            <h3 className="font-display font-bold text-sm text-slate-900">
              Complete Player Leaderboard
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="wo-header text-white text-[11px] uppercase">
                <tr>
                  <th className="px-4 py-2.5">Player</th>
                  <th className="px-3 py-2.5">Team</th>
                  <th className="px-3 py-2.5 text-right">M</th>
                  <th className="px-3 py-2.5 text-right">Runs</th>
                  <th className="px-3 py-2.5 text-right">HS</th>
                  <th className="px-3 py-2.5 text-right">SR</th>
                  <th className="px-3 py-2.5 text-right">4s/6s</th>
                  <th className="px-3 py-2.5 text-right">Wkts</th>
                  <th className="px-3 py-2.5 text-right">Best</th>
                  <th className="px-3 py-2.5 text-right">Eco</th>
                  <th className="px-4 py-2.5 text-right">POM</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-10 text-center text-slate-400">
                      No match statistics recorded yet. Score a match to see real tournament statistics here.
                    </td>
                  </tr>
                ) : (
                  [...stats]
                    .sort((a, b) => b.mvpPoints - a.mvpPoints)
                    .map((s) => (
                      <tr key={s.playerId} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-bold text-slate-900">
                          {s.playerName}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600">{s.teamShort}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{s.matches}</td>
                        <td className="px-3 py-2.5 text-right font-bold tabular-nums">
                          {s.runs}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {s.highestScore}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {calcStrikeRate(s.runs, s.ballsFaced)}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {s.fours}/{s.sixes}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-red-600 tabular-nums">
                          {s.wickets}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {s.oversBowledBalls > 0
                            ? `${s.bestBowlingWkts}/${s.bestBowlingRuns}`
                            : '--'}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {s.oversBowledBalls > 0
                            ? calcRunRate(s.runsConceded, s.oversBowledBalls)
                            : '--'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold text-[#FF8C00] tabular-nums">
                          {s.pomCount}
                        </td>
                      </tr>
                    ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // ================= 6. SETTING =================
  if (route === 'setting') {
    const handleLogoUpload = (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 1_500_000) {
        onToast('Please select a logo image smaller than 1.5 MB.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          updateState((prev) => ({
            ...prev,
            user: { ...prev.user, channelLogoUrl: reader.result as string },
          }));
          onToast('Channel logo updated!');
        }
      };
      reader.readAsDataURL(file);
    };

    return (
      <div className="max-w-3xl space-y-5">
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-lg bg-[#FFF3E0] text-[#FF8C00] flex items-center justify-center">
              <Settings className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Broadcast &amp; Workspace Settings
              </h2>
              <p className="text-xs text-slate-500">
                Configure channel branding, logo, watermark, and default match overs.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Channel / Brand Title
              </label>
              <input
                type="text"
                value={state.user.channelTitle}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    user: { ...prev.user, channelTitle: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Overlay Watermark Text
              </label>
              <input
                type="text"
                value={state.user.watermarkText}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    user: { ...prev.user, watermarkText: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Default Overs per Innings
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={state.user.defaultOvers}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    user: {
                      ...prev.user,
                      defaultOvers: Math.max(1, Number(e.target.value) || 6),
                    },
                  }))
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Channel Logo Image
              </label>
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#FFF3E0] hover:bg-orange-100 border border-[#FF8C00]/30 text-[#FF8C00] text-xs font-bold cursor-pointer">
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>Upload Logo</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={() => onToast('Settings saved and synced to overlay.')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg wo-btn-primary text-xs font-extrabold uppercase tracking-wider"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Save Settings</span>
            </button>
          </div>
        </div>

        {/* Reset Workspace */}
        <div className="rounded-xl bg-white border border-red-200 shadow-xs p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-sm text-red-700">
              Reset Workspace Data
            </h3>
            <p className="text-xs text-slate-500">
              Clears all tournaments, teams, players, and matches in this workspace back to blank state.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
          >
            Reset All Data
          </button>
        </div>

        {confirmResetOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-sm rounded-xl bg-white border border-slate-200 p-5 space-y-4 shadow-2xl">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 text-red-600 shrink-0" aria-hidden="true" />
                <div>
                  <h3 className="font-display font-bold text-base text-slate-900">
                    Reset Entire Workspace?
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    This removes all tournaments, groups, teams, players, and matches for{' '}
                    <span className="font-mono font-bold">{state.uid}</span>.
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmResetOpen(false);
                    onResetDemoData();
                  }}
                  className="px-4 py-2 rounded-lg bg-red-600 text-xs font-bold text-white"
                >
                  Yes, Reset All
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ================= 7. USER ACCOUNT & ONLINE PAYMENT =================
  return (
    <UserAccountBillingView
      state={state}
      initialTab={initialAccountTab}
      updateState={updateState}
      onOpenScoringPanel={onOpenScoringPanel}
      onFlushCloudSave={onFlushCloudSave}
      onToast={onToast}
    />
  );
}
