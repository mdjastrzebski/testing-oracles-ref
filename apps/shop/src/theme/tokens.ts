export const palette = {
  light: {
    background: '#F7F7F8',
    surface: '#FFFFFF',
    surfaceMuted: '#EFEFF2',
    text: '#141418',
    textMuted: '#5E5E6B',
    border: '#DCDCE2',
    primary: '#1E5CFA',
    onPrimary: '#FFFFFF',
    danger: '#C62828',
    success: '#2E7D32',
    warning: '#A26000',
    badge: '#D04246',
  },
  dark: {
    background: '#0E0E11',
    surface: '#1A1A1F',
    surfaceMuted: '#26262D',
    text: '#F2F2F5',
    textMuted: '#A4A4B0',
    border: '#33333C',
    primary: '#6E95FF',
    onPrimary: '#0E0E11',
    danger: '#FF6B6B',
    success: '#5BC46A',
    warning: '#F0B04A',
    badge: '#D04246',
  },
} as const;

export type Colors = { [K in keyof (typeof palette)['light']]: string };

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 6, md: 10, lg: 16, pill: 999 } as const;

export const type = {
  caption: { fontSize: 12, lineHeight: 16 },
  body: { fontSize: 15, lineHeight: 20 },
  bodyStrong: { fontSize: 15, lineHeight: 20, fontWeight: '600' as const },
  title: { fontSize: 20, lineHeight: 26, fontWeight: '700' as const },
  price: { fontSize: 17, lineHeight: 22, fontWeight: '700' as const },
  display: { fontSize: 26, lineHeight: 32, fontWeight: '800' as const },
};

/** Minimum touch target, per Apple HIG. */
export const MIN_TOUCH = 44;
