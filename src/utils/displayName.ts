import AsyncStorage from '@react-native-async-storage/async-storage';
import { logger } from './logger';

const DISPLAY_NAME_KEY_PREFIX = 'homebeacon_display_name';

export function getDisplayNameKey(userId: string): string {
  return `${DISPLAY_NAME_KEY_PREFIX}:${userId}`;
}

export async function loadDisplayName(userId: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(getDisplayNameKey(userId));
  } catch (err) {
    logger.error('Failed to load display name', err);
    return null;
  }
}

export async function saveDisplayName(userId: string, name: string): Promise<void> {
  try {
    await AsyncStorage.setItem(getDisplayNameKey(userId), name);
  } catch (err) {
    logger.error('Failed to save display name', err);
  }
}

export async function clearDisplayNameKeys(): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const toRemove = keys.filter(k => k.startsWith(`${DISPLAY_NAME_KEY_PREFIX}:`));
    if (toRemove.length > 0) {
      await AsyncStorage.multiRemove(toRemove);
    }
  } catch (err) {
    logger.error('Failed to clear display name keys', err);
  }
}
