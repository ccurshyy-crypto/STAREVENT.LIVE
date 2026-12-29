import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Radio,
  RotateCcw,
  Save,
  ShieldCheck,
  Tv,
  Type,
} from 'lucide-react';
import {
  loadLocalWeddingFrame,
  pushWeddingFrameToRtdb,
  sanitizeWeddingRoomId,
} from '../../lib/weddingFrameSync';
import {
  formatThemeRemainingTime,
  hasWeddingFrameAdminAccess,
  isThemeUnlockActive,
  normalizeThemeUnlockUserId,
  WEDDING_FRAME_DURATION_OPTIONS,
  WEDDING_FRAME_PRICE_PER_DAY_INR,
  WEDDING_FRAME_THEME_ID,
  type ThemeUnlockDays,
  type ThemeUnlockRecord,
  type UserUnlockedThemesMap,
} from '../../lib/themeQrUnlock';
import {
  createDefaultWeddingFrameState,
  WEDDING_FRAME_FONTS,
  WEDDING_FRAME_THEMES,
  WEDDING_LANGUAGE_PRESETS,
  type WeddingFrameFontId,
  type WeddingFrameLanguage,
  type WeddingFrameState,
  type WeddingFrameThemeId,
} from '../../types/weddingFrame';
import { ThemeUpiQrModal } from '../cricket/ThemeUpiQrModal';
import { WeddingBottomFrameBar } from './WeddingBottomFrameBar';

interface WeddingFrameStudioViewProps {
  uid: string;
  currentUnlockEntry?: ThemeUnlockRecord | null;
  refreshUnlocks?: (qrCodeId?: string) => Promise<UserUnlockedThemesMap>;
  onToast: (msg: string) => void;
}

type PreviewBackdrop = 'stage' | 'checker' | 'green' | 'blue';

export function WeddingFrameStudioView({
  uid,
  currentUnlockEntry = null,
  refreshUnlocks,
  onToast,
}: WeddingFrameStudioViewProps) {
  const roomId = useMemo(() => sanitizeWeddingRoomId(uid), [uid]);
  const unlockUserId = useMemo(() => normalizeThemeUnlockUserId(uid), [uid]);
  const isAdminFree = hasWeddingFrameAdminAccess(unlockUserId);
  const isUnlocked = isAdminFree || isThemeUnlockActive(currentUnlockEntry);

  const [frameState, setFrameState] = useState<WeddingFrameState>(
    () => loadLocalWeddingFrame(uid) ?? createDefaultWeddingFrameState(uid, 'wedding-royal', 'mr')
  );
  const [previewBg, setPreviewBg] = useState<PreviewBackdrop>('stage');
  const [saving, setSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [selectedDays, setSelectedDays] = useState<ThemeUnlockDays>(1);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const [previewWidth, setPreviewWidth] = useState(960);

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;
    const measure = () => setPreviewWidth(el.clientWidth || 960);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const syncTimerRef = useRef<number | null>(null);
  const updateField = <K extends keyof WeddingFrameState>(
    key: K,
    value: WeddingFrameState[K]
  ) => {
    setFrameState((prev) => {
      const next: WeddingFrameState = {
        ...prev,
        [key]: value,
        updatedAt: Date.now(),
      };
      if (isUnlocked) {
        if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = window.setTimeout(() => {
          void pushWeddingFrameToRtdb(roomId, next);
        }, 180);
      }
      return next;
    });
  };

  useEffect(() => {
    return () => {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    };
  }, []);

  const applyTheme = (themeId: WeddingFrameThemeId) => {
    const preset = WEDDING_LANGUAGE_PRESETS[frameState.language];
    const isHaldi = themeId === 'haldi-marigold';
    setFrameState((prev) => {
      const next: WeddingFrameState = {
        ...prev,
        themeId,
        eventTitle: isHaldi ? preset.eventTitleHaldi : preset.eventTitleWedding,
        eventSubtitle: isHaldi ? preset.eventSubtitleHaldi : preset.eventSubtitleWedding,
        updatedAt: Date.now(),
      };
      if (isUnlocked) void pushWeddingFrameToRtdb(roomId, next);
      return next;
    });
  };

  const applyLanguagePreset = (lang: WeddingFrameLanguage) => {
    const preset = WEDDING_LANGUAGE_PRESETS[lang];
    const isHaldi = frameState.themeId === 'haldi-marigold';
    setFrameState((prev) => {
      const next: WeddingFrameState = {
        ...prev,
        language: lang,
        fontId: lang === 'en' ? 'plus-jakarta' : prev.fontId === 'plus-jakarta' ? 'noto-sans-dev' : prev.fontId,
        groomPrefix: preset.groomPrefix,
        groomName: preset.groomName,
        connector: preset.connector,
        bridePrefix: preset.bridePrefix,
        brideName: preset.brideName,
        middleWord: preset.middleWord,
        eventTitle: isHaldi ? preset.eventTitleHaldi : preset.eventTitleWedding,
        eventSubtitle: isHaldi ? preset.eventSubtitleHaldi : preset.eventSubtitleWedding,
        welcomePrefix: preset.welcomePrefix,
        familyName: preset.familyName,
        welcomeSuffix: preset.welcomeSuffix,
        updatedAt: Date.now(),
      };
      if (isUnlocked) void pushWeddingFrameToRtdb(roomId, next);
      return next;
    });
  };

  const handleSaveLive = async () => {
    if (!isUnlocked) {
      setQrModalOpen(true);
      onToast('Unlock Haldi & Wedding Frame (₹50/Day) to push live to OBS/vMix.');
      return;
    }
    setSaving(true);
    const res = await pushWeddingFrameToRtdb(roomId, frameState);
    setSaving(false);
    if (res.ok) {
      onToast('Bottom frame updated live on OBS / vMix!');
    } else {
      onToast(`Saved locally — sync issue: ${res.error || 'Please try again.'}`);
    }
  };

  const handleReset = () => {
    const fresh = createDefaultWeddingFrameState(uid, frameState.themeId, frameState.language);
    setFrameState(fresh);
    if (isUnlocked) {
      void pushWeddingFrameToRtdb(roomId, fresh);
    }
    onToast('Frame text reset to default.');
  };

  const baseOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://www.starevent.live';
  const overlayUrls = {
    transparent: `${baseOrigin}/wedding-overlay?id=${encodeURIComponent(roomId)}`,
    green: `${baseOrigin}/wedding-overlay?id=${encodeURIComponent(roomId)}&bg=green`,
    blue: `${baseOrigin}/wedding-overlay?id=${encodeURIComponent(roomId)}&bg=blue`,
  };

  const copyUrl = async (key: keyof typeof overlayUrls, label: string) => {
    if (!isUnlocked) {
      setQrModalOpen(true);
      onToast('Unlock Haldi & Wedding Frame (₹50/Day) to copy live overlay links.');
      return;
    }
    const url = overlayUrls[key];
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(key);
      onToast(`${label} URL copied!`);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onToast('Copy failed — select URL manually.');
    }
  };

  const scale = Math.max(0.15, Math.min(1, previewWidth / 1920));
  const scaledHeight = Math.round(116 * scale);
  const stageBgClass =
    previewBg === 'green'
      ? 'bg-[#00B140]'
      : previewBg === 'blue'
        ? 'bg-[#0047BB]'
        : previewBg === 'checker'
          ? 'bg-[repeating-conic-gradient(#334155_0%_25%,#1e293b_0%_50%)] [background-size:20px_20px]'
          : 'bg-gradient-to-b from-[#1f0a12] via-[#3d1122] to-[#12060b]';

  return (
    <div className="w-full max-w-6xl mx-auto space-y-5 pb-16">
      {/* Header Row */}
      <div className="rounded-xl bg-white border border-slate-200 shadow-xs px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-lg text-slate-900">
            Haldi &amp; Wedding Bottom Frame
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Only ₹{WEDDING_FRAME_PRICE_PER_DAY_INR}/day · 2 broadcast themes · Full Marathi, Hindi &amp; English font support
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdminFree ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Admin Access Active</span>
            </span>
          ) : isUnlocked && currentUnlockEntry ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 tabular-nums">
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>{formatThemeRemainingTime(currentUnlockEntry.expiresAt)}</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#9D1337] hover:bg-[#7D0C2B] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Unlock — ₹{selectedDays * WEDDING_FRAME_PRICE_PER_DAY_INR}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => updateField('visible', !frameState.visible)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
              frameState.visible
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {frameState.visible ? (
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{frameState.visible ? 'Frame Visible' : 'Frame Hidden'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSaveLive()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1A75FF] hover:bg-blue-600 disabled:opacity-60 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{saving ? 'Syncing...' : 'Update Live'}</span>
          </button>
        </div>
      </div>

      {/* Live Preview Stage */}
      <div className="rounded-xl bg-white border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <Tv className="w-4 h-4 text-[#9D1337]" aria-hidden="true" />
            <span>Live Broadcast Preview (1920 × 1080 Bottom Frame)</span>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['stage', 'Stage'],
                ['checker', 'Transparent'],
                ['green', 'Green Screen'],
                ['blue', 'Blue Screen'],
              ] as Array<[PreviewBackdrop, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPreviewBg(id)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                  previewBg === id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div
          ref={previewContainerRef}
          className={`relative w-full min-h-[160px] sm:min-h-[210px] flex flex-col justify-end overflow-hidden ${stageBgClass}`}
        >
          {!frameState.visible && (
            <div className="absolute inset-0 flex items-center justify-center text-xs font-semibold text-white/80">
              Frame is currently hidden on overlay
            </div>
          )}
          <div
            className="w-full overflow-hidden flex items-end justify-center"
            style={{ height: `${Math.max(40, scaledHeight + 12)}px` }}
          >
            <div
              style={{
                width: '1920px',
                height: '116px',
                transform: `scale(${scale})`,
                transformOrigin: 'bottom center',
                flexShrink: 0,
              }}
            >
              <WeddingBottomFrameBar state={frameState} />
            </div>
          </div>
        </div>
      </div>

      {/* Pricing & Unlock Bar (when locked) */}
      {!isUnlocked && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="font-display font-bold text-sm text-slate-900">
              Activate Live OBS / vMix Overlay — Only ₹50 per Day
            </h3>
            <p className="text-xs text-slate-600">
              Test both themes and edit Groom/Bride text freely above. Unlock to copy the live overlay URL and push changes to your broadcast.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-white rounded-lg border border-amber-200">
              {WEDDING_FRAME_DURATION_OPTIONS.map((opt) => (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => setSelectedDays(opt.days)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer tabular-nums ${
                    selectedDays === opt.days
                      ? 'bg-[#9D1337] text-white'
                      : 'text-slate-700 hover:bg-amber-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="px-4 py-2 rounded-lg bg-[#9D1337] hover:bg-[#7D0C2B] text-white text-xs font-bold transition-colors cursor-pointer tabular-nums"
            >
              Pay ₹{selectedDays * WEDDING_FRAME_PRICE_PER_DAY_INR} &amp; Unlock
            </button>
          </div>
        </div>
      )}

      {/* Theme Selector (2 Themes) + Language & Font Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Two Themes */}
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs p-5 space-y-3">
          <h3 className="font-display font-bold text-sm text-slate-900">
            Select Bottom Frame Theme (2 Designs)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {WEDDING_FRAME_THEMES.map((theme) => {
              const active = frameState.themeId === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => applyTheme(theme.id)}
                  className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'border-[#9D1337] bg-rose-50/40 ring-1 ring-[#9D1337]/30'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-bold text-sm text-slate-900">
                      {theme.name}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/10"
                        style={{ background: theme.swatchPrimary }}
                      />
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/10"
                        style={{ background: theme.swatchSecondary }}
                      />
                    </div>
                  </div>
                  <p className="text-xs font-semibold text-slate-700 mt-1">
                    {theme.nativeName}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                    {theme.shortDesc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Language Quick Presets + Font Picker */}
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display font-bold text-sm text-slate-900 flex items-center gap-1.5">
              <Type className="w-4 h-4 text-[#9D1337]" aria-hidden="true" />
              <span>Language &amp; Font (मराठी / हिंदी / English)</span>
            </h3>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  ['mr', 'मराठी'],
                  ['hi', 'हिंदी'],
                  ['en', 'English'],
                ] as Array<[WeddingFrameLanguage, string]>
              ).map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => applyLanguagePreset(code)}
                  className={`px-3 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                    frameState.language === code
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="wedding-font-select"
              className="block text-xs font-semibold text-slate-600"
            >
              Active Font Style (All fonts support Hindi, Marathi &amp; English)
            </label>
            <select
              id="wedding-font-select"
              value={frameState.fontId}
              onChange={(e) => updateField('fontId', e.target.value as WeddingFrameFontId)}
              className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#9D1337]/30"
            >
              {WEDDING_FRAME_FONTS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label} — {f.scriptSupport}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              {WEDDING_FRAME_FONTS.slice(0, 4).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => updateField('fontId', f.id)}
                  className={`px-2.5 py-2 rounded-lg border text-center transition-colors cursor-pointer ${
                    frameState.fontId === f.id
                      ? 'border-[#9D1337] bg-rose-50/50 text-[#9D1337]'
                      : 'border-slate-200 hover:border-slate-300 text-slate-700'
                  }`}
                >
                  <span
                    className="block text-sm truncate"
                    style={{ fontFamily: f.cssFamily }}
                  >
                    {f.sample.split(' ')[0]}
                  </span>
                  <span className="block text-[10px] text-slate-500 truncate mt-0.5">
                    {f.label.split(' ')[0]}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Text Editor Form */}
      <div className="rounded-xl bg-white border border-slate-200 shadow-xs p-5 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display font-bold text-sm text-slate-900">
            Edit Groom, Bride, Event &amp; Welcome Text
          </h3>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Text</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <Field
            label="Groom Prefix (e.g. चि. / MR.)"
            value={frameState.groomPrefix}
            onChange={(v) => updateField('groomPrefix', v)}
          />
          <Field
            label="Groom Name (वर नाव)"
            value={frameState.groomName}
            onChange={(v) => updateField('groomName', v)}
          />
          <Field
            label="Connector (व / संग / &)"
            value={frameState.connector}
            onChange={(v) => updateField('connector', v)}
          />
          <Field
            label="Bride Prefix (e.g. चि.सौ.का. / MS.)"
            value={frameState.bridePrefix}
            onChange={(v) => updateField('bridePrefix', v)}
          />
          <Field
            label="Bride Name (वधू नाव)"
            value={frameState.brideName}
            onChange={(v) => updateField('brideName', v)}
          />
          <Field
            label="Middle Word (यांचा / का / 's)"
            value={frameState.middleWord}
            onChange={(v) => updateField('middleWord', v)}
          />
          <Field
            label="Event Title (शुभमंगल / हळदी)"
            value={frameState.eventTitle}
            onChange={(v) => updateField('eventTitle', v)}
          />
          <Field
            label="Event Subtitle (सोहळा / समारंभ)"
            value={frameState.eventSubtitle}
            onChange={(v) => updateField('eventSubtitle', v)}
          />
          <Field
            label="Family Surname (आडनाव / Family)"
            value={frameState.familyName}
            onChange={(v) => updateField('familyName', v)}
          />
          <Field
            label="Welcome Line (Left)"
            value={frameState.welcomePrefix}
            onChange={(v) => updateField('welcomePrefix', v)}
          />
          <Field
            label="Welcome Line (Right)"
            value={frameState.welcomeSuffix}
            onChange={(v) => updateField('welcomeSuffix', v)}
          />
        </div>

        {/* Decorative Artwork Toggles */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-4">
          <span className="text-xs font-semibold text-slate-500">Show Icons:</span>
          {(
            [
              ['showLeftArt', 'Kalash & Tabla'],
              ['showHandsArt', 'Clasped Hands'],
              ['showShehnai', 'Shehnai Horn'],
              ['showNamaste', 'Namaste Hands'],
            ] as Array<[keyof WeddingFrameState, string]>
          ).map(([key, label]) => (
            <label
              key={key}
              className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={Boolean(frameState[key])}
                onChange={(e) => updateField(key, e.target.checked as never)}
                className="w-4 h-4 rounded accent-[#9D1337]"
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </div>

      {/* OBS / vMix Overlay Links */}
      <div className="rounded-xl bg-white border border-slate-200 shadow-xs p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-[#9D1337]" aria-hidden="true" />
            <h3 className="font-display font-bold text-sm text-slate-900">
              OBS Studio &amp; vMix Browser Source Links
            </h3>
          </div>
          <span className="text-[11px] font-medium text-slate-500">
            Recommended size: 1920 × 1080
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(
            [
              ['transparent', 'Transparent PNG Mode'],
              ['green', 'Green Screen (Chroma)'],
              ['blue', 'Blue Screen (Chroma)'],
            ] as Array<[keyof typeof overlayUrls, string]>
          ).map(([key, label]) => (
            <div
              key={key}
              className="rounded-lg border border-slate-200 p-3 flex flex-col gap-2 bg-slate-50/70"
            >
              <span className="text-xs font-bold text-slate-800">{label}</span>
              <input
                type="text"
                readOnly
                value={isUnlocked ? overlayUrls[key] : 'Unlock ₹50/day to reveal live link'}
                className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white text-[11px] font-mono text-slate-600"
              />
              <button
                type="button"
                onClick={() => void copyUrl(key, label)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                {copiedKey === key ? (
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{copiedKey === key ? 'Copied' : isUnlocked ? 'Copy URL' : 'Unlock to Copy'}</span>
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Payment Modal (Razorpay ₹50/day) */}
      {refreshUnlocks && (
        <ThemeUpiQrModal
          open={qrModalOpen}
          userId={unlockUserId}
          themeId={WEDDING_FRAME_THEME_ID}
          themeName="Haldi & Wedding Bottom Frame"
          days={selectedDays}
          fixedAmountInr={selectedDays * WEDDING_FRAME_PRICE_PER_DAY_INR}
          currentUnlockEntry={currentUnlockEntry}
          refreshUnlocks={refreshUnlocks}
          onClose={() => setQrModalOpen(false)}
          onUnlocked={() => {
            onToast('Haldi & Wedding Bottom Frame unlocked! Live overlay links active.');
            void pushWeddingFrameToRtdb(roomId, frameState);
          }}
        />
      )}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-600 mb-1">
        {label}
      </label>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#9D1337]/30"
      />
    </div>
  );
}
