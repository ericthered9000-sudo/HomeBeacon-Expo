/**
 * UnifiedTrackingService - Coordinates all tracking services
 * 
 * Combines:
 * - PassiveTrackingService (motion, steps, fall detection)
 * - BatteryTrackingService (charging behavior)
 * - ScreenTimeService (app usage patterns)
 * 
 * Provides single point of control for all tracking.
 */

import { passiveTracking } from './PassiveTrackingService';
import { batteryTracking } from './BatteryTrackingService';
import { screenTimeTracking } from './ScreenTimeService';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface TrackingStatus {
  motion: boolean;
  battery: boolean;
  screenTime: boolean;
}

export interface TrackingServices {
  motion: typeof passiveTracking;
  battery: typeof batteryTracking;
  screenTime: typeof screenTimeTracking;
}

class UnifiedTrackingManager {
  private static instance: UnifiedTrackingManager;
  private isInitialized: boolean = false;

  private constructor() {}

  static getInstance(): UnifiedTrackingManager {
    if (!UnifiedTrackingManager.instance) {
      UnifiedTrackingManager.instance = new UnifiedTrackingManager();
    }
    return UnifiedTrackingManager.instance;
  }

  /**
   * Start all tracking services
   */
  async startAll(): Promise<{ success: boolean; errors: string[] }> {
    const errors: string[] = [];

    if (this.isInitialized) {
      console.log('[UnifiedTracking] Already initialized');
      return { success: true, errors: [] };
    }

    try {
      // Start passive tracking (motion, steps, falls)
      await passiveTracking.startTracking();
      console.log('[UnifiedTracking] Motion tracking started');
    } catch (error: any) {
      errors.push(`Motion tracking: ${error.message}`);
      console.error('[UnifiedTracking] Motion tracking failed:', error);
    }

    try {
      // Start battery tracking
      await batteryTracking.startTracking();
      console.log('[UnifiedTracking] Battery tracking started');
    } catch (error: any) {
      errors.push(`Battery tracking: ${error.message}`);
      console.error('[UnifiedTracking] Battery tracking failed:', error);
    }

    try {
      // Start screen time tracking
      await screenTimeTracking.startTracking();
      console.log('[UnifiedTracking] Screen time tracking started');
    } catch (error: any) {
      errors.push(`Screen time tracking: ${error.message}`);
      console.error('[UnifiedTracking] Screen time tracking failed:', error);
    }

    this.isInitialized = true;
    await AsyncStorage.setItem('unified-tracking-enabled', 'true');

    return {
      success: errors.length === 0,
      errors,
    };
  }

  /**
   * Stop all tracking services
   */
  async stopAll(): Promise<void> {
    try {
      await passiveTracking.stopTracking();
    } catch (error) {
      console.error('[UnifiedTracking] Failed to stop passive tracking:', error);
    }

    try {
      await batteryTracking.stopTracking();
    } catch (error) {
      console.error('[UnifiedTracking] Failed to stop battery tracking:', error);
    }

    try {
      await screenTimeTracking.stopTracking();
    } catch (error) {
      console.error('[UnifiedTracking] Failed to stop screen time tracking:', error);
    }

    this.isInitialized = false;
    try {
      await AsyncStorage.setItem('unified-tracking-enabled', 'false');
    } catch (error) {
      console.error('[UnifiedTracking] Failed to update storage:', error);
    }
    console.log('[UnifiedTracking] All tracking stopped');
  }

  /**
   * Get status of all tracking services
   */
  getStatus(): TrackingStatus {
    return {
      motion: passiveTracking.getStatus().isTracking,
      battery: batteryTracking.getStatus().isTracking,
      screenTime: screenTimeTracking.getStatus().isTracking,
    };
  }

  /**
   * Check if tracking is enabled in storage
   */
  async isEnabled(): Promise<boolean> {
    const enabled = await AsyncStorage.getItem('unified-tracking-enabled');
    return enabled === 'true';
  }

  /**
   * Get detailed status for UI display
   */
  async getDetailedStatus(): Promise<{
    motion: ReturnType<typeof passiveTracking.getStatus>;
    battery: ReturnType<typeof batteryTracking.getStatus>;
    screenTime: ReturnType<typeof screenTimeTracking.getStatus>;
  }> {
    return {
      motion: passiveTracking.getStatus(),
      battery: batteryTracking.getStatus(),
      screenTime: screenTimeTracking.getStatus(),
    };
  }
}

export const unifiedTracking = UnifiedTrackingManager.getInstance();