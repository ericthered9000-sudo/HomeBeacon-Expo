import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  SafeAreaView,
  StatusBar,
  ActivityIndicator,
  Alert,
  Modal,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
  TouchableOpacity,
  AppState as RNAppState,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { LoadingScreen } from './src/components/LoadingScreen';
import { OfflineBanner } from './src/components/OfflineBanner';
import { OfflineIndicator } from './src/components/OfflineIndicator';
import { AuthScreen } from './src/screens/AuthScreen';
import { PricingScreen } from './src/screens/PricingScreen';
import { SeniorView } from './src/screens/SeniorView';
import { FamilyView } from './src/screens/FamilyView';
import { ThemeProvider, useThemeColors } from './src/hooks/useThemeColors';
import { ThemeName } from './src/config/theme';
import { API_URL } from './src/config/api';
import { logger } from './src/utils/logger';
import { fetchWithRetry, safeJsonParse } from './src/utils/api';
import { secureFetch, checkSession, logout as authLogout } from './src/utils/auth';
import { loadDisplayName, saveDisplayName, clearDisplayNameKeys } from './src/utils/displayName';
import { unifiedTracking } from './src/services/UnifiedTrackingService';
import { syncAllReminders, cancelAllScheduledReminders } from './src/services/NotificationService';
import { registerPushForUser, unregisterPush } from './src/services/PushService';
import { initBilling, checkEntitlement, type Tier } from './src/lib/subscriptions';

type AppState = 'loading' | 'auth' | 'pricing' | 'senior' | 'family';

interface User {
  id: string;
  email: string;
  role: 'senior' | 'family';
  displayName?: string;
}

// Persisted flag: pricing screen shown on first launch only.
const PRICING_SEEN_KEY = 'hb_pricing_seen_v1';

function AppContent() {
  const { colors, currentTheme, setTheme } = useThemeColors();
  const [user, setUser] = useState<User | null>(null);
  const [appState, setAppState] = useState<AppState>('loading');
  const [subscriptionTier, setSubscriptionTier] = useState<Tier>('free');
  const [wellnessScore, setWellnessScore] = useState<number | undefined>(undefined);
  const [activities, setActivities] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<string[]>([]);
  const [isOffline, setIsOffline] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [displayName, setDisplayName] = useState<string | undefined>(undefined);
  // bob-hb-checkin-001: senior currently selected in FamilyView's switcher;
  // drives senior data fetches and lets the request confirmation name them.
  const [selectedSenior, setSelectedSenior] = useState<{ id: string | null; name: string | null }>({
    id: null,
    name: null,
  });

  // Load saved theme on mount
  useEffect(() => {
    loadSavedTheme();
  }, []);

  const loadSavedTheme = async () => {
    try {
      const savedTheme = await AsyncStorage.getItem('theme');
      if (savedTheme && ['serene', 'ocean', 'sunset', 'forest'].includes(savedTheme)) {
        setTheme(savedTheme as ThemeName);
      }
    } catch (err) {
      logger.error('Failed to load theme:', err);
    }
  };

  // Check network connectivity
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state: any) => {
      setIsOffline(state.isConnected === false);
    });
    return () => unsubscribe();
  }, []);

  // bob-hb-pushfix-01 fix 3: dashboards go stale while backgrounded. Refetch
  // the signed-in role's data on every app resume (debounced to one refresh
  // per 15s) so re-opening the app shows fresh check-ins/alerts without a
  // cold restart.
  const lastAppStateRefreshRef = useRef(0);
  useEffect(() => {
    if (!user) return;
    const subscription = RNAppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const now = Date.now();
      if (now - lastAppStateRefreshRef.current < 15000) return;
      lastAppStateRefreshRef.current = now;
      logger.info('App resumed — refreshing dashboard data');
      if (user.role === 'senior') {
        void fetchSeniorData(user.id).catch((e) =>
          logger.warn('Resume refresh (senior) failed', e),
        );
      } else {
        void fetchFamilyData(user.id).catch((e) =>
          logger.warn('Resume refresh (family) failed', e),
        );
      }
    });
    return () => subscription.remove();
  }, [user]);

  // Check for existing session on mount
  useEffect(() => {
    checkExistingSession();
  }, []);

  const checkExistingSession = async () => {
    try {
      // Try to validate session via httpOnly cookie first
      const sessionResult = await checkSession();

      if (sessionResult.success && sessionResult.user) {
        const normalizedUser: User = {
          id: sessionResult.user.id,
          email: sessionResult.user.email,
          role: sessionResult.user.role,
          displayName: sessionResult.user.displayName,
        };
        setUser(normalizedUser);

        // Load persisted name if backend didn't return one
        if (!normalizedUser.displayName) {
          const cachedName = await loadDisplayName(normalizedUser.id);
          if (cachedName) {
            normalizedUser.displayName = cachedName;
            setDisplayName(cachedName);
          }
        } else {
          await saveDisplayName(normalizedUser.id, normalizedUser.displayName);
          setDisplayName(normalizedUser.displayName);
        }

        // Check subscription status with Google Play Billing
        await initBilling(normalizedUser.id);
        const { tier } = await checkEntitlement();
        setSubscriptionTier(tier);

        const pricingSeen = await AsyncStorage.getItem(PRICING_SEEN_KEY);
        if (tier === 'free' && pricingSeen !== 'true') {
          setAppState('pricing');
        } else {
          setAppState(normalizedUser.role === 'senior' ? 'senior' : 'family');
          await fetchUserData(normalizedUser);
        }

        await AsyncStorage.setItem('user', JSON.stringify(normalizedUser));
      } else {
        setAppState('auth');
      }
    } catch (err) {
      logger.error('Session check error:', err);
      setAppState('auth');
    }
  };

  const fetchUserData = async (userData: User) => {
    try {
      setFetchError(null);

      if (userData.role === 'senior') {
        await fetchSeniorData(userData.id);
        // vc29: app-start reminder re-sync — cancels + recreates all scheduled
        // local notifications (self-heals reboots, DST shifts, timezone changes).
        void syncAllReminders(userData.id).catch((e) =>
          logger.warn('App-start reminder sync failed', e),
        );
        // bob-hb-pushfix-01 fix 2: seniors register their FCM token too, so
        // family check-in-request pushes reach this device (previously only
        // the family branch registered — 0 senior device tokens in prod).
        void registerPushForUser(userData);
      } else {
        await fetchFamilyData(userData.id);
        // bob-hb-fcm-001: family device signs up for SOS/pattern-alert pushes.
        void registerPushForUser(userData);
      }
    } catch (err) {
      logger.error('Fetch error:', err);
      setFetchError('Failed to load data. Check connection.');
    }
  };

  // vc34 (tessa-022R minor b): backend returns naive UTC timestamps
  // ('2026-11-25 03:35:34', no timezone marker). new Date() parses those as
  // LOCAL time, so check-ins rendered in UTC. Normalize to ISO-8601 with a
  // 'Z' so they render in the device's local timezone.
  const parseBackendTimestamp = (raw: any): Date => {
    if (typeof raw !== 'string') return new Date();
    const hasTz = /Z$/i.test(raw) || /[+-]\d{2}:?\d{2}$/.test(raw);
    const normalized = hasTz ? raw.replace(' ', 'T') : raw.replace(' ', 'T') + 'Z';
    const d = new Date(normalized);
    return isNaN(d.getTime()) ? new Date(raw) : d;
  };

  // bob-vc38: family-readable alert stream. The alerts table is auth-scoped
  // (family-unreadable), while /api/v1/alerts/fall also mirrors its write into
  // activity_events (type 'fall') and manual SOS emits type 'sos_alert' - so the
  // family Alerts tab is derived from the same senior-keyed activity GET the
  // Activity tab already reads.
  const ALERT_EVENT_TYPES = ['sos_alert', 'fall', 'no_movement', 'emergency'];
  const alertLabel = (event: any): string => {
    if (event.value?.source === 'sos_button' || event.type === 'sos_alert') return 'Emergency SOS';
    if (event.type === 'no_movement') return 'No-movement alert';
    return 'Fall detected';
  };

  const fetchSeniorData = async (userId: string) => {
    try {
      const wellnessRes = await fetchWithRetry(`${API_URL}/api/v1/wellness/${userId}`, {
        credentials: 'include',
      });
      if (wellnessRes.ok) {
        const wellnessData = await safeJsonParse(wellnessRes);
        const wellnessScoreValue = wellnessData?.data?.score ?? wellnessData?.score;
        if (wellnessScoreValue !== undefined) {
          setWellnessScore(wellnessScoreValue);
        }
      }

      const activityRes = await fetchWithRetry(`${API_URL}/api/v1/activity/${userId}?limit=100`, {
        credentials: 'include',
      });
      if (activityRes.ok) {
        const activityData = await safeJsonParse(activityRes);
        if (activityData && Array.isArray(activityData)) {
          // bob-hb-checkin-001 CF1: render the newest 100 rows. At ~1 event
          // per second a 10-row head flooded within seconds and hid real
          // check-ins behind passive-tracking noise; 100 rows keeps a full
          // day of check-ins visible (backend caps at 100 per request).
          setActivities(activityData.slice(0, 100).map((a: any) => ({
            type: ALERT_EVENT_TYPES.includes(a.type) ? alertLabel(a) : a.type,
            time: parseBackendTimestamp(a.timestamp).toLocaleTimeString('en-US', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: true,
            }),
          })));
          setAlerts(activityData
            .filter((e: any) => ALERT_EVENT_TYPES.includes(e.type))
            .map((e: any) => (
              `${alertLabel(e)} — ${parseBackendTimestamp(e.timestamp).toLocaleString('en-US', {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                hour12: true,
              })}`
            )));
        }
      }
    } catch (err) {
      logger.error('Failed to fetch senior data:', err);
    }
  };

  const fetchFamilyData = async (userId: string) => {
    try {
      const connectionsRes = await fetchWithRetry(`${API_URL}/api/connections/family/${userId}`, {
        credentials: 'include',
      });

      if (connectionsRes.ok) {
        const connections = await safeJsonParse(connectionsRes);
        if (connections && Array.isArray(connections) && connections.length > 0) {
          // bob-hb-checkin-001 RC3: honor the senior selected in FamilyView's
          // switcher (both Mom and Dad reachable); fall back to the first
          // connection on initial login before any switcher selection lands.
          const seniorId = selectedSenior.id ?? connections[0]?.senior_id;
          if (seniorId) {
            await fetchSeniorData(seniorId);
          }
        }
      }
    } catch (err) {
      logger.error('Failed to fetch family data:', err);
    }
  };

  const handleAuth = async (userData: User) => {
    setUser(userData);

    if (userData.displayName) {
      await saveDisplayName(userData.id, userData.displayName);
      setDisplayName(userData.displayName);
    }

    await initBilling(userData.id);
    const { tier } = await checkEntitlement();
    setSubscriptionTier(tier);

    const pricingSeen = await AsyncStorage.getItem(PRICING_SEEN_KEY);
    if (tier === 'free' && pricingSeen !== 'true') {
      setAppState('pricing');
      return;
    }

    setAppState(userData.role === 'senior' ? 'senior' : 'family');
    await fetchUserData(userData);

    if (userData.role === 'senior') {
      try {
        const trackingEnabled = await AsyncStorage.getItem('passive-tracking-enabled');
        if (trackingEnabled !== 'false') {
          const result = await unifiedTracking.startAll();
          if (!result.success) {
            logger.error('Some tracking services failed to start:', result.errors);
          } else {
            logger.info('All tracking services started successfully');
          }
        }
      } catch (error) {
        logger.error('Failed to start tracking services:', error);
      }
    }
  };

  const handlePricingComplete = async () => {
    try {
      await AsyncStorage.setItem(PRICING_SEEN_KEY, 'true');
    } catch (err) {
      logger.error('Failed to persist pricing seen flag:', err);
    }

    if (user) {
      const { tier } = await checkEntitlement();
      setSubscriptionTier(tier);
      setAppState(user.role === 'senior' ? 'senior' : 'family');
      await fetchUserData(user);
    }
  };

  const handleOpenUpgrade = () => {
    setAppState('pricing');
  };

  const handleLogout = async () => {
    await authLogout();
    await AsyncStorage.removeItem('user');
    await clearDisplayNameKeys();
    // bob-hb-fcm-001: drop push token-listener + dedupe state on logout.
    void unregisterPush();
    setUser(null);
    // vc29: hygiene — drop previous user's reminders on logout
    void cancelAllScheduledReminders().catch((e) =>
      logger.warn('Cancel reminders on logout failed', e),
    );
    setAppState('auth');
    setWellnessScore(undefined);
    setActivities([]);
    setAlerts([]);
    setDisplayName(undefined);
  };

  const handleBack = () => {
    handleLogout();
  };

  const handleRecordActivity = async (type: string) => {
    if (!user || isOffline) return;

    try {
      await fetchWithRetry(`${API_URL}/api/v1/activity`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          userId: user.id,
          type,
          value: { source: 'manual' },
        }),
      });

      if (user.role === 'senior') {
        await fetchSeniorData(user.id);
      }
    } catch (err: any) {
      logger.error('Failed to record activity:', err);
    }
  };

  // bob-vc38: senior SOS emission on confirmed EMERGENCY activation. Primary
  // surface is the alerts POST (/api/v1/alerts/fall); its activity_events mirror
  // is what the family Alerts tab reads, so rejection falls back to the direct
  // activity POST Quick Check-In already uses (prod /alerts/fall currently 500s
  // ALERT_ERROR - separate backend lane). Never throws into the UI.
  const handleEmergencyAlert = async () => {
    if (!user || isOffline) {
      logger.error('SOS alert not emitted:', user ? 'offline' : 'not signed in');
      return;
    }
    const emit = async (url: string, body: object) => {
      const response = await fetchWithRetry(url, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return { ok: response.ok, status: response.status };
    };

    try {
      const alertsRes = await emit(`${API_URL}/api/v1/alerts/fall`, {
        type: 'emergency_sos',
        timestamp: new Date().toISOString(),
        data: { source: 'sos_button', note: 'Manual SOS from EMERGENCY button', confidence: 1 },
      });
      if (alertsRes.ok) return;
      logger.error(`SOS alert rejected by /api/v1/alerts/fall (${alertsRes.status})`);
    } catch (err) {
      logger.error('SOS alert request to /api/v1/alerts/fall failed:', err);
    }

    try {
      const activityRes = await emit(`${API_URL}/api/v1/activity`, {
        userId: user.id,
        type: 'sos_alert',
        timestamp: new Date().toISOString(),
        value: { source: 'sos_button', note: 'Manual SOS from EMERGENCY button', confidence: 1 },
      });
      if (!activityRes.ok) {
        logger.error(`SOS alert rejected by /api/v1/activity (${activityRes.status})`);
      }
    } catch (err) {
      logger.error('SOS alert request to /api/v1/activity failed:', err);
    }
  };

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    setTimeout(() => setFeedback(null), 4000);
  };

  const handleCheckIn = async () => {
    if (!user || isOffline) return;

    try {
      const response = await fetchWithRetry(`${API_URL}/api/v1/checkin`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          userId: user.id,
          status: 'okay',
          message: 'I am doing great!',
        }),
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Check-in failed');
        showFeedback('error', errorText || 'Could not complete your check-in. Please try again.');
        Alert.alert('Check-in failed', 'Could not complete your check-in. Please try again.');
        return;
      }

      showFeedback('success', 'Check-in recorded successfully!');
      if (user.role === 'senior') {
        await fetchSeniorData(user.id);
      }
    } catch (err: any) {
      logger.error('Failed to send check-in:', err);
      showFeedback('error', 'Could not complete your check-in. Please try again.');
      Alert.alert('Check-in failed', 'Could not complete your check-in. Please try again.');
    }
  };

  const handleRequestCheckIn = async (message: string) => {
    if (!user || isOffline) return;

    try {
      const response = await fetchWithRetry(`${API_URL}/api/v1/checkin`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          userId: user.id,
          status: 'pending',
          message,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Request failed');
        showFeedback('error', errorText || 'Could not send check-in request.');
        return;
      }

      // bob-hb-checkin-001: the backend now pushes this request to the
      // senior's registered devices, so the confirmation names the senior.
      showFeedback(
        'success',
        selectedSenior.name
          ? `Request sent! ${selectedSenior.name} will be notified.`
          : 'Request sent! Your family member will be notified.'
      );
    } catch (err: any) {
      logger.error('Failed to send request:', err);
      showFeedback('error', 'Could not send check-in request. Please try again.');
    }
  };

  const handleRetry = async () => {
    if (user) {
      setAppState('loading');
      await fetchUserData(user);
      setAppState(user.role === 'senior' ? 'senior' : 'family');
    }
  };

  const handleChangeTheme = async (newTheme: ThemeName) => {
    setTheme(newTheme);
    await AsyncStorage.setItem('theme', newTheme);
  };

  const handleUpdateDisplayName = (name: string) => {
    if (user) {
      const updated = { ...user, displayName: name };
      setUser(updated);
    }
    setDisplayName(name);
  };

  if (appState === 'loading') {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.surface }]}>
        <StatusBar barStyle={currentTheme === 'serene' ? 'light-content' : 'dark-content'} backgroundColor={colors.surface} />
        <LoadingScreen message="Loading HomeBeacon..." colors={colors} />
        <OfflineBanner />
        <OfflineIndicator isOffline={isOffline} onRetry={handleRetry} />
      </SafeAreaView>
    );
  }

  if (appState === 'auth') {
    return (
      <ErrorBoundary>
        <SafeAreaView style={[styles.container, { backgroundColor: colors.surface }]}>
          <StatusBar barStyle="dark-content" backgroundColor={colors.surface} />
          <AuthScreen onAuth={handleAuth} colors={colors} />
          <OfflineBanner />
          <OfflineIndicator isOffline={isOffline} onRetry={handleRetry} />
        </SafeAreaView>
      </ErrorBoundary>
    );
  }

  if (appState === 'pricing' && user) {
    return (
      <ErrorBoundary>
        <SafeAreaView style={[styles.container, { backgroundColor: colors.surface }]}>
          <StatusBar barStyle="dark-content" backgroundColor={colors.surface} />
          <PricingScreen
            user={user}
            onSubscriptionComplete={handlePricingComplete}
            onSkip={handlePricingComplete}
            onClose={() => setAppState(user.role === 'senior' ? 'senior' : 'family')}
            colors={colors}
          />
          <OfflineBanner />
          <OfflineIndicator isOffline={isOffline} onRetry={handleRetry} />
        </SafeAreaView>
      </ErrorBoundary>
    );
  }

  if (appState === 'senior' && user) {
    return (
      <ErrorBoundary>
        <SeniorView
          user={user}
          wellnessScore={wellnessScore}
          activities={activities}
          onLogout={handleLogout}
          onBack={handleBack}
          onRecordActivity={handleRecordActivity}
          onCheckIn={handleCheckIn}
          onEmergencyAlert={handleEmergencyAlert}
          onUpgrade={handleOpenUpgrade}
          onUpdateDisplayName={handleUpdateDisplayName}
          feedback={feedback}
          colors={colors}
          currentTheme={currentTheme}
          onChangeTheme={handleChangeTheme}
        />
      </ErrorBoundary>
    );
  }

  if (appState === 'family' && user) {
    return (
      <ErrorBoundary>
        <FamilyView
          user={user}
          wellnessScore={wellnessScore}
          activities={activities}
          alerts={alerts}
          onLogout={handleLogout}
          onBack={handleBack}
          onRequestCheckIn={handleRequestCheckIn}
          onUpgrade={handleOpenUpgrade}
          onSeniorConnected={(sid: string) => { void fetchSeniorData(sid); }}
          onSelectedSeniorChange={(id: string | null, name: string | null) =>
            setSelectedSenior({ id, name })
          }
          feedback={feedback}
          colors={colors}
          currentTheme={currentTheme}
          onChangeTheme={handleChangeTheme}
        />
      </ErrorBoundary>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.surface }]}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.surface} />
      <View style={styles.errorContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.errorText, { color: colors.textSecondary }]}>Loading...</Text>
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider defaultTheme="serene">
        <AppContent />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    marginTop: 12,
    fontSize: 16,
  },
});