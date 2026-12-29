import { onValue, ref, set } from 'firebase/database';
import { rtdb, RTDB_DATABASE_URL } from '../firebase';
import {
  createDefaultWeddingFrameState,
  type WeddingFrameState,
  type WeddingFrameThemeId,
  type WeddingFrameLanguage,
  type WeddingFrameFontId,
} from '../types/weddingFrame';

const LOCAL_PREFIX = 'starevent_wedding_frame_v1:';

export function sanitizeWeddingRoomId(raw: string | null | undefined): string {
  const clean = String(raw || 'STAR-WEDDING')
    .trim()
    .toUpperCase()
    .replace(/[.#$[\]/\s]/g, '_')
    .replace(/[^A-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 64);
  return clean || 'STAR-WEDDING';
}

export function getWeddingRtdbPath(roomId: string): string {
  return `weddingFrames/${sanitizeWeddingRoomId(roomId)}`;
}

export function normalizeWeddingFrameState(
  raw: unknown,
  fallbackUid: string
): WeddingFrameState {
  const base = createDefaultWeddingFrameState(fallbackUid);
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  const themeId: WeddingFrameThemeId =
    r.themeId === 'haldi-marigold' ? 'haldi-marigold' : 'wedding-royal';
  const language: WeddingFrameLanguage =
    r.language === 'hi' || r.language === 'en' || r.language === 'mr' ? r.language : 'mr';
  const validFonts = new Set<string>([
    'noto-sans-dev',
    'rozha-one',
    'yatra-one',
    'tiro-marathi',
    'noto-serif-dev',
    'kalam',
    'laila',
    'plus-jakarta',
  ]);
  const fontId: WeddingFrameFontId =
    typeof r.fontId === 'string' && validFonts.has(r.fontId)
      ? (r.fontId as WeddingFrameFontId)
      : base.fontId;
  const str = (v: unknown, fallback: string, max = 80) =>
    typeof v === 'string' ? v.slice(0, max) : fallback;

  return {
    uid: str(r.uid, fallbackUid, 64),
    themeId,
    fontId,
    language,
    visible: r.visible !== false,
    groomPrefix: str(r.groomPrefix, base.groomPrefix, 24),
    groomName: str(r.groomName, base.groomName, 40),
    connector: str(r.connector, base.connector, 12),
    bridePrefix: str(r.bridePrefix, base.bridePrefix, 24),
    brideName: str(r.brideName, base.brideName, 40),
    middleWord: str(r.middleWord, base.middleWord, 18),
    eventTitle: str(r.eventTitle, themeId === 'haldi-marigold' ? 'हळदी' : base.eventTitle, 36),
    eventSubtitle: str(
      r.eventSubtitle,
      themeId === 'haldi-marigold' ? 'समारंभ' : base.eventSubtitle,
      36
    ),
    welcomePrefix: str(r.welcomePrefix, base.welcomePrefix, 52),
    familyName: str(r.familyName, base.familyName, 36),
    welcomeSuffix: str(r.welcomeSuffix, base.welcomeSuffix, 52),
    showLeftArt: r.showLeftArt !== false,
    showHandsArt: r.showHandsArt !== false,
    showShehnai: r.showShehnai !== false,
    showNamaste: r.showNamaste !== false,
    updatedAt: Number(r.updatedAt) || Date.now(),
  };
}

export function loadLocalWeddingFrame(roomId: string): WeddingFrameState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${LOCAL_PREFIX}${sanitizeWeddingRoomId(roomId)}`);
    if (!raw) return null;
    return normalizeWeddingFrameState(JSON.parse(raw), roomId);
  } catch {
    return null;
  }
}

export function saveLocalWeddingFrame(roomId: string, state: WeddingFrameState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${LOCAL_PREFIX}${sanitizeWeddingRoomId(roomId)}`,
      JSON.stringify(state)
    );
  } catch {
    // ignore quota error
  }
}

export async function pushWeddingFrameToRtdb(
  roomId: string,
  state: WeddingFrameState
): Promise<{ ok: boolean; error?: string }> {
  const path = getWeddingRtdbPath(roomId);
  const payload = {
    ...state,
    updatedAt: Date.now(),
  };
  saveLocalWeddingFrame(roomId, payload);

  // Use HTTPS REST PUT first for fast reliable delivery even across project auth mismatch
  try {
    const res = await fetch(`${RTDB_DATABASE_URL}/${path}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) return { ok: true };
  } catch {
    // fall through to SDK
  }

  try {
    await set(ref(rtdb, path), payload);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to sync wedding frame.',
    };
  }
}

export function subscribeWeddingFrameFromRtdb(
  roomId: string,
  onState: (state: WeddingFrameState) => void
): () => void {
  const path = getWeddingRtdbPath(roomId);
  let active = true;

  // Initial REST read so OBS/vMix paints immediately even before WebSocket handshake
  void fetch(`${RTDB_DATABASE_URL}/${path}.json`, {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (!active || !data) return;
      const normalized = normalizeWeddingFrameState(data, roomId);
      saveLocalWeddingFrame(roomId, normalized);
      onState(normalized);
    })
    .catch(() => {});

  const unsub = onValue(
    ref(rtdb, path),
    (snap) => {
      if (!active || !snap.exists()) return;
      const val = snap.val();
      if (!val || typeof val !== 'object') return;
      const normalized = normalizeWeddingFrameState(val, roomId);
      saveLocalWeddingFrame(roomId, normalized);
      onState(normalized);
    },
    () => {
      // ignore permission/network errors silently (REST poll fallback handles standalone OBS)
    }
  );

  // Lightweight fallback poll every 2.5s only for standalone environments where WS stalls
  const pollId = window.setInterval(() => {
    void fetch(`${RTDB_DATABASE_URL}/${path}.json`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const normalized = normalizeWeddingFrameState(data, roomId);
        onState(normalized);
      })
      .catch(() => {});
  }, 2500);

  return () => {
    active = false;
    unsub();
    window.clearInterval(pollId);
  };
}
