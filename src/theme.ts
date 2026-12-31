import { createContext, useContext } from 'react';

const light = {
  dark: false,
  bg: '#FFFFFF', ink: '#000000', soft: '#5A5D63', line: '#D5D7DB', fill: '#EFF0F2', onInk: '#FFFFFF',
  protein: '#D6322B', carbs: '#1F63D8', fat: '#B87D00', good: '#1B7F3B', bad: '#C0271F', scrim: 'rgba(0,0,0,0.45)',
};
export type Theme = typeof light;

export const themes: { light: Theme; dark: Theme } = {
  light,
  dark: {
    dark: true,
    bg: '#000000', ink: '#FFFFFF', soft: '#A8ABB1', line: '#2C2E32', fill: '#1A1B1E', onInk: '#000000',
    protein: '#D6322B', carbs: '#1F63D8', fat: '#C98A00', good: '#35A857', bad: '#FF6B62', scrim: 'rgba(0,0,0,0.7)',
  },
};

export const ThemeContext = createContext<Theme>(light);
export const useTheme = () => useContext(ThemeContext);

/** One family, as on a Nutrition Facts label: weight and size carry the hierarchy. */
export const font = {
  regular: 'Archivo_500Medium', bold: 'Archivo_700Bold', heavy: 'Archivo_800ExtraBold',
} as const;

export const GUTTER = 20;
