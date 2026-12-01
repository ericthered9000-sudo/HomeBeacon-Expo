/**
 * PushService (bob-hb-fcm-001) — family-device FCM registration.
 *
 * Fetches the device's FCM token (expo-notifications over Google Play services,
 * android.google-services.json) and registers it with the backend
 * (POST /api/v1/device-tokens) so SOS/pattern alerts can be pushed to this
 * device. Family role only: seniors are push SENDERS in this scope, not
 * receivers. iOS is out of scope for this build.
 *
 * All functions are safe to call with `void` — failures are logged, never
 * thrown, so login flows can never break on push problems.
 */

import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { logger } from '../utils/logger';
import { API_URL } from '../config/api';
import { secureFetchJSON } from '../utils/auth';
import { requestReminderPermissions } from './NotificationService';

/** FCM notification channel the backend targets for alert pushes. */
export const FCM_ALERT_CHANNEL_ID = 'alerts';

let pushTokenListener: { remove: () => void } | null = null;
let currentUserId: string | null = null;

function lastTokenKey(userId: string): string {
  return `hb_fcm_token_last_${userId}`;
}

/**
 * Ensure the app-side 'alerts' channel exists so high-priority FCM alerts are
 * visible once channel 'android.channel_id' is honored by the OS.
 */
export async function ensureAlertChannel(): Promise<void> {
  try {
    await Notifications.setNotificationChannelAsync(FCM_ALERT_CHANNEL_ID, {
      name: 'Emergency alerts from your family member',
      description: 'SOS, fall detection and inactivity alerts',
      importance: Notifications.AndroidImportance.HIGH,
      enableVibrate: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  } catch (e) {
    logger.warn('Alert channel creation failed', e);
  }
}

/**
 * Register (or refresh) FCM push for a signed-in user (family or senior).
 * bob-hb-checkin-001: seniors register too — family members can request a
 * check-in, and that request arrives as a push on the senior's device.
 * Idempotent per token: re-registers with the backend only when the token
 * differs from the last one we registered for this user.
 */
export async function registerPushForUser(user: {
  id: string;
  role: 'senior' | 'family';
}): Promise<void> {
  try {
    currentUserId = user.id;

    if (Platform.OS !== 'android') {
      logger.info(`Push registration skipped (platform ${Platform.OS} is out of scope)`);
      return;
    }
    // bob-hb-checkin-001: seniors register their FCM tokens too. The family
    // request-a-check-in flow sends a push TO the senior's registered tokens
    // (backend pushCheckInRequestToSeniorDevices), which requires the senior
    // device to be present in device_tokens.

    const permissionGranted = await requestReminderPermissions();
    if (!permissionGranted) {
      logger.warn('Push skipped: notification permission not granted');
      return;
    }

    await ensureAlertChannel();

    const tokenResult = (await Notifications.getDevicePushTokenAsync()) as {
      type: string;
      data: { token?: string } | string;
    };
    const fcmToken =
      typeof tokenResult.data === 'string' ? tokenResult.data : tokenResult.data?.token;
    if (!fcmToken) {
      logger.warn('Push skipped: no FCM token available');
      return;
    }

    // Dedupe: skip the POST when the same device already pushed this token.
    const lastToken = await AsyncStorage.getItem(lastTokenKey(user.id));
    if (lastToken === fcmToken) {
      logger.info('FCM token unchanged — already registered');
      return;
    }

    const response = await secureFetchJSON(`${API_URL}/api/v1/device-tokens`, {
      method: 'POST',
      body: JSON.stringify({
        fcm_token: fcmToken,
        platform: 'android',
      }),
    });
    if (response.ok) {
      await AsyncStorage.setItem(lastTokenKey(user.id), fcmToken);
      logger.info('FCM token registered with backend');
    } else {
      logger.warn(`FCM token registration rejected with status ${response.status}`);
    }

    // Refresh proactively if the token rotates (rare on Android).
    if (!pushTokenListener) {
      pushTokenListener = Notifications.addPushTokenListener((updated) => {
        const data = (updated as any).data;
        const refreshed =
          typeof data === 'string' ? data : (data as any)?.token;
        if (refreshed && currentUserId) {
          void registerPushForUser({ id: currentUserId, role: 'family' });
        }
      });
    }
  } catch (e) {
    logger.warn('Push registration failed', e);
  }
}

/**
 * Cleanup on logout: drop the token-rotation listener and the per-user dedupe
 * key. The stored backend token stays valid until re-registered under another
 * login or removed by the server.
 */
export async function unregisterPush(): Promise<void> {
  try {
    pushTokenListener?.remove();
    pushTokenListener = null;
    currentUserId = null;
    if (Platform.OS === 'android') {
      const keys = await AsyncStorage.getAllKeys();
      await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith('hb_fcm_token_last_')));
    }
  } catch (e) {
    logger.warn('Push unregister failed', e);
  }
}
