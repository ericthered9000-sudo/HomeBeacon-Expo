import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  Linking,
} from 'react-native';
import { ThemeColors } from '../config/theme';

// S25-FE (bob-hb-s25fe-002, vc39): cap font growth on the SOS button face so
// enlarged system font scales cannot inflate the fixed emergency card and
// squeeze the senior home (bob-hb-s25fe-001). Hold flow unchanged.
const FONT_CAP = 1.15;

interface EmergencyButtonProps {
  onEmergencyCall?: () => void;
  onEmergencyAlert?: () => void;
  colors?: ThemeColors;
}

// Default colors (Serene theme) - keeps existing behavior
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

export function EmergencyButton({ onEmergencyCall, onEmergencyAlert, colors = defaultColors }: EmergencyButtonProps) {
  const [isHolding, setIsHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [showConfirm, setShowConfirm] = useState(false);

  const HOLD_DURATION = 2000; // 2 seconds

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    let timeout: ReturnType<typeof setTimeout> | null = null;

    if (isHolding) {
      const startTime = Date.now();
      
      interval = setInterval(() => {
        const elapsed = Date.now() - startTime;
        const newProgress = Math.min((elapsed / HOLD_DURATION) * 100, 100);
        setProgress(newProgress);
      }, 50);

      timeout = setTimeout(() => {
        setIsHolding(false);
        setProgress(0);
        setShowConfirm(true);
      }, HOLD_DURATION);
    } else {
      setProgress(0);
    }

    return () => {
      if (interval) clearInterval(interval);
      if (timeout) clearTimeout(timeout);
    };
  }, [isHolding]);

  const handleConfirm = () => {
    // bob-vc38: confirmed SOS activation now emits a family alert before handing
    // off to the dialer. Hold UI/timing is unchanged (scope B cancelled by dispatch).
    onEmergencyAlert?.();
    if (onEmergencyCall) {
      onEmergencyCall();
    } else {
      Linking.openURL('tel:911');
    }
    setShowConfirm(false);
  };

  const handleCancel = () => {
    setShowConfirm(false);
  };

  return (
    <>
      <TouchableOpacity
        style={[styles.button, { backgroundColor: colors.sos }]}
        onPressIn={() => setIsHolding(true)}
        onPressOut={() => setIsHolding(false)}
        activeOpacity={0.8}
        accessibilityLabel="Emergency button - hold for 2 seconds to call 911"
      >
        <Text maxFontSizeMultiplier={FONT_CAP} style={styles.icon}>🆘</Text>
        <Text maxFontSizeMultiplier={FONT_CAP} style={styles.text}>EMERGENCY</Text>
        <Text maxFontSizeMultiplier={FONT_CAP} style={styles.subtext}>
          {isHolding ? 'Keep holding...' : 'Hold 2 sec for 911'}
        </Text>
        
        {/* Progress bar */}
        <View style={styles.progressContainer}>
          <View style={[styles.progressFill, { width: `${progress}%` }]} />
        </View>
      </TouchableOpacity>

      {/* Confirmation Modal */}
      <Modal
        visible={showConfirm}
        transparent
        animationType="fade"
        onRequestClose={handleCancel}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.card }]}>
            <Text style={styles.modalIcon}>🚨</Text>
            <Text style={[styles.modalTitle, { color: colors.sos }]}>Call 911?</Text>
            <Text style={[styles.modalMessage, { color: colors.textSecondary }]}>
              This will dial emergency services. Only use for actual emergencies.
            </Text>
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.border }]}
                onPress={handleCancel}
              >
                <Text style={[styles.modalButtonText, { color: colors.text }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.sos }]}
                onPress={handleConfirm}
              >
                <Text style={styles.modalButtonTextConfirm}>Call 911</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
    position: 'relative',
    overflow: 'hidden',
  },
  icon: {
    fontSize: 28,
    marginBottom: 4,
  },
  text: {
    fontSize: 20,
    fontWeight: 'bold',
    color: 'white',
    marginBottom: 2,
  },
  subtext: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.9)',
  },
  progressContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  progressFill: {
    height: '100%',
    backgroundColor: 'white',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    borderRadius: 16,
    padding: 24,
    width: '100%',
    maxWidth: 400,
    alignItems: 'center',
  },
  modalIcon: {
    fontSize: 48,
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 12,
  },
  modalMessage: {
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 24,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  modalButton: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  modalButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  modalButtonTextConfirm: {
    fontSize: 16,
    fontWeight: '600',
    color: 'white',
  },
});