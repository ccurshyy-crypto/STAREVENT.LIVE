import { useEffect, useState } from 'react';
import {
  Maximize2,
  MessageCircle,
  MonitorPlay,
  Play,
  Sparkles,
  Tv,
  X,
} from 'lucide-react';
import { Language, STUDIO_CONTACT } from '../data/content';
import { CarbonRedScoreboardBar } from './cricket/CarbonRedScoreboardBar';
import { StarPulseScoreboardBar } from './cricket/StarPulseScoreboardBar';

interface HighlightedThemeItem {
  id: 'star-pulse-pro' | 'carbon-red-pro' | 'lightning-pro';
  indexLabel: string;
  name: string;
  badgeLabel: string;
  editionLabel: Record<Language, string>;
  imagePath: string;
  imageAlt: string;
  renderLiveStarPulse?: boolean;
  renderLiveCarbonRed?: boolean;
  featuredFullWidth?: boolean;
  stageStyle: 'ipl25-stadium' | 'carbon-studio' | 'electric-stadium';
  accentColor: string;
  tagline: Record<Language, string>;
  highlights: Record<Language, string[]>;
  whatsappText: string;
}

const NEW_BROADCAST_THEMES: readonly HighlightedThemeItem[] = [
  {
    id: 'star-pulse-pro',
    indexLabel: '01',
    name: 'IPL 25 Theme',
    badgeLabel: 'NEW · HD 16:9',
    featuredFullWidth: true,
    editionLabel: {
      en: 'Latest Release · Royal Blue, Pure Black & Golden Yellow · Dynamic Team Colors',
      mr: 'नवीन रिलीज · रॉयल ब्लू, प्युअर ब्लॅक व गोल्डन यलो · डायनॅमिक टीम कलर्स',
      hi: 'लेटेस्ट रिलीज़ · रॉयल ब्लू, प्योर ब्लैक और गोल्डन येलो · डायनेमिक टीम कलर्स',
      gu: 'લેટેસ્ટ રિલીઝ · રોયલ બ્લુ, પ્યોર બ્લેક અને ગોલ્ડન યલો · ડાયનેમિક ટીમ કલર્સ',
    },
    imagePath: '',
    imageAlt:
      'IPL 25 Live Cricket Scoreboard Theme — Royal Blue, Black & Gold Broadcast Strip with Dynamic Team Colors and Live 2nd Innings Chase',
    renderLiveStarPulse: true,
    stageStyle: 'ipl25-stadium',
    accentColor: '#E8B92C',
    tagline: {
      en: 'Our newest flagship IPL 25 broadcast scoreboard featuring dotted team halos, rotating center stat box (Inning / Projected / CRR), automatic 1st & 2nd innings dynamic team colors, clean white ball-by-ball boxes, and full-screen chase banners.',
      mr: 'आमची सर्वात नवीन IPL 25 फ्लॅगशिप ब्रॉडकास्ट स्कोअरबोर्ड थीम — डॉटेड टीम हेलो, रोटेटिंग सेंटर स्टॅट बॉक्स, 1ली व 2री इनिंग डायनॅमिक टीम कलर्स, स्वच्छ पांढरे बॉल बॉक्सेस आणि लाईव्ह चेस बॅनरसह.',
      hi: 'हमारी सबसे नई IPL 25 फ्लैगशिप ब्रॉडकास्ट स्कोरबोर्ड थीम — डॉटेड टीम हेलो, रोटेटिंग सेंटर स्टैट बॉक्स, पहली व दूसरी पारी के डायनेमिक टीम कलर्स, क्लीन व्हाइट बॉल बॉक्स और लाइव चेज़ बैनर के साथ।',
      gu: 'અમારી સૌથી નવી IPL 25 ફ્લેગશિપ બ્રોડકાસ્ટ સ્કોરબોર્ડ થીમ — ડોટેડ ટીમ હેલો, રોટેટિંગ સેન્ટર સ્ટેટ બોક્સ, પહેલી અને બીજી ઇનિંગ ડાયનેમિક ટીમ કલર્સ, ક્લીન વ્હાઇટ બોલ બોક્સ અને લાઇવ ચેઝ બેનર સાથે.',
    },
    highlights: {
      en: [
        'Dynamic Team Colors on Both 1st & 2nd Innings Broadcast Bars',
        'Crisp White Square Ball Boxes (0 · 1 · 2 · 4 · 6) & Bold Wicket Indicators',
        '1920×1080 Transparent OBS Studio & vMix Live Ready with Chase Graphics',
      ],
      mr: [
        '1ली व 2री दोन्ही इनिंग्ससाठी डायनॅमिक टीम कलर्स सपोर्ट',
        'स्वच्छ पांढरे बॉल बॉक्सेस (0 · 1 · 2 · 4 · 6) आणि बोल्ड विकेट इंडिकेटर',
        '1920×1080 ट्रान्सपरंट OBS Studio व vMix लाईव्ह रेडी',
      ],
      hi: [
        'पहली और दूसरी दोनों पारियों के लिए डायनेमिक टीम कलर्स सपोर्ट',
        'क्लीन व्हाइट बॉल बॉक्स (0 · 1 · 2 · 4 · 6) और बोल्ड विकेट इंडिकेटर',
        '1920×1080 ट्रांसपेरेंट OBS Studio और vMix लाइव रेडी',
      ],
      gu: [
        'પહેલી અને બીજી બંને ઇનિંગ માટે ડાયનેમિક ટીમ કલર્સ સપોર્ટ',
        'ક્લીન વ્હાઇટ બોલ બોક્સ (0 · 1 · 2 · 4 · 6) અને બોલ્ડ વિકેટ ઇન્ડિકેટર',
        '1920×1080 ટ્રાન્સપરન્ટ OBS Studio અને vMix લાઇવ રેડી',
      ],
    },
    whatsappText:
      'Hello Star Event Live, I saw the new IPL 25 Broadcast Scoreboard Theme highlighted on your home page and want to use it for my live cricket broadcast.',
  },
  {
    id: 'carbon-red-pro',
    indexLabel: '02',
    name: 'Carbon Red Pro Theme',
    badgeLabel: 'FREE · HD 16:9',
    editionLabel: {
      en: '100% Free Edition · Glossy Carbon Black & Crimson Red',
      mr: '100% मोफत · ग्लॉसी कार्बन ब्लॅक व क्रिमसन रेड',
      hi: '100% फ्री · ग्लॉसी कार्बन ब्लैक और क्रिमसन रेड',
      gu: '100% ફ્રી · ગ્લોસી કાર્બન બ્લેક અને ક્રિમસન રેડ',
    },
    imagePath: '/assets/aistudio/AUCTION__20261130_170055_0000_5c0fd920.png',
    imageAlt:
      'Carbon Red Pro Live Cricket Scoreboard Theme — Glossy Carbon Black, Metallic Silver Center Hub & Crimson Red Broadcast Patti',
    renderLiveCarbonRed: true,
    stageStyle: 'carbon-studio',
    accentColor: '#EF4444',
    tagline: {
      en: 'Glossy carbon-black lower-third scoreboard with metallic silver center hub, crimson red accents, live ball-by-ball tiles, and matching Match Summary, Batting Card, Versus & Playing XI graphics.',
      mr: 'ग्लॉसी कार्बन-ब्लॅक स्कोअरबोर्ड पट्टी — मेटॅलिक सिल्व्हर सेंटर हब, क्रिमसन रेड अ‍ॅक्सेंट, लाईव्ह बॉल-बाय-बॉल टाईल्स आणि मॅच समरी, बॅटिंग कार्ड, व्हर्सेस व प्लेइंग XI ग्राफिक्ससह.',
      hi: 'ग्लॉसी कार्बन-ब्लैक स्कोरबोर्ड पट्टी — मैटेलिक सिल्वर सेंटर हब, क्रिमसन रेड एक्सेंट, लाइव बॉल-बाय-बॉल टाइल्स और मैच समरी, बैटिंग कार्ड, वर्सेस व प्लेइंग XI ग्राफिक्स के साथ।',
      gu: 'ગ્લોસી કાર્બન-બ્લેક સ્કોરબોર્ડ પટ્ટી — મેટાલિક સિલ્વર સેન્ટર હબ, ક્રિમસન રેડ એક્સેન્ટ, લાઇવ બોલ-બાય-બોલ ટાઇલ્સ અને મેચ સમરી, બેટિંગ કાર્ડ, વર્સિસ અને પ્લેઇંગ XI ગ્રાફિક્સ સાથે.',
    },
    highlights: {
      en: [
        'Glossy Carbon Black Patti with Metallic Silver Rotating Info Hub',
        'Matching Match Summary, Batting Card, Versus & Playing XI Pack',
        'OBS Studio & vMix 16:9 Full HD Transparent Ready',
      ],
      mr: [
        'ग्लॉसी कार्बन ब्लॅक पट्टी आणि मेटॅलिक सिल्व्हर रोटेटिंग इन्फो हब',
        'मॅच समरी, बॅटिंग कार्ड, व्हर्सेस आणि प्लेइंग XI ग्राफिक्स पॅक',
        'OBS Studio व vMix 16:9 Full HD ट्रान्सपरंट रेडी',
      ],
      hi: [
        'ग्लॉसी कार्बन ब्लैक पट्टी और मैटेलिक सिल्वर रोटेटिंग इन्फो हब',
        'मैच समरी, बैटिंग कार्ड, वर्सेस और प्लेइंग XI ग्राफिक्स पैक',
        'OBS Studio व vMix 16:9 Full HD ट्रांसपेरेंट रेडी',
      ],
      gu: [
        'ગ્લોસી કાર્બન બ્લેક પટ્ટી અને મેટાલિક સિલ્વર રોટેટિંગ ઇન્ફો હબ',
        'મેચ સમરી, બેટિંગ કાર્ડ, વર્સિસ અને પ્લેઇંગ XI ગ્રાફિક્સ પેક',
        'OBS Studio અને vMix 16:9 Full HD ટ્રાન્સપરન્ટ રેડી',
      ],
    },
    whatsappText:
      'Hello Star Event Live, I saw the new Carbon Red Pro Broadcast Scoreboard Theme on your home page and want to use it for my live cricket broadcast.',
  },
  {
    id: 'lightning-pro',
    indexLabel: '03',
    name: 'Lightning Premier Theme',
    badgeLabel: 'FREE · HD 16:9',
    editionLabel: {
      en: '100% Free Edition · Electric Blue, Magenta & Gold',
      mr: '१००% मोफत एडिशन · इलेक्ट्रिक ब्लू, मॅजेंटा व गोल्ड',
      hi: '100% फ्री एडिशन · इलेक्ट्रिक ब्लू, मैजेंटा और गोल्ड',
      gu: '૧૦૦% ફ્રી એડિશન · ઇલેક્ટ્રિક બ્લુ, મેજેન્ટા અને ગોલ્ડ',
    },
    imagePath: '/assets/aistudio/Petarwadi_vs_Mamdapurwadi_Scoreboard_74b76db5.png',
    imageAlt:
      'Lightning Premier Live Cricket Scoreboard Theme — Electric Royal Blue, Hot Magenta Score Pill & Golden Lightning Chevron Broadcast Patti',
    stageStyle: 'electric-stadium',
    accentColor: '#F472B6',
    tagline: {
      en: 'High-voltage franchise league scoreboard crafted with golden lightning chevrons, hot magenta central score hub, target top hood, and glowing chase ticker.',
      mr: 'हाय-व्होल्टेज फ्रँचायझी लीग स्कोअरबोर्ड — गोल्डन लाइटनिंग शेवरॉन, हॉट मॅजेंटा सेंट्रल स्कोअर हब, टार्गेट हुड आणि लाईव्ह चेस टिकरसह.',
      hi: 'हाई-वोल्टेज फ्रैंचाइज़ी लीग स्कोरबोर्ड — गोल्डन लाइटनिंग शेवरॉन, हॉट मैजेंटा सेंट्रल स्कोर हब, टारगेट हुड और लाइव चेज़ टिकर के साथ।',
      gu: 'હાઇ-વોલ્ટેજ ફ્રેન્ચાઇઝી લીગ સ્કોરબોર્ડ — ગોલ્ડન લાઇટનિંગ શેવરોન, હોટ મેજેન્ટા સેન્ટ્રલ સ્કોર હબ, ટાર્ગેટ હૂડ અને લાઇવ ચેઝ ટિકર સાથે.',
    },
    highlights: {
      en: [
        'Hot Magenta Center Score Hub & Target Hood',
        'Golden Lightning Dividers & Colored Ball Dots',
        'Bottom Need Runs Display + Match Summary Sync',
      ],
      mr: [
        'हॉट मॅजेंटा सेंटर स्कोअर हब आणि टार्गेट हुड',
        'गोल्डन लाइटनिंग डिव्हायडर्स व कलर्ड बॉल डॉट्स',
        'बॉटम नीड रन्स डिस्प्ले + मॅच समरी सिंक',
      ],
      hi: [
        'हॉट मैजेंटा सेंटर स्कोर हब और टारगेट हुड',
        'गोल्डन लाइटनिंग डिवाइडर्स और कलर्ड बॉल डॉट्स',
        'बॉटम नीड रन्स डिस्प्ले + मैच समरी सिंक',
      ],
      gu: [
        'હોટ મેજેન્ટા સેન્ટર સ્કોર હબ અને ટાર્ગેટ હૂડ',
        'ગોલ્ડન લાઇટનિંગ ડિવાઇડર્સ અને કલર્ડ બોલ ડોટ્સ',
        'બોટમ નીડ રન્સ ડિસ્પ્લે + મેચ સમરી સિંક',
      ],
    },
    whatsappText:
      'Hello Star Event Live, I saw the new Lightning Premier Broadcast Scoreboard Theme on your home page and want to use it for my live cricket broadcast.',
  },
];

function Ipl25ShowcasePreview() {
  return (
    <div className="w-full space-y-3.5 pointer-events-none select-none">
      <StarPulseScoreboardBar
        batTeamName="STAR XI"
        batTeamCode="SXI"
        bowlTeamName="ROYALS XI"
        bowlTeamCode="RXL"
        runs={64}
        wickets={2}
        oversText="4.4"
        maxOvers={6}
        inningsNumber={1}
        projectedScore={82}
        crr="13.71"
        batter1Name="ROHIT"
        batter1Runs={36}
        batter1Balls={16}
        batter2Name="SAGAR"
        batter2Runs={21}
        batter2Balls={10}
        strikerIndex={1}
        bowlerName="KARAN"
        bowlerFigs="1-18"
        bowlerOvers="1.4"
        balls={[
          { id: 'home-ipl-1', label: '1' },
          { id: 'home-ipl-2', label: '4', isBoundary4: true },
          { id: 'home-ipl-3', label: '6', isBoundary6: true },
          { id: 'home-ipl-4', label: 'W', isWicket: true },
        ]}
        tournamentName="STAR EVENT PREMIER LEAGUE"
        tossText="STAR XI WON & BAT"
        tossWinnerName="STAR XI"
        tossDecision="BAT"
        compact
      />
      <StarPulseScoreboardBar
        batTeamName="ROYALS XI"
        batTeamCode="RXL"
        bowlTeamName="STAR XI"
        bowlTeamCode="SXI"
        runs={48}
        wickets={1}
        oversText="4.2"
        maxOvers={6}
        inningsNumber={2}
        target={65}
        needRuns={17}
        needBalls={10}
        crr="11.08"
        rrr="10.20"
        batter1Name="AJAY"
        batter1Runs={29}
        batter1Balls={14}
        batter2Name="VIKAS"
        batter2Runs={15}
        batter2Balls={9}
        strikerIndex={1}
        bowlerName="CRUSHYY"
        bowlerFigs="1-14"
        bowlerOvers="1.2"
        balls={[
          { id: 'home-ipl2-1', label: '2' },
          { id: 'home-ipl2-2', label: '4', isBoundary4: true },
        ]}
        tournamentName="STAR EVENT PREMIER LEAGUE"
        tossText="TARGET 65"
        compact
      />
    </div>
  );
}

function CarbonRedShowcasePreview() {
  return (
    <div className="w-full space-y-3 pointer-events-none select-none">
      <CarbonRedScoreboardBar
        batTeamName="SARA XI"
        batTeamCode="SXI"
        bowlTeamName="NERAL ROYALS"
        bowlTeamCode="NER"
        runs={58}
        wickets={1}
        oversText="4.5"
        maxOvers={6}
        inningsNumber={1}
        projectedScore={72}
        crr="12.00"
        batter1Name="PAPYA"
        batter1Runs={34}
        batter1Balls={18}
        batter2Name="SURAJ"
        batter2Runs={21}
        batter2Balls={11}
        strikerIndex={1}
        bowlerName="CRUSHYY"
        bowlerFigs="1-16"
        bowlerOvers="1.5"
        balls={[
          { id: 'home-cr1-1', label: '1' },
          { id: 'home-cr1-2', label: '4', isBoundary4: true },
          { id: 'home-cr1-3', label: 'WD', isExtra: true },
          { id: 'home-cr1-4', label: '6', isBoundary6: true },
          { id: 'home-cr1-5', label: 'W', isWicket: true },
          { id: 'home-cr1-6', label: '0' },
        ]}
        tickerTitle="STAR PREMIER LEAGUE"
        tournamentName="STAR PREMIER LEAGUE"
        tossText="SARA XI WON (BAT)"
        brandTitle="STAR EVENT LIVE"
        compact
      />
      <CarbonRedScoreboardBar
        batTeamName="NERAL ROYALS"
        batTeamCode="NER"
        bowlTeamName="SARA XI"
        bowlTeamCode="SXI"
        runs={44}
        wickets={2}
        oversText="4.2"
        maxOvers={6}
        inningsNumber={2}
        target={59}
        needRuns={15}
        needBalls={10}
        crr="10.15"
        rrr="9.00"
        batter1Name="ROHIT"
        batter1Runs={26}
        batter1Balls={13}
        batter2Name="AJAY"
        batter2Runs={14}
        batter2Balls={9}
        strikerIndex={1}
        bowlerName="VIKAS"
        bowlerFigs="1-12"
        bowlerOvers="1.2"
        balls={[
          { id: 'home-cr2-1', label: '4', isBoundary4: true },
          { id: 'home-cr2-2', label: '1' },
        ]}
        tickerTitle="NEED 15 RUNS IN 10 BALLS"
        tournamentName="STAR PREMIER LEAGUE"
        tossText="TARGET 59"
        brandTitle="STAR EVENT LIVE"
        compact
      />
    </div>
  );
}

interface NewThemesShowcaseSectionProps {
  lang: Language;
  onOpenOverlays: () => void;
}

export function NewThemesShowcaseSection({
  lang,
  onOpenOverlays,
}: NewThemesShowcaseSectionProps) {
  const [activeZoom, setActiveZoom] = useState<HighlightedThemeItem | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!activeZoom) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveZoom(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeZoom]);

  const kickerText =
    lang === 'mr'
      ? 'नवीन फ्लॅगशिप थीम · IPL 25 + CARBON RED व LIGHTNING'
      : lang === 'hi'
        ? 'नई फ्लैगशिप थीम · IPL 25 + CARBON RED और LIGHTNING'
        : lang === 'gu'
          ? 'નવી ફ્લેગશિપ થીમ · IPL 25 + CARBON RED અને LIGHTNING'
          : 'NEW FLAGSHIP THEME · IPL 25 + CARBON RED PRO & LIGHTNING';

  const headingText =
    lang === 'mr'
      ? 'नवीन IPL 25 व प्रो स्कोअरबोर्ड थीम्स'
      : lang === 'hi'
        ? 'नई IPL 25 व प्रो लाइव स्कोरबोर्ड थीम्स'
        : lang === 'gu'
          ? 'નવી IPL 25 અને પ્રો લાઇવ સ્કોરબોર્ડ થીમ્સ'
          : 'NEW IPL 25 & PRO SCOREBOARD THEMES';

  const subcopyText =
    lang === 'mr'
      ? 'STAR EVENT LIVE मधील सर्वात नवीन IPL 25 ब्रॉडकास्ट स्कोअरबोर्ड थीमसह Carbon Red Pro आणि Lightning Premier ची थेट झलक पहा.'
      : lang === 'hi'
        ? 'STAR EVENT LIVE में नई जोड़ी गई IPL 25 ब्रॉडकास्ट स्कोरबोर्ड थीम के साथ Carbon Red Pro और Lightning Premier का लाइव HD प्रीव्यू देखें।'
        : lang === 'gu'
          ? 'STAR EVENT LIVE માં નવી ઉમેરાયેલી IPL 25 બ્રોડકાસ્ટ સ્કોરબોર્ડ થીમ સાથે Carbon Red Pro અને Lightning Premier નો લાઇવ HD પ્રીવ્યૂ જુઓ.'
          : 'Featuring our brand-new flagship IPL 25 scoreboard theme with dynamic team colors & live chase graphics, alongside Carbon Red Pro and Lightning Premier — ready for OBS Studio and vMix.';

  const openStudioLabel =
    lang === 'mr'
      ? 'लाईव्ह थीम वापरा'
      : lang === 'hi'
        ? 'लाइव थीम चलाएं'
        : lang === 'gu'
          ? 'લાઇવ થીમ વાપરો'
          : 'Use Theme Live';

  const fullPreviewLabel =
    lang === 'mr'
      ? 'HD झूम पहा'
      : lang === 'hi'
        ? 'HD ज़ूम देखें'
        : lang === 'gu'
          ? 'HD ઝૂમ જુઓ'
          : 'Full HD Preview';

  const whatsappLabel =
    lang === 'mr'
      ? 'WhatsApp चौकशी'
      : lang === 'hi'
        ? 'WhatsApp पूछताछ'
        : lang === 'gu'
          ? 'WhatsApp પૂછપરછ'
          : 'WhatsApp Desk';

  return (
    <section
      id="new-themes"
      aria-labelledby="new-themes-heading"
      className="relative py-10 sm:py-14 border-b border-orange-200/80"
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-6 sm:space-y-8">
        {/* Highlighted Studio Banner Header */}
        <div className="relative overflow-hidden rounded-2xl bg-white border border-orange-200 p-5 sm:p-7 text-center space-y-2.5 shadow-[0_14px_34px_-12px_rgba(234,88,12,0.14)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#FF9E1B] via-[#EA580C] to-[#FF9E1B]"
          />

          <p className="inline-flex items-center justify-center gap-2 text-[11px] sm:text-xs font-mono font-bold tracking-[0.14em] text-[#EA580C]">
            <Sparkles className="w-3.5 h-3.5 text-[#EA580C] shrink-0" aria-hidden="true" />
            <span>{kickerText}</span>
          </p>

          <h2
            id="new-themes-heading"
            className="font-display text-2xl sm:text-4xl md:text-5xl font-black tracking-tight leading-[1.15] text-slate-900 [text-wrap:balance]"
          >
            {headingText}
          </h2>

          <p className="text-xs sm:text-base text-slate-600 max-w-3xl mx-auto leading-relaxed">
            {subcopyText}
          </p>
        </div>

        {/* Featured New Broadcast Themes Showcase (IPL 25 Full-Width Hero + 2 Pro Themes Grid) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6 items-stretch">
          {NEW_BROADCAST_THEMES.map((theme) => {
            const whatsappHref = `https://wa.me/${STUDIO_CONTACT.whatsappNumber}?text=${encodeURIComponent(
              theme.whatsappText
            )}`;
            const isCarbonStudio = theme.stageStyle === 'carbon-studio';
            const isIpl25 = theme.stageStyle === 'ipl25-stadium';

            return (
              <article
                key={theme.id}
                className={`group relative rounded-2xl bg-white overflow-hidden flex flex-col justify-between transition-transform duration-200 hover:-translate-y-1 ${
                  theme.featuredFullWidth
                    ? 'lg:col-span-2 border-2 border-[#E8B92C] shadow-[0_20px_48px_-14px_rgba(22,101,218,0.28)]'
                    : 'border border-orange-200 hover:border-[#FF8C00] shadow-[0_14px_32px_-12px_rgba(15,23,42,0.12)]'
                }`}
              >
                {isIpl25 && (
                  <div
                    aria-hidden="true"
                    className="h-1.5 w-full"
                    style={{
                      background:
                        'linear-gradient(90deg, #1665DA 0%, #000000 50%, #E8B92C 100%)',
                    }}
                  />
                )}

                {/* Top Broadcast Header Strip */}
                <div
                  className={`px-4 sm:px-5 py-3 flex items-center justify-between gap-3 ${
                    isIpl25 ? '' : 'overlay-home-header'
                  }`}
                  style={
                    isIpl25
                      ? {
                          background:
                            'linear-gradient(90deg, #0E3FA0 0%, #050B1C 52%, #7D5B08 100%)',
                        }
                      : undefined
                  }
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span
                      className={`font-mono text-sm font-black tabular-nums shrink-0 ${
                        isIpl25 ? 'text-[#FDE047]' : 'text-orange-100'
                      }`}
                    >
                      {theme.indexLabel}.
                    </span>
                    <h3 className="font-display text-base sm:text-xl font-black text-white tracking-tight truncate">
                      {theme.name}
                    </h3>
                  </div>
                  <span
                    className={`font-mono text-[11px] font-extrabold whitespace-nowrap shrink-0 ${
                      isIpl25 ? 'text-[#FDE047]' : 'text-white/95'
                    }`}
                  >
                    {theme.badgeLabel}
                  </span>
                </div>

                {/* Highlighted Scoreboard Visual Stage */}
                <div className="p-4 sm:p-5 space-y-4 flex-1 flex flex-col justify-between bg-white">
                  <div className="space-y-4">
                    <button
                      type="button"
                      onClick={() => setActiveZoom(theme)}
                      aria-label={`View ${theme.name} full screen preview`}
                      className={`relative w-full rounded-xl overflow-hidden border transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 block text-left ${
                        isIpl25
                          ? 'bg-[radial-gradient(ellipse_at_center,#102D6E_0%,#050B1D_65%,#02040B_100%)] border-[#1665DA]/50 focus-visible:ring-[#E8B92C] shadow-inner'
                          : isCarbonStudio
                            ? 'bg-gradient-to-br from-[#F8FAFC] via-[#E4E4E7] to-[#D4D4D8] border-slate-200 focus-visible:ring-[#FF8C00] shadow-inner'
                            : 'bg-[radial-gradient(ellipse_at_center,#14308F_0%,#081036_64%,#04071A_100%)] border-slate-300 focus-visible:ring-[#FF8C00] shadow-inner'
                      }`}
                    >
                      <div
                        data-scoreboard-preview="true"
                        className={`relative px-3 py-6 sm:px-6 sm:py-8 flex items-center justify-center ${
                          isIpl25 ? 'min-h-[190px] sm:min-h-[240px]' : 'min-h-[168px] sm:min-h-[210px]'
                        }`}
                      >
                        {theme.renderLiveStarPulse ? (
                          <div className="w-full transition-transform duration-300 group-hover:scale-[1.01]">
                            <Ipl25ShowcasePreview />
                          </div>
                        ) : theme.renderLiveCarbonRed ? (
                          <div className="w-full transition-transform duration-300 group-hover:scale-[1.015]">
                            <CarbonRedShowcasePreview />
                          </div>
                        ) : !failedImages[theme.id] ? (
                          <img
                            src={theme.imagePath}
                            alt={theme.imageAlt}
                            referrerPolicy="no-referrer"
                            loading="eager"
                            decoding="async"
                            onError={() =>
                              setFailedImages((prev) => ({ ...prev, [theme.id]: true }))
                            }
                            className="w-full h-auto max-h-[185px] object-contain drop-shadow-[0_14px_26px_rgba(0,0,0,0.42)] transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <div className="w-full py-8 rounded-lg bg-slate-900 border border-orange-300 flex flex-col items-center justify-center gap-2 text-center px-4">
                            <MonitorPlay
                              className="w-9 h-9 text-[#FF8C00]"
                              aria-hidden="true"
                            />
                            <span className="font-display text-base font-black text-white">
                              {theme.name}
                            </span>
                          </div>
                        )}

                        <span
                          aria-hidden="true"
                          className="absolute top-2.5 right-2.5 inline-flex items-center justify-center w-8 h-8 rounded-lg border bg-white/90 border-orange-200 text-[#EA580C] shadow-sm"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </button>

                    {/* Clean Unboxed Metadata & Description */}
                    <div className="space-y-2">
                      <p className="text-xs font-bold text-[#EA580C]">
                        {theme.editionLabel[lang]}
                      </p>
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                        {theme.tagline[lang]}
                      </p>
                    </div>

                    {/* Clean Unboxed Feature Specs */}
                    <ul className="pt-3 border-t border-orange-100 space-y-1.5 text-xs sm:text-[13px] text-slate-700">
                      {theme.highlights[lang].map((point) => (
                        <li key={point} className="flex items-start gap-2">
                          <span
                            aria-hidden="true"
                            className="text-[#EA580C] font-black leading-5"
                          >
                            ·
                          </span>
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Action Row */}
                  <div className="pt-3 border-t border-orange-100 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={onOpenOverlays}
                      className="btn-primary-pro flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black text-white whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8C00]"
                    >
                      <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{openStudioLabel}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveZoom(theme)}
                      className="btn-glass-pro min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8C00]"
                    >
                      <Maximize2 className="w-3.5 h-3.5 text-[#EA580C] shrink-0" aria-hidden="true" />
                      <span>{fullPreviewLabel}</span>
                    </button>

                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-glass-pro min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8C00]"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-[#EA580C] shrink-0" aria-hidden="true" />
                      <span>{whatsappLabel}</span>
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Bottom Live Studio Proof Strip */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-xl bg-[#FFF7ED] border border-orange-200 px-4 sm:px-6 py-3.5 text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2.5 gap-y-1 text-xs sm:text-sm text-slate-700">
            <Tv className="w-4 h-4 text-[#EA580C] shrink-0" aria-hidden="true" />
            <span className="font-bold text-slate-900">Instant Broadcast Sync</span>
            <span aria-hidden="true" className="text-orange-400">
              ·
            </span>
            <span>IPL 25 Theme, Carbon Red Pro &amp; Lightning Premier · HD 16:9 Broadcast Ready</span>
          </div>

          <button
            type="button"
            onClick={onOpenOverlays}
            className="text-xs sm:text-sm font-extrabold text-[#EA580C] hover:text-[#9A3412] transition-colors whitespace-nowrap underline underline-offset-4"
          >
            {lang === 'mr'
              ? 'सर्व थीम्स ओव्हरले स्टुडिओमध्ये पहा →'
              : lang === 'hi'
                ? 'सभी थीम्स ओवरले स्टूडियो में देखें →'
                : lang === 'gu'
                  ? 'બધી થીમ્સ ઓવરલે સ્ટુડિયોમાં જુઓ →'
                  : 'Switch Themes in Overlay Studio →'}
          </button>
        </div>
      </div>

      {/* Fullscreen HD Lightbox Modal */}
      {activeZoom && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeZoom.name}
          onClick={() => setActiveZoom(null)}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-5xl bg-white border border-orange-200 rounded-2xl p-4 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-display text-base sm:text-xl font-black text-slate-900 truncate">
                  {activeZoom.indexLabel}. {activeZoom.name}
                </p>
                <p className="text-xs font-semibold text-[#EA580C] truncate">
                  {activeZoom.editionLabel[lang]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveZoom(null)}
                aria-label="Close theme preview"
                className="w-10 h-10 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white flex items-center justify-center transition-colors shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div
              data-scoreboard-preview="true"
              className={`w-full rounded-xl p-4 sm:p-8 flex items-center justify-center overflow-hidden border ${
                activeZoom.stageStyle === 'ipl25-stadium'
                  ? 'bg-[radial-gradient(ellipse_at_center,#102D6E_0%,#050B1D_65%,#02040B_100%)] border-[#1665DA]/50'
                  : activeZoom.stageStyle === 'carbon-studio'
                    ? 'bg-gradient-to-br from-[#F8FAFC] via-[#E4E4E7] to-[#D4D4D8] border-slate-200 keep-light-surface'
                    : 'bg-[radial-gradient(ellipse_at_center,#14308F_0%,#081036_64%,#04071A_100%)] border-slate-300'
              }`}
            >
              {activeZoom.renderLiveStarPulse ? (
                <div className="w-full py-2 sm:py-4">
                  <Ipl25ShowcasePreview />
                </div>
              ) : activeZoom.renderLiveCarbonRed ? (
                <div className="w-full py-2 sm:py-4">
                  <CarbonRedShowcasePreview />
                </div>
              ) : (
                <img
                  src={activeZoom.imagePath}
                  alt={activeZoom.imageAlt}
                  referrerPolicy="no-referrer"
                  className="w-full h-auto max-h-[65vh] object-contain drop-shadow-[0_18px_36px_rgba(0,0,0,0.45)]"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs sm:text-sm text-slate-600 max-w-xl">
                {activeZoom.tagline[lang]}
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveZoom(null);
                    onOpenOverlays();
                  }}
                  className="btn-primary-pro min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-black text-white rounded-xl whitespace-nowrap"
                >
                  <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{openStudioLabel}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
