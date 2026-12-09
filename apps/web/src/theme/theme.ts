import { alpha, createTheme } from '@mui/material/styles';
import { color, font, radius } from './tokens';

declare module '@mui/material/styles' {
  interface Palette {
    accent: Palette['primary'];
    slate: Palette['primary'];
  }
  interface PaletteOptions {
    accent?: PaletteOptions['primary'];
    slate?: PaletteOptions['primary'];
  }
}

export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: color.primary, dark: color.primaryHover, light: '#4F7A66', contrastText: '#FFFFFF' },
    secondary: { main: color.ivory, contrastText: color.text },
    accent: { main: color.accent, light: color.accentSoft, dark: '#A35E48', contrastText: '#FFFFFF' },
    slate: { main: color.slate, light: color.slateSoft, dark: '#46545B', contrastText: '#FFFFFF' },
    success: { main: color.success, light: color.successSoft, contrastText: '#FFFFFF' },
    warning: { main: color.warning, light: color.warningSoft, contrastText: '#FFFFFF' },
    error: { main: color.error, light: color.errorSoft, contrastText: '#FFFFFF' },
    info: { main: color.slate, light: color.slateSoft },
    background: { default: color.bg, paper: color.surface },
    text: { primary: color.text, secondary: color.textSecondary, disabled: color.textMuted },
    divider: color.border,
  },
  shape: { borderRadius: radius.md },
  typography: {
    fontFamily: font.body,
    fontSize: 14,
    h1: { fontFamily: font.display, fontWeight: 700, fontSize: '2.75rem', lineHeight: 1.1, letterSpacing: '-0.02em' },
    h2: { fontFamily: font.display, fontWeight: 700, fontSize: '2rem', lineHeight: 1.15, letterSpacing: '-0.015em' },
    h3: { fontFamily: font.display, fontWeight: 700, fontSize: '1.5rem', lineHeight: 1.2, letterSpacing: '-0.01em' },
    h4: { fontFamily: font.display, fontWeight: 700, fontSize: '1.25rem', lineHeight: 1.3 },
    h5: { fontFamily: font.display, fontWeight: 700, fontSize: '1.0625rem', lineHeight: 1.35 },
    h6: { fontFamily: font.display, fontWeight: 700, fontSize: '0.9375rem', lineHeight: 1.4 },
    subtitle1: { fontWeight: 600, fontSize: '0.9375rem' },
    subtitle2: { fontWeight: 600, fontSize: '0.8125rem' },
    body1: { fontSize: '0.9375rem', lineHeight: 1.55 },
    body2: { fontSize: '0.8125rem', lineHeight: 1.5 },
    caption: { fontSize: '0.75rem', lineHeight: 1.4, color: color.textSecondary },
    overline: { fontSize: '0.6875rem', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'none' },
    button: { textTransform: 'none', fontWeight: 600, letterSpacing: 0 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { backgroundColor: color.bg, WebkitFontSmoothing: 'antialiased', fontFeatureSettings: '"cv11", "ss01"' },
        '.tabular': { fontVariantNumeric: 'tabular-nums' },
        '::selection': { backgroundColor: alpha(color.primary, 0.18) },
        '@media (prefers-reduced-motion: reduce)': {
          '*, *::before, *::after': { animationDuration: '0.01ms !important', transitionDuration: '0.01ms !important' },
        },
      },
    },
    MuiButtonBase: { defaultProps: { disableRipple: true } },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          borderRadius: radius.md,
          paddingInline: 14,
          minHeight: 36,
          whiteSpace: 'nowrap',
          transition: 'background-color 120ms ease, border-color 120ms ease, transform 80ms ease',
          '&:active': { transform: 'translateY(0.5px) scale(0.99)' },
          '&.Mui-focusVisible': { outline: `2px solid ${alpha(color.primary, 0.45)}`, outlineOffset: 2 },
        },
        sizeLarge: { minHeight: 44, paddingInline: 20, fontSize: '0.9375rem' },
        sizeSmall: { minHeight: 30, paddingInline: 10 },
        outlined: { borderColor: color.borderStrong, color: color.text, backgroundColor: color.surface, '&:hover': { borderColor: color.textMuted, backgroundColor: color.surfaceMuted } },
        text: { '&:hover': { backgroundColor: alpha(color.primary, 0.06) } },
      },
    },
    MuiIconButton: { styleOverrides: { root: { borderRadius: radius.md, '&.Mui-focusVisible': { outline: `2px solid ${alpha(color.primary, 0.45)}` } } } },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: { root: { backgroundImage: 'none' }, outlined: { borderColor: color.border } },
    },
    MuiCard: { defaultProps: { variant: 'outlined' }, styleOverrides: { root: { borderRadius: radius.lg, borderColor: color.border } } },
    MuiCardContent: { styleOverrides: { root: { padding: 20, '&:last-child': { paddingBottom: 20 } } } },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: radius.md,
          backgroundColor: color.surface,
          '& .MuiOutlinedInput-notchedOutline': { borderColor: color.borderStrong },
          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: color.textMuted },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: color.primary, borderWidth: 1.5 },
        },
        input: { paddingTop: 10, paddingBottom: 10 },
        inputSizeSmall: { paddingTop: 7, paddingBottom: 7 },
      },
    },
    MuiInputLabel: { styleOverrides: { root: { fontSize: '0.875rem' } } },
    MuiTextField: { defaultProps: { size: 'small', fullWidth: true } },
    MuiSelect: { defaultProps: { size: 'small' } },
    MuiFormHelperText: { styleOverrides: { root: { marginLeft: 2 } } },
    MuiChip: {
      styleOverrides: {
        root: { borderRadius: radius.sm, fontWeight: 600, fontSize: '0.75rem', height: 24 },
        sizeSmall: { height: 22 },
        label: { paddingInline: 8 },
      },
    },
    MuiTooltip: {
      defaultProps: { arrow: false, enterDelay: 300 },
      styleOverrides: { tooltip: { backgroundColor: color.text, fontSize: '0.75rem', borderRadius: radius.sm, padding: '6px 10px' } },
    },
    MuiDialog: {
      styleOverrides: { paper: { borderRadius: radius.lg, boxShadow: '0 24px 64px -16px rgba(20,35,28,0.28)' } },
    },
    MuiDialogTitle: { styleOverrides: { root: { fontFamily: font.display, fontWeight: 700, fontSize: '1.125rem', padding: '20px 24px 8px' } } },
    MuiDialogContent: { styleOverrides: { root: { padding: '8px 24px' } } },
    MuiDialogActions: { styleOverrides: { root: { padding: '16px 24px 20px', gap: 8 } } },
    MuiTabs: { styleOverrides: { root: { minHeight: 40 }, indicator: { height: 2, borderRadius: 2 } } },
    MuiTab: { styleOverrides: { root: { minHeight: 40, textTransform: 'none', fontWeight: 600, fontSize: '0.875rem', paddingInline: 4, marginRight: 20, minWidth: 0 } } },
    MuiTableCell: {
      styleOverrides: {
        root: { borderColor: color.border, fontSize: '0.8125rem', paddingTop: 11, paddingBottom: 11 },
        head: { fontWeight: 600, color: color.textSecondary, backgroundColor: color.surfaceMuted, fontSize: '0.75rem', whiteSpace: 'nowrap' },
      },
    },
    MuiTableRow: { styleOverrides: { root: { transition: 'background-color 120ms ease' } } },
    MuiAlert: { styleOverrides: { root: { borderRadius: radius.md, alignItems: 'flex-start' }, standardInfo: { backgroundColor: color.slateSoft, color: color.text } } },
    MuiLinearProgress: { styleOverrides: { root: { borderRadius: 4, height: 6, backgroundColor: color.border } } },
    MuiMenu: { styleOverrides: { paper: { borderRadius: radius.md, border: `1px solid ${color.border}`, boxShadow: '0 12px 32px -12px rgba(20,35,28,0.2)' } } },
    MuiPopover: { styleOverrides: { paper: { borderRadius: radius.md, border: `1px solid ${color.border}`, boxShadow: '0 12px 32px -12px rgba(20,35,28,0.2)' } } },
    MuiSkeleton: { defaultProps: { animation: 'wave' }, styleOverrides: { root: { backgroundColor: '#ECEDE7' } } },
    MuiSwitch: {
      styleOverrides: {
        switchBase: { '&.Mui-checked': { color: '#fff' }, '&.Mui-checked + .MuiSwitch-track': { backgroundColor: color.primary, opacity: 1 } },
      },
    },
    MuiDivider: { styleOverrides: { root: { borderColor: color.border } } },
    MuiListItemButton: { styleOverrides: { root: { borderRadius: radius.md } } },
    MuiAvatar: { styleOverrides: { root: { fontWeight: 600, fontSize: '0.8125rem' } } },
    MuiToggleButton: { styleOverrides: { root: { textTransform: 'none', fontWeight: 600, borderColor: color.borderStrong, paddingInline: 12 } } },
  },
});
