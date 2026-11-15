/**
 * Frontend Logger Utility
 * Provides structured logging for React Native
 * In production, only errors are logged to avoid noise
 */

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const isDev = __DEV__;

class FrontendLogger {
  private shouldLog(level: LogLevel): boolean {
    if (!isDev) {
      return level === 'error'; // Only errors in production
    }
    return true; // All levels in development
  }

  debug(message: string, data?: any): void {
    if (this.shouldLog('debug')) {
      console.debug(`[DEBUG] ${message}`, data);
    }
  }

  info(message: string, data?: any): void {
    if (this.shouldLog('info')) {
      console.log(`[INFO] ${message}`, data);
    }
  }

  warn(message: string, data?: any): void {
    if (this.shouldLog('warn')) {
      console.warn(`[WARN] ${message}`, data);
    }
  }

  error(message: string, error?: any): void {
    // Always log errors
    const safeError = error instanceof Error 
      ? { message: error.message, stack: error.stack } 
      : error;
    console.error(`[ERROR] ${message}`, safeError);
  }
}

export const logger = new FrontendLogger();
