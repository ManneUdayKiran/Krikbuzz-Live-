import { createTheme } from '@mui/material/styles';
import { DESIGN_TOKENS } from './tokens';

declare module '@mui/material/styles' {
  interface Palette {
    accent: {
      boundary: string;
      four: string;
      six: string;
      wicket: string;
      extras: string;
      dot: string;
    };
  }
  interface PaletteOptions {
    accent?: {
      boundary: string;
      four: string;
      six: string;
      wicket: string;
      extras: string;
      dot: string;
    };
  }
}

export const krikbuzzTheme = createTheme({
  palette: {
    mode: 'dark',
    background: {
      default: DESIGN_TOKENS.colors.bgDefault,
      paper: DESIGN_TOKENS.colors.bgPaper,
    },
    primary: {
      main: DESIGN_TOKENS.colors.primaryMain,
      light: DESIGN_TOKENS.colors.primaryLight,
      dark: DESIGN_TOKENS.colors.primaryDark,
      contrastText: '#04120A',
    },
    secondary: {
      main: DESIGN_TOKENS.colors.secondaryMain,
      contrastText: '#041521',
    },
    success: {
      main: DESIGN_TOKENS.colors.success,
    },
    warning: {
      main: DESIGN_TOKENS.colors.warning,
    },
    error: {
      main: DESIGN_TOKENS.colors.error,
    },
    text: {
      primary: DESIGN_TOKENS.colors.textPrimary,
      secondary: DESIGN_TOKENS.colors.textSecondary,
    },
    divider: DESIGN_TOKENS.colors.borderSubtle,
    accent: {
      boundary: DESIGN_TOKENS.colors.boundarySix,
      four: DESIGN_TOKENS.colors.boundaryFour,
      six: DESIGN_TOKENS.colors.boundarySix,
      wicket: DESIGN_TOKENS.colors.wicket,
      extras: DESIGN_TOKENS.colors.extras,
      dot: DESIGN_TOKENS.colors.dotBall,
    },
  },
  typography: {
    fontFamily: DESIGN_TOKENS.fonts.ui,
    h1: {
      fontWeight: 700,
      letterSpacing: '-0.02em',
    },
    h2: {
      fontWeight: 700,
      letterSpacing: '-0.015em',
    },
    h4: {
      fontWeight: 700,
      letterSpacing: '-0.01em',
    },
    h5: {
      fontWeight: 700,
    },
    h6: {
      fontWeight: 600,
      fontSize: '1.125rem',
    },
    body2: {
      fontSize: '0.875rem',
    },
    caption: {
      fontSize: '0.75rem',
    },
    button: {
      textTransform: 'none',
      fontWeight: 600,
    },
  },
  shape: {
    borderRadius: DESIGN_TOKENS.radii.control,
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        html: {
          overflowX: 'hidden',
          scrollBehavior: 'smooth',
        },
        body: {
          backgroundColor: DESIGN_TOKENS.colors.bgDefault,
          color: DESIGN_TOKENS.colors.textPrimary,
          minHeight: '100vh',
          overflowX: 'hidden',
          WebkitFontSmoothing: 'antialiased',
          fontFeatureSettings: '"cv02", "cv03", "cv04", "cv11"',
        },
        '*:focus-visible': {
          outline: `2px solid ${DESIGN_TOKENS.colors.secondaryMain}`,
          outlineOffset: '2px',
        },
        '@media (prefers-reduced-motion: reduce)': {
          '*, *::before, *::after': {
            animationDuration: '0.01ms !important',
            animationIterationCount: '1 !important',
            transitionDuration: '0.01ms !important',
            scrollBehavior: 'auto !important',
          },
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          backgroundColor: DESIGN_TOKENS.colors.bgPaper,
          backgroundImage: 'none',
          borderRadius: DESIGN_TOKENS.radii.card,
          border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
          boxShadow: 'none',
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
          borderRadius: DESIGN_TOKENS.radii.card,
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: DESIGN_TOKENS.radii.card,
        },
      },
    },
    MuiAlert: {
      styleOverrides: {
        root: {
          borderRadius: DESIGN_TOKENS.radii.control,
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: DESIGN_TOKENS.radii.control,
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: DESIGN_TOKENS.radii.control,
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          borderRadius: DESIGN_TOKENS.radii.pill,
          fontWeight: 600,
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: {
          borderColor: DESIGN_TOKENS.colors.borderSubtle,
        },
      },
    },
  },
});
