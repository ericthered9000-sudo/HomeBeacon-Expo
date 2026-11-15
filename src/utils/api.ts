/**
 * API Utilities with Retry Logic
 * Handles transient network failures with exponential backoff
 */

import { API_URL, API_VERSION } from '../config/api';

/**
 * Build API URL with version prefix
 */
export function buildApiUrl(path: string): string {
  // If path already starts with /api, ensure it has version
  if (path.startsWith('/api/')) {
    return `${API_URL}${path}`;
  }
  // Otherwise prepend version
  return `${API_URL}/api/${API_VERSION}${path}`;
}

/**
 * Fetch with automatic retry for server errors (5xx)
 * Uses exponential backoff: 1s, 2s, 4s delays
 */
export async function fetchWithRetry(
  url: string,
  options: RequestInit,
  maxRetries = 3
): Promise<Response> {
  let lastError: Error | null = null;

  for (let i = 0; i < maxRetries; i++) {
    try {
      const response = await fetch(url, options);

      // Don't retry client errors (4xx) - they won't succeed on retry
      if (response.status < 500) {
        return response;
      }

      // Server error (5xx), retry with backoff
      lastError = new Error(`Server error: ${response.status}`);

      if (i < maxRetries - 1) {
        const delay = 1000 * Math.pow(2, i); // Exponential backoff: 1s, 2s, 4s
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    } catch (error: any) {
      lastError = error;

      if (i < maxRetries - 1) {
        const delay = 1000 * Math.pow(2, i);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }

  throw lastError || new Error('Request failed after retries');
}

/**
 * Safe JSON parse - returns null on error instead of throwing
 */
export async function safeJsonParse(response: Response): Promise<any | null> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * Check if response is successful and has JSON content
 */
export function isJsonResponse(response: Response): boolean {
  const contentType = response.headers.get('content-type');
  return response.ok && (contentType ? contentType.includes('application/json') : false);
}
