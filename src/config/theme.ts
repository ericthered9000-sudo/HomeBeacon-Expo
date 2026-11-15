// HomeBeacon Theme Configuration
// Based on Google Stitch "Serene Hearth" design

import { StyleSheet } from 'react-native';

export type ThemeName = 'serene' | 'ocean' | 'sunset' | 'forest';

export interface ThemeColors {
  primary: string;
  primaryLight: string;
  primaryDark: string;
  secondary: string;
  tertiary: string;
  background: string;
  surface: string;
  card: string;
  text: string;
  textSecondary: string;
  border: string;
  error: string;
  success: string;
  warning: string;
  sos: string; // Emergency button color
}

export const themes: Record<ThemeName, ThemeColors> = {
  // Default - Serene Hearth (from Google Stitch)
  serene: {
    primary: '#006778',
    primaryLight: '#86d2e5',
    primaryDark: '#004e5c',
    secondary: '#4D626C',
    tertiary: '#5E799C',
    background: '#f5f5f5',
    surface: '#ffffff',
    card: '#ffffff',
    text: '#1a1a1a',
    textSecondary: '#657a85',
    border: '#e2e8f0',
    error: '#dc2626',
    success: '#22c55e',
    warning: '#f97316',
    sos: '#dc2626',
  },
  
  // Ocean blue theme
  ocean: {
    primary: '#6366f1',
    primaryLight: '#a5b4fc',
    primaryDark: '#4338ca',
    secondary: '#64748b',
    tertiary: '#8b5cf6',
    background: '#f8fafc',
    surface: '#ffffff',
    card: '#ffffff',
    text: '#1e293b',
    textSecondary: '#64748b',
    border: '#e2e8f0',
    error: '#ef4444',
    success: '#22c55e',
    warning: '#f59e0b',
    sos: '#ef4444',
  },
  
  // Sunset warm theme
  sunset: {
    primary: '#ea580c',
    primaryLight: '#fed7aa',
    primaryDark: '#c2410c',
    secondary: '#78716c',
    tertiary: '#f97316',
    background: '#fffbeb',
    surface: '#ffffff',
    card: '#ffffff',
    text: '#1c1917',
    textSecondary: '#78716c',
    border: '#fecaca',
    error: '#dc2626',
    success: '#16a34a',
    warning: '#f59e0b',
    sos: '#dc2626',
  },
  
  // Forest green theme
  forest: {
    primary: '#16a34a',
    primaryLight: '#bbf7d0',
    primaryDark: '#15803d',
    secondary: '#4b5563',
    tertiary: '#059669',
    background: '#f0fdf4',
    surface: '#ffffff',
    card: '#ffffff',
    text: '#1f2937',
    textSecondary: '#6b7280',
    border: '#d1d5db',
    error: '#dc2626',
    success: '#16a34a',
    warning: '#f59e0b',
    sos: '#dc2626',
  },
};

// Get theme colors by name
export function getTheme(themeName: ThemeName = 'serene'): ThemeColors {
  return themes[themeName];
}

// Create StyleSheet with theme applied
export function createThemedStyles<T extends StyleSheet.NamedStyles<T>>(
  themeName: ThemeName,
  styles: (colors: ThemeColors) => T
): T {
  const colors = getTheme(themeName);
  return StyleSheet.create(styles(colors));
}