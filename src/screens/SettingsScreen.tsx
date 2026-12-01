import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Linking,
  Alert,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ThemeColors, ThemeName } from '../config/theme';
import { unifiedTracking, TrackingStatus } from '../services/UnifiedTrackingService';
import { API_URL } from '../config/api';
import { deleteAccount, secureFetchJSON } from '../utils/auth';
import { saveDisplayName } from '../utils/displayName';
import { getReminderPermissionStatus, requestReminderPermissions } from '../services/NotificationService';
import appConfig from '../../app.json';

interface SettingsScreenProps {
  currentTheme: ThemeName;
  onChangeTheme: (theme: ThemeName) => void;
  onLogout: () => void;
  onBack: () => void;
  colors: ThemeColors;
  user?: any;
  onUpgrade?: () => void;
}

const themeOptions: { name: ThemeName; label: string; description: string }[] = [
  { name: 'serene', label: 'Serene Hearth', description: 'Teal tones - calm and peaceful' },
  { name: 'ocean', label: 'Ocean Blue', description: 'Classic blue - professional look' },
  { name: 'sunset', label: 'Sunset', description: 'Warm orange - energetic feel' },
  { name: 'forest', label: 'Forest', description: 'Natural green - fresh vibes' },
];

export function SettingsScreen({
  currentTheme,
  onChangeTheme,
  onLogout,
  onBack,
  colors,
  user,
  onUpgrade,
}: SettingsScreenProps) {
  const [trackingStatus, setTrackingStatus] = useState<TrackingStatus>({
    motion: false,
    battery: false,
    screenTime: false,
  });
  const [profileName, setProfileName] = useState(user?.displayName || '');
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [reminderStatus, setReminderStatus] = useState<'checking' | 'granted' | 'denied'>('checking');

  const appVersion = appConfig?.expo?.version ?? '1.0.4';

  useEffect(() => {
    const loadStatus = async () => {
      const status = unifiedTracking.getStatus();
      setTrackingStatus(status);
    };
    loadStatus();
  }, []);

  // vc29: surface + request the POST_NOTIFICATIONS runtime permission (Android 13+)
  useEffect(() => {
    let alive = true;
    (async () => {
      const granted = await getReminderPermissionStatus();
      if (!alive) return;
      if (granted) {
        setReminderStatus('granted');
        return;
      }
      const requested = await requestReminderPermissions();
      if (alive) setReminderStatus(requested ? 'granted' : 'denied');
    })();
    return () => {
      alive = false;
    };
  }, []);

  const saveProfileName = async () => {
    const name = profileName.trim();
    if (!name) {
      setNameError('Name cannot be empty');
      return;
    }
    setNameError(null);
    setSavingName(true);
    try {
      const response = await secureFetchJSON(`${API_URL}/api/v1/account/profile`, {
        method: 'PATCH',
        body: JSON.stringify({ display_name: name }),
      });
      const data = await response.json();
      if (response.ok && data.success) {
        if (user?.id) {
          await saveDisplayName(user.id, name);
        }
        Alert.alert('Profile Updated', `Your display name is now ${name}.`);
      } else {
        setNameError(data.error || 'Failed to update profile');
      }
    } catch (err: any) {
      setNameError(err.message || 'Network error');
    } finally {
      setSavingName(false);
    }
  };

  const toggleAllTracking = async () => {
    const allEnabled = trackingStatus.motion &&
                       trackingStatus.battery && trackingStatus.screenTime;

    if (!allEnabled) {
      Alert.alert(
        'Enable All Tracking',
        'HomeBeacon will monitor:\n\n' +
        '• Motion & Steps (wellness score)\n' +
        '• Charging (overnight routine)\n' +
        '• Screen activity (wake/sleep patterns)\n\n' +
        'Battery impact: Minimal (optimized polling)\n' +
        'Privacy: All data stays on your device until synced\n\n' +
        'You can disable individual trackers below.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Enable All',
            onPress: async () => {
              try {
                const result = await unifiedTracking.startAll();
                if (!result.success) {
                  Alert.alert('Warning', `Some trackers failed:\n${result.errors.join('\n')}`);
                }
                setTrackingStatus(unifiedTracking.getStatus());
              } catch (error) {
                Alert.alert('Error', 'Failed to enable tracking. Please check permissions.');
              }
            },
          },
        ]
      );
    } else {
      Alert.alert(
        'Disable All Tracking',
        'This will stop all automatic monitoring. Your family will only see manual check-ins.\n\nAre you sure?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Disable All',
            style: 'destructive',
            onPress: async () => {
              await unifiedTracking.stopAll();
              setTrackingStatus(unifiedTracking.getStatus());
            },
          },
        ]
      );
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      <ScrollView
        style={[styles.container, { backgroundColor: colors.background }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
      <View style={[styles.header, { backgroundColor: colors.primary }]}>
        <TouchableOpacity onPress={onBack} style={styles.backButton}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Settings</Text>
        <View style={styles.backButton} />
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>Profile</Text>
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Your Name</Text>
          <TextInput
            style={[styles.input, { borderColor: colors.border, backgroundColor: colors.background, color: colors.text }]}
            value={profileName}
            onChangeText={(text) => {
              setProfileName(text);
              if (nameError) setNameError(null);
            }}
            placeholder="Enter your name"
            placeholderTextColor={colors.textSecondary}
            autoCapitalize="words"
            editable={!savingName}
          />
          {nameError && (
            <Text style={[styles.errorText, { color: colors.error }]}>{nameError}</Text>
          )}
          <TouchableOpacity
            style={[styles.saveButton, { backgroundColor: colors.primary }]}
            onPress={saveProfileName}
            disabled={savingName}
          >
            {savingName ? (
              <ActivityIndicator color="white" />
            ) : (
              <Text style={styles.saveButtonText}>Save Name</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>Subscription</Text>
        <TouchableOpacity
          style={[styles.card, styles.actionCard, { backgroundColor: colors.card }]}
          onPress={() => onUpgrade?.()}
        >
          <Text style={styles.actionIcon}>⭐</Text>
          <Text style={[styles.actionText, { color: colors.text }]}>Upgrade Plan</Text>
          <Text style={[styles.actionSubtext, { color: colors.textSecondary }]}>View plans and manage subscription</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>Appearance</Text>
        
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Theme</Text>
          <Text style={[styles.cardDescription, { color: colors.textSecondary }]}>
            Choose your color scheme
          </Text>
          
          {themeOptions.map((theme) => (
            <TouchableOpacity
              key={theme.name}
              style={[
                styles.themeOption,
                currentTheme === theme.name && { 
                  backgroundColor: colors.primaryLight + '20',
                  borderColor: colors.primary,
                  borderWidth: 2,
                },
              ]}
              onPress={() => onChangeTheme(theme.name)}
            >
              <View style={styles.themeInfo}>
                <Text style={[styles.themeName, { color: colors.text }]}>
                  {theme.label}
                </Text>
                <Text style={[styles.themeDesc, { color: colors.textSecondary }]}>
                  {theme.description}
                </Text>
              </View>
              {currentTheme === theme.name && (
                <Text style={[styles.checkmark, { color: colors.primary }]}>✓</Text>
              )}
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>Privacy & Tracking</Text>
        
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <View style={styles.toggleRow}>
            <View style={styles.toggleInfo}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Wellness Tracking
              </Text>
              <Text style={[styles.cardDescription, { color: colors.textSecondary }]}>
                Monitor movement, charging, and screen activity to detect unusual patterns.
              </Text>
            </View>
            <Switch
              value={trackingStatus.motion &&
                     trackingStatus.battery && trackingStatus.screenTime}
              onValueChange={toggleAllTracking}
              trackColor={{ false: colors.textSecondary, true: colors.primary }}
              thumbColor="white"
            />
          </View>
          
          <View style={[styles.infoBox, { backgroundColor: colors.primaryLight + '20', borderRadius: 8, padding: 12, marginTop: 12 }]}>
            <Text style={[styles.infoText, { color: colors.textSecondary, fontSize: 12 }]}>
              🔋 Battery optimized • 📊 Data encrypted • 🔒 You control what's shared
            </Text>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: colors.card, marginTop: 12 }]}>
          <Text style={[styles.cardTitle, { color: colors.text, marginBottom: 8 }]}>
            Tracker Status
          </Text>
          
          <View style={styles.statusRow}>
            <Text style={[styles.statusText, { color: trackingStatus.motion ? colors.success : colors.textSecondary }]}>
              {trackingStatus.motion ? '✓' : '○'} Motion
            </Text>
            <Text style={[styles.statusText, { color: trackingStatus.battery ? colors.success : colors.textSecondary }]}>
              {trackingStatus.battery ? '✓' : '○'} Charging
            </Text>
            <Text style={[styles.statusText, { color: trackingStatus.screenTime ? colors.success : colors.textSecondary }]}>
              {trackingStatus.screenTime ? '✓' : '○'} Screen
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>Account</Text>
        
        <TouchableOpacity
          style={[styles.card, styles.actionCard, { backgroundColor: colors.card }]}
          onPress={() => {
            Alert.alert(
              'Delete Account',
              'This action cannot be undone. All your data will be permanently deleted:\n\n• Personal information\n• Activity history\n• Medications\n• Doctor visits\n• Wellness scores\n• Family connections\n\nAre you sure you want to permanently delete your account?',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete Account',
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      const result = await deleteAccount();

                      if (result.success) {
                        Alert.alert(
                          'Account Deleted',
                          'Your account and all data have been permanently deleted.',
                          [
                            {
                              text: 'OK',
                              onPress: () => {
                                AsyncStorage.clear();
                                onLogout();
                              }
                            }
                          ]
                        );
                      } else {
                        Alert.alert('Error', result.error || 'Failed to delete account');
                      }
                    } catch (error: any) {
                      Alert.alert('Error', 'Network error. Please try again.');
                    }
                  }
                }
              ]
            );
          }}
        >
          <Text style={styles.actionIcon}>🗑️</Text>
          <Text style={[styles.actionText, { color: colors.error }]}>Delete Account</Text>
          <Text style={[styles.actionSubtext, { color: colors.textSecondary }]}>
            Permanently delete all data (GDPR/CCPA)
          </Text>
        </TouchableOpacity>
        
        <TouchableOpacity
          style={[styles.card, styles.actionCard, { backgroundColor: colors.card }]}
          onPress={() => {
            const email = 'support@keystonedigitalcorp.com';
            const subject = 'HomeBeacon Support Request';
            const body = 'Please describe your issue:';
            Linking.openURL(`mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`);
          }}
        >
          <Text style={styles.actionIcon}>📧</Text>
          <Text style={[styles.actionText, { color: colors.text }]}>Contact Support</Text>
          <Text style={[styles.actionSubtext, { color: colors.textSecondary }]}>support@keystonedigitalcorp.com</Text>
        </TouchableOpacity>
        
        <TouchableOpacity
          style={[styles.card, styles.logoutCard, { backgroundColor: colors.card }]}
          onPress={onLogout}
        >
          <Text style={[styles.logoutText, { color: colors.error }]}>Log Out</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>Reminders</Text>
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Notification Reminders</Text>
          <Text style={{ color: colors.textSecondary, marginTop: 4, fontSize: 14 }}>
            {reminderStatus === 'checking'
              ? 'Checking reminder permissions...'
              : reminderStatus === 'granted'
                ? 'Appointment and medication reminders are On.'
                : 'Reminder permission not granted. Enable notifications in system settings.'}
          </Text>
        </View>
      </View>

      <View style={styles.footer}>
        <Text style={[styles.version, { color: colors.textSecondary }]}>
          HomeBeacon v{appVersion}
        </Text>
        <Text style={[styles.copyright, { color: colors.textSecondary }]}>
          © 2026 HomeBeacon Team
        </Text>
      </View>
    </ScrollView>
  </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 20,
    paddingTop: 40,
  },
  backButton: {
    padding: 8,
    minWidth: 60,
  },
  backText: {
    color: 'white',
    fontSize: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: 'white',
  },
  section: {
    padding: 16,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 12,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  card: {
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  cardDescription: {
    fontSize: 14,
    marginBottom: 16,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    fontSize: 16,
    marginBottom: 8,
  },
  saveButton: {
    marginTop: 8,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  saveButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  errorText: {
    fontSize: 13,
    marginBottom: 8,
  },
  themeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 8,
    marginBottom: 8,
  },
  themeInfo: {
    flex: 1,
  },
  themeName: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 2,
  },
  themeDesc: {
    fontSize: 13,
  },
  checkmark: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  toggleInfo: {
    flex: 1,
    marginRight: 12,
  },
  infoBox: {
    marginTop: 12,
  },
  infoText: {
    fontSize: 12,
    lineHeight: 18,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  statusText: {
    fontSize: 13,
    fontWeight: '500',
  },
  actionCard: {
    alignItems: 'center',
    padding: 16,
  },
  actionIcon: {
    fontSize: 32,
    marginBottom: 8,
  },
  actionText: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  actionSubtext: {
    fontSize: 13,
    textAlign: 'center',
  },
  logoutCard: {
    alignItems: 'center',
    padding: 16,
  },
  logoutText: {
    fontSize: 18,
    fontWeight: '600',
  },
  footer: {
    padding: 32,
    alignItems: 'center',
  },
  version: {
    fontSize: 14,
    marginBottom: 4,
  },
  copyright: {
    fontSize: 12,
  },
});