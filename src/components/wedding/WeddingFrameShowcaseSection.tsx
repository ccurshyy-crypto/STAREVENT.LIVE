import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Type } from 'lucide-react';
import type { Language } from '../../data/content';
import { WEDDING_FRAME_PRICE_PER_DAY_INR } from '../../lib/themeQrUnlock';
import {
  createDefaultWeddingFrameState,
  WEDDING_LANGUAGE_PRESETS,
  type WeddingFrameLanguage,
  type WeddingFrameThemeId,
} from '../../types/weddingFrame';
import { WeddingBottomFrameBar } from './WeddingBottomFrameBar';

interface WeddingFrameShowcaseSectionProps {
  lang: Language;
  onOpenStudio: () => void;
}

export function WeddingFrameShowcaseSection({
  lang,
  onOpenStudio,
}: WeddingFrameShowcaseSectionProps) {
  const [demoLang, setDemoLang] = useState<WeddingFrameLanguage>(
    lang === 'hi' ? 'hi' : lang === 'en' ? 'en' : 'mr'
  );
  const [groomName, setGroomName] = useState(WEDDING_LANGUAGE_PRESETS[demoLang].groomName);
  const [brideName, setBrideName] = useState(WEDDING_LANGUAGE_PRESETS[demoLang].brideName);
  const [familyName, setFamilyName] = useState(WEDDING_LANGUAGE_PRESETS[demoLang].familyName);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [boxWidth, setBoxWidth] = useState(960);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => setBoxWidth(el.clientWidth || 960);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const handleSelectLang = (nextLang: WeddingFrameLanguage) => {
    setDemoLang(nextLang);
    setGroomName(WEDDING_LANGUAGE_PRESETS[nextLang].groomName);
    setBrideName(WEDDING_LANGUAGE_PRESETS[nextLang].brideName);
    setFamilyName(WEDDING_LANGUAGE_PRESETS[nextLang].familyName);
  };

  const scale = Math.max(0.16, Math.min(1, (boxWidth - 16) / 1920));
  const scaledHeight = Math.round(116 * scale);

  const buildPreview = (themeId: WeddingFrameThemeId) => ({
    ...createDefaultWeddingFrameState('DEMO', themeId, demoLang),
    groomName,
    brideName,
    familyName,
  });

  const heading =
    lang === 'mr'
      ? 'हळदी व लग्न बॉटम फ्रेम'
      : lang === 'hi'
        ? 'हल्दी व शादी बॉटम फ्रेम'
        : 'Haldi & Wedding Bottom Frame';

  const subheading =
    lang === 'mr'
      ? 'फक्त ₹50 प्रति दिवस · वर, वधू आणि कुटुंबाचे नाव लाईव्ह बदला · मराठी, हिंदी आणि इंग्लिश फॉन्ट सपोर्ट'
      : lang === 'hi'
        ? 'सिर्फ ₹50 प्रति दिन · दूल्हा, दुल्हन और परिवार का नाम लाइव बदलें · हिंदी, मराठी और इंग्लिश फॉन्ट सपोर्ट'
        : 'Only ₹50 per day · Edit groom, bride & family names live · Full Marathi, Hindi & English font support';

  return (
    <section
      id="wedding-frames"
      className="relative py-16 sm:py-20 px-4 sm:px-6 lg:px-8 border-t border-white/10"
    >
      <div className="max-w-[1280px] mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">
              Only ₹{WEDDING_FRAME_PRICE_PER_DAY_INR} / Day · Live OBS &amp; vMix Lower-Third
            </p>
            <h2 className="font-display font-bold text-2xl sm:text-4xl text-white [text-wrap:balance]">
              {heading}
            </h2>
            <p className="text-sm text-zinc-300">{subheading}</p>
          </div>

          <button
            type="button"
            onClick={onOpenStudio}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#9D1337] hover:bg-[#BE185D] text-white text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Open Frame Studio</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Live Try-It Controls */}
        <div className="rounded-xl bg-zinc-900/90 border border-white/10 p-4 flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-zinc-400 flex items-center gap-1">
              <Type className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Language</span>
            </span>
            <div className="flex items-center gap-1 p-1 bg-zinc-950 rounded-lg border border-white/10">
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
                  onClick={() => handleSelectLang(code)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                    demoLang === code
                      ? 'bg-amber-400 text-zinc-950'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-w-[140px]">
            <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
              Groom Name (वर)
            </label>
            <input
              type="text"
              value={groomName}
              onChange={(e) => setGroomName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-white/15 text-sm text-white focus:outline-none focus:ring-2 focus:ring-amber-400/50"
            />
          </div>

          <div className="flex-1 min-w-[140px]">
            <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
              Bride Name (वधू)
            </label>
            <input
              type="text"
              value={brideName}
              onChange={(e) => setBrideName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-white/15 text-sm text-white focus:outline-none focus:ring-2 focus:ring-amber-400/50"
            />
          </div>

          <div className="flex-1 min-w-[140px]">
            <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
              Family Surname
            </label>
            <input
              type="text"
              value={familyName}
              onChange={(e) => setFamilyName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-white/15 text-sm text-white focus:outline-none focus:ring-2 focus:ring-amber-400/50"
            />
          </div>
        </div>

        {/* Two Live Theme Previews */}
        <div ref={boxRef} className="space-y-5">
          {(
            [
              {
                id: 'wedding-royal' as const,
                title: '01. Wedding Frame — शुभमंगल सोहळा',
                subtitle: 'Pearl damask · Gold pills · Crimson shadowed names · Maroon welcome banner',
                backdrop: 'bg-gradient-to-r from-[#2c0916] via-[#4a0f25] to-[#2c0916]',
              },
              {
                id: 'haldi-marigold' as const,
                title: '02. Haldi Frame — हळदी समारंभ',
                subtitle: 'Ivory-gold damask · Marigold pills · Vermilion names · Saffron welcome banner',
                backdrop: 'bg-gradient-to-r from-[#451a03] via-[#78350f] to-[#451a03]',
              },
            ]
          ).map((theme) => (
            <div
              key={theme.id}
              className="rounded-xl overflow-hidden border border-white/15 bg-zinc-950"
            >
              <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10">
                <div>
                  <h3 className="font-display font-bold text-base text-white">
                    {theme.title}
                  </h3>
                  <p className="text-xs text-zinc-400">{theme.subtitle}</p>
                </div>
                <span className="text-xs font-bold text-amber-300 tabular-nums">
                  ₹{WEDDING_FRAME_PRICE_PER_DAY_INR} / Day
                </span>
              </div>

              <div
                className={`w-full overflow-hidden flex items-end justify-center pt-5 pb-2 px-2 ${theme.backdrop}`}
              >
                <div
                  className="overflow-hidden flex items-end justify-center"
                  style={{ height: `${Math.max(42, scaledHeight + 10)}px` }}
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
                    <WeddingBottomFrameBar state={buildPreview(theme.id)} />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
