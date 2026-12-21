import { useState } from 'react';
import { MessageCircle, MonitorPlay, Phone, Sparkles } from 'lucide-react';
import { Language, STUDIO_CONTACT } from '../data/content';

interface SoftwareOfferItem {
  id: string;
  name: string;
  imagePath: string;
  originalPrice: number;
  offerPrice: number;
  savingsPercent: number;
  tagLine: Record<Language, string>;
  highlights: string[];
  featured?: boolean;
}

const SOFTWARE_OFFERS: readonly SoftwareOfferItem[] = [
  {
    id: 'vmix-pro-28',
    name: 'vMix Pro 28',
    imagePath: '/assets/aistudio/image_e97da978.png',
    originalPrice: 8000,
    offerPrice: 2999,
    savingsPercent: 63,
    featured: true,
    tagLine: {
      en: 'Windows Edition · Lifetime Validity',
      mr: 'विंडोज एडिशन · लाईफटाईम व्हॅलिडिटी',
      hi: 'विंडोज़ एडिशन · लाइफटाइम वैलिडिटी',
      gu: 'વિન્ડોઝ એડિશન · લાઇફટાઇમ વેલિડિટી',
    },
    highlights: ['4K Live Streaming', 'Instant Replay & Multi-View', 'Full NDI Support'],
  },
  {
    id: 'premiere-pro',
    name: 'Adobe Premiere Pro',
    imagePath: '/assets/aistudio/image_2aea9eba.png',
    originalPrice: 5000,
    offerPrice: 3999,
    savingsPercent: 20,
    tagLine: {
      en: 'Pro Video Editing Suite · Full Setup',
      mr: 'प्रो व्हिडिओ एडिटिंग सूट · फुल सेटअप',
      hi: 'प्रो वीडियो एडिटिंग सूट · फुल सेटअप',
      gu: 'પ્રો વિડિયો એડિટિંગ સૂટ · ફુલ સેટઅપ',
    },
    highlights: ['4K Multi-Cam Editing', 'Broadcast Color Grading', 'Fast Export Presets'],
  },
  {
    id: 'after-effects',
    name: 'Adobe After Effects',
    imagePath: '/assets/aistudio/image_e99b191c.png',
    originalPrice: 5000,
    offerPrice: 2999,
    savingsPercent: 40,
    tagLine: {
      en: 'Motion Graphics & Broadcast VFX',
      mr: 'मोशन ग्राफिक्स आणि ब्रॉडकास्ट VFX',
      hi: 'मोशन ग्राफिक्स और ब्रॉडकास्ट VFX',
      gu: 'મોશન ગ્રાફિક્સ અને બ્રોડકાસ્ટ VFX',
    },
    highlights: ['Stinger & Overlay Design', '3D Titles & Intros', 'Pro VFX Templates'],
  },
  {
    id: 'capcut-pro',
    name: 'CapCut Pro',
    imagePath: '/assets/aistudio/image_9959fdb0.png',
    originalPrice: 3000,
    offerPrice: 1999,
    savingsPercent: 33,
    tagLine: {
      en: 'Premium · Lifetime License',
      mr: 'प्रीमियम · लाईफटाईम लायसन्स',
      hi: 'प्रीमियम · लाइफटाइम लाइसेंस',
      gu: 'પ્રીમિયમ · લાઇફટાઇમ લાયસન્સ',
    },
    highlights: ['All Pro Effects Unlocked', 'Auto Captions & AI Tools', 'No Watermark 4K Export'],
  },
  {
    id: 'adobe-photoshop',
    name: 'Adobe Photoshop',
    imagePath: '/assets/aistudio/image_8dd93048.png',
    originalPrice: 6899,
    offerPrice: 2999,
    savingsPercent: 57,
    tagLine: {
      en: 'Pro Photo Editing & Banner Design',
      mr: 'प्रो फोटो एडिटिंग आणि बॅनर डिझाइन',
      hi: 'प्रो फोटो एडिटिंग और बैनर डिज़ाइन',
      gu: 'પ્રો ફોટો એડિટિંગ અને બેનર ડિઝાઇન',
    },
    highlights: ['Tournament Posters & Thumbnails', 'AI Retouch & Background Cut', 'Full Lifetime Setup Support'],
  },
];

interface SoftwareOffersSectionProps {
  lang: Language;
}

export function SoftwareOffersSection({ lang }: SoftwareOffersSectionProps) {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const sectionHeading =
    lang === 'mr'
      ? 'प्रो ब्रॉडकास्ट आणि एडिटिंग सॉफ्टवेअर महा-ऑफर'
      : lang === 'hi'
        ? 'प्रो ब्रॉडकास्ट और एडिटिंग सॉफ्टवेयर महा-ऑफ़र'
        : lang === 'gu'
          ? 'પ્રો બ્રોડકાસ્ટ અને એડિટિંગ સોફ્ટવેર મહા-ઓફર'
          : 'PRO BROADCAST & EDITING SOFTWARE OFFERS';

  const sectionSubtitle =
    lang === 'mr'
      ? 'vMix Pro, Premiere Pro, After Effects, CapCut Pro आणि Adobe Photoshop — थेट इन्स्टॉलेशन सपोर्टसह खास सवलतीच्या दरात.'
      : lang === 'hi'
        ? 'vMix Pro, Premiere Pro, After Effects, CapCut Pro और Adobe Photoshop — तुरंत सेटअप सपोर्ट के साथ स्पेशल डिस्काउंट प्राइस पर।'
        : lang === 'gu'
          ? 'vMix Pro, Premiere Pro, After Effects, CapCut Pro અને Adobe Photoshop — ઇન્સ્ટન્ટ સેટઅપ સપોર્ટ સાથે સ્પેશિયલ ડિસ્કાઉન્ટ ભાવે.'
          : 'vMix Pro, Premiere Pro, After Effects, CapCut Pro, and Adobe Photoshop at special discounted prices with full installation support.';

  const orderLabel =
    lang === 'mr'
      ? 'WhatsApp वर घ्या'
      : lang === 'hi'
        ? 'WhatsApp पर लें'
        : lang === 'gu'
          ? 'WhatsApp પર લો'
          : 'Buy on WhatsApp';

  return (
    <section
      id="software-offers"
      aria-labelledby="software-offers-heading"
      className="relative py-10 sm:py-14 border-b border-orange-200/70 bg-transparent"
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-6 sm:space-y-8">
        {/* Highlighted Section Header */}
        <div className="relative overflow-hidden rounded-2xl bg-[#FFF7ED] border border-orange-200 p-5 sm:p-7 text-center space-y-2.5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#FF9E1B] via-[#EA580C] to-[#FF9E1B]"
          />

          <p className="inline-flex items-center justify-center gap-2 text-xs font-mono font-bold uppercase tracking-[0.16em] text-[#EA580C]">
            <Sparkles className="w-3.5 h-3.5 text-[#EA580C] shrink-0" aria-hidden="true" />
            <span>LIMITED TIME SPECIAL PRICE DROP · STAR EVENT LIVE</span>
          </p>

          <h2
            id="software-offers-heading"
            className="font-display text-2xl sm:text-4xl md:text-5xl font-black tracking-tight text-slate-900 [text-wrap:balance]"
          >
            {sectionHeading}
          </h2>

          <p className="text-xs sm:text-base text-slate-600 max-w-2xl mx-auto">
            {sectionSubtitle}
          </p>
        </div>

        {/* 5 Highlighted Product Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 sm:gap-5">
          {SOFTWARE_OFFERS.map((item) => {
            const whatsappHref = `https://wa.me/${STUDIO_CONTACT.whatsappNumber}?text=${encodeURIComponent(
              `Hello Star Event Live, I want to buy ${item.name} at the special offer price of ₹${item.offerPrice.toLocaleString('en-IN')} Only (Original ₹${item.originalPrice.toLocaleString('en-IN')}). Please share installation details.`
            )}`;

            return (
              <article
                key={item.id}
                className={`group relative rounded-2xl bg-white border overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-1 shadow-[0_12px_28px_-12px_rgba(15,23,42,0.12)] ${
                  item.featured
                    ? 'border-[#EA580C] ring-2 ring-[#FF8C00]/45'
                    : 'border-orange-200 hover:border-[#FF8C00]'
                }`}
              >
                {/* Top Strip */}
                <div className="overlay-home-header px-4 py-2.5 flex items-center justify-between gap-2">
                  <span className="font-display text-xs sm:text-sm font-black tracking-wide text-white uppercase truncate">
                    {item.name}
                  </span>
                  <span className="font-mono text-[11px] font-black text-orange-100 tabular-nums shrink-0">
                    SAVE {item.savingsPercent}%
                  </span>
                </div>

                {/* Product Box Artwork */}
                <div className="relative aspect-square w-full bg-gradient-to-b from-[#FFF7ED] via-white to-[#FFFBF7] p-4 sm:p-5 flex items-center justify-center overflow-hidden border-b border-orange-100">
                  {!failedImages[item.id] ? (
                    <img
                      src={item.imagePath}
                      alt={`${item.name} — Special Offer ₹${item.offerPrice} Only (Original ₹${item.originalPrice})`}
                      referrerPolicy="no-referrer"
                      loading="eager"
                      decoding="async"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [item.id]: true }))
                      }
                      className="w-full h-full object-contain drop-shadow-[0_10px_20px_rgba(15,23,42,0.18)] transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="w-full h-full rounded-xl bg-[#FFF3E0] border border-orange-200 flex flex-col items-center justify-center gap-2 p-4 text-center">
                      <MonitorPlay className="w-10 h-10 text-[#EA580C]" aria-hidden="true" />
                      <span className="font-display text-base font-black text-slate-900">
                        {item.name}
                      </span>
                    </div>
                  )}
                </div>

                {/* Pricing & Highlights */}
                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4 bg-white">
                  <div className="space-y-2.5">
                    <div>
                      <h3 className="font-display text-lg sm:text-xl font-black text-slate-900 leading-tight">
                        {item.name}
                      </h3>
                      <p className="text-[11px] sm:text-xs font-medium text-slate-600 mt-0.5">
                        {item.tagLine[lang]}
                      </p>
                    </div>

                    {/* Slashed Price + Highlighted Offer Price */}
                    <div className="rounded-xl bg-[#FFF7ED] border border-orange-200 px-3.5 py-2.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-sm sm:text-base font-bold text-slate-400 line-through decoration-2 decoration-[#EA580C] tabular-nums">
                          ₹{item.originalPrice.toLocaleString('en-IN')}
                        </span>
                        <span className="font-display text-2xl sm:text-3xl font-black text-[#EA580C] tabular-nums">
                          ₹{item.offerPrice.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <span className="font-display text-xs font-black uppercase tracking-wider text-slate-700">
                        Only
                      </span>
                    </div>

                    {/* Clean Unboxed Feature List */}
                    <ul className="space-y-1 text-xs text-slate-700">
                      {item.highlights.map((point) => (
                        <li key={point} className="flex items-center gap-2">
                          <span aria-hidden="true" className="text-[#EA580C] font-bold">
                            ·
                          </span>
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Direct WhatsApp Purchase Action */}
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-primary-pro w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black text-white whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8C00]"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      {orderLabel} · ₹{item.offerPrice.toLocaleString('en-IN')}
                    </span>
                  </a>
                </div>
              </article>
            );
          })}
        </div>

        {/* Bottom Direct Call & Bundle Bar */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 text-center">
          <p className="text-xs sm:text-sm font-semibold text-slate-700">
            Instant Remote Installation &amp; Activation Support Available ·{' '}
            <span className="text-[#EA580C] font-bold">All 5 Software Deals Active Today</span>
          </p>
          <a
            href={STUDIO_CONTACT.phoneHref}
            className="btn-primary-pro min-h-[42px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl text-xs sm:text-sm font-black text-white whitespace-nowrap tabular-nums"
          >
            <Phone className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Call {STUDIO_CONTACT.phoneDisplay}</span>
          </a>
        </div>
      </div>
    </section>
  );
}
