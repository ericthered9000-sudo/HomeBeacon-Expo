import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  ActivityIndicator,
  Modal,
  TextInput,
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { ThemeColors } from '../config/theme';
import { API_URL } from '../config/api';
import { secureFetch, secureFetchJSON } from '../utils/auth';
import { logger } from '../utils/logger';
import { parseUsTime, formatTime12, maskUsTimeInput, maskedTimeParts, hour12To24 } from '../utils/datetime';
import { syncAllReminders } from '../services/NotificationService';

const pad2 = (n: number) => (n < 10 ? `0${n}` : `${n}`);

interface Medication {
  id: string;
  user_id: string;
  name: string;
  dosage?: string;
  unit?: string;
  instructions?: string;
  schedule: string;
  times: string[];
  next_due?: string;
  last_taken?: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

interface MedicationsScreenProps {
  colors: ThemeColors;
  onBack: () => void;
  user?: { id: string; role: string } | null;
  readOnly?: boolean;
}

const SCHEDULE_OPTIONS = ['daily', 'weekly', 'as_needed', 'other'];

export function MedicationsScreen({
  colors,
  onBack,
  user,
  readOnly = false,
}: MedicationsScreenProps) {
  const [meds, setMeds] = useState<Medication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingMed, setEditingMed] = useState<Medication | null>(null);

  const [formName, setFormName] = useState('');
  const [formDosage, setFormDosage] = useState('');
  const [formUnit, setFormUnit] = useState('');
  const [formSchedule, setFormSchedule] = useState('daily');
  // vc31: medication times are digits-masked (HH:MM) + AM/PM toggle, mirroring
  // the appointment form. Committed times live in timesList (24h 'HH:MM');
  // formTime is the in-progress masked entry; formPeriod is its meridian.
  const [formTime, setFormTime] = useState('');
  const [formPeriod, setFormPeriod] = useState<'AM' | 'PM'>('AM');
  const [timesList, setTimesList] = useState<string[]>([]);
  const [formInstructions, setFormInstructions] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [timeError, setTimeError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.id) {
      fetchMedications(user.id);
    } else {
      setMeds([]);
      setLoading(false);
    }
  }, [user?.id]);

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

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 2000);
    return () => clearTimeout(timer);
  }, [feedback]);

  const fetchMedications = async (userId: string) => {
    try {
      setLoading(true);
      setError(null);

      const res = await secureFetch(`${API_URL}/api/v1/medications/${userId}`, {
        credentials: 'include',
      });

      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data)) {
          setMeds(data);
        } else if (data?.medications && Array.isArray(data.medications)) {
          setMeds(data.medications);
        } else {
          setMeds([]);
        }
      } else {
        logger.error('Failed to fetch medications', { status: res.status });
        setError('Failed to load medications');
      }
    } catch (err: any) {
      logger.error('Medications fetch error', err);
      setError('Failed to load medications');
    } finally {
      setLoading(false);
    }
  };

  // vc30 fix: dosage is stored as full text (e.g. "10 mg") and unit
  // separately; only append the unit when the dosage text doesn't already
  // end with it (previously rendered "10 mg mg").
  const formatDosage = (dosage?: string, unit?: string): string => {
    if (!dosage) return '';
    const d = dosage.trim();
    const u = unit?.trim();
    if (!u || d.toLowerCase().endsWith(u.toLowerCase())) return d;
    return `${d} ${u}`;
  };

  // vc31: commit a masked in-progress time into the times list.
  // Returns the resulting list (also used by handleSave for auto-commit).
  const commitFormTime = () => {
    const raw = formTime.trim();
    const parts = maskedTimeParts(raw);
    if (!parts) {
      setTimeError(
        raw
          ? 'Enter a valid time with digits, e.g. 645 for 06:45.'
          : 'Enter a time, e.g. 645 for 06:45.'
      );
      return timesList;
    }
    const iso = hour12To24(parts.hour12, parts.minute, formPeriod);
    if (timesList.includes(iso)) {
      setFormTime('');
      setTimeError(null);
      return timesList;
    }
    const next = [...timesList, iso].sort();
    setTimesList(next);
    setFormTime('');
    setTimeError(null);
    return next;
  };

  const removeFormTime = (iso: string) => {
    setTimesList(timesList.filter((t) => t !== iso));
  };

  const openAdd = () => {
    setEditingMed(null);
    setFormName('');
    setFormDosage('');
    setFormUnit('');
    setFormSchedule('daily');
    setFormTime('');
    setFormPeriod('AM');
    setTimesList([]);
    setFormInstructions('');
    setTimeError(null);
    setModalVisible(true);
  };

  const openEdit = (med: Medication) => {
    setEditingMed(med);
    setFormName(med.name);
    setFormDosage(med.dosage || '');
    setFormUnit(med.unit || '');
    setFormSchedule(med.schedule || 'daily');
    setFormTime('');
    setFormPeriod('AM');
    setTimesList(med.times ? [...med.times].sort() : []);
    setFormInstructions(med.instructions || '');
    setTimeError(null);
    setModalVisible(true);
  };

  const closeModal = () => {
    setModalVisible(false);
    setEditingMed(null);
  };

  const handleSave = async () => {
    if (!user?.id) return;
    const name = formName.trim();
    if (!name) {
      Alert.alert('Error', 'Medication name is required');
      return;
    }

    // vc31: gather times = committed chips + auto-commit of the in-progress
    // masked entry (mirrors the appointment form's validation flow).
    let times = timesList;
    const raw = formTime.trim();
    if (raw) {
      const parts = maskedTimeParts(raw);
      if (!parts) {
        setTimeError('Enter a valid time with digits, e.g. 645 for 06:45.');
        return;
      }
      const iso = hour12To24(parts.hour12, parts.minute, formPeriod);
      if (!times.includes(iso)) {
        times = [...times, iso].sort();
      }
    }
    if (times.length === 0) {
      setTimeError('Enter at least one time, e.g. 645 for 06:45, then tap Save.');
      return;
    }
    setTimeError(null);

    setSaving(true);
    try {
      const payload = {
        userId: user.id,
        name,
        dosage: formDosage.trim() || undefined,
        unit: formUnit.trim() || undefined,
        schedule: formSchedule,
        times,
        instructions: formInstructions.trim() || undefined,
      };

      if (editingMed) {
        const res = await secureFetchJSON(`${API_URL}/api/v1/medications/${editingMed.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Failed to update medication');
        }
      } else {
        const res = await secureFetchJSON(`${API_URL}/api/v1/medications`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Failed to add medication');
        }
      }

      await fetchMedications(user.id);
      // vc29: cancel + reschedule this med's reminders after save/edit
      if (user) {
        void syncAllReminders(user.id).catch((e) =>
          logger.warn('Medication reminder sync failed', e),
        );
      }
      closeModal();
    } catch (err: any) {
      logger.error('Failed to save medication', err);
      Alert.alert('Error', err.message || 'Failed to save medication');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!user?.id) return;
    Alert.alert(
      'Delete Medication',
      'Are you sure? This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const res = await secureFetch(`${API_URL}/api/v1/medications/${id}`, {
                method: 'DELETE',
                credentials: 'include',
              });
              if (res.ok) {
                await fetchMedications(user.id);
                // vc29: cancel cancelled med's reminders (full re-sync)
                if (user) {
                  void syncAllReminders(user.id).catch((e) =>
                    logger.warn('Medication reminder sync failed', e),
                  );
                }
              } else {
                Alert.alert('Error', 'Failed to delete medication');
              }
            } catch (err: any) {
              logger.error('Failed to delete medication', err);
              Alert.alert('Error', 'Failed to delete medication');
            }
          },
        },
      ]
    );
  };

  const handleMarkTaken = async (id: string) => {
    if (!user?.id) return;
    try {
      const res = await secureFetchJSON(`${API_URL}/api/v1/medications/${id}/taken`, {
        method: 'POST',
        body: JSON.stringify({ userId: user.id, notes: '' }),
      });
      if (res.ok) {
        await fetchMedications(user.id);
      }
    } catch (err: any) {
      logger.error('Failed to mark medication as taken', err);
    }
  };

  const handleMarkSkipped = async (id: string) => {
    if (!user?.id) return;
    try {
      const res = await secureFetchJSON(`${API_URL}/api/v1/medications/${id}/skipped`, {
        method: 'POST',
        body: JSON.stringify({ userId: user.id, notes: '' }),
      });
      if (res.ok) {
        await fetchMedications(user.id);
        setFeedback({ message: 'Medication skipped', type: 'success' });
      } else {
        setFeedback({ message: 'Failed to skip medication', type: 'error' });
      }
    } catch (err: any) {
      logger.error('Failed to mark medication as skipped', err);
      setFeedback({ message: 'Failed to skip medication', type: 'error' });
    }
  };

  const getTodayMeds = () => {
    const now = new Date();
    const currentTime = now.toTimeString().slice(0, 5);
    return meds.filter(med => med.times.some(time => time <= currentTime));
  };

  // vc34 (tessa-022R minor c): re-render every 30s so the Today's Medications
  // count self-corrects when a saved dose's time window arrives without any
  // other state change.
  const [, setNowTick] = useState(0);
  useEffect(() => {
    const iv = setInterval(() => setNowTick((t) => t + 1), 30000);
    return () => clearInterval(iv);
  }, []);

  const todayMeds = getTodayMeds();
  const now = new Date();
  const takenCount = todayMeds.filter(m => m.last_taken && new Date(m.last_taken).toDateString() === now.toDateString()).length;
  const totalCount = todayMeds.length;
  const adherencePercent = totalCount > 0 ? Math.round((takenCount / totalCount) * 100) : 0;

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingText, { color: colors.text }]}>Loading medications...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.errorContainer, { backgroundColor: colors.card }]}>
          <Text style={[styles.errorTitle, { color: colors.text }]}>⚠️ {error}</Text>
          <TouchableOpacity
            style={[styles.retryButton, { backgroundColor: colors.primary }]}
            onPress={() => user?.id && fetchMedications(user.id)}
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
        <Text style={styles.headerTitle}>💊 Medications</Text>
        <View style={styles.placeholder} />
      </View>

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {feedback && (
          <View
            style={[
              styles.feedbackToast,
              { backgroundColor: feedback.type === 'success' ? colors.success : colors.error },
            ]}
          >
            <Text style={styles.feedbackText}>{feedback.message}</Text>
          </View>
        )}

        {totalCount > 0 && (
          <View style={[styles.adherenceCard, { backgroundColor: colors.card }]}>
            <Text style={[styles.adherenceTitle, { color: colors.text }]}>Today's Progress</Text>
            <View style={styles.adherenceStats}>
              <View style={styles.adherenceCircle}>
                <Text style={[styles.adherencePercent, { color: colors.primary }]}>
                  {adherencePercent}%
                </Text>
              </View>
              <View style={styles.adherenceDetails}>
                <Text style={[styles.adherenceText, { color: colors.text }]}>
                  {takenCount} of {totalCount} medications taken
                </Text>
                <Text style={[styles.adherenceSubtext, { color: colors.textSecondary }]}>
                  {adherencePercent >= 80 ? 'Great job! 🎉' : adherencePercent >= 50 ? 'Keep going! 💪' : 'Don\'t forget your meds!'}
                </Text>
              </View>
            </View>
          </View>
        )}

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {totalCount > 0 ? `Today's Medications` : 'No medications scheduled'}
          </Text>

          {totalCount === 0 && (
            <View style={[styles.emptyState, { backgroundColor: colors.card }]}>
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                {meds.length > 0 ? 'No medications scheduled for today' : 'No medications added yet'}
              </Text>
            </View>
          )}

          {todayMeds.map((med) => {
            const isTaken = med.last_taken && new Date(med.last_taken).toDateString() === new Date().toDateString();
            const nextTime = med.times.find(t => t > new Date().toTimeString().slice(0, 5)) || med.times[0];

            return (
              <View key={med.id} style={[styles.medCard, { backgroundColor: colors.card }]}>
                <View style={styles.medHeader}>
                  <Text style={[styles.medName, { color: colors.text }]}>{med.name}</Text>
                  <Text style={[styles.medTime, { color: colors.textSecondary }]}>
                    Next: {nextTime}
                  </Text>
                </View>

                <View style={styles.medDetails}>
                  <Text style={[styles.medDetail, { color: colors.textSecondary }]}>
                    {formatDosage(med.dosage, med.unit)} • {med.schedule}
                  </Text>
                  {med.instructions && (
                    <Text style={[styles.medInstruction, { color: colors.textSecondary }]}>
                      {med.instructions}
                    </Text>
                  )}
                </View>

                {!readOnly && (
                  <View style={styles.medActions}>
                    {isTaken ? (
                      <TouchableOpacity
                        style={[styles.statusButton, styles.takenButton, { backgroundColor: colors.success }]}
                        disabled
                      >
                        <Text style={styles.statusButtonText}>✓ Taken</Text>
                      </TouchableOpacity>
                    ) : (
                      <>
                        <TouchableOpacity
                          style={[styles.statusButton, styles.takeButton, { backgroundColor: colors.primary }]}
                          onPress={() => handleMarkTaken(med.id)}
                        >
                          <Text style={styles.statusButtonText}>Mark Taken</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.statusButton, styles.skipButton, { backgroundColor: colors.error }]}
                          onPress={() => handleMarkSkipped(med.id)}
                        >
                          <Text style={styles.statusButtonText}>Skip</Text>
                        </TouchableOpacity>
                      </>
                    )}
                    <TouchableOpacity
                      style={[styles.statusButton, styles.editButton, { backgroundColor: colors.border }]}
                      onPress={() => openEdit(med)}
                    >
                      <Text style={[styles.statusButtonText, { color: colors.text }]}>Edit</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          })}
        </View>

        {meds.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>All Medications</Text>

            {meds.map((med) => (
              <View key={med.id} style={[styles.medCard, { backgroundColor: colors.card }]}>
                <View style={styles.medHeader}>
                  <Text style={[styles.medName, { color: colors.text }]}>{med.name}</Text>
                  <Text style={[styles.medStatus, { color: med.active ? colors.success : colors.error }]}>
                    {med.active ? 'Active' : 'Inactive'}
                  </Text>
                </View>

                <View style={styles.medDetails}>
                  <Text style={[styles.medDetail, { color: colors.textSecondary }]}>
                    {formatDosage(med.dosage, med.unit)} • {med.schedule}
                  </Text>
                  {med.instructions && (
                    <Text style={[styles.medInstruction, { color: colors.textSecondary }]}>
                      {med.instructions}
                    </Text>
                  )}
                </View>

                {!readOnly && (
                  <View style={styles.medActions}>
                    <TouchableOpacity
                      style={[styles.statusButton, styles.editButton, { backgroundColor: colors.border }]}
                      onPress={() => openEdit(med)}
                    >
                      <Text style={[styles.statusButtonText, { color: colors.text }]}>✏️ Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.statusButton, styles.skipButton, { backgroundColor: colors.error }]}
                      onPress={() => handleDelete(med.id)}
                    >
                      <Text style={styles.statusButtonText}>🗑️ Delete</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            ))}
          </View>
        )}

        {!readOnly && (
          <TouchableOpacity
            style={[styles.fab, { backgroundColor: colors.primary }]}
            onPress={openAdd}
          >
            <Text style={styles.fabText}>+ Add Medication</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={closeModal}
      >
        <View style={styles.modalOverlay}>
          {/* vc31: rebuilt to mirror the appointment form — a single
              KeyboardAvoidingView + flat ScrollView (the previous nested
              flex KeyboardAvoidingView collapsed/overflowed this modal on
              the Galaxy family device, pushing fields and Save off-screen). */}
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={[styles.modalContent, { backgroundColor: colors.card }]}
          >
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {editingMed ? 'Edit Medication' : 'Add Medication'}
            </Text>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.modalScrollContent}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              <Text style={[styles.label, { color: colors.text }]}>Name *</Text>
              <TextInput
                style={[styles.input, { borderColor: colors.border, backgroundColor: colors.background, color: colors.text }]}
                value={formName}
                onChangeText={setFormName}
                placeholder="e.g., Aspirin"
                placeholderTextColor={colors.textSecondary}
                editable={!saving}
              />

              <View style={styles.rowInputs}>
                <View style={styles.rowInput}>
                  <Text style={[styles.label, { color: colors.text }]}>Dosage</Text>
                  <TextInput
                    style={[styles.input, { borderColor: colors.border, backgroundColor: colors.background, color: colors.text }]}
                    value={formDosage}
                    onChangeText={setFormDosage}
                    placeholder="e.g., 81"
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="numeric"
                    editable={!saving}
                  />
                </View>
                <View style={styles.rowInput}>
                  <Text style={[styles.label, { color: colors.text }]}>Unit</Text>
                  <TextInput
                    style={[styles.input, { borderColor: colors.border, backgroundColor: colors.background, color: colors.text }]}
                    value={formUnit}
                    onChangeText={setFormUnit}
                    placeholder="mg"
                    placeholderTextColor={colors.textSecondary}
                    editable={!saving}
                  />
                </View>
              </View>

              <Text style={[styles.label, { color: colors.text }]}>Schedule</Text>
              <View style={styles.scheduleRow}>
                {SCHEDULE_OPTIONS.map((s) => (
                  <TouchableOpacity
                    key={s}
                    style={[
                      styles.scheduleButton,
                      formSchedule === s && { backgroundColor: colors.primary },
                    ]}
                    onPress={() => setFormSchedule(s)}
                    disabled={saving}
                  >
                    <Text style={[styles.scheduleButtonText, { color: formSchedule === s ? 'white' : colors.text }]}>
                      {s.replace('_', ' ')}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.label, { color: colors.text }]}>Time (HH:MM) *</Text>
              {timesList.length > 0 && (
                <View style={styles.timeChipRow}>
                  {timesList.map((t) => (
                    <View key={t} style={styles.timeChip}>
                      <Text style={styles.timeChipText}>{formatTime12(t)}</Text>
                      <TouchableOpacity
                        onPress={() => removeFormTime(t)}
                        disabled={saving}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Text style={[styles.timeChipRemove, { color: colors.error }]}>✕</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}
              <View style={styles.rowInputs}>
                <View style={styles.rowInput}>
                  <TextInput
                    style={[styles.input, { borderColor: timeError ? colors.error : colors.border, backgroundColor: colors.background, color: colors.text }]}
                    value={formTime}
                    onChangeText={(text) => {
                      // vc31: digits only, auto-formats to HH:MM (645 → 06:45)
                      setFormTime(maskUsTimeInput(text));
                      if (timeError) setTimeError(null);
                    }}
                    placeholder="645"
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="number-pad"
                    maxLength={5}
                    editable={!saving}
                    returnKeyType="done"
                    onSubmitEditing={() => commitFormTime()}
                  />
                  {timeError ? (
                    <Text style={[styles.hintText, { color: colors.error }]}>{timeError}</Text>
                  ) : (
                    <Text style={[styles.hintText, { color: colors.textSecondary }]}>Digits, e.g. 645 → 06:45</Text>
                  )}
                </View>
                <View style={styles.ampmWrap}>
                  <View style={styles.ampmRow}>
                    {(['AM', 'PM'] as const).map((p) => (
                      <TouchableOpacity
                        key={p}
                        style={[
                          styles.ampmButton,
                          { borderColor: formPeriod === p ? colors.primary : colors.border },
                          formPeriod === p && { backgroundColor: colors.primary },
                        ]}
                        onPress={() => setFormPeriod(p)}
                        disabled={saving}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.ampmButtonText, { color: formPeriod === p ? 'white' : colors.text }]}>
                          {p}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              </View>
              <TouchableOpacity
                style={[styles.addTimeButton, { borderColor: colors.border }]}
                onPress={() => commitFormTime()}
                disabled={saving || !formTime.trim()}
                activeOpacity={0.7}
              >
                <Text style={[styles.addTimeButtonText, { color: colors.text }]}>
                  + Add this time
                </Text>
              </TouchableOpacity>

              <Text style={[styles.label, { color: colors.text }]}>Instructions</Text>
              <TextInput
                style={[styles.input, styles.textArea, { borderColor: colors.border, backgroundColor: colors.background, color: colors.text }]}
                value={formInstructions}
                onChangeText={setFormInstructions}
                placeholder="Take with food..."
                placeholderTextColor={colors.textSecondary}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
                maxLength={500}
                editable={!saving}
              />
            </ScrollView>

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.border }]}
                onPress={closeModal}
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

            {editingMed && (
              <TouchableOpacity
                style={[styles.deleteButton, { borderColor: colors.error }]}
                onPress={() => {
                  const id = editingMed.id;
                  closeModal();
                  handleDelete(id);
                }}
                disabled={saving}
              >
                <Text style={[styles.deleteButtonText, { color: colors.error }]}>Delete Medication</Text>
              </TouchableOpacity>
            )}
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
    padding: 16,
    paddingTop: 40,
  },
  backButton: {
    padding: 8,
  },
  backText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
  },
  placeholder: {
    width: 40,
  },
  scrollView: {
    flex: 1,
  },
  adherenceCard: {
    margin: 16,
    padding: 16,
    borderRadius: 12,
  },
  adherenceTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 12,
  },
  adherenceStats: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  adherenceCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 4,
    borderColor: '#4CAF50',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  adherencePercent: {
    fontSize: 24,
    fontWeight: '700',
  },
  adherenceDetails: {
    flex: 1,
  },
  adherenceText: {
    fontSize: 16,
    fontWeight: '500',
    marginBottom: 4,
  },
  adherenceSubtext: {
    fontSize: 14,
  },
  section: {
    paddingHorizontal: 16,
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 12,
  },
  medCard: {
    padding: 16,
    borderRadius: 8,
    marginBottom: 12,
  },
  medHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  medName: {
    fontSize: 16,
    fontWeight: '600',
  },
  medTime: {
    fontSize: 14,
  },
  medStatus: {
    fontSize: 12,
    fontWeight: '600',
  },
  medDetails: {
    marginBottom: 12,
  },
  medDetail: {
    fontSize: 14,
    marginBottom: 4,
  },
  medInstruction: {
    fontSize: 13,
    fontStyle: 'italic',
  },
  medActions: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  statusButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 6,
    minWidth: 80,
    alignItems: 'center',
  },
  takeButton: {
    backgroundColor: '#2196F3',
  },
  skipButton: {
    backgroundColor: '#f44336',
  },
  takenButton: {
    backgroundColor: '#4CAF50',
    opacity: 0.7,
  },
  editButton: {
    backgroundColor: '#e2e8f0',
  },
  statusButtonText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 14,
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
    color: '#fff',
    fontWeight: '600',
    fontSize: 16,
  },
  emptyState: {
    padding: 24,
    borderRadius: 8,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 15,
    textAlign: 'center',
  },
  fab: {
    marginHorizontal: 16,
    marginBottom: 24,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  fabText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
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
  modalScrollContent: {
    paddingBottom: 24,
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
  scheduleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  scheduleButton: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#e2e8f0',
  },
  scheduleButtonText: {
    fontSize: 13,
    fontWeight: '500',
    textTransform: 'capitalize',
  },
  timeChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  timeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#e2e8f0',
    borderRadius: 16,
    paddingVertical: 6,
    paddingLeft: 12,
    paddingRight: 8,
  },
  timeChipText: {
    fontSize: 14,
    fontWeight: '600',
    marginRight: 6,
  },
  timeChipRemove: {
    fontSize: 15,
    fontWeight: '700',
  },
  ampmWrap: {
    width: 120,
    justifyContent: 'flex-end',
    paddingBottom: 0,
  },
  ampmRow: {
    flexDirection: 'row',
    gap: 6,
  },
  ampmButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  ampmButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  addTimeButton: {
    marginTop: 8,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  addTimeButtonText: {
    fontSize: 14,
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
  deleteButton: {
    marginTop: 12,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  deleteButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  feedbackToast: {
    marginHorizontal: 16,
    marginTop: 16,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center',
  },
  feedbackText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
  },
});