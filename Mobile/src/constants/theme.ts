export const Colors = {
  light: {
    text: '#000000',
    background: '#ffffff',
    backgroundElement: '#F0F0F3',
    backgroundSelected: '#E0E1E6',
    textSecondary: '#60646C',
  },
  dark: {
    text: '#e2e2e6',
    background: '#111316',
    backgroundElement: '#1e2023',
    backgroundSelected: '#282a2d',
    textSecondary: '#c4c9ac',
  },
} as const;

export const MaxContentWidth = 560;

export const AuthColors = {
  background: '#111316',
  surfaceLowest: '#0c0e11',
  surfaceLow: '#1a1c1f',
  surface: '#1e2023',
  surfaceHigh: '#282a2d',
  surfaceHighest: '#333538',
  lime: '#c3f400',
  text: '#e2e2e6',
  muted: '#c4c9ac',
  border: '#444933',
  mint: '#4edea3',
  cyan: '#7bd0ff',
  success: '#00a572',
  error: '#ffb4ab',
} as const;

export const AuthSpacing = { xs: 8, sm: 12, md: 16, lg: 24, xl: 32 } as const;
export const AuthRadius = { sm: 4, md: 8, lg: 12, xl: 16, full: 9999 } as const;
