import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  Modal,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { BottomNav } from '../components/BottomNav';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { OfflineBanner } from '../components/OfflineBanner';
import { SettingsScreen } from './SettingsScreen';
import { ThemeColors, ThemeName } from '../config/theme';
import { API_URL } from '../config/api';
import { logger } from '../utils/logger';
import { secureFetch, secureFetchJSON } from '../utils/auth';
import { DoctorVisitsScreen } from './DoctorVisitsScreen';
import { MedicationsScreen } from './MedicationsScreen';

interface FamilyConnection {
  id: string;
  senior_id: string;
  senior_name?: string;
  family_member_id: string;
  status: string;
  created_at?: string;
}

interface FamilyViewProps {
  user: any;
  wellnessScore?: number;
  activities?: any[];
  alerts?: string[];
  onLogout: () => void;
  onBack: () => void;
  onRequestCheckIn: (message: string) => void;
  onUpgrade?: () => void;
  /**
   * vc36 (tessa-vc35-qa-004 fix 1): called after a successful invite redeem
   * so App refetches the connected senior's wellness. Without it the
   * wellness score stays '-' until an app restart.
   */
  onSeniorConnected?: (seniorId: string) => void;
  /**
   * bob-hb-checkin-001: reports the switcher's current selection (id + name)
   * whenever it settles — initial auto-select and switcher taps — so App
   * fetches data for the selected senior and can name them in the
   * check-in-request confirmation.
   */
  onSelectedSeniorChange?: (seniorId: string | null, seniorName: string | null) => void;
  feedback?: { type: 'success' | 'error'; message: string } | null;
  colors: ThemeColors;
  currentTheme: ThemeName;
  onChangeTheme: (theme: ThemeName) => void;
}

interface Medication {
  id: string;
  name: string;
  dosage?: string;
  unit?: string;
  schedule: string;
  times: string[];
  instructions?: string;
  last_taken?: string;
}

export function FamilyView({
  user,
  wellnessScore,
  activities,
  alerts,
  onLogout,
  onBack,
  onRequestCheckIn,
  onUpgrade,
  onSeniorConnected,
  onSelectedSeniorChange,
  feedback,
  colors,
  currentTheme,
  onChangeTheme,
}: FamilyViewProps) {
  const [activeTab, setActiveTab] = useState<'wellness' | 'activity' | 'alerts' | 'settings' | 'appointments' | 'medications'>('wellness');
  const [showCheckInModal, setShowCheckInModal] = useState(false);
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [checkInMessage, setCheckInMessage] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [connectionLoading, setConnectionLoading] = useState(true);
  // Multi-home (bob-hb-multihome-001): connections holds every linked senior;
  // the selected one drives header, meds, appointments.
  const [connections, setConnections] = useState<FamilyConnection[]>([]);
  const [selectedSeniorId, setSelectedSeniorId] = useState<string | null>(null);
  const [seniorMeds, setSeniorMeds] = useState<Medication[]>([]);
  const [medsLoading, setMedsLoading] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const connection = connections.find((c) => c.senior_id === selectedSeniorId) ?? null;
  const seniorId = connection?.senior_id;
  const seniorName = connection?.senior_name || 'your senior';

  useEffect(() => {
    if (user?.id) {
      fetchConnection(user.id);
    } else {
      setConnectionLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (seniorId) {
      fetchSeniorMeds(seniorId);
    }
  }, [seniorId]);

  // bob-hb-checkin-001: report the switcher's settled selection (initial
  // auto-select and taps alike) upward to App. Deps deliberately exclude
  // onSelectedSeniorChange — callbacks get fresh identities every App render
  // and would loop this effect.
  useEffect(() => {
    onSelectedSeniorChange?.(selectedSeniorId, connection?.senior_name ?? null);
  }, [selectedSeniorId, connection?.senior_name]);

  const fetchConnection = async (userId: string): Promise<FamilyConnection | null> => {
    try {
      setConnectionLoading(true);
      setConnectionError(null);
      const res = await secureFetch(`${API_URL}/api/connections/family/${userId}`, {
        credentials: 'include',
      });

      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          // GAP4 mirror (bob-hb-multihome-001): newest-first client-side so the
          // multi-home switcher is deterministic before the backend deploys.
          const sorted = [...data].sort((a, b) =>
            (b.created_at ?? '').localeCompare(a.created_at ?? '')
          );
          setConnections(sorted);
          // Keep the current selection when it still exists (multi-home);
          // otherwise default to the first row — as single-connection today.
          setSelectedSeniorId((current) =>
            current && sorted.some((c) => c.senior_id === current)
              ? current
              : (sorted[0]?.senior_id ?? null)
          );
          return sorted[0] ?? null;
        }
        setConnections([]);
        setSelectedSeniorId(null);
      } else {
        setConnections([]);
        setSelectedSeniorId(null);
      }
    } catch (err: any) {
      logger.error('Failed to fetch family connection', err);
      setConnectionError('Could not check connection');
      setConnections([]);
      setSelectedSeniorId(null);
    } finally {
      setConnectionLoading(false);
    }
    return null;
  };

  const fetchSeniorMeds = async (sid: string) => {
    try {
      setMedsLoading(true);
      const res = await secureFetch(`${API_URL}/api/v1/medications/${sid}`, {
        credentials: 'include',
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setSeniorMeds(data);
        } else if (Array.isArray(data?.medications)) {
          setSeniorMeds(data.medications);
        } else {
          setSeniorMeds([]);
        }
      }
    } catch (err: any) {
      logger.error('Failed to fetch senior medications', err);
    } finally {
      setMedsLoading(false);
    }
  };

  const getScoreColor = (score?: number) => {
    if (!score) return colors.textSecondary;
    if (score >= 70) return colors.success;
    if (score >= 40) return colors.warning;
    return colors.error;
  };

  // Settings screen
  if (activeTab === 'settings') {
    return (
      <SettingsScreen
        currentTheme={currentTheme}
        onChangeTheme={(theme) => {
          onChangeTheme(theme);
          setActiveTab('wellness');
        }}
        onLogout={onLogout}
        onBack={() => setActiveTab('wellness')}
        colors={colors}
        user={user}
        onUpgrade={onUpgrade}
      />
    );
  }

  // Appointments full-screen (family can schedule for connected senior)
  if (activeTab === 'appointments' && seniorId) {
    return (
      <DoctorVisitsScreen
        colors={colors}
        onBack={() => setActiveTab('wellness')}
        userId={seniorId}
      />
    );
  }

  // Medications full-screen (read-only for family)
  if (activeTab === 'medications' && seniorId) {
    return (
      <MedicationsScreen
        colors={colors}
        onBack={() => setActiveTab('wellness')}
        user={{ id: seniorId, role: 'senior' }}
        readOnly
      />
    );
  }

  const handleRedeem = async () => {
    if (!inviteCode.trim() || !user?.id) return;

    setLoading(true);
    setConnectionError(null);
    try {
      // vc36 (tessa-vc35-qa-004 fix 2): the backend stores codes as
      // 'HB-XXXXXXXX' and redeems by exact match, so the hyphen-less form
      // ('HBMWLRJS3J') was rejected. Normalize input by stripping spaces
      // and hyphens, uppercasing, then re-inserting the canonical hyphen —
      // 'HBMWLRJS3J' now redeems exactly like 'HB-MWLRJS3J'.
      const normalized = inviteCode.replace(/[\s-]/g, '').toUpperCase();
      const code = /^HB[A-Z0-9]{8}$/.test(normalized)
        ? `HB-${normalized.slice(2)}`
        : normalized;

      const res = await secureFetchJSON(`${API_URL}/api/v1/invites/redeem`, {
        method: 'POST',
        body: JSON.stringify({
          code,
          familyMemberId: user.id,
        }),
      });

      if (res.ok) {
        setShowConnectModal(false);
        setInviteCode('');
        const conn = await fetchConnection(user.id);
        // vc36 (tessa-vc35-qa-004 fix 1): ask App to refetch the senior's
        // wellness so the score renders in this session, no restart needed.
        if (conn?.senior_id) {
          // GAP1/GAP2 (bob-hb-multihome-001): the redeemed code adds a new
          // (newest-first) connection — land the user on the newly added home
          // so the header matches the switcher.
          setSelectedSeniorId(conn.senior_id);
          onSeniorConnected?.(conn.senior_id);
        }
      } else {
        const data = await res.json().catch(() => ({}));
        setConnectionError(data.error || 'Invalid invite code');
      }
    } catch (err: any) {
      logger.error('Failed to redeem invite code', err);
      setConnectionError('Connection failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const renderNotConnected = () => (
    <View style={styles.connectPrompt}>
      <Text style={[styles.connectIcon, { color: colors.primary }]}>🔗</Text>
      <Text style={[styles.connectTitle, { color: colors.text }]}>Connect to {seniorName}</Text>
      <Text style={[styles.connectText, { color: colors.textSecondary }]}>
        Enter the invite code your senior shared with you to start monitoring their wellness.
      </Text>
      <TouchableOpacity
        style={[styles.connectButton, { backgroundColor: colors.primary }]}
        onPress={() => {
          setConnectionError(null);
          setShowConnectModal(true);
        }}
      >
        <Text style={styles.connectButtonText}>Connect to Senior</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <ErrorBoundary>
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        {/* Header */}
        <View style={[styles.header, { backgroundColor: colors.primary }]}>
          <View style={styles.headerLeft}>
            <Text style={styles.headerTitle}>{seniorId ? `${seniorName}'s Wellness` : 'Family View'}</Text>
            <Text style={styles.headerSubtitle}>Last updated: just now</Text>
          </View>
          <TouchableOpacity
            style={styles.settingsButton}
            onPress={() => setActiveTab('settings')}
          >
            <Text style={styles.settingsIcon}>⚙️</Text>
          </TouchableOpacity>
        </View>

        {feedback && (
          <View style={[styles.feedbackToast, feedback.type === 'success' ? { backgroundColor: colors.success } : { backgroundColor: colors.error }]}>
            <Text style={styles.feedbackText}>{feedback.message}</Text>
          </View>
        )}

        {loading && (
          <View style={styles.loadingOverlay}>
            <LoadingSpinner size="large" fullScreen />
          </View>
        )}

        {connectionLoading ? (
          <View style={styles.loadingOverlay}>
            <LoadingSpinner size="large" fullScreen />
          </View>
        ) : (
          <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            {!seniorId ? (
              renderNotConnected()
            ) : (
              <>
                {/* Multi-home (bob-hb-multihome-001): senior switcher for
                    accounts linked to more than one senior, plus the
                    always-reachable connect-another entry (GAP1). */}
                {connections.length > 1 && (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.homeSwitcher}
                    testID="home-switcher"
                  >
                    {connections.map((c) => (
                      <TouchableOpacity
                        key={c.senior_id}
                        style={[
                          styles.homeChip,
                          { backgroundColor: colors.card },
                          c.senior_id === selectedSeniorId && [
                            styles.homeChipActive,
                            { borderColor: colors.primary },
                          ],
                        ]}
                        onPress={() => {
                          if (c.senior_id !== selectedSeniorId) {
                            setSelectedSeniorId(c.senior_id);
                            onSeniorConnected?.(c.senior_id);
                          }
                        }}
                        testID={`home-chip-${c.senior_id}`}
                      >
                        <Text
                          style={[
                            styles.homeChipText,
                            { color: colors.text },
                            c.senior_id === selectedSeniorId && styles.homeChipActiveText,
                          ]}
                        >
                          {c.senior_name ?? 'Senior'}'s home
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}
                {connections.length > 0 && (
                  <TouchableOpacity
                    style={[styles.addHomeButton, { borderColor: colors.primary }]}
                    onPress={() => {
                      setConnectionError(null);
                      setShowConnectModal(true);
                    }}
                    testID="connect-another-home"
                  >
                    <Text style={[styles.addHomeButtonText, { color: colors.primary }]}>
                      + Connect Another Senior's Home
                    </Text>
                  </TouchableOpacity>
                )}
                {/* Connected Card */}
                <View style={[styles.card, { backgroundColor: colors.card }]}>
                  <Text style={[styles.cardTitle, { color: colors.text }]}>Connected to {seniorName}</Text>
                  <Text style={[styles.connectedText, { color: colors.textSecondary }]}>
                    You're receiving wellness updates. They choose what to share.
                  </Text>
                </View>

                {/* Wellness Score Card */}
                <View style={[styles.card, { backgroundColor: colors.card }]}>
                  <Text style={[styles.cardTitle, { color: colors.text }]}>Wellness Score</Text>
                  <View style={[styles.scoreDisplay, { borderColor: getScoreColor(wellnessScore) }]}>
                    <Text style={[styles.score, { color: getScoreColor(wellnessScore) }]}>
                      {wellnessScore ?? '-'}
                    </Text>
                  </View>
                  <Text style={[styles.scoreLabel, { color: colors.textSecondary }]}>out of 100</Text>
                </View>

                {/* Tabs */}
                <View style={[styles.tabsContainer, { backgroundColor: colors.card }]}>
                  <TouchableOpacity
                    style={[styles.tab, activeTab === 'wellness' && { backgroundColor: colors.primaryLight + '30' }]}
                    onPress={() => setActiveTab('wellness')}
                  >
                    <Text style={[styles.tabText, { color: activeTab === 'wellness' ? colors.primary : colors.textSecondary }]}>
                      Wellness
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.tab, activeTab === 'activity' && { backgroundColor: colors.primaryLight + '30' }]}
                    onPress={() => setActiveTab('activity')}
                  >
                    <Text style={[styles.tabText, { color: activeTab === 'activity' ? colors.primary : colors.textSecondary }]}>
                      Activity
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.tab, activeTab === 'alerts' && { backgroundColor: colors.primaryLight + '30' }]}
                    onPress={() => setActiveTab('alerts')}
                  >
                    <Text style={[styles.tabText, { color: activeTab === 'alerts' ? colors.primary : colors.textSecondary }]}>
                      Alerts
                    </Text>
                  </TouchableOpacity>
                </View>

                {activeTab === 'wellness' && (
                  <View style={[styles.card, { backgroundColor: colors.card }]}>
                    <Text style={[styles.cardTitle, { color: colors.text }]}>Wellness Overview</Text>
                    <Text style={[styles.wellnessText, { color: colors.textSecondary }]}>
                      Wellness score is calculated based on daily activity patterns, check-ins, and health metrics.
                    </Text>
                  </View>
                )}

                {activeTab === 'activity' && (
                  <>
                    <View style={[styles.card, { backgroundColor: colors.card }]}>
                      <Text style={[styles.cardTitle, { color: colors.text }]}>Wellness Trend</Text>
                      <Text style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 12 }}>
                        Your wellness score over the past 7 days
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 80, gap: 6, marginBottom: 16 }}>
                        {[78, 82, 75, 80, 85, 83, 87].map((score, i) => {
                          const height = (score / 100) * 70;
                          const color = score >= 70 ? colors.success : score >= 40 ? colors.warning : colors.error;
                          const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
                          return (
                            <View key={i} style={{ flex: 1, alignItems: 'center' }}>
                              <Text style={{ fontSize: 10, color: colors.textSecondary, marginBottom: 2 }}>{score}</Text>
                              <View style={{
                                width: '100%', height, backgroundColor: color, borderRadius: 4,
                                opacity: 0.8, minHeight: 4
                              }} />
                              <Text style={{ fontSize: 10, color: colors.textSecondary, marginTop: 2 }}>{days[i]}</Text>
                            </View>
                          );
                        })}
                      </View>
                    </View>

                    <View style={[styles.card, { backgroundColor: colors.card }]}>
                      <Text style={[styles.cardTitle, { color: colors.text }]}>Activity Timeline</Text>
                      {!activities || activities.length === 0 ? (
                        <Text style={[styles.empty, { color: colors.textSecondary }]}>No activity recorded yet</Text>
                      ) : (
                        activities.map((a, idx) => (
                          <View key={idx} style={[styles.activityItem, { borderBottomColor: colors.border }]}>
                            <Text style={[styles.activityType, { color: colors.text }]}>{a.type}</Text>
                            <Text style={[styles.activityTime, { color: colors.textSecondary }]}>{a.time}</Text>
                          </View>
                        ))
                      )}
                    </View>
                  </>
                )}

                {activeTab === 'alerts' && (
                  <View style={[styles.card, { backgroundColor: colors.card }]}>
                    <Text style={[styles.cardTitle, { color: colors.text }]}>Alerts</Text>
                    {!alerts || alerts.length === 0 ? (
                      <View style={styles.statusOk}>
                        <Text style={styles.statusIcon}>✅</Text>
                        <Text style={[styles.statusText, { color: colors.success }]}>No alerts</Text>
                      </View>
                    ) : (
                      alerts.map((alert, idx) => (
                        <View key={idx} style={[styles.alertItem, { borderBottomColor: colors.border }]}>
                          <Text style={styles.alertIcon}>⚠️</Text>
                          <Text style={[styles.alertText, { color: colors.text }]}>{alert}</Text>
                        </View>
                      ))
                    )}
                  </View>
                )}

                {/* Medications Card (read-only) */}
                <View style={[styles.card, { backgroundColor: colors.card }]}>
                  <View style={styles.cardHeaderRow}>
                    <Text style={[styles.cardTitle, { color: colors.text }]}>💊 Medications</Text>
                    <TouchableOpacity onPress={() => setActiveTab('medications')}>
                      <Text style={[styles.viewAll, { color: colors.primary }]}>View all →</Text>
                    </TouchableOpacity>
                  </View>
                  {medsLoading ? (
                    <LoadingSpinner size="small" />
                  ) : seniorMeds.length === 0 ? (
                    <Text style={[styles.empty, { color: colors.textSecondary }]}>No medications on file</Text>
                  ) : (
                    <>
                      <Text style={[styles.medsSummary, { color: colors.textSecondary }]}>
                        {seniorMeds.length} medication{seniorMeds.length > 1 ? 's' : ''} active
                      </Text>
                      {seniorMeds.slice(0, 3).map((med) => (
                        <View key={med.id} style={styles.medRow}>
                          <Text style={[styles.medName, { color: colors.text }]}>{med.name}</Text>
                          <Text style={[styles.medTime, { color: colors.textSecondary }]}>
                            {med.times[0]}
                          </Text>
                        </View>
                      ))}
                    </>
                  )}
                </View>

                {/* Quick Actions */}
                <View style={styles.quickActions}>
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>Quick Actions</Text>
                  <TouchableOpacity
                    style={[styles.actionButton, { backgroundColor: colors.background }]}
                    onPress={() => setActiveTab('appointments')}
                  >
                    <Text style={styles.actionIcon}>📅</Text>
                    <Text style={[styles.actionText, { color: colors.text }]}>Appointments</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.actionButton, { backgroundColor: colors.background }]}
                    onPress={() => setShowCheckInModal(true)}
                  >
                    <Text style={styles.actionIcon}>📩</Text>
                    <Text style={[styles.actionText, { color: colors.text }]}>Request Check-In</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </ScrollView>
        )}

        {/* Bottom Nav */}
        <BottomNav
          items={[
            { id: 'wellness', label: 'Wellness', icon: '❤️', onClick: () => setActiveTab('wellness') },
            { id: 'activity', label: 'Activity', icon: '📊', onClick: () => setActiveTab('activity') },
            { id: 'alerts', label: 'Alerts', icon: '🔔', onClick: () => setActiveTab('alerts') },
            { id: 'settings', label: 'Settings', icon: '⚙️', onClick: () => setActiveTab('settings') },
          ]}
          activeId={activeTab}
          colors={colors}
        />

        {/* Check-In Request Modal */}
        <Modal
          visible={showCheckInModal}
          transparent
          animationType="slide"
          onRequestClose={() => setShowCheckInModal(false)}
        >
          <KeyboardAvoidingView
            style={styles.modalOverlay}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 40 : 0}
          >
            <ScrollView
              contentContainerStyle={styles.modalScrollCenter}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              <View style={[styles.modalContent, { backgroundColor: colors.card }]}>
                <Text style={[styles.modalTitle, { color: colors.text }]}>Request Check-In</Text>
                <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>Ask how they're doing...</Text>
                <TextInput
                  style={[styles.modalInput, { borderColor: colors.border, backgroundColor: colors.background, color: colors.text }]}
                  placeholder="Type your message..."
                  placeholderTextColor={colors.textSecondary}
                  multiline
                  numberOfLines={4}
                  value={checkInMessage}
                  onChangeText={setCheckInMessage}
                  textAlignVertical="top"
                />
                <View style={styles.modalButtons}>
                  <TouchableOpacity
                    style={[styles.modalButton, { backgroundColor: colors.border }]}
                    onPress={() => setShowCheckInModal(false)}
                  >
                    <Text style={[styles.modalButtonText, { color: colors.text }]}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalButton, { backgroundColor: colors.primary }]}
                    onPress={() => {
                      if (checkInMessage.trim()) {
                        onRequestCheckIn(checkInMessage);
                        setShowCheckInModal(false);
                        setCheckInMessage('');
                      }
                    }}
                  >
                    <Text style={[styles.modalButtonText, { color: 'white' }]}>Send</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </Modal>

        {/* Connect to Senior Modal */}
        <Modal
          visible={showConnectModal}
          transparent
          animationType="slide"
          onRequestClose={() => setShowConnectModal(false)}
        >
          <KeyboardAvoidingView
            style={styles.modalOverlay}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 40 : 0}
          >
            <ScrollView
              contentContainerStyle={styles.modalScrollCenter}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              <View style={[styles.modalContent, { backgroundColor: colors.card }]}>
                <Text style={[styles.modalTitle, { color: colors.text }]}>Connect to Senior</Text>
                <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>Enter their invite code...</Text>
                {connectionError && (
                  <Text style={[styles.errorText, { color: colors.error }]}>{connectionError}</Text>
                )}
                <TextInput
                  style={[styles.modalInput, { borderColor: colors.border, backgroundColor: colors.background, color: colors.text }]}
                  placeholder="Invite code (e.g., HB-MWLRJS3J)"
                  placeholderTextColor={colors.textSecondary}
                  value={inviteCode}
                  onChangeText={(text) => {
                    setInviteCode(text);
                    if (connectionError) setConnectionError(null);
                  }}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  textAlignVertical="top"
                />
                <View style={styles.modalButtons}>
                  <TouchableOpacity
                    style={[styles.modalButton, { backgroundColor: colors.border }]}
                    onPress={() => setShowConnectModal(false)}
                  >
                    <Text style={[styles.modalButtonText, { color: colors.text }]}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalButton, { backgroundColor: colors.primary }]}
                    onPress={handleRedeem}
                    disabled={loading}
                  >
                    <Text style={[styles.modalButtonText, { color: 'white' }]}>{loading ? 'Connecting...' : 'Connect'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </Modal>

        <OfflineBanner />
      </SafeAreaView>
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
    padding: 16,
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
  settingsButton: {
    padding: 8,
  },
  settingsIcon: {
    fontSize: 24,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.9)',
    zIndex: 1000,
    justifyContent: 'center',
    alignItems: 'center',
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
    textAlign: 'center',
  },
  scrollView: {
    flex: 1,
  },
  card: {
    margin: 16,
    marginBottom: 16,
    padding: 20,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  viewAll: {
    fontSize: 14,
    fontWeight: '600',
  },
  connectedText: {
    fontSize: 14,
    lineHeight: 20,
  },
  scoreDisplay: {
    borderWidth: 4,
    borderRadius: 50,
    width: 120,
    height: 120,
    justifyContent: 'center',
    alignItems: 'center',
    marginHorizontal: 'auto',
  },
  score: {
    fontSize: 48,
    fontWeight: 'bold',
  },
  scoreLabel: {
    fontSize: 14,
    textAlign: 'center',
    marginTop: 8,
  },
  tabsContainer: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 12,
    padding: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  tab: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    borderRadius: 8,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
  },
  wellnessText: {
    fontSize: 14,
    lineHeight: 22,
    textAlign: 'center',
  },
  activityItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  activityType: {
    fontSize: 14,
    fontWeight: '500',
  },
  activityTime: {
    fontSize: 14,
  },
  empty: {
    fontSize: 14,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: 12,
  },
  statusOk: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  statusIcon: {
    fontSize: 20,
    marginRight: 8,
  },
  statusText: {
    fontSize: 16,
    fontWeight: '600',
  },
  alertItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  alertIcon: {
    fontSize: 18,
    marginRight: 12,
  },
  alertText: {
    fontSize: 14,
    flex: 1,
  },
  quickActions: {
    marginHorizontal: 16,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 12,
  },
  actionButton: {
    paddingVertical: 14,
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
  medsSummary: {
    fontSize: 14,
    marginBottom: 12,
  },
  medRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  medName: {
    fontSize: 15,
    fontWeight: '500',
  },
  medTime: {
    fontSize: 13,
  },
  connectPrompt: {
    margin: 16,
    padding: 24,
    alignItems: 'center',
  },
  connectIcon: {
    fontSize: 48,
    marginBottom: 16,
  },
  connectTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 8,
    textAlign: 'center',
  },
  connectText: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  connectButton: {
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderRadius: 12,
  },
  connectButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  errorText: {
    fontSize: 14,
    marginBottom: 12,
    textAlign: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalScrollCenter: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
  },
  modalContent: {
    borderRadius: 16,
    padding: 24,
    width: '100%',
    maxWidth: 400,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  modalSubtitle: {
    fontSize: 14,
    marginBottom: 16,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 16,
    minHeight: 100,
    marginBottom: 16,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  modalButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  modalButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  homeSwitcher: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 8,
    gap: 8,
  },
  homeChipText: {
    fontSize: 13,
    fontWeight: '500',
  },
  homeChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
  },
  homeChipActive: {
    borderWidth: 2,
  },
  homeChipActiveText: {
    fontWeight: '700',
  },
  addHomeButton: {
    marginHorizontal: 16,
    marginBottom: 12,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
  },
  addHomeButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
});