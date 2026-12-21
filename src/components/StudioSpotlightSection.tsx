import { useEffect, useState } from 'react';
import { ArrowRight, ExternalLink, Instagram, Maximize2, Phone, Video, X, Youtube } from 'lucide-react';
import { Language, STUDIO_CONTACT } from '../data/content';
import { ScrollReveal } from './ScrollReveal';

interface StudioSpotlightSectionProps {
  lang: Language;
  onBookNow: () => void;
}

const SPOTLIGHT_PILLARS: Array<{
  index: string;
  title: Record<Language, string>;
  detail: Record<Language, string>;
}> = [
  {
    index: '01.',
    title: {
      en: 'Live Streaming',
      mr: 'लाईव्ह स्ट्रीमिंग',
      hi: 'लाइव स्ट्रीमिंग',
      gu: 'લાઇવ સ્ટ્રીમિંગ',
    },
    detail: {
      en: '4K & Full HD multi-camera vision switching backed by dual-network redundancy.',
      mr: '4K व Full HD मल्टी-कॅमेरा स्विचिंग आणि ड्युअल नेटवर्क बॅकअपसह अखंड प्रक्षेपण.',
      hi: '4K और Full HD मल्टी-कैमरा स्विचिंग और डुअल नेटवर्क बैकअप के साथ बिना रुकावट प्रसारण।',
      gu: '4K અને Full HD મલ્ટી-કેમેરા સ્વિચિંગ અને ડ્યુઅલ નેટવર્ક બેકઅપ સાથે અવિરત પ્રસારણ.',
    },
  },
  {
    index: '02.',
    title: {
      en: 'Event Coverage',
      mr: 'इव्हेंट कव्हरेज',
      hi: 'इवेंट कवरेज',
      gu: 'ઇવેન્ટ કવરેજ',
    },
    detail: {
      en: 'Complete video and clean mixer-audio coverage for weddings, Haldi, birthdays & stage events.',
      mr: 'लग्न, हळदी, वाढदिवस, सांस्कृतिक व धार्मिक सोहळ्यांचे संपूर्ण व्हिडिओ व ऑडिओ कव्हरेज.',
      hi: 'शादी, हल्दी, जन्मदिन, सांस्कृतिक और धार्मिक आयोजनों का संपूर्ण वीडियो व ऑडियो कवरेज।',
      gu: 'લગ્ન, હળદી, જન્મદિવસ, સાંસ્કૃતિક અને ધાર્મિક પ્રસંગોનું સંપૂર્ણ વિડિયો અને ઓડિયો કવરેજ.',
    },
  },
  {
    index: '03.',
    title: {
      en: 'YouTube Live',
      mr: 'YouTube लाईव्ह',
      hi: 'YouTube लाइव',
      gu: 'YouTube લાઇવ',
    },
    detail: {
      en: 'Stream live on our official YouTube (@stareventlive01) channel or via private family links.',
      mr: 'अधिकृत YouTube (@stareventlive01) चॅनेलवर पब्लिक किंवा प्रायव्हेट लिंकद्वारे थेट प्रक्षेपण.',
      hi: 'आधिकारिक YouTube (@stareventlive01) चैनल पर पब्लिक या प्राइवेट लिंक द्वारा लाइव प्रसारण।',
      gu: 'સત્તાવાર YouTube (@stareventlive01) ચેનલ પર પબ્લિક અથવા પ્રાઇવેટ લિંક દ્વારા લાઇવ પ્રસારણ.',
    },
  },
  {
    index: '04.',
    title: {
      en: 'Sports & More',
      mr: 'क्रीडा व इतर स्पर्धा',
      hi: 'खेल और अन्य टूर्नामेंट',
      gu: 'રમતગમત અને સ્પર્ધાઓ',
    },
    detail: {
      en: 'Day-night Cricket & Kabaddi tournaments with live scoreboards, raid timers & sponsor slates.',
      mr: 'डे-नाईट क्रिकेट व कबड्डी स्पर्धांसाठी रिअल-टाईम स्कोअरबोर्ड, रेड टायमर व स्पॉन्सर ग्राफिक्स.',
      hi: 'डे-नाइट क्रिकेट और कबड्डी टूर्नामेंट के लिए लाइव स्कोरबोर्ड, रेड टाइमर और स्पॉन्सर ग्राफिक्स।',
      gu: 'ડે-નાઇટ ક્રિકેટ અને કબડ્ડી ટુર્નામેન્ટ માટે લાઇવ સ્કોરબોર્ડ, રેઇડ ટાઈમર અને સ્પોન્સર ગ્રાફિક્સ.',
    },
  },
];

export function StudioSpotlightSection({ lang, onBookNow }: StudioSpotlightSectionProps) {
  const [posterError, setPosterError] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    if (!lightboxOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxOpen]);

  return (
    <section
      id="spotlight"
      className="py-12 sm:py-20 lg:py-24 border-b border-orange-200/70 bg-transparent"
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center">
          {/* Left: Official Promotional Poster */}
          <ScrollReveal direction="left" className="lg:col-span-5">
            <figure className="studio-card-animate group bg-white border border-orange-200 rounded-2xl p-3 sm:p-4 shadow-[0_18px_48px_rgba(15,23,42,0.08)]">
              {!posterError ? (
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label={
                    lang === 'mr'
                      ? 'स्टार इव्हेंट लाईव्ह अधिकृत पोस्टर मोठ्या आकारात पहा'
                      : 'View Star Event Live official poster in full screen'
                  }
                  className="relative block w-full aspect-square overflow-hidden rounded-xl bg-[#FFF7ED] border border-orange-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8C00]"
                >
                  <img
                    src={STUDIO_CONTACT.promoPosterPath}
                    alt="Star Event Live promotional poster featuring Bharat Nirguda (9890175727) — Capture, Stream, Share. Your Event, Our Coverage: Live Streaming, Event Coverage, YouTube Live, Sports & More."
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                    onError={() => setPosterError(true)}
                    className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
                  />
                  <span className="pointer-events-none absolute right-3 bottom-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/95 border border-orange-200 text-xs font-bold text-slate-900 shadow-sm opacity-95 group-hover:opacity-100 transition-opacity">
                    <Maximize2 className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                    <span>{lang === 'mr' ? 'पूर्ण पहा' : 'Full View'}</span>
                  </span>
                </button>
              ) : (
                <div className="aspect-square rounded-xl bg-gradient-to-br from-[#FFF7ED] via-[#FFEDD5] to-white border border-orange-200 flex flex-col items-center justify-center p-8 text-center">
                  <Video className="w-10 h-10 text-[#EA580C] mb-3" aria-hidden="true" />
                  <p className="font-display text-2xl font-extrabold text-slate-900">
                    {STUDIO_CONTACT.brand}
                  </p>
                  <p className="text-sm text-slate-600 mt-2">
                    {lang === 'mr' ? 'कॅप्चर · स्ट्रीम · शेअर' : 'Capture · Stream · Share'}
                  </p>
                  <p className="font-mono text-base font-bold text-[#EA580C] mt-3 tabular-nums">
                    {STUDIO_CONTACT.founderName} · {STUDIO_CONTACT.phoneDisplay}
                  </p>
                </div>
              )}

              <figcaption className="mt-3 px-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span className="font-medium text-slate-700">
                  {STUDIO_CONTACT.founderName} · {STUDIO_CONTACT.brand}
                </span>
                <span className="font-mono font-bold text-[#EA580C] tabular-nums">
                  {STUDIO_CONTACT.phoneDisplay}
                </span>
              </figcaption>
            </figure>
          </ScrollReveal>

          {/* Right: Editorial Brand Story & Capabilities */}
          <ScrollReveal direction="right" delay={100} className="lg:col-span-7 space-y-8">
            <div className="space-y-3.5">
              <p className="text-xs sm:text-sm font-bold text-[#EA580C] uppercase tracking-wider">
                {lang === 'mr'
                  ? 'कॅप्चर · स्ट्रीम · शेअर · अधिकृत स्टुडिओ प्रोफाइल'
                  : 'Capture · Stream · Share · Official Studio Spotlight'}
              </p>
              <h2
                className={`font-display text-2xl sm:text-4xl font-bold text-slate-900 [text-wrap:balance] ${
                  lang === 'mr' ? 'leading-[1.38] tracking-normal' : 'leading-[1.2] tracking-tight'
                }`}
              >
                {lang === 'mr'
                  ? 'तुमचा कार्यक्रम, आमचे विश्वासार्ह थेट कव्हरेज'
                  : 'Your Event, Our Broadcast Coverage'}
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-[1.75] max-w-2xl">
                {lang === 'mr'
                  ? 'भारत निरगुडा यांच्या नेतृत्वाखाली Star Event Live तुमचे प्रत्येक क्रीडा सामने, लग्न-हळदी सोहळे आणि सांस्कृतिक कार्यक्रम प्रोफेशनल कॅमेरा टीम, स्वच्छ ऑडिओ आणि अखंड YouTube लाईव्हसह जगासमोर सादर करते.'
                  : 'Led by Bharat Nirguda, Star Event Live brings broadcast-grade multi-camera rigs, clean mixer audio, and custom live graphics to every sports tournament, wedding ceremony, and community stage across Maharashtra.'}
              </p>
            </div>

            {/* 4 Broadcast Pillars matching the poster */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6 pt-6 border-t border-orange-200/80">
              {SPOTLIGHT_PILLARS.map((pillar) => (
                <div key={pillar.index} className="space-y-2">
                  <h3 className="font-display text-base font-bold text-slate-900 leading-snug">
                    <span className="font-mono text-sm font-extrabold text-[#EA580C] mr-2 tabular-nums">
                      {pillar.index}
                    </span>
                    {pillar.title[lang]}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {pillar.detail[lang]}
                  </p>
                </div>
              ))}
            </div>

            {/* Direct Action Row */}
            <div className="pt-2 flex flex-wrap items-center gap-2.5 sm:gap-3.5">
              <button
                type="button"
                onClick={onBookNow}
                className="btn-primary-pro w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-3 text-sm font-bold rounded-xl text-center sm:whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8C00] focus-visible:ring-offset-2 focus-visible:ring-offset-white"
              >
                <span>{lang === 'mr' ? 'कार्यक्रम बुक करा' : 'Book Your Coverage'}</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>

              <a
                href={STUDIO_CONTACT.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-glass-pro flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-3 text-xs sm:text-sm font-semibold text-slate-800 rounded-xl whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8C00]"
              >
                <Youtube className="w-4 h-4 text-[#EA580C] shrink-0" aria-hidden="true" />
                <span>{STUDIO_CONTACT.youtubeHandle}</span>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              </a>

              {STUDIO_CONTACT.instagramAccounts.map((ig) => (
                <a
                  key={ig.handle}
                  href={ig.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-3 text-xs sm:text-sm font-semibold text-slate-800 hover:text-[#EA580C] bg-white border border-orange-200 hover:border-[#FF8C00] rounded-xl transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8C00]"
                >
                  <Instagram className="w-4 h-4 text-[#EA580C] shrink-0" aria-hidden="true" />
                  <span>{ig.handle}</span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                </a>
              ))}

              <a
                href={STUDIO_CONTACT.phoneHref}
                className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-3 text-sm font-mono font-bold text-[#EA580C] hover:text-[#C2410C] transition-colors whitespace-nowrap tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8C00] rounded-lg"
              >
                <Phone className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{STUDIO_CONTACT.phoneDisplay}</span>
              </a>
            </div>
          </ScrollReveal>
        </div>
      </div>

      {/* Full-resolution Poster Lightbox Modal */}
      {lightboxOpen && !posterError && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'mr' ? 'स्टार इव्हेंट लाईव्ह अधिकृत पोस्टर' : 'Star Event Live Official Poster'}
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-2xl w-full bg-white border border-orange-200 rounded-2xl p-3 sm:p-4 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label={lang === 'mr' ? 'बंद करा' : 'Close'}
              className="absolute top-2 right-2 sm:-top-3 sm:-right-3 w-10 h-10 rounded-full bg-[#EA580C] hover:bg-[#C2410C] text-white flex items-center justify-center shadow-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8C00]"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>

            <div className="overflow-hidden rounded-xl bg-[#FFF7ED]">
              <img
                src={STUDIO_CONTACT.promoPosterPath}
                alt="Star Event Live official promotional poster — Bharat Nirguda 9890175727"
                referrerPolicy="no-referrer"
                className="w-full h-auto max-h-[80vh] object-contain mx-auto"
              />
            </div>

            <div className="mt-3 px-1 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <span className="font-medium text-slate-800">
                {STUDIO_CONTACT.brand} · {STUDIO_CONTACT.founderName}
              </span>
              <a
                href={STUDIO_CONTACT.phoneHref}
                className="font-mono font-bold text-[#EA580C] hover:text-[#C2410C] transition-colors tabular-nums"
              >
                {lang === 'mr' ? 'थेट कॉल:' : 'Direct Hotline:'} {STUDIO_CONTACT.phoneDisplay}
              </a>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
