import React from 'react';
import {
  View,
  Text,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { ThemeColors } from '../config/theme';

interface LoadingScreenProps {
  message?: string;
  color?: string;
  colors?: ThemeColors;
}

export function LoadingScreen({ message, color, colors }: LoadingScreenProps) {
  const primaryColor = colors?.primary || '#006778';
  const backgroundColor = colors?.background || '#f5f5f5';
  const textColor = colors?.textSecondary || '#64748b';

  return (
    <View style={[styles.container, { backgroundColor }]}>
      <View style={styles.content}>
        <ActivityIndicator size="large" color={color || primaryColor} />
        {message && (
          <Text style={[styles.message, { color: textColor }]}>{message}</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    alignItems: 'center',
    gap: 16,
  },
  message: {
    fontSize: 14,
    marginTop: 8,
  },
});

export default LoadingScreen;