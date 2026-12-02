import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  PixelRatio,
  AppState,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { API_URL } from '../config/api';
import { EmergencyButton } from '../components/EmergencyButton';
import { BottomNav } from '../components/BottomNav';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { OfflineBanner } from '../components/OfflineBanner';
import { SettingsScreen } from './SettingsScreen';
import { MedicationsScreen } from './MedicationsScreen';
import { DoctorVisitsScreen } from './DoctorVisitsScreen';
import { ThemeColors, ThemeName } from '../config/theme';
import { WeeklyReportScreen } from './WeeklyReportScreen';
import { secureFetch, secureFetchJSON } from '../utils/auth';

// S25-FE (bob-hb-s25fe-002, vc39) senior-home font-scale fix. The senior home
// is a fixed, non-scrollable column; every static Text grows with the system
// font scale, so enlarged One UI fonts squeeze the ScrollView to a sliver and
// clip the footer/nav (bob-hb-s25fe-001 diagnosis).
// Option A: cap font growth on the static-stack Texts (STATIC_FONT_CAP).
// Option B: at larger scales switch the WHOLE home into a single scroll
// container (LARGE_FONT_MODE_THRESHOLD; owner-approved exception to the
// static-panel rule — the normal regime keeps the as-shipped static layout).
const STATIC_FONT_CAP = 1.15;
const LARGE_FONT_MODE_THRESHOLD = 1.15;

interface SeniorViewProps {
  user: any;
  wellnessScore?: number;
  activities?: any[];
  onLogout: () => void;
  onBack: () => void;
  onRecordActivity: (type: string) => void;
  onCheckIn: () => void;
  onEmergencyAlert?: () => void;
  onUpgrade?: () => void;
  onUpdateDisplayName?: (name: string) => void;
  feedback?: { type: 'success' | 'error'; message: string } | null;
  colors: ThemeColors;
  currentTheme: ThemeName;
  onChangeTheme: (theme: ThemeName) => void;
}

export function SeniorView({
  user,
  wellnessScore,
  activities,
  onLogout,
  onBack,
  onRecordActivity,
  onCheckIn,
  onEmergencyAlert,
  onUpgrade,
  onUpdateDisplayName,
  feedback,
  colors,
  currentTheme,
  onChangeTheme,
}: SeniorViewProps) {
  const insets = useSafeAreaInsets();
  const [navSection, setNavSection] = useState<'home' | 'meds' | 'appts' | 'settings' | 'reports'>('home');
  const [loading, setLoading] = useState(false);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [loadingCode, setLoadingCode] = useState(false);
  const [displayName, setDisplayName] = useState(user?.displayName || '');

  // bob-hb-pushfix-01 fix 4: pending family check-in REQUESTS (count > 0
  // shows the banner). The backend auto-resolves a request when this senior
  // self check-ins, so the count clears on the next resume/poll.
  const [pendingCheckins, setPendingCheckins] = useState(0);
  const lastResumeFetchRef = useRef(0);

  // Fetch invite code and profile name on mount
  useEffect(() => {
    if (user?.id) {
      fetchInviteCode();
      fetchProfile();
    }
  }, [user?.id]);

  // bob-hb-pushfix-01 fix 4: poll GET /api/v1/checkin/requests/:seniorId on
  // mount and on every app resume (no socket client in this build). Resume
  // polls are debounced to one per 15s; a failed poll just keeps the stale
  // count (read-only GET, never blocks the UI).
  const fetchPendingCheckins = async (seniorId: string) => {
    try {
      const response = await secureFetch(
        `${API_URL}/api/v1/checkin/requests/${seniorId}`,
        { credentials: 'include' },
      );
      if (response.ok) {
        const data = await response.json();
        const requests = data?.requests;
        setPendingCheckins(Array.isArray(requests) ? requests.length : 0);
      }
    } catch (err) {
      console.log('Pending check-in request poll skipped:', err);
    }
  };

  useEffect(() => {
    if (!user?.id) return;
    fetchPendingCheckins(user.id);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const now = Date.now();
      if (now - lastResumeFetchRef.current < 15000) return;
      lastResumeFetchRef.current = now;
      fetchPendingCheckins(user.id);
    });
    return () => subscription.remove();
  }, [user?.id]);

  const fetchProfile = async () => {
    try {
      const response = await secureFetch(`${API_URL}/api/v1/account`, {
        credentials: 'include',
      });
      if (response.ok) {
        const data = await response.json();
        const name = data?.user?.displayName || data?.display_name || '';
        if (name) {
          setDisplayName(name);
          onUpdateDisplayName?.(name);
        }
      }
    } catch (error) {
      console.error('Failed to fetch profile:', error);
    }
  };

  const fetchInviteCode = async () => {
    if (!user?.id) return;

    setLoadingCode(true);
    try {
      const response = await secureFetch(`${API_URL}/api/v1/invites/${user.id}`, {
        credentials: 'include',
      });

      if (response.ok) {
        const data = await response.json();
        setInviteCode(data.code);
      } else {
        const createResponse = await secureFetchJSON(`${API_URL}/api/v1/invites`, {
          method: 'POST',
          body: JSON.stringify({ seniorId: user.id }),
        });

        if (createResponse.ok) {
          const newData = await createResponse.json();
          setInviteCode(newData.code);
        }
      }
    } catch (error) {
      console.error('Failed to fetch invite code:', error);
    } finally {
      setLoadingCode(false);
    }
  };

  const getScoreColor = (score?: number) => {
    if (!score) return colors.textSecondary;
    if (score >= 70) return colors.success;
    if (score >= 40) return colors.warning;
    return colors.error;
  };

  // Medications screen
  if (navSection === 'meds') {
    return (
      <MedicationsScreen
        colors={colors}
        onBack={() => setNavSection('home')}
        user={user}
      />
    );
  }

  // Doctor visits screen
  if (navSection === 'appts') {
    return (
      <DoctorVisitsScreen
        colors={colors}
        onBack={() => setNavSection('home')}
        userId={user?.id || ''}
      />
    );
  }

  // Weekly Reports screen
  if (navSection === 'reports') {
    return (
      <WeeklyReportScreen
        colors={colors}
        onBack={() => setNavSection('home')}
        userId={user?.id || ''}
      />
    );
  }

  // Settings screen
  if (navSection === 'settings') {
    return (
      <SettingsScreen
        currentTheme={currentTheme}
        onChangeTheme={(theme) => {
          onChangeTheme(theme);
          setNavSection('home');
        }}
        onLogout={onLogout}
        onBack={() => setNavSection('home')}
        colors={colors}
        user={user}
        onUpgrade={onUpgrade}
      />
    );
  }

  const handleShowInviteCode = () => {
    const code = inviteCode || user?.inviteCode || 'Loading...';
    Alert.alert(
      'Your Invite Code',
      `${code}\n\nShare this code with family members so they can connect and monitor your wellness.`,
      [
        { text: 'Got it', style: 'cancel' }
      ]
    );
  };

  const greeting = displayName ? `Hi, ${displayName}!` : 'Welcome back!';

  const navSectionIsHome = navSection === 'home';

  // S25-FE (bob-hb-s25fe-002): shared home blocks. The normal regime keeps the
  // vc33/vc31 static layout (header, SOS, wellness, action footer, BottomNav all
  // FIXED; only the supplementary cards scroll); the enlarged-font regime below
  // reuses the very same blocks inside one scroll container.
  const feedbackToastBlock = feedback ? (
    <View style={[styles.feedbackToast, feedback.type === 'success' ? { backgroundColor: colors.success } : { backgroundColor: colors.error }]}>
      <Text maxFontSizeMultiplier={STATIC_FONT_CAP} style={styles.feedbackText}>{feedback.message}</Text>
    </View>
  ) : null;

  const loadingBlock = loading ? (
    <View style={styles.loadingOverlay}>
      <LoadingSpinner size="large" fullScreen />
    </View>
  ) : null;

  // bob-hb-pushfix-01 fix 4: pending request banner. Tapping it opens the
  // check-in sheet (same onCheckIn handler as the Quick Check-In footer
  // button); server resolves the request when the senior self check-ins.
  const checkinBannerBlock = navSectionIsHome ? (
    pendingCheckins > 0 ? (
      <TouchableOpacity
        style={[styles.checkinBanner, { backgroundColor: colors.warning }]}
        onPress={onCheckIn}
        activeOpacity={0.8}
      >
        <Text maxFontSizeMultiplier={STATIC_FONT_CAP} style={styles.checkinBannerText}>
          Family requested a check-in
        </Text>
      </TouchableOpacity>
    ) : null
  ) : null;

  const headerBlock = (
    <View style={[styles.header, { backgroundColor: colors.primary }]}>
      <View style={styles.headerLeft}>
        <Text maxFontSizeMultiplier={STATIC_FONT_CAP} style={styles.headerTitle}>HomeBeacon</Text>
        <Text maxFontSizeMultiplier={STATIC_FONT_CAP} style={styles.headerSubtitle}>{greeting}</Text>
      </View>
    </View>
  );

  // vc31 (issue 2): emergency button + wellness score are STATIC main home
  // content — fixed above the scroll area, not inside any scroll container.
  // Only the supplementary cards below scroll. (S25-FE Option B moves these
  // into the single scroll container ONLY in the enlarged-font regime.)
  const emergencyBlock = navSectionIsHome ? (
    <View style={styles.emergencyContainer}>
      <EmergencyButton colors={colors} onEmergencyAlert={onEmergencyAlert} />
    </View>
  ) : null;

  const wellnessBlock = navSectionIsHome ? (
    <View style={[styles.card, { backgroundColor: colors.card }]}>
      <Text maxFontSizeMultiplier={STATIC_FONT_CAP} style={[styles.cardTitle, { color: colors.text }]}>Your Wellness Score</Text>
      <View style={[styles.scoreDisplay, { borderColor: getScoreColor(wellnessScore) }]}>
        <Text maxFontSizeMultiplier={STATIC_FONT_CAP} style={[styles.score, { color: getScoreColor(wellnessScore) }]}>
          {wellnessScore ?? '-'}
        </Text>
      </View>
      <Text maxFontSizeMultiplier={STATIC_FONT_CAP} style={[styles.scoreLabel, { color: colors.textSecondary }]}>out of 100</Text>
    </View>
  ) : null;

  // ScrollView content keeps FULL accessibility font scaling (no cap here):
  // Recent Activity, the vc37 coming-soon teaser, and the privacy note.
  const scrollContentBlock = (
    <>
      {navSectionIsHome && (
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Recent Activity</Text>
          {!activities || activities.length === 0 ? (
            <Text style={[styles.empty, { color: colors.textSecondary }]}>No activity recorded yet</Text>
          ) : (
            activities.slice(0, 5).map((a, idx) => (
              <View key={idx} style={[styles.activityItem, { borderBottomColor: colors.border }]}>
                <Text style={[styles.activityType, { color: colors.text }]}>{a.type}</Text>
                <Text style={[styles.activityTime, { color: colors.textSecondary }]}>{a.time}</Text>
              </View>
            ))
          )}
        </View>
      )}

      {/* vc37 (bob-vc37-comingsoon-001): non-interactive teaser for the
          planned smartwatch & fitness integration. Static card: no onPress,
          no placeholder counters, no fake data (docs/RELEASE_PRICING_PLAN_2026-03-19.md).
          Lives INSIDE the ScrollView, so the fixed SOS + wellness stack and
          the action footer keep their vc33/vc35 layout gates. */}
      {navSectionIsHome && (
        <View style={[styles.card, styles.teaserCard, { backgroundColor: colors.card }]}>
          <View style={styles.teaserRow}>
            <Text style={[styles.cardTitle, { color: colors.text, marginBottom: 0, textAlign: 'left', flex: 1 }]}>
              Smartwatch & fitness tracking
            </Text>
            <View style={[styles.teaserPill, { backgroundColor: colors.primaryLight + '20' }]}>
              <Text style={[styles.teaserPillText, { color: colors.primary }]}>Coming soon</Text>
            </View>
          </View>
          <Text style={[styles.teaserSubtext, { color: colors.textSecondary }]}>
            Steps, sleep &amp; more — right from Dad&apos;s watch
          </Text>
        </View>
      )}

      <View style={[styles.privacySection, { backgroundColor: colors.primaryLight + '20' }]}>
        <Text style={[styles.privacyText, { color: colors.primary }]}>🔒 You control what's shared. Family can see your wellness score and check-ins.</Text>
      </View>
    </>
  );

  const actionFooterBlock = navSectionIsHome ? (
    <View style={[styles.actionFooter, { backgroundColor: colors.card, borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, 12) }]}>
      <Text maxFontSizeMultiplier={STATIC_FONT_CAP} style={[styles.sectionTitle, { color: colors.text }]}>Quick Check-In</Text>
      <TouchableOpacity
        style={[styles.checkinButton, { backgroundColor: colors.primary }]}
        onPress={onCheckIn}
        activeOpacity={0.7}
      >
        <Text maxFontSizeMultiplier={STATIC_FONT_CAP} style={styles.checkinIcon}>✅</Text>
        <Text maxFontSizeMultiplier={STATIC_FONT_CAP} style={styles.checkinText}>I'm Okay!</Text>
      </TouchableOpacity>

      <Text maxFontSizeMultiplier={STATIC_FONT_CAP} style={[styles.sectionTitle, { color: colors.text, marginTop: 10 }]}>Family Connections</Text>
      {/* vc31 (issue 3): Account Settings row removed; Invitation kept */}
      <TouchableOpacity
        style={[styles.actionButton, { backgroundColor: colors.background }]}
        onPress={handleShowInviteCode}
      >
        <Text maxFontSizeMultiplier={STATIC_FONT_CAP} style={styles.actionIcon}>👨‍👩‍👧</Text>
        <Text maxFontSizeMultiplier={STATIC_FONT_CAP} style={[styles.actionText, { color: colors.text }]}>Invite Family Members</Text>
      </TouchableOpacity>
      <Text maxFontSizeMultiplier={STATIC_FONT_CAP} style={[styles.hint, { color: colors.textSecondary }]}>
        {loadingCode ? 'Loading code...' : `Your code: ${inviteCode || 'Not available'}`}
      </Text>
    </View>
  ) : null;

  const navBlock = (
    <BottomNav
      items={[
        { id: 'home', label: 'Home', icon: '🏠', onClick: () => setNavSection('home') },
        { id: 'meds', label: 'Meds', icon: '💊', onClick: () => setNavSection('meds') },
        { id: 'appts', label: 'Appts', icon: '📅', onClick: () => setNavSection('appts') },
        { id: 'settings', label: 'Settings', icon: '⚙️', onClick: () => setNavSection('settings') },
      ]}
      activeId={navSection}
      colors={colors}
    />
  );

  // Option B trigger (S25-FE): when fontScale exceeds LARGE_FONT_MODE_THRESHOLD
  // the fixed column leaves the ScrollView a sliver and clips the footer/nav.
  // In that regime render the WHOLE senior home as one scroll container so
  // nothing can clip (header + emergency + wellness + supplements + action
  // footer + BottomNav all scroll; toast/overlay stay pinned).
  const fontScale = PixelRatio.getFontScale();
  const largeFontMode = fontScale > LARGE_FONT_MODE_THRESHOLD;

  if (largeFontMode) {
    return (
      <ErrorBoundary>
        {/* S25-FE Option B: single scroll container — nothing fixed, nothing clips. */}
        <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top }]}>
          {feedbackToastBlock}
          {checkinBannerBlock}
          {loadingBlock}
          <ScrollView
            style={styles.scrollView}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollViewContentLarge}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            {headerBlock}
            {emergencyBlock}
            {wellnessBlock}
            {scrollContentBlock}
            {actionFooterBlock}
            {navBlock}
          </ScrollView>
          <OfflineBanner />
        </View>
      </ErrorBoundary>
    );
  }

  // Normal regime (fontScale <= LARGE_FONT_MODE_THRESHOLD): as-shipped layout.
  return (
    <ErrorBoundary>
      {/* vc33 (tessa-021 QA): plain View + insets.top so the header greeting clears the status-bar clock. */}
      <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top }]}>
        {headerBlock}
        {feedbackToastBlock}
        {checkinBannerBlock}
        {loadingBlock}
        {emergencyBlock}
        {wellnessBlock}
        <ScrollView
          style={styles.scrollView}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollViewContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {scrollContentBlock}
        </ScrollView>
        {actionFooterBlock}
        {navBlock}
        <OfflineBanner />
      </View>
    </ErrorBoundary>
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
    // vc33 (tessa-021): vertical padding tightened so the static top stack
    // leaves real height for the ScrollView below.
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  headerLeft: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: 'white',
  },
  headerSubtitle: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 2,
  },
  // vc31: settingsButton / settingsIcon styles removed with the header gear (issue 4)
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.9)',
    zIndex: 1000,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollView: {
    flex: 1,
  },
  scrollViewContent: {
    paddingBottom: 12,
  },
  // S25-FE Option B: large-font regime — the whole home scrolls in ONE
  // container, so give the container enough bottom padding that the nav block
  // never sits flush against the viewport edge.
  scrollViewContentLarge: {
    paddingBottom: 24,
  },
  feedbackToast: {
    marginHorizontal: 16,
    marginTop: 8,
    padding: 12,
    borderRadius: 8,
  },
  feedbackText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  emergencyContainer: {
    marginTop: 4,
    marginBottom: 8,
  },
  card: {
    margin: 12,
    marginBottom: 12,
    padding: 14,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 8,
    textAlign: 'center',
  },
  // vc37: coming-soon teaser — compact one-row card so the scroll area stays
  // tall; pill uses the same primaryLight tint recipe as the privacy section.
  teaserCard: {
    marginTop: 2,
    marginBottom: 2,
  },
  teaserRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  teaserPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginLeft: 8,
  },
  teaserPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  teaserSubtext: {
    fontSize: 13,
    marginTop: 8,
  },
  // vc33 (tessa-021): slimmed wellness score block — on the 1440x3120 QA
  // device the static stack (header + SOS + score card + action footer + nav)
  // exceeded the viewport, so the Recent Activity ScrollView received zero
  // height and home could not scroll. Static blocks stay FIXED (per spec);
  // they are only compacted.
  scoreDisplay: {
    borderWidth: 3,
    borderRadius: 50,
    width: 88,
    height: 88,
    justifyContent: 'center',
    alignItems: 'center',
    marginHorizontal: 'auto',
  },
  score: {
    fontSize: 36,
    fontWeight: 'bold',
  },
  scoreLabel: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
  },
  checkinSection: {
    marginHorizontal: 16,
    marginBottom: 16,
  },
  actionFooter: {
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
  },
  checkinButton: {
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  checkinIcon: {
    fontSize: 24,
    marginRight: 12,
  },
  checkinText: {
    color: 'white',
    fontSize: 18,
    fontWeight: '600',
  },
  empty: {
    fontSize: 14,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: 12,
  },
  activityItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  activityType: {
    fontSize: 14,
    fontWeight: '500',
  },
  activityTime: {
    fontSize: 14,
  },
  actionButton: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  actionIcon: {
    fontSize: 20,
    marginRight: 12,
  },
  actionText: {
    fontSize: 15,
    fontWeight: '500',
  },
  hint: {
    fontSize: 13,
    marginBottom: 8,
  },
  privacySection: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 12,
    borderRadius: 12,
  },
  privacyText: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
  },
  // bob-hb-pushfix-01 fix 4: pending check-in request banner (background
  // color inline via colors.warning, matching the feedbackToast idiom).
  checkinBanner: {
    marginHorizontal: 16,
    marginTop: 8,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkinBannerText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
});