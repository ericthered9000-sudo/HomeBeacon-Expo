/**
 * Secure Auth Utility
 * 
 * Uses httpOnly cookies for authentication instead of storing tokens in AsyncStorage.
 * All API calls should go through secureFetch() to ensure credentials (cookies) are
 * included automatically. The backend sets an httpOnly cookie on login/register and
 * the auth middleware reads from cookies first, falling back to Authorization header.
 */

import { API_URL } from '../config/api';

/**
 * Secure fetch wrapper that includes credentials (cookies) with every request.
 * This ensures the httpOnly auth_token cookie is sent automatically.
 * 
 * Usage: Replace `fetch(url, options)` with `secureFetch(url, options)`
 */
export async function secureFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const secureOptions: RequestInit = {
    ...options,
    credentials: 'include',
    headers: {
      ...options.headers,
    },
  };

  return fetch(url, secureOptions);
}

/**
 * Convenience method for JSON API calls with auth cookie.
 * Automatically sets Content-Type and includes credentials.
 */
export async function secureFetchJSON(
  url: string, 
  options: RequestInit = {}
): Promise<Response> {
  const secureOptions: RequestInit = {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  };

  return fetch(url, secureOptions);
}

/**
 * Perform login - the backend sets an httpOnly cookie automatically.
 * No need to store the token in AsyncStorage.
 */
export async function login(email: string, password: string): Promise<{ success: boolean; user?: any; error?: string }> {
  try {
    const response = await secureFetchJSON(`${API_URL}/api/v1/auth/login`, {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });

    const data = await response.json();

    if (!response.ok) {
      return { success: false, error: data.error || 'Login failed' };
    }

    return { success: true, user: data.user };
  } catch (error: any) {
    return { success: false, error: error.message || 'Network error' };
  }
}

/**
 * Perform registration - the backend sets an httpOnly cookie automatically.
 * No need to store the token in AsyncStorage.
 */
export async function register(
  email: string, 
  password: string, 
  role: 'senior' | 'family',
  displayName?: string
): Promise<{ success: boolean; user?: any; error?: string; details?: any }> {
  try {
    const body: Record<string, string> = { email, password, role };
    if (displayName) {
      body.display_name = displayName;
    }
    const response = await secureFetchJSON(`${API_URL}/api/v1/auth/register`, {
      method: 'POST',
      body: JSON.stringify(body),
    });

    const data = await response.json();

    if (!response.ok) {
      return { success: false, error: data.error || 'Registration failed', details: data.details };
    }

    return { success: true, user: data.user };
  } catch (error: any) {
    return { success: false, error: error.message || 'Network error' };
  }
}

/**
 * Check if the user has an active session by calling /me.
 * The httpOnly cookie is sent automatically via secureFetch.
 */
export async function checkSession(): Promise<{ success: boolean; user?: any; error?: string }> {
  try {
    const response = await secureFetch(`${API_URL}/api/v1/auth/me`, {
      method: 'GET',
    });

    const data = await response.json();

    if (!response.ok) {
      return { success: false, error: data.error || 'Not authenticated' };
    }

    return { success: true, user: data.user };
  } catch (error: any) {
    return { success: false, error: error.message || 'Network error' };
  }
}

/**
 * Logout - calls the backend to clear the httpOnly cookie, then clears local user data.
 */
export async function logout(): Promise<void> {
  try {
    await secureFetch(`${API_URL}/api/v1/auth/logout`, {
      method: 'POST',
    });
  } catch {
    // Even if the server call fails, we still want to proceed locally
  }
}

/**
 * Delete account - uses cookie-based auth.
 */
export async function deleteAccount(): Promise<{ success: boolean; error?: string }> {
  try {
    const response = await secureFetch(`${API_URL}/api/v1/account`, {
      method: 'DELETE',
      credentials: 'include',
    });

    const data = await response.json();

    if (!response.ok) {
      return { success: false, error: data.error || 'Failed to delete account' };
    }

    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message || 'Network error' };
  }
}

/**
 * Password reset: request a reset email (bob-hb-pwreset-001).
 * Enumeration-safe by design - the backend always answers the same
 * {"ok":true} shape whether or not the account exists, so this response
 * never reveals existence.
 */
export async function requestPasswordReset(email: string): Promise<{ success: boolean; error?: string }> {
  try {
    const response = await secureFetchJSON(
      `${API_URL}/api/v1/auth/forgot`,
      {
        method: 'POST',
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return { success: false, error: data.error || 'Could not send reset request' };
    }

    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message || 'Network error' };
  }
}

/**
 * Password reset: set the new password using the emailed single-use code.
 * Same password policy as registration is enforced server-side.
 */
export async function resetPassword(
  token: string,
  newPassword: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const response = await secureFetchJSON(
      `${API_URL}/api/v1/auth/reset`,
      {
        method: 'POST',
        body: JSON.stringify({ token: token.trim(), new_password: newPassword }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return { success: false, error: data.error || 'Password reset failed' };
    }

    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message || 'Network error' };
  }
}