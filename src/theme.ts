import { createContext, useContext } from 'react';

const light = {
  dark: false,
  /** Screen, cards on it, and wells inside a card. */
  bg: '#E9EFF4', card: '#FFFFFF', well: '#EEF3F7',
  ink: '#12263A', soft: '#4C6175', line: '#D9E3EB', onInk: '#FFFFFF',
  /** `accent` fills buttons and marks; `accentInk` is for text and icons. */
  accent: '#1B4DE4', onAccent: '#FFFFFF', accentInk: '#1B4DE4', accentWell: '#E3EAFD',
  protein: '#D1495B', carbs: '#0E8FA8', fat: '#D98A1F',
  good: '#1D7A45', /** Fills the button that wraps something up. Carries `onAccent` text. */ finish: '#1D7A45', goodWell: '#DDF1E4', bad: '#C0271F',
  /** The floating rest timer. */
  bar: '#12263A', barWell: '#2B4157', onBar: '#FFFFFF', onBarSoft: '#C9D6E2',
  scrim: 'rgba(10,22,34,0.5)',
};
export type Theme = typeof light;

export const themes: { light: Theme; dark: Theme } = {
  light,
  dark: {
    dark: true,
    bg: '#0E1721', card: '#1A2633', well: '#263545',
    ink: '#F1F5F9', soft: '#A9B8C6', line: '#33465A', onInk: '#0E1721',
    accent: '#3E68F2', onAccent: '#FFFFFF', accentInk: '#A3B8FF', accentWell: '#24345F',
    protein: '#E8636F', carbs: '#2FA3B8', fat: '#CF8C2E',
    good: '#6FD6A0', finish: '#24834F', goodWell: '#163B2A', bad: '#FF8A80',
    bar: '#2C3E51', barWell: '#40566C', onBar: '#FFFFFF', onBarSoft: '#C9D6E2',
    scrim: 'rgba(0,0,0,0.65)',
  },
};

export const ThemeContext = createContext<Theme>(light);
export const useTheme = () => useContext(ThemeContext);

/** True inside a card or sheet, where quiet controls sink into the surface instead of sitting on it. */
export const OnCard = createContext(false);
export function useQuiet() {
  const t = useTheme();
  return useContext(OnCard) ? t.well : t.card;
}

export const font = {
  regular: 'Figtree_500Medium', bold: 'Figtree_700Bold', heavy: 'Figtree_800ExtraBold',
} as const;

export const GUTTER = 16;
