import { useState, useCallback } from 'react';
import { ThemeName, getTheme, ThemeColors } from '../config/theme';

export function useTheme(defaultTheme: ThemeName = 'serene') {
  const [currentTheme, setCurrentTheme] = useState<ThemeName>(defaultTheme);
  
  const colors = getTheme(currentTheme);
  
  const setTheme = useCallback((name: ThemeName) => {
    setCurrentTheme(name);
  }, []);
  
  return {
    colors,
    currentTheme,
    setTheme,
    themes: Object.keys(getTheme('serene')) as ThemeName[],
  };
}