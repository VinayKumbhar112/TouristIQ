export interface ColorPalette {
  background: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textInverse: string;
  forestPrimary: string;
  forestDark: string;
  forestSoft: string;
  safetyBlue: string;
  safetyBlueSoft: string;
  cautionAmber: string;
  cautionSoft: string;
  dangerRed: string;
  dangerSoft: string;
  safeGreen: string;
  safeSoft: string;
  wildlifeOrange: string;
  wildlifeSoft: string;
  restrictedPurple: string;
  restrictedSoft: string;
  shadow: string;
}

export const LIGHT_PALETTE: ColorPalette = {
  background: '#F6F8F7',
  surface: '#FFFFFF',
  surfaceElevated: '#F0F4F1',
  border: '#DFE6E1',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textInverse: '#FFFFFF',
  forestPrimary: '#166534',
  forestDark: '#14532D',
  forestSoft: '#ECFDF3',
  safetyBlue: '#0369A1',
  safetyBlueSoft: '#EFF8FF',
  cautionAmber: '#B45309',
  cautionSoft: '#FFFBEB',
  dangerRed: '#DC2626',
  dangerSoft: '#FEF2F2',
  safeGreen: '#15803D',
  safeSoft: '#ECFDF3',
  wildlifeOrange: '#C2410C',
  wildlifeSoft: '#FFF7ED',
  restrictedPurple: '#7E22CE',
  restrictedSoft: '#FAF5FF',
  shadow: '#0F172A',
};

export const DARK_PALETTE: ColorPalette = {
  background: '#0B120E',
  surface: '#141F19',
  surfaceElevated: '#1C2B23',
  border: '#33483B',
  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textInverse: '#0F172A',
  forestPrimary: '#22C55E',
  forestDark: '#16A34A',
  forestSoft: '#143320',
  safetyBlue: '#38BDF8',
  safetyBlueSoft: '#0C2D42',
  cautionAmber: '#FBBF24',
  cautionSoft: '#3A2807',
  dangerRed: '#F87171',
  dangerSoft: '#451214',
  safeGreen: '#4ADE80',
  safeSoft: '#143320',
  wildlifeOrange: '#FB923C',
  wildlifeSoft: '#431C08',
  restrictedPurple: '#C084FC',
  restrictedSoft: '#2E1448',
  shadow: '#000000',
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 20,
  xl: 28,
} as const;

export const RADII = {
  sm: 10,
  md: 16,
  lg: 22,
  full: 999,
} as const;

export const TYPOGRAPHY = {
  hero: { fontSize: 26, fontWeight: '800' as const, lineHeight: 32, letterSpacing: -0.4 },
  title: { fontSize: 21, fontWeight: '700' as const, lineHeight: 27, letterSpacing: -0.2 },
  subtitle: { fontSize: 17, fontWeight: '700' as const, lineHeight: 23 },
  body: { fontSize: 15, fontWeight: '500' as const, lineHeight: 22 },
  caption: { fontSize: 13, fontWeight: '500' as const, lineHeight: 19 },
  button: { fontSize: 16, fontWeight: '700' as const, lineHeight: 22 },
} as const;
