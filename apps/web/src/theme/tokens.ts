/**
 * Reimbursify design tokens. A warm, calm financial palette: deep forest green as the
 * brand anchor, ivory surfaces, muted terracotta for emphasis. Use these instead of raw hex values.
 */
export const color = {
  primary: '#244A3C',
  primaryHover: '#1C3B30',
  primarySoft: '#E3ECE7',
  primaryTint: '#F0F5F2',
  ivory: '#F7F6F0',
  bg: '#F5F5F1',
  surface: '#FFFFFF',
  surfaceMuted: '#FAFAF7',
  text: '#252A26',
  textSecondary: '#777D76',
  textMuted: '#9AA09A',
  border: '#E6E8E1',
  borderStrong: '#D5D8CF',
  success: '#25865B',
  successSoft: '#E4F2EA',
  warning: '#D69A36',
  warningSoft: '#FBF1DF',
  error: '#C75B52',
  errorSoft: '#F8E7E5',
  accent: '#C77B61',
  accentSoft: '#F6E9E3',
  slate: '#5B6B73',
  slateSoft: '#E9EDEF',
  sidebar: '#1F3F33',
  sidebarText: '#DCE5DF',
  sidebarMuted: '#93AA9E',
} as const;

/** Ordered chart series colours — distinguishable, calm, on-brand. */
export const chartPalette = ['#244A3C', '#C77B61', '#8FB3A0', '#D69A36', '#5B6B73', '#CDBF9F', '#4F7A66', '#A35E48'];

export const radius = { sm: 6, md: 8, lg: 12 } as const;

export const font = {
  body: '"Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", sans-serif',
  display: '"Manrope Variable", Manrope, "Inter Variable", system-ui, sans-serif',
} as const;
