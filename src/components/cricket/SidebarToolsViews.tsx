import { ChangeEvent, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Calculator,
  Check,
  Clock,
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
import { TataIplScoreboardBar } from './TataIplScoreboardBar';
import { WorldCupScoreboardBar } from './WorldCupScoreboardBar';
import { LightningProScoreboardBar } from './LightningProScoreboardBar';
import { StarNavyOrangeScoreboardBar } from './StarNavyOrangeScoreboardBar';
import { CarbonRedScoreboardBar } from './CarbonRedScoreboardBar';
import { RoyalHexScoreboardBar } from './RoyalHexScoreboardBar';
import { WorldCupUnlockModal } from './WorldCupUnlockModal';
import { ThemeUpiQrModal } from './ThemeUpiQrModal';
import {
  type AccountSectionTab,
  UserAccountBillingView,
} from './UserAccountBillingView';
import {
  formatUnlockTimestamp,
  getPaidThemeConfig,
  isPaidThemeId,
  isThemeUnlockedInStatus,
  type PaidThemeId,
  useWorldCupServerUnlock,
} from '../../lib/worldCupUnlock';
import {
  formatThemeRemainingTime,
  isThemeUnlockActive,
  THEME_DURATION_OPTIONS,
  type ThemeUnlockDays,
  type ThemeUnlockRecord,
  useThemeQrUnlocks,
} from '../../lib/themeQrUnlock';
import {
  getSessionCloudUserKey,
  useOverlayAccess,
} from '../../context/OverlayAccessContext';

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
  initialAccountTab,
  updateState,
  onResetDemoData,
  onOpenScoringPanel,
  onFlushCloudSave,
  onToast,
}: SidebarToolsViewsProps) {
  // ===== DYNAMIC UPI QR SCOREBOARD THEME UNLOCK (₹1 / 24 HOURS) =====
  const { session } = useOverlayAccess();
  const themeUnlockUserId = useMemo(
    () =>
      getSessionCloudUserKey(session) ||
      session?.accessId ||
      state.user.userEmail ||
      state.user.userName ||
      'STAREVENT_USER',
    [session, state.user.userEmail, state.user.userName]
  );
  const {
    userId: normalizedQrUserId,
    nowMs: themeNowMs,
    getThemeEntry,
    refreshUnlocks: refreshThemeQrUnlocks,
  } = useThemeQrUnlocks(themeUnlockUserId);

  const [selectedDaysByTheme, setSelectedDaysByTheme] = useState<
    Partial<Record<OverlayThemeId, ThemeUnlockDays>>
  >({});
  const [upiQrModalTarget, setUpiQrModalTarget] = useState<{
    themeId: OverlayThemeId;
    themeName: string;
    days: ThemeUnlockDays;
  } | null>(null);

  // Legacy modal state retained for compatibility
  const [worldCupPayModalOpen, setWorldCupPayModalOpen] = useState(false);
  const [payModalThemeId] = useState<PaidThemeId>('worldcup');
  const { refresh: refreshWorldCupStatus } = useWorldCupServerUnlock();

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

  // ================= 4. THEME SETUP (BLACK, RED & GOLD · ₹1/24H DYNAMIC UPI QR) =================
  if (route === 'theme') {
    const customColors = state.user.customThemeColors;
    const currentThemeEntry = getThemeEntry(state.user.userTheme);
    const currentThemeUnlocked = isThemeUnlockActive(currentThemeEntry, themeNowMs);
    const activePalette = getThemePalette(state.user.userTheme, customColors);

    const applyThemeNow = (themeId: OverlayThemeId, themeName: string) => {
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

    const handleQrThemeUnlocked = (
      unlockedThemeId: OverlayThemeId,
      entry: ThemeUnlockRecord
    ) => {
      const matched = BROADCAST_THEMES.find((t) => t.id === unlockedThemeId);
      const label = matched?.name || unlockedThemeId;
      applyThemeNow(unlockedThemeId, label);
      onToast(
        `${label} unlocked for ${entry.days} ${entry.days === 1 ? 'Day' : 'Days'} and applied live!`
      );
    };

    const handleLegacyThemeUnlocked = ({
      themeId: unlockedId,
      orderId,
      cfPaymentId,
    }: {
      themeId: PaidThemeId;
      orderId: string;
      cfPaymentId: string | null;
    }) => {
      void refreshWorldCupStatus();
      const unlockedProduct = getPaidThemeConfig(unlockedId);
      updateState((prev) => ({
        ...prev,
        user: {
          ...prev.user,
          userTheme: unlockedId,
          worldcupLastPaymentRef: cfPaymentId || orderId,
          customThemeColors: {
            ...prev.user.customThemeColors,
            enabled: false,
          },
        },
      }));
      onToast(`${unlockedProduct.productName} activated live!`);
    };

    const previewZeroBalls = [
      { id: 'wc-b1', label: '0', isBoundary4: false, isBoundary6: false, isWicket: false, isExtra: false },
      { id: 'wc-b2', label: '0', isBoundary4: false, isBoundary6: false, isWicket: false, isExtra: false },
      { id: 'wc-b3', label: '0', isBoundary4: false, isBoundary6: false, isWicket: false, isExtra: false },
      { id: 'wc-b4', label: '0', isBoundary4: false, isBoundary6: false, isWicket: false, isExtra: false },
      { id: 'wc-b5', label: '0', isBoundary4: false, isBoundary6: false, isWicket: false, isExtra: false },
      { id: 'wc-b6', label: '0', isBoundary4: false, isBoundary6: false, isWicket: false, isExtra: false },
    ];

    const previewLightningBalls = [
      { id: 'lp-b1', label: 'W', isBoundary4: false, isBoundary6: false, isWicket: true, isExtra: false },
      { id: 'lp-b2', label: '0', isBoundary4: false, isBoundary6: false, isWicket: false, isExtra: false },
    ];

    const unlockedCount = BROADCAST_THEMES.filter((t) =>
      isThemeUnlockActive(getThemeEntry(t.id), themeNowMs)
    ).length;

    return (
      <div className="rounded-2xl bg-[#09090D] border border-[#D4AF37]/25 p-4 sm:p-6 space-y-6 text-white shadow-[0_20px_60px_rgba(0,0,0,0.45)]">
        {/* Signature Star Event Live Black, Red & Gold Header */}
        <div className="relative rounded-xl bg-[#121218] border border-white/10 overflow-hidden">
          <div
            className="h-1 w-full"
            style={{
              background:
                'linear-gradient(90deg, #DC2626 0%, #D32F2F 48%, #F59E0B 82%, #D4AF37 100%)',
            }}
          />
          <div className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[#1A1214] border border-[#DC2626]/45 text-[#F59E0B] flex items-center justify-center shrink-0">
                <Palette className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#F59E0B]">
                  Star Event Live · Broadcast Themes
                </p>
                <h2 className="font-display font-extrabold text-lg sm:text-xl text-white mt-0.5">
                  Scoreboard Theme Store
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Unlock any broadcast scoreboard theme at{' '}
                  <span className="text-[#F59E0B] font-bold">₹1 per 24 Hours</span> via single-use
                  Dynamic UPI QR. Auto-unlocks instantly and locks automatically on expiry.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div className="px-3.5 py-2 rounded-lg bg-[#0B0B10] border border-[#D4AF37]/30">
                <span className="block text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
                  Active On Overlay
                </span>
                <span className="font-display font-bold text-[#F59E0B]">
                  {activePalette.name}
                  {!currentThemeUnlocked ? ' (Lock Pending Renewal)' : ''}
                </span>
              </div>
              <div className="px-3.5 py-2 rounded-lg bg-[#0B0B10] border border-white/10">
                <span className="block text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
                  Unlocked Passes
                </span>
                <span className="font-display font-bold text-white tabular-nums">
                  {unlockedCount} / {BROADCAST_THEMES.length}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Scoreboard Theme Cards Grid */}
        <div className="space-y-5">
          {BROADCAST_THEMES.map((theme) => {
            const isWorldCup = theme.id === 'worldcup';
            const isLightningPro = theme.id === 'lightning-pro';
            const isStarNavyOrange = theme.id === 'star-navy-orange';
            const isCarbonRedPro = theme.id === 'carbon-red-pro';
            const isRoyalHexPro = theme.id === 'royal-hex-pro';

            const unlockEntry = getThemeEntry(theme.id);
            const isUnlockedNow = isThemeUnlockActive(unlockEntry, themeNowMs);
            const isAppliedLive = isUnlockedNow && state.user.userTheme === theme.id;
            const selectedDays: ThemeUnlockDays = selectedDaysByTheme[theme.id] ?? 1;
            const remainingLabel =
              isUnlockedNow && unlockEntry
                ? formatThemeRemainingTime(unlockEntry.expiresAt, themeNowMs)
                : '';

            return (
              <div
                key={theme.id}
                className={`rounded-xl bg-[#121218] border overflow-hidden flex flex-col transition-all ${
                  isAppliedLive
                    ? 'border-[#F59E0B] shadow-[0_0_28px_rgba(245,158,11,0.16)]'
                    : isUnlockedNow
                      ? 'border-[#D4AF37]/50 hover:border-[#F59E0B]/80'
                      : 'border-white/10 hover:border-[#DC2626]/55'
                }`}
              >
                {/* Top Metadata Strip */}
                <div className="px-4 py-3 bg-[#0E0E14] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isUnlockedNow ? 'bg-[#F59E0B]' : 'bg-[#DC2626]'
                      }`}
                    />
                    <h3 className="font-display font-extrabold text-sm sm:text-base text-white tracking-wide truncate">
                      {theme.name}
                    </h3>
                    <span className="text-[11px] font-mono text-zinc-500 hidden sm:inline">
                      {theme.id}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 text-xs">
                    <span className="font-semibold text-[#D4AF37] tabular-nums">
                      ₹1 / 24h
                    </span>
                    {isUnlockedNow ? (
                      <span className="inline-flex items-center gap-1.5 font-bold text-emerald-400 tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-[#F59E0B]" aria-hidden="true" />
                        {remainingLabel}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-bold text-[#DC2626] uppercase tracking-wider text-[11px]">
                        <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        Locked
                      </span>
                    )}
                  </div>
                </div>

                {/* Live Broadcast Scoreboard Preview Stage */}
                <div
                  className="p-3.5 sm:p-4"
                  style={{
                    background: isWorldCup
                      ? 'linear-gradient(135deg, #1E2430 0%, #2B3344 55%, #1A202C 100%)'
                      : isLightningPro
                        ? 'linear-gradient(135deg, #161B29 0%, #1E293B 55%, #0F172A 100%)'
                        : isStarNavyOrange
                          ? 'linear-gradient(135deg, #181E2E 0%, #242E44 55%, #121722 100%)'
                          : isCarbonRedPro
                            ? 'linear-gradient(135deg, #18181D 0%, #27272E 55%, #121216 100%)'
                            : isRoyalHexPro
                              ? 'linear-gradient(135deg, #090E1A 0%, #111827 55%, #0B1220 100%)'
                              : 'linear-gradient(135deg, #06174B 0%, #0A2A85 55%, #06143D 100%)',
                  }}
                >
                  {isWorldCup ? (
                    <WorldCupScoreboardBar
                      batTeamCode="IND"
                      bowlTeamCode="AUS"
                      runs={0}
                      wickets={0}
                      oversText="0.0"
                      batter1Name="PAPYA"
                      batter1Runs={0}
                      batter1Balls={0}
                      batter2Name="SURAJ"
                      batter2Runs={0}
                      batter2Balls={0}
                      strikerIndex={1}
                      bowlerName="CRUSHYY"
                      bowlerFigs="0/0"
                      bowlerOvers="0.0"
                      balls={previewZeroBalls}
                      showBalls
                      rateLabel="RUN RATE"
                      rateValue="0.00"
                      tickerText="LIVE SCORE WORLD CUP"
                      compact
                    />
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
                  ) : isStarNavyOrange ? (
                    <StarNavyOrangeScoreboardBar
                      batTeamName="NERAL WARRIORS"
                      batTeamCode="NER"
                      batTeamColor="#1D24B8"
                      bowlTeamName="KARJAT LIONS"
                      bowlTeamCode="KAR"
                      bowlTeamColor="#B91C1C"
                      runs={48}
                      wickets={2}
                      oversText="4.3"
                      inningsNumber={1}
                      projectedScore={112}
                      crr="10.67"
                      batter1Name="PAPYA"
                      batter1Runs={26}
                      batter1Balls={14}
                      batter2Name="SURAJ"
                      batter2Runs={15}
                      batter2Balls={10}
                      strikerIndex={1}
                      bowlerName="CRUSHYY"
                      bowlerFigs="1-14"
                      bowlerOvers="1.3"
                      balls={[
                        { id: 'sn-1', label: '1' },
                        { id: 'sn-2', label: '4', isBoundary4: true },
                        { id: 'sn-3', label: 'W', isWicket: true },
                      ]}
                      tickerTitle="STAR EVENT LIVE"
                      compact
                    />
                  ) : isCarbonRedPro ? (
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
                  ) : isRoyalHexPro ? (
                    <RoyalHexScoreboardBar
                      batTeamName="PETARWADI"
                      batTeamCode="PET"
                      bowlTeamName="MAMDAPURWADI B"
                      bowlTeamCode="MDB"
                      runs={0}
                      wickets={0}
                      oversText="0.0"
                      maxOvers={2}
                      inningsNumber={2}
                      projectedScore={0}
                      crr="0.00"
                      rrr="0.00"
                      target={0}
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
                      balls={[]}
                      tickerTitle="STAR EVENT LIVE"
                      compact
                    />
                  ) : (
                    <TataIplScoreboardBar
                      batTeamCode="GT"
                      bowlTeamCode="RR"
                      scoreText="0-0"
                      oversText="0.0"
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
                      targetText="CRR 0.00"
                      matchTitle="TATA IPL 2022 - THE FINAL"
                      compact
                    />
                  )}
                </div>

                {/* Black, Red & Gold Unlock / Apply Action Bar */}
                <div className="p-4 bg-[#121218] border-t border-white/10">
                  {isUnlockedNow ? (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-bold text-[#F59E0B] tabular-nums flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                          <span>{remainingLabel}</span>
                        </p>
                        <p className="text-xs text-zinc-400 truncate">{theme.subtitle}</p>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => applyThemeNow(theme.id, theme.name)}
                          className={`px-4 py-2.5 rounded-lg text-xs font-extrabold uppercase tracking-wider transition-all inline-flex items-center justify-center gap-2 ${
                            isAppliedLive
                              ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/50'
                              : 'bg-gradient-to-r from-[#D4AF37] to-[#F59E0B] hover:from-[#F59E0B] hover:to-[#FBBF24] text-[#09090D] shadow-[0_6px_20px_rgba(245,158,11,0.28)]'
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
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                      <div className="space-y-2 min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                            Select Unlock Duration
                          </span>
                          <span className="text-[11px] text-zinc-500 truncate hidden sm:inline">
                            {theme.subtitle}
                          </span>
                        </div>
                        <div
                          className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                          role="radiogroup"
                          aria-label={`Unlock duration for ${theme.name}`}
                        >
                          {THEME_DURATION_OPTIONS.map((option) => {
                            const activeChoice = selectedDays === option.days;
                            return (
                              <button
                                key={option.days}
                                type="button"
                                role="radio"
                                aria-checked={activeChoice}
                                onClick={() =>
                                  setSelectedDaysByTheme((prev) => ({
                                    ...prev,
                                    [theme.id]: option.days,
                                  }))
                                }
                                className={`px-3 py-2.5 rounded-lg text-left text-xs font-bold transition-all border tabular-nums ${
                                  activeChoice
                                    ? 'bg-[#1D1114] border-[#DC2626] text-white ring-1 ring-[#F59E0B]/60'
                                    : 'bg-[#0B0B10] border-white/10 text-zinc-300 hover:border-[#D4AF37]/45 hover:text-white'
                                }`}
                              >
                                <span
                                  className={
                                    activeChoice ? 'text-[#F59E0B] font-extrabold' : 'text-zinc-200'
                                  }
                                >
                                  {option.label}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-end shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setUpiQrModalTarget({
                              themeId: theme.id,
                              themeName: theme.name,
                              days: selectedDays,
                            })
                          }
                          className="w-full lg:w-auto px-5 py-3 rounded-lg bg-gradient-to-r from-[#B91C1C] via-[#D32F2F] to-[#DC2626] hover:from-[#DC2626] hover:to-[#EF4444] border border-[#D4AF37]/55 text-white text-xs font-extrabold uppercase tracking-wider shadow-[0_8px_24px_rgba(220,38,38,0.32)] transition-all inline-flex items-center justify-center gap-2"
                        >
                          <QrCode className="w-4 h-4 text-[#F59E0B]" aria-hidden="true" />
                          <span>Generate UPI QR to Unlock</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Dynamic Razorpay UPI QR Modal */}
        {upiQrModalTarget && (
          <ThemeUpiQrModal
            open={Boolean(upiQrModalTarget)}
            userId={normalizedQrUserId}
            themeId={upiQrModalTarget.themeId}
            themeName={upiQrModalTarget.themeName}
            days={upiQrModalTarget.days}
            currentUnlockEntry={getThemeEntry(upiQrModalTarget.themeId)}
            refreshUnlocks={refreshThemeQrUnlocks}
            onClose={() => setUpiQrModalTarget(null)}
            onUnlocked={handleQrThemeUnlocked}
          />
        )}

        <WorldCupUnlockModal
          open={worldCupPayModalOpen}
          themeId={payModalThemeId}
          onClose={() => setWorldCupPayModalOpen(false)}
          onUnlockSuccess={handleLegacyThemeUnlocked}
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
