import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemeColors } from '../config/theme';

// S25-FE (bob-hb-s25fe-002, vc39): cap font growth on the nav icons/labels so
// enlarged system font scales cannot inflate the fixed bottom nav and clip it
// (bob-hb-s25fe-001). Layout and tap targets unchanged.
const FONT_CAP = 1.15;

interface NavItem {
  id: string;
  label: string;
  icon: string;
  onClick: () => void;
}

interface BottomNavProps {
  items: NavItem[];
  activeId: string;
  colors?: ThemeColors;
}

// Default colors (Serene theme)
const defaultColors: ThemeColors = {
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
};

export function BottomNav({ items, activeId, colors = defaultColors }: BottomNavProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.container, { borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, 8) }]}>
      {items.map((item) => (
        <TouchableOpacity
          key={item.id}
          style={[
            styles.item,
            activeId === item.id && { backgroundColor: colors.primaryLight + '20' },
            activeId === item.id && styles.active,
            activeId !== item.id && styles.inactive,
          ]}
          onPress={item.onClick}
          activeOpacity={0.7}
          accessibilityLabel={item.label}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeId === item.id }}
        >
          <Text maxFontSizeMultiplier={FONT_CAP} style={[
            styles.icon,
            { color: activeId === item.id ? colors.primary : colors.secondary }
          ]}>
            {item.icon}
          </Text>
          <Text maxFontSizeMultiplier={FONT_CAP} style={[
            styles.label,
            { color: activeId === item.id ? colors.primary : colors.textSecondary }
          ]}>
            {item.label}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: 'white',
    borderTopWidth: 1,
    paddingBottom: 8,
    paddingTop: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 8,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  active: {
    borderRadius: 12,
    marginHorizontal: 4,
  },
  inactive: {
    opacity: 0.7,
  },
  icon: {
    fontSize: 24,
    marginBottom: 2,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
});