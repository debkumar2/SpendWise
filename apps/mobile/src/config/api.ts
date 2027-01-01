import { Platform } from 'react-native';
import { API_V1_PREFIX } from '@spendwise/shared';

export const PRODUCTION_API_ORIGIN = 'https://spendwise-api-vrbq.onrender.com';

const LOCAL_DEV_API_ORIGIN = Platform.select({
  android: 'http://10.0.2.2:4000',
  default: 'http://localhost:4000',
});

export const DEFAULT_API_ORIGIN =
  typeof __DEV__ !== 'undefined' && __DEV__
    ? LOCAL_DEV_API_ORIGIN
    : PRODUCTION_API_ORIGIN;

export function buildApiBaseUrl(origin: string = DEFAULT_API_ORIGIN): string {
  const trimmed = origin.trim().replace(/\/+$/, '');
  return trimmed.endsWith(API_V1_PREFIX) ? trimmed : `${trimmed}${API_V1_PREFIX}`;
}
