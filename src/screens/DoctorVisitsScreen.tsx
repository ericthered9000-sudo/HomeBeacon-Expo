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
  Alert,
  BackHandler,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { ThemeColors } from '../config/theme';
import { API_URL } from '../config/api';
import { secureFetch, secureFetchJSON } from '../utils/auth';
import { logger } from '../utils/logger';
import { parseUsDate, parseUsTime, formatDateUs, formatTime12, maskUsDateInput, maskUsTimeInput, maskedTimeParts, hour12To24 } from '../utils/datetime';
import { syncAllReminders } from '../services/NotificationService';

const pad2 = (n: number) => (n < 10 ? `0${n}` : `${n}`);

interface Visit {
  id: string;
  user_id: string;
  doctor_name: string;
  specialty?: string;
  date_time: string;
  location?: string;
  notes?: string;
  reminder_days_before?: number;
  status: 'upcoming' | 'completed' | 'cancelled';
  created_at: string;
  updated_at: string;
}

interface DoctorVisitsScreenProps {
  colors: ThemeColors;
  onBack: () => void;
  userId: string;
  readOnly?: boolean;
}

export function DoctorVisitsScreen({
  colors,
  onBack,
  userId,
  readOnly = false,
}: DoctorVisitsScreenProps) {
  const [visits, setVisits] = useState<Visit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'upcoming' | 'past'>('upcoming');
  const [modalVisible, setModalVisible] = useState(false);
  const [editingVisit, setEditingVisit] = useState<Visit | null>(null);

  const [doctorName, setDoctorName] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [reminderDays, setReminderDays] = useState('1');
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);
  const [timeError, setTimeError] = useState<string | null>(null);
  // vc31: 12-hour meridian selection for the masked time input
  const [timePeriod, setTimePeriod] = useState<'AM' | 'PM'>('AM');

  useEffect(() => {
    if (userId) {
      fetchVisits(userId);
    } else {
      setVisits([]);
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    const backAction = () => {
      if (modalVisible) {
        setModalVisible(false);
        return true;
      }
      onBack();
      return true;
    };

    const backHandler = BackHandler.addEventListener('hardwareBackPress', backAction);

    return () => backHandler.remove();
  }, [onBack, modalVisible]);

  const fetchVisits = async (uid: string, isRefresh = false) => {
    try {
      if (!isRefresh) {
        setLoading(true);
      }
      setError(null);
      const res = await secureFetch(`${API_URL}/api/v1/visits/user/${uid}`, {
        credentials: 'include',
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setVisits(data);
        } else if (Array.isArray(data?.visits)) {
          setVisits(data.visits);
        } else {
          setVisits([]);
        }
      } else {
        logger.error('Failed to fetch visits', { status: res.status });
        setError('Failed to load appointments');
      }
    } catch (err: any) {
      logger.error('Visits fetch error', err);
      setError('Failed to load appointments');
    } finally {
      if (!isRefresh) {
        setLoading(false);
      }
    }
  };

  const onRefresh = async () => {
    if (!userId) {
      return;
    }
    setRefreshing(true);
    await fetchVisits(userId, true);
    setRefreshing(false);
  };

  const parseDateTime = () => {
    const isoDate = parseUsDate(date.trim());
    const isoTime = parseUsTime(time.trim());
    if (!isoDate) {
      throw new Error('Enter a valid date (M/D/YYYY)');
    }
    if (!isoTime) {
      throw new Error('Enter a valid time (H:MM AM/PM)');
    }
    return new Date(`${isoDate}T${isoTime}`).toISOString();
  };

  const openAdd = () => {
    setEditingVisit(null);
    setDoctorName('');
    setSpecialty('');
    setDate('');
    setTime('');
    setLocation('');
    setNotes('');
    setReminderDays('1');
    setTimePeriod('AM');
    setModalVisible(true);
  };

  const openEdit = (visit: Visit) => {
    setEditingVisit(visit);
    setDoctorName(visit.doctor_name || '');
    setSpecialty(visit.specialty || '');
    if (visit.date_time) {
      // vc31: prefill as masked digits + AM/PM period from the stored datetime
      const d = new Date(visit.date_time);
      if (!isNaN(d.getTime())) {
        setDate(maskUsDateInput(`${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`));
        const h24 = d.getHours();
        const hour12 = h24 % 12 || 12;
        setTime(maskUsTimeInput(`${pad2(hour12)}${pad2(d.getMinutes())}`));
        setTimePeriod(h24 >= 12 ? 'PM' : 'AM');
      } else {
        setDate(formatDateUs(visit.date_time));
        setTime(formatTime12(visit.date_time));
        setTimePeriod('AM');
      }
    } else {
      setDate('');
      setTime('');
      setTimePeriod('AM');
    }
    setLocation(visit.location || '');
    setNotes(visit.notes || '');
    setReminderDays(String(visit.reminder_days_before ?? 1));
    setModalVisible(true);
  };

  const handleSave = async () => {
    if (!userId) return;
    const name = doctorName.trim();
    if (!name) {
      Alert.alert('Error', 'Doctor name is required');
      return;
    }

    let dateTime: string;
    const isoDate = parseUsDate(date.trim());
    // vc31: time entry is digits-masked HH:MM + AM/PM toggle (12-hour)
    const timeParts = maskedTimeParts(time.trim());
    if (!isoDate) {
      setDateError('Enter a valid date like 11/16/2026 or 11/16/26.');
    }
    if (!timeParts) {
      setTimeError('Enter a valid time with digits, e.g. 645 for 06:45.');
    }
    if (!isoDate || !timeParts) {
      return;
    }
    const isoTime = hour12To24(timeParts.hour12, timeParts.minute, timePeriod);
    try {
      dateTime = new Date(`${isoDate}T${isoTime}`).toISOString();
    } catch (err: any) {
      Alert.alert('Error', 'Invalid date/time combination');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        userId,
        doctorName: name,
        specialty: specialty.trim() || undefined,
        dateTime,
        location: location.trim() || undefined,
        notes: notes.trim() || undefined,
        reminderDaysBefore: parseInt(reminderDays || '1', 10) || 1,
      };

      if (editingVisit) {
        // Send snake_case row fields for existing visits to be safe with server normalization
        const updatePayload = {
          userId,
          doctor_name: name,
          specialty: specialty.trim() || undefined,
          date_time: dateTime,
          location: location.trim() || undefined,
          notes: notes.trim() || undefined,
          reminder_days_before: parseInt(reminderDays || '1', 10) || 1,
        };
        const res = await secureFetchJSON(`${API_URL}/api/v1/visits/${editingVisit.id}`, {
          method: 'PUT',
          body: JSON.stringify(updatePayload),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Failed to update appointment');
        }
      } else {
        const res = await secureFetchJSON(`${API_URL}/api/v1/visits`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Failed to schedule appointment');
        }
      }

      await fetchVisits(userId);
      // vc29: re-sync device reminders after save (cancel + recreate)
      void syncAllReminders(userId).catch((e) =>
        logger.warn('Visit reminder sync failed', e),
      );
      setModalVisible(false);
      setEditingVisit(null);
    } catch (err: any) {
      logger.error('Failed to save visit', err);
      Alert.alert('Error', err.message || 'Failed to save appointment');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!userId) return;
    Alert.alert(
      'Delete Appointment',
      'Are you sure?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const res = await secureFetch(`${API_URL}/api/v1/visits/${id}`, {
                method: 'DELETE',
                credentials: 'include',
              });
              if (res.ok) {
                await fetchVisits(userId);
                // vc29: remove deleted visit's device reminder (full re-sync)
                void syncAllReminders(userId).catch((e) =>
                  logger.warn('Visit reminder sync failed', e),
                );
              } else {
                Alert.alert('Error', 'Failed to delete appointment');
              }
            } catch (err: any) {
              logger.error('Failed to delete visit', err);
              Alert.alert('Error', 'Failed to delete appointment');
            }
          },
        },
      ]
    );
  };

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const formatTime = (iso: string) => {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
  };

  const formatDateDisplay = (iso: string) => {
    const today = new Date();
    const appointmentDate = new Date(iso);
    // vc34 (tessa-022R minor a): floor, not ceil — an appointment later
    // this calendar day is 'Today', tomorrow is 'Tomorrow'/'In 1 day'.
    const diffDays = Math.floor((appointmentDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Tomorrow';
    if (diffDays > 0 && diffDays < 7) return `In ${diffDays} days`;
    return formatDate(iso);
  };

  const upcomingAppointments = visits.filter(a => a.status === 'upcoming');
  const pastAppointments = visits.filter(a => a.status === 'completed');
  const displayedAppointments = view === 'upcoming' ? upcomingAppointments : pastAppointments;

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { backgroundColor: colors.primary }]}>
          <TouchableOpacity onPress={onBack} style={styles.backButton} hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}>
            <Text style={styles.backText}>← Back</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>📅 Appointments</Text>
          <View style={styles.placeholder} />
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingText, { color: colors.text }]}>Loading appointments...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { backgroundColor: colors.primary }]}>
          <TouchableOpacity onPress={onBack} style={styles.backButton} hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}>
            <Text style={styles.backText}>← Back</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>📅 Appointments</Text>
          <View style={styles.placeholder} />
        </View>
        <View style={[styles.errorContainer, { backgroundColor: colors.card }]}>
          <Text style={[styles.errorTitle, { color: colors.text }]}>⚠️ {error}</Text>
          <TouchableOpacity
            style={[styles.retryButton, { backgroundColor: colors.primary }]}
            onPress={() => fetchVisits(userId)}
          >
            <Text style={styles.retryButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.primary }]}>
        <TouchableOpacity onPress={onBack} style={styles.backButton} hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>📅 Appointments</Text>
        <View style={styles.placeholder} />
      </View>

      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      >
        {upcomingAppointments.length > 0 && (
          <View style={[styles.summaryCard, { backgroundColor: colors.card }]}>
            <View style={styles.summaryIcon}>
              <Text style={styles.summaryEmoji}>🗓️</Text>
            </View>
            <View style={styles.summaryInfo}>
              <Text style={[styles.summaryTitle, { color: colors.text }]}>
                {upcomingAppointments.length} Upcoming Appointment{upcomingAppointments.length > 1 ? 's' : ''}
              </Text>
              <Text style={[styles.summarySubtitle, { color: colors.textSecondary }]}>
                Next: {formatDate(upcomingAppointments[0].date_time)} at {formatTime(upcomingAppointments[0].date_time)}
              </Text>
            </View>
          </View>
        )}

        <View style={[styles.toggleContainer, { backgroundColor: colors.card }]}>
          <TouchableOpacity
            style={[styles.toggleButton, view === 'upcoming' && { backgroundColor: colors.primary }]}
            onPress={() => setView('upcoming')}
          >
            <Text style={[styles.toggleText, view === 'upcoming' && styles.toggleTextActive]}>
              Upcoming ({upcomingAppointments.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.toggleButton, view === 'past' && { backgroundColor: colors.primary }]}
            onPress={() => setView('past')}
          >
            <Text style={[styles.toggleText, view === 'past' && styles.toggleTextActive]}>
              Past ({pastAppointments.length})
            </Text>
          </TouchableOpacity>
        </View>

        {displayedAppointments.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.card }]}>
            <Text style={styles.emptyIcon}>
              {view === 'upcoming' ? '📅' : '✅'}
            </Text>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {view === 'upcoming' ? 'No Upcoming Appointments' : 'No Past Appointments'}
            </Text>
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              {view === 'upcoming'
                ? 'Schedule your next doctor visit'
                : 'Your completed visits will appear here'}
            </Text>
          </View>
        ) : (
          displayedAppointments.map((appointment) => (
            <View
              key={appointment.id}
              style={[
                styles.appointmentCard,
                { backgroundColor: colors.card },
                appointment.status === 'completed' && { opacity: 0.8 }
              ]}
            >
              <View style={styles.appointmentHeader}>
                <View style={styles.doctorInfo}>
                  <Text style={[styles.doctorName, { color: colors.text }]}>
                    {appointment.doctor_name}
                  </Text>
                  {appointment.specialty && (
                    <Text style={[styles.specialty, { color: colors.textSecondary }]}>
                      {appointment.specialty}
                    </Text>
                  )}
                </View>
                <View style={[
                  styles.statusBadge,
                  appointment.status === 'upcoming'
                    ? { backgroundColor: colors.primaryLight + '40' }
                    : { backgroundColor: colors.success + '40' }
                ]}>
                  <Text style={[
                    styles.statusText,
                    appointment.status === 'upcoming'
                      ? { color: colors.primary }
                      : { color: colors.success }
                  ]}>
                    {appointment.status === 'upcoming' ? 'Upcoming' : 'Completed'}
                  </Text>
                </View>
              </View>

              <View style={styles.appointmentDetails}>
                <View style={styles.detailRow}>
                  <Text style={styles.detailIcon}>📆</Text>
                  <Text style={[styles.detailText, { color: colors.text }]}>
                    {formatDateDisplay(appointment.date_time)}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailIcon}>🕐</Text>
                  <Text style={[styles.detailText, { color: colors.text }]}>
                    {formatTime(appointment.date_time)}
                  </Text>
                </View>
                {appointment.location && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailIcon}>📍</Text>
                    <Text style={[styles.detailText, { color: colors.text }]}>
                      {appointment.location}
                    </Text>
                  </View>
                )}
                {appointment.notes && (
                  <View style={[styles.notesBox, { backgroundColor: colors.background }]}>
                    <Text style={[styles.notesLabel, { color: colors.textSecondary }]}>Notes:</Text>
                    <Text style={[styles.notesText, { color: colors.text }]}>
                      {appointment.notes}
                    </Text>
                  </View>
                )}
              </View>

              {appointment.status === 'upcoming' && !readOnly && (
                <View style={styles.actionButtons}>
                  <TouchableOpacity
                    style={[styles.actionButton, { backgroundColor: colors.border }]}
                    onPress={() => openEdit(appointment)}
                  >
                    <Text style={[styles.actionButtonText, { color: colors.text }]}>✏️ Edit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.actionButton, { backgroundColor: colors.error }]}
                    onPress={() => handleDelete(appointment.id)}
                  >
                    <Text style={styles.actionButtonText}>🗑️ Cancel</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ))
        )}

        {!readOnly && (
          <TouchableOpacity
            style={[styles.addButton, { backgroundColor: colors.primary }]}
            onPress={openAdd}
          >
            <Text style={styles.addButtonText}>+ Schedule Appointment</Text>
          </TouchableOpacity>
        )}

        {view === 'upcoming' && upcomingAppointments.length > 0 && (
          <View style={[styles.prepCard, { backgroundColor: colors.primaryLight + '20' }]}>
            <Text style={[styles.prepTitle, { color: colors.primary }]}>📋 Visit Preparation</Text>
            <View style={styles.checklist}>
              <Text style={[styles.checklistItem, { color: colors.text }]}>□ Bring insurance card</Text>
              <Text style={[styles.checklistItem, { color: colors.text }]}>□ Write down questions</Text>
              <Text style={[styles.checklistItem, { color: colors.text }]}>□ Bring medication list</Text>
              <Text style={[styles.checklistItem, { color: colors.text }]}>□ Wear comfortable clothes</Text>
            </View>
          </View>
        )}
      </ScrollView>

      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={[styles.modalContent, { backgroundColor: colors.card }]}
          >
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {editingVisit ? 'Edit Appointment' : 'Schedule Appointment'}
            </Text>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.modalScrollContent}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              <Text style={[styles.label, { color: colors.text }]}>Doctor Name *</Text>
              <TextInput
                style={[styles.input, { borderColor: colors.border, backgroundColor: colors.background, color: colors.text }]}
                value={doctorName}
                onChangeText={setDoctorName}
                placeholder="Dr. Smith"
                placeholderTextColor={colors.textSecondary}
                editable={!saving}
              />

              <Text style={[styles.label, { color: colors.text }]}>Specialty</Text>
              <TextInput
                style={[styles.input, { borderColor: colors.border, backgroundColor: colors.background, color: colors.text }]}
                value={specialty}
                onChangeText={setSpecialty}
                placeholder="Cardiology"
                placeholderTextColor={colors.textSecondary}
                editable={!saving}
              />

              <View style={styles.rowInputs}>
                <View style={styles.rowInput}>
                  <Text style={[styles.label, { color: colors.text }]}>Date (MM/DD/YYYY) *</Text>
                  <TextInput
                    style={[styles.input, { borderColor: dateError ? colors.error : colors.border, backgroundColor: colors.background, color: colors.text }]}
                    value={date}
                    onChangeText={(text) => {
                      // vc31: auto-format digits as MM/DD/YYYY while typing
                      setDate(maskUsDateInput(text));
                      if (dateError) setDateError(null);
                    }}
                    placeholder="11/29/2026"
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="number-pad"
                    maxLength={10}
                    editable={!saving}
                  />
                  {dateError ? (
                    <Text style={[styles.hintText, { color: colors.error }]}>{dateError}</Text>
                  ) : (
                    <Text style={[styles.hintText, { color: colors.textSecondary }]}>Digits auto-format: 11292026 → 11/29/2026</Text>
                  )}
                </View>
                <View style={styles.rowInput}>
                  <Text style={[styles.label, { color: colors.text }]}>Time (HH:MM) *</Text>
                  <TextInput
                    style={[styles.input, { borderColor: timeError ? colors.error : colors.border, backgroundColor: colors.background, color: colors.text }]}
                    value={time}
                    onChangeText={(text) => {
                      // vc31: digits only, auto-formats to HH:MM (645 → 06:45)
                      setTime(maskUsTimeInput(text));
                      if (timeError) setTimeError(null);
                    }}
                    placeholder="645"
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="number-pad"
                    maxLength={5}
                    editable={!saving}
                  />
                  {timeError ? (
                    <Text style={[styles.hintText, { color: colors.error }]}>{timeError}</Text>
                  ) : (
                    <Text style={[styles.hintText, { color: colors.textSecondary }]}>Digits, e.g. 645 → 06:45</Text>
                  )}
                  <View style={styles.ampmRow}>
                    {(['AM', 'PM'] as const).map((p) => (
                      <TouchableOpacity
                        key={p}
                        style={[
                          styles.ampmButton,
                          { borderColor: timePeriod === p ? colors.primary : colors.border },
                          timePeriod === p && { backgroundColor: colors.primary },
                        ]}
                        onPress={() => setTimePeriod(p)}
                        disabled={saving}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.ampmButtonText, { color: timePeriod === p ? 'white' : colors.text }]}>
                          {p}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              </View>

              <Text style={[styles.label, { color: colors.text }]}>Location</Text>
              <TextInput
                style={[styles.input, { borderColor: colors.border, backgroundColor: colors.background, color: colors.text }]}
                value={location}
                onChangeText={setLocation}
                placeholder="Clinic address"
                placeholderTextColor={colors.textSecondary}
                editable={!saving}
              />

              <Text style={[styles.label, { color: colors.text }]}>Notes</Text>
              <TextInput
                style={[styles.input, styles.textArea, { borderColor: colors.border, backgroundColor: colors.background, color: colors.text }]}
                value={notes}
                onChangeText={setNotes}
                placeholder="Bring medication list..."
                placeholderTextColor={colors.textSecondary}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
                editable={!saving}
              />

              <Text style={[styles.label, { color: colors.text }]}>Reminder Days Before</Text>
              <TextInput
                style={[styles.input, { borderColor: colors.border, backgroundColor: colors.background, color: colors.text }]}
                value={reminderDays}
                onChangeText={setReminderDays}
                placeholder="1"
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                editable={!saving}
              />
            </ScrollView>

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.border }]}
                onPress={() => setModalVisible(false)}
                disabled={saving}
              >
                <Text style={[styles.modalButtonText, { color: colors.text }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.primary }]}
                onPress={handleSave}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Text style={[styles.modalButtonText, { color: 'white' }]}>Save</Text>
                )}
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </SafeAreaView>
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
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: 'white',
  },
  placeholder: {
    minWidth: 60,
  },
  scrollView: {
    flex: 1,
    padding: 16,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
  },
  errorContainer: {
    margin: 16,
    padding: 20,
    borderRadius: 12,
    alignItems: 'center',
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 16,
  },
  retryButton: {
    paddingVertical: 10,
    paddingHorizontal: 24,
    borderRadius: 8,
  },
  retryButtonText: {
    color: 'white',
    fontWeight: '600',
    fontSize: 16,
  },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  summaryIcon: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#00677820',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  summaryEmoji: {
    fontSize: 24,
  },
  summaryInfo: {
    flex: 1,
  },
  summaryTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  summarySubtitle: {
    fontSize: 14,
  },
  toggleContainer: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  toggleButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  toggleText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748b',
  },
  toggleTextActive: {
    color: 'white',
  },
  emptyCard: {
    borderRadius: 16,
    padding: 40,
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
  },
  appointmentCard: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  appointmentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  doctorInfo: {
    flex: 1,
  },
  doctorName: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 2,
  },
  specialty: {
    fontSize: 14,
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  appointmentDetails: {
    marginBottom: 12,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  detailIcon: {
    fontSize: 16,
    marginRight: 10,
    width: 24,
  },
  detailText: {
    fontSize: 15,
    flex: 1,
  },
  notesBox: {
    borderRadius: 8,
    padding: 12,
    marginTop: 8,
  },
  notesLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
  },
  notesText: {
    fontSize: 14,
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  actionButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  actionButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
  },
  addButton: {
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 16,
  },
  addButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  prepCard: {
    borderRadius: 12,
    padding: 16,
    marginBottom: 24,
  },
  prepTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 12,
  },
  checklist: {
    gap: 8,
  },
  checklistItem: {
    fontSize: 14,
    lineHeight: 20,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    borderRadius: 16,
    padding: 24,
    width: '100%',
    maxWidth: 420,
    maxHeight: '90%',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 16,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 6,
    marginTop: 12,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    fontSize: 16,
  },
  hintText: {
    fontSize: 12,
    marginTop: 4,
  },
  modalScrollContent: {
    paddingBottom: 24,
  },
  textArea: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  rowInputs: {
    flexDirection: 'row',
    gap: 12,
  },
  rowInput: {
    flex: 1,
  },
  ampmRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  ampmButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  ampmButtonText: {
    fontSize: 15,
    fontWeight: '600',
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
  },
  modalButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  modalButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
});