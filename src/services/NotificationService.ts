/**
 * NotificationService (vc29) — local notification scheduling for HomeBeacon.
 *
 * Appointments: one-shot reminder on the appointment's calendar date minus
 *   reminder_days_before days, at the appointment's OWN wall-clock time in
 *   America/Chicago (vc34 / tessa-022 D1; before vc34 a fixed 09:00
 *   device-local rule was used). Triggers that land in the past are skipped.
 * Medications: repeating daily reminder for each HH:MM entry in times[].
 *
 * Local notifications are device-scoped (no server push in vc29), so the schedule
 * lives on each device that manages the data. syncAllReminders() is the single
 * entry point: it cancels everything currently scheduled and rebuilds from the
 * backend. Call it on app start (reboots / DST changes / timezone moves self-heal)
 * and after every visit / medication create–edit–delete.
 */

import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { secureFetch } from '../utils/auth';
import { API_URL } from '../config/api';
import { logger } from '../utils/logger';

const REMINDER_CHANNEL_ID = 'reminders';
const SCHEDULE_KEY = 'hb_scheduled_reminders_v1';

/** Minimal shapes — screens keep their richer local interfaces. */
interface VisitLite {
  id: string;
  doctor_name: string;
  location?: string;
  date_time: string;
  reminder_days_before?: number;
  status: 'upcoming' | 'completed' | 'cancelled';
}

interface MedicationLite {
  id: string;
  name: string;
  dosage?: string;
  times: string[];
  active: boolean;
}

export interface ReminderSyncResult {
  cancelled: number;
  visitsScheduled: number;
  medTimesScheduled: number;
  permissionsGranted: boolean;
}

interface StoredReminderMap {
  scheduledAt: string;
  visits: Record<string, string>;
  medications: Record<string, string[]>;
}

// Show the reminder as an alert when it fires while the app is in the foreground.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

async function ensureReminderChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
    name: 'Reminders',
    description: 'Appointment and medication reminders',
    importance: Notifications.AndroidImportance.HIGH,
  });
}

/** Current grant state — never throws. */
export async function getReminderPermissionStatus(): Promise<boolean> {
  try {
    const settings = await Notifications.getPermissionsAsync();
    return !!settings.granted;
  } catch (err) {
    logger.warn('Reminder permission check failed', err);
    return false;
  }
}

/** Ensure the reminder channel exists and POST_NOTIFICATIONS is granted (prompts when allowed). */
export async function requestReminderPermissions(): Promise<boolean> {
  try {
    await ensureReminderChannel();
    let settings = await Notifications.getPermissionsAsync();
    if (!settings.granted && settings.canAskAgain !== false) {
      settings = await Notifications.requestPermissionsAsync();
    }
    return !!settings.granted;
  } catch (err) {
    logger.warn('Reminder permission request failed', err);
    return false;
  }
}

/** Fixed reminder timezone — appointment wall-clock rules live here. */
const APPT_TIME_ZONE = 'America/Chicago';

/** Y/M/D/h(0-23)/min wall-clock parts of an instant in APPT_TIME_ZONE. */
function chicagoParts(ts: number): { y: number; m: number; d: number; h: number; mi: number } {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: APPT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const o: Record<string, string> = {};
  for (const part of fmt.formatToParts(new Date(ts))) o[part.type] = part.value;
  return {
    y: parseInt(o.year, 10),
    m: parseInt(o.month, 10),
    d: parseInt(o.day, 10),
    h: ((parseInt(o.hour, 10) % 24) + 24) % 24, // en-US hour12:false yields '24' at 00:xx
    mi: parseInt(o.minute, 10),
  };
}

/** APPT_TIME_ZONE wall-clock time → exact UTC instant (DST-safe, iterative). */
function chicagoToEpoch(y: number, m: number, d: number, h: number, mi: number): number {
  const want = Date.UTC(y, m - 1, d, h, mi);
  let ts = want;
  for (let i = 0; i < 3; i++) {
    const p = chicagoParts(ts);
    const got = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi);
    if (got === want) break;
    ts += want - got;
  }
  return ts;
}

/**
 * Appointment trigger date (vc34 / tessa-022 D1): the appointment's calendar
 * date minus reminder_days_before days, at the appointment's OWN wall-clock
 * time in America/Chicago — precise to the minute and DST-correct. (vc33
 * used a fixed 09:00 device-local rule, which computed the wrong epoch and
 * skipped evening appointments whose 09:00 trigger was already past.)
 * Returns null when the calculated trigger is already in the past (or the
 * date is invalid).
 */
export function computeVisitTriggerDate(visit: VisitLite): Date | null {
  const visitMs = new Date(visit.date_time).getTime();
  if (isNaN(visitMs)) return null;
  const days =
    typeof visit.reminder_days_before === 'number' && visit.reminder_days_before >= 0
      ? visit.reminder_days_before
      : 1;
  const appt = chicagoParts(visitMs);
  const offsetDate = new Date(Date.UTC(appt.y, appt.m - 1, appt.d - days, appt.h, appt.mi));
  const trigger = new Date(
    chicagoToEpoch(
      offsetDate.getUTCFullYear(),
      offsetDate.getUTCMonth() + 1,
      offsetDate.getUTCDate(),
      appt.h,
      appt.mi,
    ),
  );
  if (trigger.getTime() <= Date.now()) return null; // past trigger — skip
  return trigger;
}

export async function scheduleVisitReminder(visit: VisitLite): Promise<string | null> {
  if (visit.status === 'completed' || visit.status === 'cancelled') return null;
  const triggerDate = computeVisitTriggerDate(visit);
  if (!triggerDate) return null;
  const when = formatDateTime(visit.date_time);
  return Notifications.scheduleNotificationAsync({
    content: {
      title: 'Appointment reminder',
      body: visit.location
        ? `${visit.doctor_name} — ${when} · ${visit.location}`
        : `${visit.doctor_name} — ${when}`,
      sound: 'default',
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: triggerDate,
      channelId: REMINDER_CHANNEL_ID,
    },
  });
}

export async function scheduleMedicationReminders(med: MedicationLite): Promise<string[]> {
  if (med.active === false) return [];
  const times = Array.isArray(med.times) ? med.times : [];
  const ids: string[] = [];
  for (const raw of times) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(String(raw).trim());
    if (!match) continue;
    const hour = parseInt(match[1], 10);
    const minute = parseInt(match[2], 10);
    if (hour > 23 || minute > 59) continue;
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Medication reminder',
        body: med.dosage ? `${med.name} · ${med.dosage}` : med.name,
        sound: 'default',
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
        channelId: REMINDER_CHANNEL_ID,
      },
    });
    ids.push(id);
  }
  return ids;
}

/** Cancel every scheduled notification on this device (reminders are the only schedulables). */
export async function cancelAllScheduledReminders(): Promise<number> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Notifications.cancelAllScheduledNotificationsAsync();
  await AsyncStorage.setItem(
    SCHEDULE_KEY,
    JSON.stringify({ scheduledAt: new Date().toISOString(), visits: {}, medications: {} }),
  );
  return scheduled.length;
}

async function fetchVisitsFor(userId: string): Promise<VisitLite[]> {
  const res = await secureFetch(`${API_URL}/api/v1/visits/user/${userId}`, {
    credentials: 'include',
  });
  if (!res.ok) throw new Error(`visits fetch failed (${res.status})`);
  const data = await res.json();
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.visits)) return data.visits;
  return [];
}

async function fetchMedicationsFor(userId: string): Promise<MedicationLite[]> {
  const res = await secureFetch(`${API_URL}/api/v1/medications/${userId}`, {
    credentials: 'include',
  });
  if (!res.ok) throw new Error(`medications fetch failed (${res.status})`);
  const data = await res.json();
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.medications)) return data.medications;
  return [];
}

async function readStoredReminderMap(): Promise<StoredReminderMap> {
  try {
    const raw = await AsyncStorage.getItem(SCHEDULE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredReminderMap;
      if (parsed && typeof parsed === 'object' && parsed.visits && parsed.medications) {
        return parsed;
      }
    }
  } catch (err) {
    logger.warn('Failed to read reminder map', err);
  }
  return { scheduledAt: '', visits: {}, medications: {} };
}

/**
 * Local bookkeeping map (visitId → notificationId, medId → notificationIds[]).
 * Purely informational — cancellation uses cancelAllScheduledNotificationsAsync()
 * because reminders are the only notifications this app schedules.
 */
export async function getScheduledReminderMap(): Promise<StoredReminderMap> {
  return readStoredReminderMap();
}

/**
 * Cancel + recreate ALL reminders for a user from backend state.
 * App-start call point (reboots, DST shifts, permission grants, timezone changes
 * self-heal) and post-mutation call point from the visits / medications screens.
 */
export async function syncAllReminders(userId: string): Promise<ReminderSyncResult> {
  let cancelled = 0;
  try {
    cancelled = await cancelAllScheduledReminders();
  } catch (err) {
    logger.warn('Cancelling existing reminders failed', err);
  }

  const permissionsGranted = await requestReminderPermissions();
  if (!permissionsGranted) {
    logger.warn('Notification permission not granted; reminders will not display until granted');
  }

  try {
    const [visits, meds] = await Promise.all([fetchVisitsFor(userId), fetchMedicationsFor(userId)]);
    const visitMap: Record<string, string> = {};
    const medMap: Record<string, string[]> = {};
    let visitsScheduled = 0;
    let medTimesScheduled = 0;

    for (const visit of visits) {
      try {
        const id = await scheduleVisitReminder(visit);
        if (id) {
          visitMap[visit.id] = id;
          visitsScheduled++;
        }
      } catch (err) {
        logger.warn(`Visit reminder schedule failed (${visit.id})`, err);
      }
    }

    for (const med of meds) {
      try {
        const ids = await scheduleMedicationReminders(med);
        if (ids.length) {
          medMap[med.id] = ids;
          medTimesScheduled += ids.length;
        }
      } catch (err) {
        logger.warn(`Medication reminder schedule failed (${med.id})`, err);
      }
    }

    await AsyncStorage.setItem(
      SCHEDULE_KEY,
      JSON.stringify({
        scheduledAt: new Date().toISOString(),
        visits: visitMap,
        medications: medMap,
      }),
    );
    logger.info(`Reminder sync ok: ${visitsScheduled} visits, ${medTimesScheduled} med times (${cancelled} cancelled)`);
    return { cancelled, visitsScheduled, medTimesScheduled, permissionsGranted };
  } catch (err) {
    logger.error('Reminder sync failed', err);
    return { cancelled, visitsScheduled: 0, medTimesScheduled: 0, permissionsGranted };
  }
}
