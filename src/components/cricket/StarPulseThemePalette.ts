import { getTeamColorHex, isValidHexColor } from '../../data/cricketSampleData';
import type { Team } from '../../types/cricketSuite';

export const STAR_EVENT_LIVE_LOGO = '/assets/aistudio/STAR_EVENT_2.0_LOGO_PNG_0ff1b333.png';

export const SP_FONT_CONDENSED =
  "'Barlow Condensed', 'Teko', 'Roboto Condensed', 'Noto Sans Devanagari', 'Noto Sans Gujarati', 'Rajdhani', system-ui, sans-serif";
export const SP_FONT_DISPLAY =
  "'Barlow Condensed', 'Montserrat', 'Plus Jakarta Sans', 'Noto Sans Devanagari', 'Noto Sans Gujarati', 'Rajdhani', system-ui, sans-serif";

export const SP_CONSTANTS = {
  centerDark: '#000000',
  centerPanel: '#0A0A0A',
  goldLight: '#E5D36A',
  goldMid: '#E8B92C',
  goldDeep: '#E8B92C',
  goldDark: '#8A670C',
  goldTextOnLight: '#0A0A0A',
  wicketMaroon: '#7A0026',
  wicketBorder: '#E11D48',
  dotGreen: '#16A34A',
  pureWhite: '#FFFFFF',
  // Exact IPL 25 matte scoreboard defaults: Royal Blue -> Pure Black -> Golden Yellow
  defaultBlueLight: '#4396FF',
  defaultBlue: '#1665DA',
  defaultBlueDark: '#0C3C80',
  defaultPinkLight: '#F6D365',
  defaultPink: '#E8B92C',
  defaultPinkDark: '#8A670C',
  // Orange / White variant fallback
  defaultOrangeLight: '#FF8A00',
  defaultOrange: '#EA580C',
  defaultOrangeDark: '#9A3412',
};

export const GOLD_GRADIENT = '#E8B92C';
export const GOLD_HORIZONTAL_GRADIENT = '#E8B92C';
export const GOLD_BORDER_COLOR = '#E8B92C';

export type StarPulseColorVariant = 'orange-white' | 'blue-pink';

export interface StarPulseDynamicPalette {
  leftBase: string;
  leftDark: string;
  leftLight: string;
  leftText: string;
  leftGlow: string;
  leftBg: string;
  rightBase: string;
  rightDark: string;
  rightLight: string;
  rightText: string;
  rightGlow: string;
  rightBg: string;
  center: string;
  stripBg: string;
  cardHeaderBg: string;
  leftAccentText: string;
  rightAccentText: string;
  isLightLeft: boolean;
  isLightRight: boolean;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => clampByte(v).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function shadeHex(hex: string, factor: number): string {
  const { r, g, b } = hexToRgb(hex);
  if (factor < 0) {
    const mult = 1 + factor;
    return rgbToHex(r * mult, g * mult, b * mult);
  }
  return rgbToHex(
    r + (255 - r) * factor,
    g + (255 - g) * factor,
    b + (255 - b) * factor
  );
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
}

function getLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * Returns the team's chosen hex color ONLY if the user customized it
 * (customColor or a non-'Defoult' colorTag). Otherwise returns undefined
 * so Star Pulse Pro falls back cleanly to its broadcast defaults.
 */
export function resolveTeamBrandHex(team?: Pick<Team, 'colorTag' | 'customColor'> | null): string | undefined {
  if (!team) return undefined;
  if (isValidHexColor(team.customColor)) {
    return getTeamColorHex(team);
  }
  if (team.colorTag && team.colorTag !== 'Defoult') {
    return getTeamColorHex(team);
  }
  return undefined;
}

/**
 * Computes the complete dual-team broadcast gradient palette used by all 16
 * Star Event Pulse Pro overlays. Changing Team A or Team B's color in the app
 * automatically updates the scoreboard AND every companion graphic.
 */
export function resolveStarPulsePalette(
  leftTeamColor?: string,
  rightTeamColor?: string,
  variant: StarPulseColorVariant = 'blue-pink'
): StarPulseDynamicPalette {
  const hasLeft = Boolean(leftTeamColor && isValidHexColor(leftTeamColor));
  const hasRight = Boolean(rightTeamColor && isValidHexColor(rightTeamColor));

  const fallbackLeft =
    variant === 'orange-white' ? SP_CONSTANTS.defaultOrange : SP_CONSTANTS.defaultBlue;
  const fallbackRight =
    variant === 'orange-white' ? SP_CONSTANTS.defaultOrange : SP_CONSTANTS.defaultPink;

  const rawLeft = hasLeft ? (leftTeamColor as string) : fallbackLeft;
  const rawRight = hasRight ? (rightTeamColor as string) : fallbackRight;

  // Keep deep broadcast contrast on dark/mid gradients
  const leftBase = rawLeft;
  const leftDark = hasLeft
    ? shadeHex(leftBase, -0.46)
    : variant === 'orange-white'
      ? SP_CONSTANTS.defaultOrangeDark
      : SP_CONSTANTS.defaultBlueDark;
  const leftLight = hasLeft
    ? shadeHex(leftBase, 0.28)
    : variant === 'orange-white'
      ? SP_CONSTANTS.defaultOrangeLight
      : SP_CONSTANTS.defaultBlueLight;

  const rightBase = rawRight;
  const rightDark = hasRight
    ? shadeHex(rightBase, -0.44)
    : variant === 'orange-white'
      ? '#C2410C'
      : SP_CONSTANTS.defaultPinkDark;
  const rightLight = hasRight
    ? shadeHex(rightBase, 0.28)
    : variant === 'orange-white'
      ? '#FF9E2C'
      : SP_CONSTANTS.defaultPinkLight;

  const isLightLeft = getLuminance(leftBase) > 0.45;
  const isLightRight = getLuminance(rightBase) > 0.45;

  const leftMidFade = hasLeft ? shadeHex(leftBase, -0.28) : '#1257B6';
  const leftDarkEdge = hasLeft ? shadeHex(leftBase, -0.82) : '#01101E';
  const rightMidFade1 = hasRight ? shadeHex(rightBase, -0.58) : '#5B450E';
  const rightMidFade2 = hasRight ? shadeHex(rightBase, -0.3) : '#A27D1D';
  const rightMidFade3 = hasRight ? shadeHex(rightBase, -0.14) : '#C8A631';

  const center = '#000000';
  const matteBar = `linear-gradient(90deg, ${leftBase} 0%, ${leftBase} 40%, ${leftMidFade} 44%, ${leftDarkEdge} 47%, #000000 49%, #000000 58%, ${rightMidFade1} 62%, ${rightMidFade2} 65%, ${rightMidFade3} 68%, ${rightBase} 72%, ${rightBase} 100%)`;

  return {
    leftBase,
    leftDark,
    leftLight,
    leftText: isLightLeft ? '#0A0A0A' : '#FFFFFF',
    leftGlow: 'none',
    leftBg: leftBase,
    rightBase,
    rightDark,
    rightLight,
    rightText: isLightRight ? '#0A0A0A' : '#FFFFFF',
    rightGlow: 'none',
    rightBg: rightBase,
    center,
    stripBg: matteBar,
    cardHeaderBg: matteBar,
    leftAccentText: isLightLeft ? '#0A0A0A' : '#E5D36A',
    rightAccentText: isLightRight ? '#0A0A0A' : '#E5D36A',
    isLightLeft,
    isLightRight,
  };
}

export interface BroadcastBallStyle {
  bg: string;
  border: string;
  color: string;
  isDot: boolean;
  isWicket: boolean;
  isBoundary: boolean;
  glow?: string;
}

/**
 * Matches uploaded graphic ball boxes EXACTLY:
 * - Wicket: Maroon (#7A0026) with bold white 'W'
 * - Dot ball: White rounded square with Green dot (#16A34A)
 * - Four (4): Metallic Gold gradient with dark navy bold '4'
 * - Six (6): Deep Team A Blue/accent gradient with gold border & white '6'
 * - Runs (1,2,3): Crisp White rounded square with bold dark navy text
 * - Extras (WD,NB): Warm amber-gold tint with dark text
 */
export function getBroadcastBallVisual(
  ball: {
    label: string;
    isWicket?: boolean;
    isBoundary4?: boolean;
    isBoundary6?: boolean;
    isExtra?: boolean;
  },
  sixBaseColor = SP_CONSTANTS.defaultBlue
): BroadcastBallStyle {
  const lbl = String(ball.label || '').trim().toUpperCase();
  if (ball.isWicket || lbl === 'W' || lbl === 'OUT') {
    return {
      bg: '#DC2626',
      border: '#991B1B',
      color: '#FFFFFF',
      isDot: false,
      isWicket: true,
      isBoundary: false,
    };
  }
  if (ball.isBoundary6 || lbl === '6') {
    return {
      bg: '#EAB308',
      border: '#854D0E',
      color: '#0A0A0A',
      isDot: false,
      isWicket: false,
      isBoundary: true,
    };
  }
  if (ball.isBoundary4 || lbl === '4') {
    return {
      bg: '#EAB308',
      border: '#854D0E',
      color: '#0A0A0A',
      isDot: false,
      isWicket: false,
      isBoundary: true,
    };
  }
  if (lbl.includes('WD') || lbl.includes('NB')) {
    return {
      bg: '#16A34A',
      border: '#166534',
      color: '#FFFFFF',
      isDot: false,
      isWicket: false,
      isBoundary: false,
    };
  }
  if (lbl.includes('LB')) {
    return {
      bg: sixBaseColor || '#2563EB',
      border: '#1E3A8A',
      color: '#FFFFFF',
      isDot: false,
      isWicket: false,
      isBoundary: false,
    };
  }
  if (ball.isExtra) {
    return {
      bg: '#16A34A',
      border: '#166534',
      color: '#FFFFFF',
      isDot: false,
      isWicket: false,
      isBoundary: false,
    };
  }
  if (lbl === '0' || lbl === '.' || lbl === '•') {
    return {
      bg: '#FFFFFF',
      border: '#CBD5E1',
      color: SP_CONSTANTS.dotGreen,
      isDot: true,
      isWicket: false,
      isBoundary: false,
    };
  }
  return {
    bg: '#FFFFFF',
    border: '#CBD5E1',
    color: '#0A0A0A',
    isDot: false,
    isWicket: false,
    isBoundary: false,
  };
}
