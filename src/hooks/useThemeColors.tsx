import React, { createContext, useContext, useState, ReactNode } from 'react';
import { ThemeName, getTheme, ThemeColors } from '../config/theme';

interface ThemeContextType {
  colors: ThemeColors;
  currentTheme: ThemeName;
  setTheme: (name: ThemeName) => void;
  availableThemes: ThemeName[];
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children, defaultTheme = 'serene' }: { 
  children: ReactNode; 
  defaultTheme?: ThemeName 
}) {
  const [currentTheme, setCurrentTheme] = useState<ThemeName>(defaultTheme);
  
  const colors = getTheme(currentTheme);
  
  const setTheme = (name: ThemeName) => {
    setCurrentTheme(name);
  };
  
  return (
    <ThemeContext.Provider value={{ 
      colors, 
      currentTheme, 
      setTheme,
      availableThemes: ['serene', 'ocean', 'sunset', 'forest'] as ThemeName[],
    }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useThemeColors() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useThemeColors must be used within a ThemeProvider');
  }
  return context;
}