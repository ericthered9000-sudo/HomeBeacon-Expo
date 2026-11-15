/**
 * ScreenTimeService - Screen activity pattern tracking
 * 
 * Tracks screen on/off patterns and app usage times as a proxy for screen time.
 * Note: Full screen time requires native Accessibility Services on Android.
 * This implementation uses AppState changes as a simplified proxy.
 * 
 * Sends 'screen' events to backend for wellness pattern analysis.
 */

import { AppState, AppStateStatus, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL } from '../config/api';
import { secureFetchJSON } from '../utils/auth';

// Constants
const SCREEN_ROUTINE_KEY = 'screen-routine';
const LAST_SCREEN_KEY = 'last-screen';

interface ScreenData {
  type: 'app_foreground' | 'app_background' | 'screen_on' | 'screen_off';
  timestamp: string;
  duration?: number; // seconds in previous state
}

interface ScreenRoutine {
  typicalWakeHour: number; // e.g., 7 (7am)
  typicalSleepHour: number; // e.g., 22 (10pm)
  averageActiveHours: number; // hours per day
  unusualActivityCount: number; // e.g., 3am screen events
  confidence: number; // Number of samples
}

export class ScreenTimeService {
  private static instance: ScreenTimeService;
  private isTracking: boolean = false;
  private appStateSubscription: any = null;
  private lastAppState: AppStateStatus = AppState.currentState;
  private lastStateChangeTime: number = Date.now();
  private unusualHours: number[] = []; // Hours where activity detected (0-5 usually unusual)

  private constructor() {}

  static getInstance(): ScreenTimeService {
    if (!ScreenTimeService.instance) {
      ScreenTimeService.instance = new ScreenTimeService();
    }
    return ScreenTimeService.instance;
  }

  /**
   * Start screen time tracking
   */
  async startTracking(): Promise<void> {
    if (this.isTracking) {
      console.log('[ScreenTime] Already running');
      return;
    }

    try {
      // Subscribe to app state changes
      this.appStateSubscription = AppState.addEventListener(
        'change',
        (nextAppState: AppStateStatus) => {
          this.handleAppStateChange(nextAppState);
        }
      );

      // Load screen routine from storage
      await this.loadScreenRoutine();

      this.isTracking = true;
      this.lastStateChangeTime = Date.now();
      await AsyncStorage.setItem('screen-time-tracking-enabled', 'true');

      console.log('[ScreenTime] Started successfully', {
        currentAppState: AppState.currentState,
      });
    } catch (error) {
      console.error('[ScreenTime] Failed to start:', error);
      throw error;
    }
  }

  /**
   * Stop screen time tracking
   */
  async stopTracking(): Promise<void> {
    if (!this.isTracking) return;

    try {
      if (this.appStateSubscription) {
        this.appStateSubscription.remove();
        this.appStateSubscription = null;
      }

      this.isTracking = false;
      await AsyncStorage.setItem('screen-time-tracking-enabled', 'false');

      console.log('[ScreenTime] Stopped');
    } catch (error) {
      console.error('[ScreenTime] Failed to stop:', error);
    }
  }

  /**
   * Handle app state changes (foreground/background/inactive)
   */
  private async handleAppStateChange(nextAppState: AppStateStatus): Promise<void> {
    const now = Date.now();
    const duration = (now - this.lastStateChangeTime) / 1000; // Duration in seconds
    const timestamp = new Date().toISOString();
    const currentHour = new Date().getHours();

    // Determine event type
    let eventType: ScreenData['type'];
    if (nextAppState === 'active' && this.lastAppState !== 'active') {
      eventType = 'app_foreground';
      
      // Track unusual hours (late night/early morning activity)
      if (currentHour >= 0 && currentHour <= 5) {
        this.unusualHours.push(currentHour);
        console.log('[ScreenTime] Unusual activity detected at hour:', currentHour);
      }
    } else if (nextAppState === 'background' || nextAppState === 'inactive') {
      eventType = 'app_background';
    } else {
      // No state change worth tracking
      return;
    }

    // Send event
    await this.sendScreenEvent({
      type: eventType,
      timestamp,
      duration: Math.round(duration),
    });

    // Update routine if we have enough data
    if (eventType === 'app_foreground') {
      await this.updateScreenRoutine();
    }

    this.lastAppState = nextAppState;
    this.lastStateChangeTime = now;
  }

  /**
   * Update screen routine (learn patterns)
   */
  private async updateScreenRoutine(): Promise<void> {
    const stored = await AsyncStorage.getItem(SCREEN_ROUTINE_KEY);
    let routine: ScreenRoutine;

    const currentHour = new Date().getHours();

    if (stored) {
      try {
        routine = JSON.parse(stored);
      } catch {
        console.warn('[ScreenTime] Corrupted routine data, resetting');
        routine = {
          typicalWakeHour: 7,
          typicalSleepHour: 22,
          averageActiveHours: 16,
          unusualActivityCount: 0,
          confidence: 0,
        };
        await AsyncStorage.removeItem(SCREEN_ROUTINE_KEY);
      }
      routine.confidence += 1;

      // Track unusual activity
      if (this.unusualHours.length > 0) {
        routine.unusualActivityCount += this.unusualHours.length;
        this.unusualHours = [];
      }

      // Learn typical wake time (first activity of day)
      if (currentHour >= 5 && currentHour <= 10) {
        routine.typicalWakeHour = 
          routine.typicalWakeHour * 0.9 + currentHour * 0.1;
      }

      // Learn typical sleep time (last activity before late night)
      if (currentHour >= 20 && currentHour <= 23) {
        routine.typicalSleepHour = 
          routine.typicalSleepHour * 0.9 + currentHour * 0.1;
      }
    } else {
      // First data point
      routine = {
        typicalWakeHour: currentHour,
        typicalSleepHour: currentHour,
        averageActiveHours: 16,
        unusualActivityCount: this.unusualHours.length,
        confidence: 1,
      };
    }

    await AsyncStorage.setItem(SCREEN_ROUTINE_KEY, JSON.stringify(routine));
    console.log('[ScreenTime] Screen routine updated:', routine);
  }

  /**
   * Load screen routine from storage
   */
  private async loadScreenRoutine(): Promise<void> {
    try {
      const stored = await AsyncStorage.getItem(SCREEN_ROUTINE_KEY);
      if (stored) {
        console.log('[ScreenTime] Screen routine loaded:', JSON.parse(stored));
      }
    } catch (error) {
      console.warn('[ScreenTime] Failed to load screen routine, clearing:', error);
      await AsyncStorage.removeItem(SCREEN_ROUTINE_KEY);
    }
  }

  /**
   * Send screen event to backend
   */
  private async sendScreenEvent(data: ScreenData): Promise<void> {
    try {
      await secureFetchJSON(`${API_URL}/api/v1/activity`, {
        method: 'POST',
        body: JSON.stringify({
          type: 'screen',
          value: {
            screenEventType: data.type,
            duration: data.duration,
            hour: new Date().getHours(),
          },
          timestamp: data.timestamp,
        }),
      });

      console.log('[ScreenTime] Screen event sent:', data);
    } catch (error) {
      console.error('[ScreenTime] Failed to send screen event:', error);
    }
  }

  /**
   * Get screen routine
   */
  async getScreenRoutine(): Promise<ScreenRoutine | null> {
    try {
      const stored = await AsyncStorage.getItem(SCREEN_ROUTINE_KEY);
      return stored ? JSON.parse(stored) : null;
    } catch (error) {
      console.warn('[ScreenTime] Corrupted routine data, clearing:', error);
      await AsyncStorage.removeItem(SCREEN_ROUTINE_KEY);
      return null;
    }
  }

  /**
   * Check if current activity pattern is unusual
   */
  async isActivityPatternUnusual(): Promise<boolean> {
    const routine = await this.getScreenRoutine();
    if (!routine || routine.confidence < 7) return false; // Not enough data

    const currentHour = new Date().getHours();
    
    // Unusual if activity between midnight and 5am
    if (currentHour >= 0 && currentHour <= 5) {
      return true;
    }

    // Check if this hour is outside typical pattern
    return currentHour < routine.typicalWakeHour - 1 || 
           currentHour > routine.typicalSleepHour + 1;
  }

  /**
   * Get tracking status
   */
  getStatus(): { isTracking: boolean; currentState: AppStateStatus } {
    return {
      isTracking: this.isTracking,
      currentState: AppState.currentState,
    };
  }
}

export const screenTimeTracking = ScreenTimeService.getInstance();