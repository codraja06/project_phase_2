import axios from 'axios';
import { env } from '../config/env';

export interface ReverseGeocodeResult {
  latitude: number;
  longitude: number;
  address: string;
  source: 'nominatim' | 'cache' | 'fallback';
  attribution?: string;
}

const cache = new Map<string, { value: ReverseGeocodeResult; expiresAt: number }>();
let lastRequestAt = 0;

const CACHE_TTL_MS = 15 * 60 * 1000;
const MIN_INTERVAL_MS = 1100; // Strictly respect Nominatim <= 1 req/sec policy.

export async function reverseGeocode(lat: number, lng: number): Promise<ReverseGeocodeResult> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new Error('Invalid coordinates');
  }
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.value, source: 'cache' };
  }

  const fallback: ReverseGeocodeResult = {
    latitude: lat,
    longitude: lng,
    address: `GPS ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
    source: 'fallback',
  };

  if (Date.now() - lastRequestAt < MIN_INTERVAL_MS) {
    return fallback;
  }

  lastRequestAt = Date.now();
  try {
    const resp = await axios.get(env.NOMINATIM_URL, {
      params: { lat, lon: lng, format: 'jsonv2', addressdetails: 1, zoom: 18 },
      headers: {
        'User-Agent': env.NOMINATIM_USER_AGENT,
        Accept: 'application/json',
      },
      timeout: 5000,
      maxRedirects: 0,
    });
    const display = typeof resp.data?.display_name === 'string' ? resp.data.display_name.trim() : '';
    if (!display) return fallback;
    const result: ReverseGeocodeResult = {
      latitude: lat,
      longitude: lng,
      address: display.slice(0, 300),
      source: 'nominatim',
      attribution: '© OpenStreetMap contributors (ODbL)',
    };
    if (cache.size > 500) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }
    cache.set(key, { value: result, expiresAt: Date.now() + CACHE_TTL_MS });
    return result;
  } catch {
    return fallback;
  }
}
