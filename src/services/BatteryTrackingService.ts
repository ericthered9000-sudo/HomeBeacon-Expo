/**
 * BatteryTrackingService - Charging behavior and battery monitoring
 * 
 * Tracks charging patterns to learn user's routine.
 * Sends 'charging' events to backend for wellness pattern analysis.
 */

/**
 * BatteryTrackingService - Charging behavior and battery monitoring
 * 
 * Tracks charging patterns to learn user's routine.
 * Sends 'charging' events to backend for wellness pattern analysis.
 */

import * as Battery from 'expo-battery';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL } from '../config/api';
import { secureFetchJSON } from '../utils/auth';

// Constants
const CHARGING_ROUTINE_KEY = 'charging-routine';
const LAST_CHARGE_KEY = 'last-charge';

interface ChargingData {
  isCharging: boolean;
  batteryLevel: number;
  timestamp: string;
}

interface ChargingRoutine {
  typicalChargeStartHour: number; // e.g., 22 (10pm)
  typicalChargeEndHour: number; // e.g., 6 (6am)
  averageChargeDuration: number; // in hours
  confidence: number; // Number of samples
}

export class BatteryTrackingService {
  private static instance: BatteryTrackingService;
  private isTracking: boolean = false;
  private batterySubscription: { remove: () => void } | null = null;
  private lastChargingState: boolean = false;
  private chargingStartTime: number | null = null;

  private constructor() {}

  static getInstance(): BatteryTrackingService {
    if (!BatteryTrackingService.instance) {
      BatteryTrackingService.instance = new BatteryTrackingService();
    }
    return BatteryTrackingService.instance;
  }

  /**
   * Start battery/charging tracking
   */
  async startTracking(): Promise<void> {
    if (this.isTracking) {
      console.log('[BatteryTracking] Already running');
      return;
    }

    try {
      // Get initial state
      const batteryLevel = await Battery.getBatteryLevelAsync();
      const batteryState = await Battery.getBatteryStateAsync();
      const isCharging = batteryState === Battery.BatteryState.CHARGING || 
                         batteryState === Battery.BatteryState.FULL;

      this.lastChargingState = isCharging;
      if (isCharging) {
        this.chargingStartTime = Date.now();
      }

      // Subscribe to battery state changes
      this.batterySubscription = Battery.addBatteryStateListener(({ batteryState }) => {
        this.handleBatteryStateChange(batteryState);
      });

      // Load charging routine from storage
      await this.loadChargingRoutine();

      this.isTracking = true;
      await AsyncStorage.setItem('battery-tracking-enabled', 'true');

      console.log('[BatteryTracking] Started successfully', {
        batteryLevel,
        isCharging,
      });
    } catch (error) {
      console.error('[BatteryTracking] Failed to start:', error);
      throw error;
    }
  }

  /**
   * Stop battery/charging tracking
   */
  async stopTracking(): Promise<void> {
    if (!this.isTracking) return;

    try {
      if (this.batterySubscription) {
        this.batterySubscription.remove();
        this.batterySubscription = null;
      }

      this.isTracking = false;
      await AsyncStorage.setItem('battery-tracking-enabled', 'false');

      console.log('[BatteryTracking] Stopped');
    } catch (error) {
      console.error('[BatteryTracking] Failed to stop:', error);
    }
  }

  /**
   * Handle battery state changes
   */
  private async handleBatteryStateChange(batteryState: Battery.BatteryState): Promise<void> {
    const isCharging = batteryState === Battery.BatteryState.CHARGING ||
                       batteryState === Battery.BatteryState.FULL;
    const timestamp = new Date().toISOString();

    // Detect charging state transitions
    if (isCharging && !this.lastChargingState) {
      // Started charging
      this.chargingStartTime = Date.now();
      console.log('[BatteryTracking] Started charging');

      let batteryLevel: number | null = null;
      try {
        batteryLevel = await Battery.getBatteryLevelAsync();
      } catch (error) {
        console.error('[BatteryTracking] Could not read battery level:', error);
      }

      await this.sendChargingEvent({
        isCharging: true,
        batteryLevel: batteryLevel ?? -1,
        timestamp,
      });
    } else if (!isCharging && this.lastChargingState) {
      // Stopped charging
      if (this.chargingStartTime) {
        const chargeDuration = Date.now() - this.chargingStartTime;
        await this.updateChargingRoutine(chargeDuration);
        this.chargingStartTime = null;
      }

      console.log('[BatteryTracking] Stopped charging');

      let batteryLevel: number | null = null;
      try {
        batteryLevel = await Battery.getBatteryLevelAsync();
      } catch (error) {
        console.error('[BatteryTracking] Could not read battery level:', error);
      }

      await this.sendChargingEvent({
        isCharging: false,
        batteryLevel: batteryLevel ?? -1,
        timestamp,
      });
    }

    this.lastChargingState = isCharging;
  }

  /**
   * Update charging routine (learn patterns)
   */
  private async updateChargingRoutine(chargeDuration: number): Promise<void> {
    const stored = await AsyncStorage.getItem(CHARGING_ROUTINE_KEY);
    let routine: ChargingRoutine;

    if (stored) {
      try {
        routine = JSON.parse(stored);
      } catch {
        console.warn('[BatteryTracking] Corrupted charging routine data, resetting');
        routine = {
          typicalChargeStartHour: 22,
          typicalChargeEndHour: 6,
          averageChargeDuration: 8,
          confidence: 0,
        };
        await AsyncStorage.removeItem(CHARGING_ROUTINE_KEY);
      }
      
      // Calculate weighted average
      const totalSamples = routine.confidence + 1;
      const weight = 1 / totalSamples;
      
      const chargeStartTime = Date.now() - chargeDuration;
      const startHour = new Date(chargeStartTime).getHours();
      const endHour = new Date().getHours();
      const durationHours = chargeDuration / (1000 * 60 * 60);

      routine.typicalChargeStartHour = 
        routine.typicalChargeStartHour * (1 - weight) + startHour * weight;
      routine.typicalChargeEndHour = 
        routine.typicalChargeEndHour * (1 - weight) + endHour * weight;
      routine.averageChargeDuration = 
        routine.averageChargeDuration * (1 - weight) + durationHours * weight;
      routine.confidence = totalSamples;
    } else {
      // First charging session
      const chargeStartTime = Date.now() - chargeDuration;
      routine = {
        typicalChargeStartHour: new Date(chargeStartTime).getHours(),
        typicalChargeEndHour: new Date().getHours(),
        averageChargeDuration: chargeDuration / (1000 * 60 * 60),
        confidence: 1,
      };
    }

    await AsyncStorage.setItem(CHARGING_ROUTINE_KEY, JSON.stringify(routine));
    console.log('[BatteryTracking] Charging routine updated:', routine);
  }

  /**
   * Load charging routine from storage
   */
  private async loadChargingRoutine(): Promise<void> {
    try {
      const stored = await AsyncStorage.getItem(CHARGING_ROUTINE_KEY);
      if (stored) {
        console.log('[BatteryTracking] Charging routine loaded:', JSON.parse(stored));
      }
    } catch (error) {
      console.warn('[BatteryTracking] Failed to load charging routine, clearing:', error);
      await AsyncStorage.removeItem(CHARGING_ROUTINE_KEY);
    }
  }

  /**
   * Send charging event to backend
   */
  private async sendChargingEvent(data: ChargingData): Promise<void> {
    try {
      await secureFetchJSON(`${API_URL}/api/v1/activity`, {
        method: 'POST',
        body: JSON.stringify({
          type: 'charging',
          value: {
            isCharging: data.isCharging,
            batteryLevel: data.batteryLevel,
          },
          timestamp: data.timestamp,
        }),
      });

      console.log('[BatteryTracking] Charging event sent:', data);
    } catch (error) {
      console.error('[BatteryTracking] Failed to send charging event:', error);
    }
  }

  /**
   * Get current battery state
   */
  async getCurrentState(): Promise<{ batteryLevel: number; isCharging: boolean }> {
    const batteryLevel = await Battery.getBatteryLevelAsync();
    const batteryState = await Battery.getBatteryStateAsync();
    const isCharging = batteryState === Battery.BatteryState.CHARGING || 
                       batteryState === Battery.BatteryState.FULL;
    
    return { batteryLevel, isCharging };
  }

  /**
   * Get charging routine
   */
  async getChargingRoutine(): Promise<ChargingRoutine | null> {
    try {
      const stored = await AsyncStorage.getItem(CHARGING_ROUTINE_KEY);
      return stored ? JSON.parse(stored) : null;
    } catch (error) {
      console.warn('[BatteryTracking] Corrupted charging routine, clearing:', error);
      await AsyncStorage.removeItem(CHARGING_ROUTINE_KEY);
      return null;
    }
  }

  /**
   * Check if charging routine is normal (overnight)
   */
  async isChargingRoutineNormal(): Promise<boolean> {
    const routine = await this.getChargingRoutine();
    if (!routine || routine.confidence < 5) return true; // Not enough data

    // Typical overnight charging: between 9pm-6am
    const startHour = routine.typicalChargeStartHour;
    return startHour >= 21 || startHour <= 6;
  }

  /**
   * Get tracking status
   */
  getStatus(): { isTracking: boolean; lastChargingState: boolean } {
    return {
      isTracking: this.isTracking,
      lastChargingState: this.lastChargingState,
    };
  }
}

export const batteryTracking = BatteryTrackingService.getInstance();