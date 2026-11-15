/**
 * PassiveTrackingService - Background sensor monitoring for wellness tracking
 * 
 * Collects motion, steps, and activity data without user interaction.
 * Sends periodic updates to backend for pattern analysis.
 */

import {
  Accelerometer,
  AccelerometerMeasurement,
  Pedometer,
} from 'expo-sensors';
import { PedometerResult } from 'expo-sensors/build/Pedometer';
import { EventSubscription as Subscription } from 'expo-modules-core';
import * as BackgroundFetch from 'expo-background-fetch';
import * as TaskManager from 'expo-task-manager';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL } from '../config/api';
import { secureFetch, secureFetchJSON } from '../utils/auth';

// Constants
const BACKGROUND_TASK_NAME = 'passive-tracking-background-task';
const DATA_BUFFER_KEY = 'passive-tracking-buffer';
const LAST_SYNC_KEY = 'passive-tracking-last-sync';

// Alert thresholds (configurable)
const ALERT_THRESHOLDS = {
  NO_MOVEMENT_HOURS_DAY: 4,    // Yellow alert during daytime
  NO_MOVEMENT_HOURS_NIGHT: 8,  // Red alert if no movement 8+ hours
  FALL_DETECTION_THRESHOLD: 2.5, // G-force threshold for fall detection
  MIN_STEPS_PER_DAY: 100,      // Minimum expected steps for seniors
};

interface ActivityData {
  timestamp: string;
  type: 'motion' | 'steps' | 'fall';
  value: any;
  confidence?: number;
}

export class PassiveTrackingService {
  private static instance: PassiveTrackingService;
  private isTracking: boolean = false;
  private dataBuffer: ActivityData[] = [];
  private static readonly MAX_BUFFER_SIZE = 100;
  private accelerometerSubscription: Subscription | null = null;
  private pedometerSubscription: Subscription | null = null;
  private lastPedometerReading: number = 0;
  private lastMovementTime: number = Date.now();

  private constructor() {}

  static getInstance(): PassiveTrackingService {
    if (!PassiveTrackingService.instance) {
      PassiveTrackingService.instance = new PassiveTrackingService();
    }
    return PassiveTrackingService.instance;
  }

  /**
   * Start passive tracking
   */
  async startTracking(): Promise<void> {
    if (this.isTracking) {
      console.log('[PassiveTracking] Already running');
      return;
    }

    try {
      // Request permissions
      const accelerometerAvailable = await Accelerometer.isAvailableAsync();
      const pedometerAvailable = await Pedometer.isAvailableAsync();

      console.log('[PassiveTracking] Sensors available:', {
        accelerometer: accelerometerAvailable,
        pedometer: pedometerAvailable,
      });

      // Request pedometer permissions
      if (pedometerAvailable) {
        const { status } = await Pedometer.requestPermissionsAsync();
        if (status !== 'granted') {
          console.log('[PassiveTracking] Pedometer permission denied');
        }
      }

      // Start accelerometer monitoring (low frequency to save battery)
      if (accelerometerAvailable) {
        this.startAccelerometer();
      }

      // Start pedometer tracking
      if (pedometerAvailable) {
        await this.startPedometer();
      }

      // Register background task
      await this.registerBackgroundTask();

      this.isTracking = true;
      await AsyncStorage.setItem('passive-tracking-enabled', 'true');
      
      console.log('[PassiveTracking] Started successfully');
    } catch (error) {
      console.error('[PassiveTracking] Failed to start:', error);
      throw error;
    }
  }

  /**
   * Stop passive tracking
   */
  async stopTracking(): Promise<void> {
    if (!this.isTracking) return;

    try {
      // Stop accelerometer
      if (this.accelerometerSubscription) {
        this.accelerometerSubscription.remove();
        this.accelerometerSubscription = null;
      }

      // Stop pedometer
      if (this.pedometerSubscription) {
        this.pedometerSubscription.remove();
        this.pedometerSubscription = null;
      }

      // Unregister background task
      await BackgroundFetch.unregisterTaskAsync(BACKGROUND_TASK_NAME);

      this.isTracking = false;
      await AsyncStorage.setItem('passive-tracking-enabled', 'false');
      
      console.log('[PassiveTracking] Stopped');
    } catch (error) {
      console.error('[PassiveTracking] Failed to stop:', error);
    }
  }

  /**
   * Start accelerometer monitoring
   * Detects movement and potential falls
   */
  private startAccelerometer(): void {
    // Update interval in milliseconds (1000ms = 1Hz, battery-friendly)
    Accelerometer.setUpdateInterval(1000);

    this.accelerometerSubscription = Accelerometer.addListener((data: AccelerometerMeasurement) => {
      const { x, y, z } = data;
      
      // Calculate total acceleration (magnitude)
      const magnitude = Math.sqrt(x * x + y * y + z * z);
      
      // Detect significant movement (deviation from gravity ~1G)
      const movement = Math.abs(magnitude - 1);
      
      if (movement > 0.15) {
        // Significant movement detected
        this.lastMovementTime = Date.now();
        this.bufferData({
          timestamp: new Date().toISOString(),
          type: 'motion',
          value: { x, y, z, magnitude },
        });
      }

      // Detect potential fall (sudden spike in acceleration)
      if (movement > ALERT_THRESHOLDS.FALL_DETECTION_THRESHOLD) {
        console.log('[PassiveTracking] Potential fall detected!');
        this.bufferData({
          timestamp: new Date().toISOString(),
          type: 'fall',
          value: { x, y, z, magnitude },
          confidence: 0.8,
        });
        
        // Send fall alert immediately
        this.sendFallAlert({ x, y, z, magnitude });
      }
    });
  }

  /**
   * Start pedometer (step counter)
   */
  private async startPedometer(): Promise<void> {
    try {
      // Check if pedometer is available
      const isAvailable = await Pedometer.isAvailableAsync();
      if (!isAvailable) {
        console.log('[PassiveTracking] Pedometer not available on this device - step counting disabled');
        return;
      }

      // Get initial step count
      const endTime = new Date();
      const startTime = new Date();
      startTime.setHours(0, 0, 0, 0);

      try {
        const result = await Pedometer.getStepCountAsync(startTime, endTime);
        this.lastPedometerReading = result.steps;
      } catch (stepError) {
        console.log('[PassiveTracking] Could not get daily step count, starting from 0:', stepError);
        this.lastPedometerReading = 0;
      }

      // Watch for step count changes
      this.pedometerSubscription = Pedometer.watchStepCount((result: PedometerResult) => {
        const steps = result.steps;
        const stepChange = steps - this.lastPedometerReading;
        
        if (stepChange > 0) {
          this.lastMovementTime = Date.now();
          this.bufferData({
            timestamp: new Date().toISOString(),
            type: 'steps',
            value: { steps, stepChange },
          });
        }
        
        this.lastPedometerReading = steps;
      });
    } catch (error) {
      console.log('[PassiveTracking] Pedometer setup failed - continuing without step counting:', error);
      // Continue without pedometer - don't throw
    }
  }

  /**
   * Buffer data for batch sending
   */
  private bufferData(data: ActivityData): void {
    // Cap buffer to prevent unbounded memory growth
    if (this.dataBuffer.length >= PassiveTrackingService.MAX_BUFFER_SIZE) {
      console.warn('[PassiveTracking] Buffer full, dropping oldest entry');
      this.dataBuffer.shift();
    }
    this.dataBuffer.push(data);
    
    // Send buffer when it reaches 10 items or after 5 minutes
    if (this.dataBuffer.length >= 10) {
      this.flushBuffer();
    }
  }

  /**
   * Send buffered data to backend
   */
  private async flushBuffer(): Promise<void> {
    if (this.dataBuffer.length === 0) return;

    try {
      const response = await secureFetchJSON(`${API_URL}/api/v1/activity/batch`, {
        method: 'POST',
        body: JSON.stringify({
          activities: this.dataBuffer,
        }),
      });

      if (response.ok) {
        this.dataBuffer = [];
        await AsyncStorage.setItem(LAST_SYNC_KEY, Date.now().toString());
        console.log('[PassiveTracking] Synced activities');
      }
    } catch (error) {
      console.error('[PassiveTracking] Sync failed:', error);
      // Keep buffer for retry on next flush
    }
  }

  /**
   * Register background task for periodic sync
   */
  private async registerBackgroundTask(): Promise<void> {
    try {
      // Define the background task
      TaskManager.defineTask(BACKGROUND_TASK_NAME, async () => {
        try {
          console.log('[PassiveTracking] Background task running');
          
          // Check for no-movement alert
          const hoursSinceMovement = (Date.now() - this.lastMovementTime) / (1000 * 60 * 60);
          
          if (hoursSinceMovement > ALERT_THRESHOLDS.NO_MOVEMENT_HOURS_NIGHT) {
            // Red alert - no movement for 8+ hours
            await this.sendNoMovementAlert(hoursSinceMovement, 'red');
          } else if (hoursSinceMovement > ALERT_THRESHOLDS.NO_MOVEMENT_HOURS_DAY) {
            // Yellow alert - no movement for 4+ hours (daytime)
            const hour = new Date().getHours();
            if (hour >= 6 && hour <= 22) { // Daytime hours
              await this.sendNoMovementAlert(hoursSinceMovement, 'yellow');
            }
          }

          // Flush any buffered data
          await this.flushBuffer();

          return BackgroundFetch.BackgroundFetchResult.NewData;
        } catch (error) {
          console.error('[PassiveTracking] Background task error:', error);
          return BackgroundFetch.BackgroundFetchResult.Failed;
        }
      });

      // Register with minimum interval (15 minutes on most devices)
      await BackgroundFetch.registerTaskAsync(BACKGROUND_TASK_NAME, {
        minimumInterval: 15 * 60, // 15 minutes
        stopOnTerminate: false,   // Continue after app closes
        startOnBoot: true,        // Start on device boot
      });

      console.log('[PassiveTracking] Background task registered');
    } catch (error) {
      console.error('[PassiveTracking] Failed to register background task:', error);
    }
  }

  /**
   * Send fall alert immediately
   */
  private async sendFallAlert(data: { x: number; y: number; z: number; magnitude: number }): Promise<void> {
    try {
      await secureFetchJSON(`${API_URL}/api/v1/alerts/fall`, {
        method: 'POST',
        body: JSON.stringify({
          type: 'fall',
          data,
          timestamp: new Date().toISOString(),
          confidence: 0.8,
        }),
      });
    } catch (error) {
      console.error('[PassiveTracking] Fall alert failed:', error);
    }
  }

  /**
   * Send no-movement alert
   */
  private async sendNoMovementAlert(hours: number, level: 'yellow' | 'red'): Promise<void> {
    try {
      await secureFetchJSON(`${API_URL}/api/v1/alerts/no-movement`, {
        method: 'POST',
        body: JSON.stringify({
          type: 'no_movement',
          hours,
          level,
          timestamp: new Date().toISOString(),
        }),
      });
    } catch (error) {
      console.error('[PassiveTracking] No-movement alert failed:', error);
    }
  }

  /**
   * Get tracking status
   */
  getStatus(): { isTracking: boolean; lastMovement: number; bufferSize: number } {
    return {
      isTracking: this.isTracking,
      lastMovement: this.lastMovementTime,
      bufferSize: this.dataBuffer.length,
    };
  }
}

export const passiveTracking = PassiveTrackingService.getInstance();
