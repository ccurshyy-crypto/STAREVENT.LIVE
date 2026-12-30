import { getTeamColorHex, isValidHexColor } from '../../data/cricketSampleData';
import type { Team } from '../../types/cricketSuite';

export const STAR_EVENT_LIVE_LOGO = '/assets/aistudio/STAR_EVENT_2.0_LOGO_PNG_0ff1b333.png';

export const SP_FONT_CONDENSED =
  "'Barlow Condensed', 'Teko', 'Rajdhani', 'Roboto Condensed', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif";
export const SP_FONT_DISPLAY =
  "'Rajdhani', 'Barlow Condensed', 'Montserrat', 'Plus Jakarta Sans', system-ui, sans-serif";

export const SP_CONSTANTS = {
  centerDark: '#050A14',
  centerPanel: '#0A1222',
  goldLight: '#FFE066',
  goldMid: '#F5C542',
  goldDeep: '#EAB308',
  goldDark: '#A16207',
  goldTextOnLight: '#0A1222',
  wicketMaroon: '#7A0026',
  wicketBorder: '#FB7185',
  dotGreen: '#16A34A',
  pureWhite: '#FFFFFF',
  // Default broadcast reference palette (Royal Blue -> Dark Navy -> Magenta Pink)
  defaultBlueLight: '#1E70CC',
  defaultBlue: '#004BA0',
  defaultBlueDark: '#002B5C',
  defaultPinkLight: '#FF3D8E',
  defaultPink: '#E60067',
  defaultPinkDark: '#A8004C',
  // Orange / White variant fallback
  defaultOrangeLight: '#FF8A00',
  defaultOrange: '#EA580C',
  defaultOrangeDark: '#9A3412',
};

export const GOLD_GRADIENT =
  'linear-gradient(135deg, #FFF3B0 0%, #F5C542 28%, #EAB308 62%, #B8860B 100%)';
export const GOLD_HORIZONTAL_GRADIENT =
  'linear-gradient(90deg, #D99B0C 0%, #FFE066 32%, #F5C542 66%, #C58A06 100%)';
export const GOLD_BORDER_COLOR = '#F5C542';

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

  const isLightLeft = getLuminance(leftBase) > 0.62;
  const isLightRight = getLuminance(rightBase) > 0.62;

  const center = SP_CONSTANTS.centerDark;

  return {
    leftBase,
    leftDark,
    leftLight,
    leftText: isLightLeft ? '#0A1222' : '#FFFFFF',
    leftGlow: hexWithAlpha(leftLight, 0.56),
    leftBg: `linear-gradient(135deg, ${leftBase} 0%, ${leftDark} 100%)`,
    rightBase,
    rightDark,
    rightLight,
    rightText: isLightRight ? '#0A1222' : '#FFFFFF',
    rightGlow: hexWithAlpha(rightLight, 0.56),
    rightBg: `linear-gradient(135deg, ${rightBase} 0%, ${rightDark} 100%)`,
    center,
    stripBg: `linear-gradient(90deg, ${leftDark} 0%, ${leftBase} 18%, #071326 38%, ${center} 50%, #1E091A 64%, ${rightBase} 84%, ${rightDark} 100%)`,
    cardHeaderBg: `linear-gradient(90deg, ${leftDark} 0%, ${leftBase} 24%, ${center} 50%, ${rightBase} 78%, ${rightDark} 100%)`,
    leftAccentText: isLightLeft ? '#0A1222' : '#FFE066',
    rightAccentText: isLightRight ? '#0A1222' : '#FFE066',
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
      bg: `linear-gradient(180deg, #9F1239 0%, ${SP_CONSTANTS.wicketMaroon} 100%)`,
      border: '#F9A8D4',
      color: '#FFFFFF',
      isDot: false,
      isWicket: true,
      isBoundary: false,
      glow: '0 0 12px rgba(122, 0, 38, 0.78)',
    };
  }
  if (ball.isBoundary6 || lbl === '6') {
    const sixDark = shadeHex(sixBaseColor, -0.35);
    return {
      bg: `linear-gradient(180deg, ${sixBaseColor} 0%, ${sixDark} 100%)`,
      border: SP_CONSTANTS.goldMid,
      color: '#FFFFFF',
      isDot: false,
      isWicket: false,
      isBoundary: true,
      glow: `0 0 14px ${hexWithAlpha(SP_CONSTANTS.goldMid, 0.72)}`,
    };
  }
  if (ball.isBoundary4 || lbl === '4') {
    return {
      bg: GOLD_GRADIENT,
      border: '#FFF3B0',
      color: '#0A1222',
      isDot: false,
      isWicket: false,
      isBoundary: true,
      glow: '0 0 12px rgba(245, 197, 66, 0.7)',
    };
  }
  if (ball.isExtra) {
    return {
      bg: 'linear-gradient(180deg, #FEF3C7 0%, #FCD34D 100%)',
      border: '#D97706',
      color: '#0A1222',
      isDot: false,
      isWicket: false,
      isBoundary: false,
    };
  }
  if (lbl === '0' || lbl === '.' || lbl === '•') {
    return {
      bg: 'linear-gradient(180deg, #F1F5F9 0%, #CBD5E1 100%)',
      border: 'rgba(255,255,255,0.52)',
      color: SP_CONSTANTS.dotGreen,
      isDot: true,
      isWicket: false,
      isBoundary: false,
    };
  }
  return {
    bg: 'linear-gradient(180deg, #F1F5F9 0%, #E2E8F0 100%)',
    border: 'rgba(255,255,255,0.55)',
    color: '#0A1222',
    isDot: false,
    isWicket: false,
    isBoundary: false,
  };
}
