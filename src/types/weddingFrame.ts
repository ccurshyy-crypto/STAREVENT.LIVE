export type WeddingFrameThemeId = 'wedding-royal' | 'haldi-marigold';

export type WeddingFrameLanguage = 'mr' | 'hi' | 'en';

export type WeddingFrameFontId =
  | 'noto-sans-dev'
  | 'rozha-one'
  | 'yatra-one'
  | 'tiro-marathi'
  | 'noto-serif-dev'
  | 'kalam'
  | 'laila'
  | 'plus-jakarta';

export interface WeddingFrameFontOption {
  id: WeddingFrameFontId;
  label: string;
  scriptSupport: string;
  cssFamily: string;
  sample: string;
  weight?: number;
}

export const WEDDING_FRAME_FONTS: readonly WeddingFrameFontOption[] = [
  {
    id: 'yatra-one',
    label: 'Yatra One (Calligraphy)',
    scriptSupport: 'मराठी · हिंदी · English',
    cssFamily: "'Yatra One', 'Noto Sans Devanagari', sans-serif",
    sample: 'शुभमंगल · मयुरेश & पायल',
    weight: 400,
  },
  {
    id: 'rozha-one',
    label: 'Rozha One (Royal Bold)',
    scriptSupport: 'मराठी · हिंदी · English',
    cssFamily: "'Rozha One', 'Noto Serif Devanagari', serif",
    sample: 'मयुरेश व पायल',
    weight: 400,
  },
  {
    id: 'noto-sans-dev',
    label: 'Noto Sans Devanagari',
    scriptSupport: 'मराठी · हिंदी · English',
    cssFamily: "'Noto Sans Devanagari', 'Plus Jakarta Sans', sans-serif",
    sample: 'निरगुडा परिवारातर्फे स्वागत',
    weight: 800,
  },
  {
    id: 'tiro-marathi',
    label: 'Tiro Devanagari Marathi',
    scriptSupport: 'मराठी · हिंदी · English',
    cssFamily: "'Tiro Devanagari Marathi', 'Noto Serif Devanagari', serif",
    sample: 'आलेल्या सर्व पाहुण्यांचे स्वागत',
    weight: 400,
  },
  {
    id: 'noto-serif-dev',
    label: 'Noto Serif Devanagari',
    scriptSupport: 'मराठी · हिंदी · English',
    cssFamily: "'Noto Serif Devanagari', Georgia, serif",
    sample: 'शुभ विवाह · हळदी समारंभ',
    weight: 800,
  },
  {
    id: 'kalam',
    label: 'Kalam (Handwritten)',
    scriptSupport: 'मराठी · हिंदी · English',
    cssFamily: "'Kalam', 'Noto Sans Devanagari', cursive",
    sample: 'हळदी समारंभ · Haldi',
    weight: 700,
  },
  {
    id: 'laila',
    label: 'Laila (Festive Rounded)',
    scriptSupport: 'मराठी · हिंदी · English',
    cssFamily: "'Laila', 'Noto Sans Devanagari', serif",
    sample: 'शुभमंगल सोहळा',
    weight: 700,
  },
  {
    id: 'plus-jakarta',
    label: 'Plus Jakarta Sans (English)',
    scriptSupport: 'English · मराठी · हिंदी',
    cssFamily: "'Plus Jakarta Sans', 'Noto Sans Devanagari', sans-serif",
    sample: 'Mayuresh & Payal Wedding',
    weight: 800,
  },
] as const;

export function getWeddingFontOption(fontId: WeddingFrameFontId | string | undefined): WeddingFrameFontOption {
  return (
    WEDDING_FRAME_FONTS.find((f) => f.id === fontId) ?? WEDDING_FRAME_FONTS[0]
  );
}

export interface WeddingFrameState {
  uid: string;
  themeId: WeddingFrameThemeId;
  fontId: WeddingFrameFontId;
  language: WeddingFrameLanguage;
  visible: boolean;
  groomPrefix: string;
  groomName: string;
  connector: string;
  bridePrefix: string;
  brideName: string;
  middleWord: string;
  eventTitle: string;
  eventSubtitle: string;
  welcomePrefix: string;
  familyName: string;
  welcomeSuffix: string;
  showLeftArt: boolean;
  showHandsArt: boolean;
  showShehnai: boolean;
  showNamaste: boolean;
  updatedAt: number;
}

export interface WeddingFramePresetCopy {
  groomPrefix: string;
  groomName: string;
  connector: string;
  bridePrefix: string;
  brideName: string;
  middleWord: string;
  eventTitleWedding: string;
  eventSubtitleWedding: string;
  eventTitleHaldi: string;
  eventSubtitleHaldi: string;
  welcomePrefix: string;
  familyName: string;
  welcomeSuffix: string;
}

export const WEDDING_LANGUAGE_PRESETS: Record<WeddingFrameLanguage, WeddingFramePresetCopy> = {
  mr: {
    groomPrefix: 'चि.',
    groomName: 'मयुरेश',
    connector: 'व',
    bridePrefix: 'चि.सौ.का.',
    brideName: 'पायल',
    middleWord: 'यांचा',
    eventTitleWedding: 'शुभमंगल',
    eventSubtitleWedding: 'सोहळा',
    eventTitleHaldi: 'हळदी',
    eventSubtitleHaldi: 'समारंभ',
    welcomePrefix: 'आलेल्या सर्व पाहुण्यांचे',
    familyName: 'निरगुडा',
    welcomeSuffix: 'परिवारातर्फे सहर्ष स्वागत',
  },
  hi: {
    groomPrefix: 'चि.',
    groomName: 'मयुरेश',
    connector: 'संग',
    bridePrefix: 'आयु.',
    brideName: 'पायल',
    middleWord: 'का',
    eventTitleWedding: 'शुभ विवाह',
    eventSubtitleWedding: 'समारोह',
    eventTitleHaldi: 'हल्दी',
    eventSubtitleHaldi: 'समारोह',
    welcomePrefix: 'पधारे सभी अतिथियों का',
    familyName: 'निरगुडा',
    welcomeSuffix: 'परिवार की ओर से हार्दिक स्वागत',
  },
  en: {
    groomPrefix: 'MR.',
    groomName: 'Mayuresh',
    connector: '&',
    bridePrefix: 'MS.',
    brideName: 'Payal',
    middleWord: "'s",
    eventTitleWedding: 'Wedding',
    eventSubtitleWedding: 'Ceremony',
    eventTitleHaldi: 'Haldi',
    eventSubtitleHaldi: 'Ceremony',
    welcomePrefix: 'Warm Welcome By',
    familyName: 'Nirguda',
    welcomeSuffix: 'Family & Friends',
  },
};

export interface WeddingThemeMeta {
  id: WeddingFrameThemeId;
  name: string;
  nativeName: string;
  shortDesc: string;
  swatchPrimary: string;
  swatchSecondary: string;
  pricePerDayInr: number;
}

export const WEDDING_FRAME_THEMES: readonly WeddingThemeMeta[] = [
  {
    id: 'wedding-royal',
    name: 'Wedding Frame',
    nativeName: 'शुभमंगल सोहळा',
    shortDesc: 'Pearl damask strip · Gold pills · Crimson names · Maroon welcome banner',
    swatchPrimary: '#8A1131',
    swatchSecondary: '#FFD56B',
    pricePerDayInr: 50,
  },
  {
    id: 'haldi-marigold',
    name: 'Haldi Frame',
    nativeName: 'हळदी समारंभ',
    shortDesc: 'Ivory-gold damask · Marigold pills · Vermilion names · Saffron welcome banner',
    swatchPrimary: '#D97706',
    swatchSecondary: '#FDE047',
    pricePerDayInr: 50,
  },
] as const;

export function createDefaultWeddingFrameState(
  uid = 'STAR-WEDDING',
  themeId: WeddingFrameThemeId = 'wedding-royal',
  language: WeddingFrameLanguage = 'mr'
): WeddingFrameState {
  const preset = WEDDING_LANGUAGE_PRESETS[language];
  const isHaldi = themeId === 'haldi-marigold';
  return {
    uid,
    themeId,
    fontId: language === 'en' ? 'plus-jakarta' : 'noto-sans-dev',
    language,
    visible: true,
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
    showLeftArt: true,
    showHandsArt: true,
    showShehnai: true,
    showNamaste: true,
    updatedAt: Date.now(),
  };
}
