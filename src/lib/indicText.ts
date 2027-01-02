import { type DependencyList, type RefObject, useEffect } from 'react';

/**
 * Matches Devanagari (Hindi, Marathi, Sanskrit, Nepali) and other major Indic scripts.
 */
export const INDIC_SCRIPT_RE =
  /[\u0900-\u097F\u0A80-\u0AFF\u0980-\u09FF\u0A00-\u0A7F\u0B00-\u0B7F\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F]/;

export function hasIndicText(value: unknown): boolean {
  return typeof value === 'string' && INDIC_SCRIPT_RE.test(value);
}

interface SavedInlineFontSize {
  value: string;
  priority: string;
}

const savedFontSizeMap = new WeakMap<HTMLElement, SavedInlineFontSize>();
const FIT_STEPS = [0.92, 0.85, 0.78, 0.72, 0.66, 0.6, 0.54];
const MIN_READABLE_PX = 8.5;
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT']);

function restoreFontSize(el: HTMLElement) {
  const saved = savedFontSizeMap.get(el);
  if (!saved) return;
  if (saved.value) {
    el.style.setProperty('font-size', saved.value, saved.priority);
  } else {
    el.style.removeProperty('font-size');
  }
  savedFontSizeMap.delete(el);
}

function saveOriginalFontSize(el: HTMLElement) {
  if (savedFontSizeMap.has(el)) return;
  savedFontSizeMap.set(el, {
    value: el.style.getPropertyValue('font-size'),
    priority: el.style.getPropertyPriority('font-size'),
  });
}

function isClippingOverflow(value: string): boolean {
  return value === 'hidden' || value === 'clip';
}

function findCompactClipHost(el: HTMLElement, root: HTMLElement): HTMLElement | null {
  let curr: HTMLElement | null = el.parentElement;
  let depth = 0;
  while (curr && curr !== root && depth < 4) {
    const cs = window.getComputedStyle(curr);
    const clipsX = isClippingOverflow(cs.overflowX);
    const clipsY = isClippingOverflow(cs.overflowY);
    if ((clipsX || clipsY) && curr.clientHeight > 0 && curr.clientHeight <= 140) {
      return curr;
    }
    curr = curr.parentElement;
    depth += 1;
  }
  return null;
}

function hasOverflow(el: HTMLElement, clipHost: HTMLElement | null): boolean {
  const cs = window.getComputedStyle(el);
  const elClipsX = isClippingOverflow(cs.overflowX);
  const elClipsY = isClippingOverflow(cs.overflowY);

  if (elClipsX && el.clientWidth > 16 && el.scrollWidth > el.clientWidth + 2) {
    return true;
  }
  if (elClipsY && el.clientHeight > 10 && el.scrollHeight > el.clientHeight + 2) {
    return true;
  }

  if (clipHost) {
    const hostCs = window.getComputedStyle(clipHost);
    const hostClipsY = isClippingOverflow(hostCs.overflowY);
    const hostClipsX = isClippingOverflow(hostCs.overflowX);

    if (
      hostClipsY &&
      clipHost.clientHeight > 10 &&
      el.offsetHeight > clipHost.clientHeight + 2
    ) {
      return true;
    }
    if (
      hostClipsX &&
      clipHost.clientWidth > 16 &&
      el.scrollWidth > clipHost.clientWidth + 2
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Scans an overlay root and applies safe Devanagari/Indic typography attributes
 * + gentle auto-fit scaling ONLY on elements that actually contain Hindi/Marathi/etc. text.
 * English/numeric elements stay 100% untouched.
 */
export function applyIndicTextFixes(root: HTMLElement | null) {
  if (!root || typeof window === 'undefined' || typeof document === 'undefined') return;

  const activeTextEls = new Set<HTMLElement>();
  const activeHostEls = new Set<HTMLElement>();

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const raw = node.nodeValue;
    if (raw && INDIC_SCRIPT_RE.test(raw)) {
      const parent = node.parentElement;
      if (parent && parent instanceof HTMLElement && !SKIP_TAGS.has(parent.tagName)) {
        activeTextEls.add(parent);
        const clipHost = findCompactClipHost(parent, root);
        if (clipHost) {
          activeHostEls.add(clipHost);
        }
      }
    }
    node = walker.nextNode();
  }

  // Clean up elements that no longer contain Indic text (or switched back to English)
  const prevTextEls = root.querySelectorAll<HTMLElement>('[data-indic-text="true"]');
  for (let i = 0; i < prevTextEls.length; i += 1) {
    const el = prevTextEls[i];
    if (!activeTextEls.has(el)) {
      el.removeAttribute('data-indic-text');
      el.removeAttribute('data-indic-fit');
      restoreFontSize(el);
    }
  }

  const prevHostEls = root.querySelectorAll<HTMLElement>('[data-indic-host="true"]');
  for (let i = 0; i < prevHostEls.length; i += 1) {
    const el = prevHostEls[i];
    if (!activeHostEls.has(el)) {
      el.removeAttribute('data-indic-host');
    }
  }

  if (activeTextEls.size === 0) return;

  // Phase 1: restore any previous fit scaling & apply Indic attributes
  const textEntries: Array<{ el: HTMLElement; clipHost: HTMLElement | null }> = [];
  activeTextEls.forEach((el) => {
    restoreFontSize(el);
    el.removeAttribute('data-indic-fit');
    el.setAttribute('data-indic-text', 'true');
    const clipHost = findCompactClipHost(el, root);
    if (clipHost) {
      clipHost.setAttribute('data-indic-host', 'true');
    }
    textEntries.push({ el, clipHost });
  });

  // Phase 2: measure base font size after Indic font/line-height rules apply
  const baseSizes = textEntries.map(({ el }) => parseFloat(window.getComputedStyle(el).fontSize) || 14);

  // Phase 3: gently shrink ONLY overflowing Indic elements so matras & long names fit cleanly
  for (let i = 0; i < textEntries.length; i += 1) {
    const { el, clipHost } = textEntries[i];
    const basePx = baseSizes[i];
    if (basePx <= MIN_READABLE_PX) continue;
    if (!hasOverflow(el, clipHost)) continue;

    saveOriginalFontSize(el);
    for (let s = 0; s < FIT_STEPS.length; s += 1) {
      const nextPx = Math.max(MIN_READABLE_PX, Math.round(basePx * FIT_STEPS[s] * 10) / 10);
      el.style.setProperty('font-size', `${nextPx}px`, 'important');
      el.setAttribute('data-indic-fit', String(s + 1));
      if (!hasOverflow(el, clipHost) || nextPx <= MIN_READABLE_PX) {
        break;
      }
    }
  }
}

/**
 * React hook that keeps Hindi/Marathi/Gujarati text unclipped across all dynamic
 * overlay updates, theme switches, container resizes, and webfont loads.
 */
export function useIndicTextAutoFix(
  containerRef: RefObject<HTMLElement | null>,
  deps: DependencyList = []
) {
  useEffect(() => {
    const root = containerRef.current;
    if (!root || typeof window === 'undefined') return;

    let rafId: number | null = null;
    let isApplying = false;
    let observer: MutationObserver | null = null;

    const runFixesSafely = () => {
      if (isApplying) return;
      isApplying = true;
      try {
        observer?.disconnect();
        applyIndicTextFixes(root);
      } finally {
        isApplying = false;
        observer?.observe(root, {
          subtree: true,
          childList: true,
          characterData: true,
        });
      }
    };

    const schedule = () => {
      if (isApplying || rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        runFixesSafely();
      });
    };

    if (typeof MutationObserver !== 'undefined') {
      observer = new MutationObserver(schedule);
    }

    // Run immediately on mount/dep change so vMix/OBS frames are sharp right away
    runFixesSafely();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(schedule);
      ro.observe(root);
    }

    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) schedule();
      });
    }

    return () => {
      cancelled = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      ro?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
