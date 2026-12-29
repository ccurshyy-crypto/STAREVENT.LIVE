import { useMemo } from 'react';
import {
  getWeddingFontOption,
  type WeddingFrameState,
} from '../../types/weddingFrame';

interface WeddingBottomFrameBarProps {
  state: WeddingFrameState;
  /** Optional class override for positioning wrapper */
  className?: string;
}

/**
 * Canonical 1920 x 118 bottom broadcast lower-third frame matching the attached
 * Marathi Wedding reference layout (`wedding_png_by_crushyy_48fe49b7.png`).
 * Supports two exact themes:
 * - `wedding-royal`: Pearl damask + golden pills + crimson shadowed names + maroon welcome ribbon
 * - `haldi-marigold`: Ivory-gold damask + marigold pills + vermilion names + saffron welcome ribbon
 */
export function WeddingBottomFrameBar({
  state,
  className = '',
}: WeddingBottomFrameBarProps) {
  const isHaldi = state.themeId === 'haldi-marigold';
  const font = useMemo(() => getWeddingFontOption(state.fontId), [state.fontId]);
  const patternId = isHaldi ? 'haldi-damask-pat' : 'wedding-damask-pat';

  const palette = isHaldi
    ? {
        baseGradFrom: '#FFFDF2',
        baseGradMid: '#FFF6D6',
        baseGradTo: '#FFEDC2',
        topEdge: '#F59E0B',
        damaskColor: '#E5B94C',
        damaskOpacity: 0.24,
        pillFrom: '#FEF08A',
        pillVia: '#FACC15',
        pillTo: '#F59E0B',
        pillBorder: '#D97706',
        prefixColor: '#7C2D12',
        nameColor: '#B91C1C',
        nameStroke: '#FFFDF5',
        connectorColor: '#C2410C',
        middleColor: '#B45309',
        eventTitleFrom: '#9A3412',
        eventTitleTo: '#DC2626',
        eventFlourish: '#D97706',
        ribbonFrom: '#EA580C',
        ribbonMid: '#C2410C',
        ribbonTo: '#9A3412',
        surnamePillBg: '#B45309',
        surnamePillBorder: '#FDE68A',
        ribbonText: '#FFFFFF',
        surnameText: '#FFFDF0',
      }
    : {
        baseGradFrom: '#FBFBFB',
        baseGradMid: '#F4F4F5',
        baseGradTo: '#ECECEF',
        topEdge: '#E4E4E7',
        damaskColor: '#A1A1AA',
        damaskOpacity: 0.2,
        pillFrom: '#FFE8A3',
        pillVia: '#FFD466',
        pillTo: '#FFC242',
        pillBorder: '#F5C451',
        prefixColor: '#7D0D29',
        nameColor: '#DF1657',
        nameStroke: '#FFFFFF',
        connectorColor: '#D61F4B',
        middleColor: '#D61F4B',
        eventTitleFrom: '#C21349',
        eventTitleTo: '#8C0B32',
        eventFlourish: '#BE1248',
        ribbonFrom: '#9D1337',
        ribbonMid: '#7D0C2B',
        ribbonTo: '#620720',
        surnamePillBg: '#7A0B29',
        surnamePillBorder: '#9D1337',
        ribbonText: '#FFFFFF',
        surnameText: '#FFFFFF',
      };

  const outlinedNameStyle = {
    fontFamily: font.cssFamily,
    color: palette.nameColor,
    textShadow: [
      `-2px -2px 0 ${palette.nameStroke}`,
      `2px -2px 0 ${palette.nameStroke}`,
      `-2px 2px 0 ${palette.nameStroke}`,
      `2px 2px 0 ${palette.nameStroke}`,
      `0px -2.5px 0 ${palette.nameStroke}`,
      `0px 2.5px 0 ${palette.nameStroke}`,
      `-2.5px 0px 0 ${palette.nameStroke}`,
      `2.5px 0px 0 ${palette.nameStroke}`,
      `0 3px 6px rgba(0,0,0,0.22)`,
    ].join(', '),
    lineHeight: 1.05,
  };

  if (!state.visible) return null;

  return (
    <div
      className={`relative w-[1920px] h-[116px] overflow-visible select-none ${className}`}
      style={{
        background: `linear-gradient(180deg, ${palette.baseGradFrom} 0%, ${palette.baseGradMid} 55%, ${palette.baseGradTo} 100%)`,
        borderTop: `2px solid ${palette.topEdge}`,
        boxShadow: '0 -6px 24px rgba(0, 0, 0, 0.22)',
      }}
    >
      {/* Repeating Ornamental Damask Floral Pattern Backdrop (matches PNG) */}
      <svg
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none"
        preserveAspectRatio="xMidYMid slice"
        viewBox="0 0 1920 116"
      >
        <defs>
          <pattern
            id={patternId}
            width="128"
            height="116"
            patternUnits="userSpaceOnUse"
          >
            <g fill={palette.damaskColor} opacity={palette.damaskOpacity}>
              <path d="M64 14c8 12 20 18 20 34 0 12-9 20-20 28-11-8-20-16-20-28 0-16 12-22 20-34z" />
              <path d="M64 24c4 8 11 12 11 23 0 8-5 13-11 18-6-5-11-10-11-18 0-11 7-15 11-23z" fill={palette.baseGradMid} />
              <path d="M22 68c10-6 20-4 28 6-10 8-20 10-28 4-6-4-4-8 0-10z" />
              <path d="M106 68c-10-6-20-4-28 6 10 8 20 10 28 4 6-4 4-8 0-10z" />
              <circle cx="64" cy="48" r="5" />
              <circle cx="16" cy="24" r="3" />
              <circle cx="112" cy="24" r="3" />
              <path d="M0 98c12-10 24-10 36 0s24 10 36 0 24-10 36 0 18 8 20 10v8H0v-18z" opacity="0.45" />
            </g>
          </pattern>
        </defs>
        <rect width="1920" height="116" fill={`url(#${patternId})`} />
        {isHaldi && (
          <g opacity="0.85">
            {/* Subtle marigold top garland dots for Haldi identity */}
            {Array.from({ length: 48 }).map((_, i) => (
              <circle
                key={i}
                cx={i * 40 + 20}
                cy={4}
                r={i % 2 === 0 ? 5 : 3.5}
                fill={i % 2 === 0 ? '#F59E0B' : '#EA580C'}
              />
            ))}
          </g>
        )}
      </svg>

      {/* Main Content Row matching attached PNG proportions */}
      <div className="relative z-10 h-full w-full flex items-center justify-start pl-[18px] pr-[36px] gap-0">
        {/* 1. Far Left Traditional Kalash + Shehnai + Tabla Illustration */}
        {state.showLeftArt && (
          <div className="shrink-0 w-[96px] h-[108px] flex items-center justify-center mr-[8px]">
            <svg viewBox="0 0 110 110" className="w-[96px] h-[104px] drop-shadow-md" aria-hidden="true">
              {/* Tilted Shehnai behind Kalash */}
              <g transform="rotate(-32 76 42)">
                <path d="M58 40 L94 34 L98 48 L58 44 Z" fill="#8D4B1D" />
                <ellipse cx="96" cy="41" rx="4" ry="8" fill="#D99B26" stroke="#78350F" strokeWidth="1" />
                <circle cx="67" cy="42" r="1.4" fill="#FDE68A" />
                <circle cx="74" cy="41" r="1.4" fill="#FDE68A" />
                <circle cx="81" cy="40" r="1.4" fill="#FDE68A" />
              </g>
              {/* Mango Leaves */}
              <path d="M48 36 C34 18, 22 20, 18 38 C28 34, 40 36, 48 40 Z" fill="#15803D" />
              <path d="M56 35 C70 16, 84 18, 86 36 C76 33, 64 35, 56 40 Z" fill="#16A34A" />
              <path d="M52 34 C44 10, 56 8, 56 34 Z" fill="#22C55E" />
              {/* Coconut */}
              <ellipse cx="52" cy="30" rx="12" ry="14" fill="#7C3F18" />
              <path d="M44 26 C49 20, 55 20, 60 26" stroke="#B45309" strokeWidth="2" fill="none" />
              {/* Brass Kalash Pot */}
              <ellipse cx="52" cy="43" rx="16" ry="5" fill="#F59E0B" stroke="#92400E" strokeWidth="1.5" />
              <path
                d="M36 44 C26 56, 28 78, 52 80 C76 78, 78 56, 68 44 Z"
                fill="url(#kalashGold)"
                stroke="#92400E"
                strokeWidth="1.5"
              />
              {/* Red Sacred Thread & Swastik mark */}
              <path d="M31 58 Q52 66 73 58" stroke="#DC2626" strokeWidth="3.5" fill="none" />
              <circle cx="52" cy="65" r="4" fill="#DC2626" />
              {/* Front Tabla & Dhol Pair */}
              <g transform="translate(8, 66)">
                <ellipse cx="22" cy="24" rx="18" ry="11" fill="#A16207" stroke="#451A03" strokeWidth="1.5" />
                <ellipse cx="22" cy="18" rx="16" ry="9" fill="#FEF3C7" stroke="#78350F" strokeWidth="1.2" />
                <circle cx="22" cy="18" r="6" fill="#292524" />
              </g>
              <g transform="translate(46, 70)">
                <ellipse cx="20" cy="20" rx="15" ry="10" fill="#B45309" stroke="#451A03" strokeWidth="1.5" />
                <ellipse cx="20" cy="14" rx="13" ry="8" fill="#FFFBEB" stroke="#78350F" strokeWidth="1.2" />
                <circle cx="20" cy="14" r="5" fill="#1C1917" />
              </g>
              {/* Small marigold / lotus accent */}
              <circle cx="24" cy="92" r="5" fill="#F97316" />
              <circle cx="80" cy="92" r="5" fill="#EC4899" />
              <defs>
                <linearGradient id="kalashGold" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FDE68A" />
                  <stop offset="45%" stopColor="#F59E0B" />
                  <stop offset="100%" stopColor="#B45309" />
                </linearGradient>
              </defs>
            </svg>
          </div>
        )}

        {/* 2. GROOM PILL (चि. मयुरेश) */}
        <div
          className="relative shrink-0 min-w-[218px] max-w-[290px] h-[98px] rounded-[49px] flex flex-col items-center justify-center px-[26px] pt-[12px] pb-[6px]"
          style={{
            background: `linear-gradient(180deg, ${palette.pillFrom} 0%, ${palette.pillVia} 55%, ${palette.pillTo} 100%)`,
            border: `2px solid ${palette.pillBorder}`,
            boxShadow: 'inset 0 2px 6px rgba(255,255,255,0.65), 0 4px 12px rgba(0,0,0,0.14)',
          }}
        >
          {state.groomPrefix && (
            <span
              className="absolute top-[6px] left-[28px] text-[22px] font-black leading-none tracking-tight"
              style={{
                fontFamily: font.cssFamily,
                color: palette.prefixColor,
              }}
            >
              {state.groomPrefix}
            </span>
          )}
          <span
            className="text-[48px] font-black whitespace-nowrap truncate max-w-full"
            style={outlinedNameStyle}
          >
            {state.groomName || 'मयुरेश'}
          </span>
        </div>

        {/* 3. CONNECTOR (व / & / संग) + Clasped Hands Illustration */}
        <div className="shrink-0 w-[78px] h-[98px] flex flex-col items-center justify-between py-[6px] mx-[4px]">
          <span
            className="text-[36px] font-black leading-none whitespace-nowrap"
            style={{
              fontFamily: font.cssFamily,
              color: palette.connectorColor,
              textShadow: `0 1px 0 #FFFFFF, 0 2px 4px rgba(0,0,0,0.14)`,
            }}
          >
            {state.connector || 'व'}
          </span>
          {state.showHandsArt && (
            <svg viewBox="0 0 96 42" className="w-[78px] h-[34px] drop-shadow-sm" aria-hidden="true">
              {/* Groom hand from left */}
              <path d="M2 20 C16 18, 28 20, 42 22 C48 23, 50 28, 44 31 C30 31, 16 32, 2 30 Z" fill="#C98A5B" stroke="#7C3F18" strokeWidth="1.2" />
              <rect x="0" y="18" width="9" height="14" rx="2" fill="#FFFFFF" stroke="#D4D4D8" strokeWidth="1" />
              {/* Bride hand from right with bangles */}
              <path d="M94 14 C80 16, 66 18, 52 21 C45 22, 43 27, 49 30 C64 29, 78 26, 94 26 Z" fill="#F1C29B" stroke="#9A5B32" strokeWidth="1.2" />
              {/* Clasped fingers */}
              <path d="M40 24 C44 20, 52 20, 56 24 C54 30, 44 31, 40 24 Z" fill="#E0A579" stroke="#7C3F18" strokeWidth="1.1" />
              {/* Gold & Red Bangles */}
              <rect x="74" y="14" width="3.5" height="13" rx="1.5" fill="#F59E0B" />
              <rect x="78.5" y="13.5" width="3.5" height="13.5" rx="1.5" fill="#DC2626" />
              <rect x="83" y="13" width="3.5" height="14" rx="1.5" fill="#FACC15" />
            </svg>
          )}
        </div>

        {/* 4. BRIDE PILL (चि.सौ.का. पायल) */}
        <div
          className="relative shrink-0 min-w-[218px] max-w-[290px] h-[98px] rounded-[49px] flex flex-col items-center justify-center px-[26px] pt-[12px] pb-[6px]"
          style={{
            background: `linear-gradient(180deg, ${palette.pillFrom} 0%, ${palette.pillVia} 55%, ${palette.pillTo} 100%)`,
            border: `2px solid ${palette.pillBorder}`,
            boxShadow: 'inset 0 2px 6px rgba(255,255,255,0.65), 0 4px 12px rgba(0,0,0,0.14)',
          }}
        >
          {state.bridePrefix && (
            <span
              className="absolute top-[6px] left-[28px] text-[22px] font-black leading-none tracking-tight"
              style={{
                fontFamily: font.cssFamily,
                color: palette.prefixColor,
              }}
            >
              {state.bridePrefix}
            </span>
          )}
          <span
            className="text-[48px] font-black whitespace-nowrap truncate max-w-full"
            style={outlinedNameStyle}
          >
            {state.brideName || 'पायल'}
          </span>
        </div>

        {/* 5. MIDDLE WORD (यांचा / का / 's) */}
        {state.middleWord && (
          <div className="shrink-0 px-[12px] pt-[26px]">
            <span
              className="text-[30px] font-black whitespace-nowrap"
              style={{
                fontFamily: font.cssFamily,
                color: palette.middleColor,
                textShadow: '0 1px 0 #FFFFFF',
              }}
            >
              {state.middleWord}
            </span>
          </div>
        )}

        {/* 6. EVENT CALLIGRAPHY MOTIF (शुभमंगल सोहळा / हळदी समारंभ) */}
        <div className="relative shrink-0 flex flex-col items-center justify-center min-w-[225px] max-w-[290px] h-[106px] px-[8px] mr-[6px]">
          <span
            className="text-[52px] font-black leading-[0.95] whitespace-nowrap tracking-tight"
            style={{
              fontFamily:
                state.fontId === 'plus-jakarta'
                  ? "'Plus Jakarta Sans', 'Noto Sans Devanagari', sans-serif"
                  : "'Yatra One', 'Rozha One', 'Noto Sans Devanagari', sans-serif",
              background: `linear-gradient(180deg, ${palette.eventTitleFrom} 0%, ${palette.eventTitleTo} 100%)`,
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.12))',
            }}
          >
            {state.eventTitle || (isHaldi ? 'हळदी' : 'शुभमंगल')}
          </span>
          {/* Subtitle + Calligraphic Swirl Flourish matching PNG */}
          <div className="relative -mt-[4px] flex items-center justify-center w-full">
            <svg
              viewBox="0 0 260 32"
              className="w-[238px] h-[28px] overflow-visible"
              aria-hidden="true"
            >
              <path
                d="M12 8 C36 28, 72 28, 102 10 M248 8 C222 29, 170 30, 118 22"
                fill="none"
                stroke={palette.eventFlourish}
                strokeWidth="4.2"
                strokeLinecap="round"
              />
              <circle cx="12" cy="8" r="3" fill={palette.eventFlourish} />
              <circle cx="248" cy="8" r="3" fill={palette.eventFlourish} />
            </svg>
            {state.eventSubtitle && (
              <span
                className="absolute text-[22px] font-extrabold leading-none whitespace-nowrap px-1"
                style={{
                  fontFamily: font.cssFamily,
                  color: palette.eventFlourish,
                  textShadow: '0 0 6px rgba(255,255,255,0.9)',
                }}
              >
                {state.eventSubtitle}
              </span>
            )}
          </div>
        </div>

        {/* 7. Shehnai Horn pointing into Welcome Banner */}
        {state.showShehnai && (
          <div className="shrink-0 w-[64px] h-[64px] -mr-[10px] z-20 flex items-center justify-center">
            <svg
              viewBox="0 0 80 60"
              className="w-[62px] h-[52px] drop-shadow-md"
              aria-hidden="true"
            >
              <g transform="rotate(24 40 30)">
                <path d="M8 25 L54 20 L62 12 L68 38 L54 31 L8 29 Z" fill="#9A3412" stroke="#431407" strokeWidth="1.2" />
                <ellipse cx="65" cy="25" rx="6" ry="14" fill="#F59E0B" stroke="#78350F" strokeWidth="1.5" />
                <ellipse cx="65" cy="25" rx="3.5" ry="9" fill="#451A03" />
                <circle cx="22" cy="26.5" r="1.8" fill="#FDE68A" />
                <circle cx="30" cy="26" r="1.8" fill="#FDE68A" />
                <circle cx="38" cy="25.5" r="1.8" fill="#FDE68A" />
                <rect x="4" y="24" width="6" height="6" rx="1.5" fill="#FBBF24" />
              </g>
            </svg>
          </div>
        )}

        {/* 8. WELCOME RIBBON BANNER (आलेल्या सर्व पाहुण्यांचे [निरगुडा] परिवारातर्फे सहर्ष स्वागत) */}
        <div className="relative flex items-center h-[88px] shrink-0">
          <div
            className="relative flex items-center h-[58px] rounded-full px-[22px] gap-[12px] shadow-lg"
            style={{
              background: `linear-gradient(90deg, ${palette.ribbonFrom} 0%, ${palette.ribbonMid} 50%, ${palette.ribbonTo} 100%)`,
              boxShadow: '0 5px 16px rgba(0,0,0,0.28)',
            }}
          >
            {state.welcomePrefix && (
              <span
                className="text-[22px] font-bold whitespace-nowrap tracking-wide"
                style={{ fontFamily: font.cssFamily, color: palette.ribbonText }}
              >
                {state.welcomePrefix}
              </span>
            )}

            {/* Elevated Rounded Surname Popout Pill */}
            <div
              className="relative -mt-[20px] px-[20px] py-[8px] rounded-[24px] flex items-center justify-center shadow-lg"
              style={{
                background: palette.surnamePillBg,
                border: `2px solid ${palette.surnamePillBorder}`,
                boxShadow: '0 6px 14px rgba(0,0,0,0.25)',
              }}
            >
              <span
                className="text-[40px] font-black whitespace-nowrap leading-none"
                style={{ fontFamily: font.cssFamily, color: palette.surnameText }}
              >
                {state.familyName || 'निरगुडा'}
              </span>
            </div>

            {state.welcomeSuffix && (
              <span
                className="text-[22px] font-bold whitespace-nowrap tracking-wide"
                style={{ fontFamily: font.cssFamily, color: palette.ribbonText }}
              >
                {state.welcomeSuffix}
              </span>
            )}
          </div>

          {/* 9. Namaste Hands Illustration on Right Edge */}
          {state.showNamaste && (
            <div className="shrink-0 -ml-[12px] z-20 w-[56px] h-[68px] flex items-center justify-center">
              <svg
                viewBox="0 0 64 72"
                className="w-[54px] h-[62px] drop-shadow-md"
                aria-hidden="true"
              >
                {/* Halo shimmer behind hands */}
                <circle cx="32" cy="36" r="24" fill="#FDE68A" opacity="0.25" />
                {/* Left palm */}
                <path
                  d="M31 10 C26 12, 24 24, 21 38 C18 48, 12 56, 14 62 L29 58 C31 44, 32 24, 31 10 Z"
                  fill="#F5C08D"
                  stroke="#7C3F18"
                  strokeWidth="1.6"
                />
                {/* Right palm */}
                <path
                  d="M33 10 C38 12, 40 24, 43 38 C46 48, 52 56, 50 62 L35 58 C33 44, 32 24, 33 10 Z"
                  fill="#EAB07A"
                  stroke="#7C3F18"
                  strokeWidth="1.6"
                />
                {/* Red/Gold wrist cuffs */}
                <path d="M13 58 L28 54 L30 62 L15 65 Z" fill={isHaldi ? '#EA580C' : '#BE123C'} />
                <path d="M51 58 L36 54 L34 62 L49 65 Z" fill={isHaldi ? '#EA580C' : '#BE123C'} />
              </svg>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
