// Direct PLAUD API client — authenticates via email/password,
// calls /device/sn-sign to obtain the SN signature needed for BLE pre-handshake.

import AsyncStorage from '@react-native-async-storage/async-storage';

const API_URLS = {
  US: 'https://api.plaud.ai',
  EU: 'https://api-euc1.plaud.ai',
};

const TOKEN_KEY = 'plaud_auth_token';
const REGION_KEY = 'plaud_api_region';

export interface PlaudAuthState {
  token: string | null;
  region: 'US' | 'EU';
}

// TODO: Remove hardcoded token — replace with login screen
let cachedToken: string | null =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIzM2JlNDQ5MDU3ZGE0YjkxODA2MTQ3ZjkyOGI5YmMyZiIsImF1ZCI6IiIsImV4cCI6MTgwMDIwNzYwMywiaWF0IjoxNzc0Mjg3NjAzLCJjbGllbnRfaWQiOiJ3ZWIiLCJyZWdpb24iOiJhd3M6ZXUtY2VudHJhbC0xIn0.dGBnVgjLsd_y5r7JvcQv57h1DlaQsUWGrkASyOgiLp8';
let cachedRegion: 'US' | 'EU' = 'EU';

function getBaseUrl(): string {
  return API_URLS[cachedRegion];
}

export const PlaudAPI = {
  /**
   * Load saved auth state from storage.
   */
  async loadAuth(): Promise<PlaudAuthState> {
    const [token, region] = await Promise.all([
      AsyncStorage.getItem(TOKEN_KEY),
      AsyncStorage.getItem(REGION_KEY),
    ]);
    cachedToken = token;
    cachedRegion = (region as 'US' | 'EU') || 'EU';
    return {token: cachedToken, region: cachedRegion};
  },

  /**
   * Login with email and password.
   * Tries the current region first, follows redirects if needed.
   */
  async login(
    email: string,
    password: string,
  ): Promise<{success: boolean; error?: string}> {
    for (const region of [cachedRegion, cachedRegion === 'EU' ? 'US' : 'EU'] as const) {
      const url = `${API_URLS[region]}/auth/access-token`;
      console.log(`[PlaudAPI] Trying login at ${url}`);

      const body = `username=${encodeURIComponent(email)}&password=${encodeURIComponent(password)}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body,
      });

      const data = await resp.json();

      // Handle region redirect
      if (data.status === -302 && data.data?.domains?.api) {
        const redirectDomain = data.data.domains.api;
        const redirectRegion = redirectDomain.includes('euc1') ? 'EU' : 'US';
        console.log(`[PlaudAPI] Redirected to ${redirectRegion}`);
        cachedRegion = redirectRegion;
        continue;
      }

      if (data.status === 0 && data.access_token) {
        cachedToken = data.access_token;
        cachedRegion = region;
        await AsyncStorage.setItem(TOKEN_KEY, cachedToken!);
        await AsyncStorage.setItem(REGION_KEY, cachedRegion);
        console.log('[PlaudAPI] Login successful');
        return {success: true};
      }

      return {success: false, error: data.msg || 'Login failed'};
    }

    return {success: false, error: 'Login failed on all regions'};
  },

  /**
   * Login with an existing Bearer token (e.g. from web.plaud.ai).
   */
  async loginWithToken(
    token: string,
    region: 'US' | 'EU' = 'EU',
  ): Promise<{success: boolean; error?: string}> {
    cachedRegion = region;
    const url = `${API_URLS[region]}/user/me`;
    const resp = await fetch(url, {
      headers: {Authorization: `bearer ${token}`},
    });
    const data = await resp.json();
    if (data.status === 0) {
      cachedToken = token;
      await AsyncStorage.setItem(TOKEN_KEY, token);
      await AsyncStorage.setItem(REGION_KEY, region);
      return {success: true};
    }
    return {success: false, error: 'Invalid token'};
  },

  /**
   * Get the SN signature for BLE pre-handshake.
   */
  async getSnSignature(
    serialNumber: string,
    rsaPublicKeyPem?: string,
  ): Promise<string> {
    if (!cachedToken) {
      throw new Error('Not authenticated — login first');
    }

    const url = `${getBaseUrl()}/device/sn-sign`;
    console.log(`[PlaudAPI] Requesting SN signature for ${serialNumber}`);

    const body: any = {sns: [serialNumber]};
    if (rsaPublicKeyPem) {
      // Include RSA public key — the server may include it in the signed payload
      const pubKeyBase64 = rsaPublicKeyPem
        .replace(/-----BEGIN PUBLIC KEY-----/, '')
        .replace(/-----END PUBLIC KEY-----/, '')
        .replace(/\r?\n/g, '');
      body.public_key_base64 = pubKeyBase64;
    }

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `bearer ${cachedToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const data = await resp.json();
    if (data.status === 0 && data.data?.signature?.[serialNumber]) {
      const sig = data.data.signature[serialNumber];
      console.log(`[PlaudAPI] Got SN signature (${sig.length} chars)`);
      return sig;
    }

    throw new Error(`SN sign failed: ${data.msg || JSON.stringify(data)}`);
  },

  /**
   * Get user info.
   */
  async getUserInfo(): Promise<any> {
    if (!cachedToken) return null;
    const resp = await fetch(`${getBaseUrl()}/user/me`, {
      headers: {Authorization: `bearer ${cachedToken}`},
    });
    const data = await resp.json();
    return data.status === 0 ? data.data_user : null;
  },

  /**
   * Get device list.
   */
  async getDevices(): Promise<any[]> {
    if (!cachedToken) return [];
    const resp = await fetch(`${getBaseUrl()}/device/list`, {
      headers: {Authorization: `bearer ${cachedToken}`},
    });
    const data = await resp.json();
    return data.status === 0 ? data.data_devices || [] : [];
  },

  /**
   * Check if authenticated.
   */
  isAuthenticated(): boolean {
    return !!cachedToken;
  },

  /**
   * Logout.
   */
  async logout(): Promise<void> {
    cachedToken = null;
    await AsyncStorage.removeItem(TOKEN_KEY);
  },

  /**
   * Parse the device serial number from BLE advertisement manufacturer data.
   * For Note Pro (project 881): SN is at bytes 9-16 as uppercase hex.
   */
  parseSerialNumber(manufacturerData: Uint8Array): string {
    if (manufacturerData.length < 17) return '';
    // SN bytes start at index 9, length 8
    const snBytes = manufacturerData.slice(9, 17);
    return Array.from(snBytes)
      .map(b => b.toString(16).padStart(2, '0').toUpperCase())
      .join('');
  },
};
