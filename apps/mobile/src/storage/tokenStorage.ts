import * as Keychain from 'react-native-keychain';

const AUTH_SERVICE = 'com.spendwise.auth.jwt';
const TOKEN_USERNAME = 'spendwise_session';

export interface StoredSessionTokens {
  token: string;
  refreshToken: string | null;
}

export async function saveSessionTokens(
  token: string,
  refreshToken: string | null,
): Promise<void> {
  const payload = JSON.stringify({ token, refreshToken });
  await Keychain.setGenericPassword(TOKEN_USERNAME, payload, {
    service: AUTH_SERVICE,
    accessible: Keychain.ACCESSIBLE.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
}

export async function saveAuthToken(token: string): Promise<void> {
  await saveSessionTokens(token, null);
}

export async function loadSessionTokens(): Promise<StoredSessionTokens | null> {
  const credentials = await Keychain.getGenericPassword({
    service: AUTH_SERVICE,
  });
  if (!credentials || !credentials.password) {
    return null;
  }

  try {
    const parsed = JSON.parse(credentials.password) as Partial<StoredSessionTokens>;
    if (typeof parsed.token === 'string' && parsed.token.length > 0) {
      return {
        token: parsed.token,
        refreshToken:
          typeof parsed.refreshToken === 'string' ? parsed.refreshToken : null,
      };
    }
  } catch {
    // Backward compatibility with plain JWT string from Phase 2
    return {
      token: credentials.password,
      refreshToken: null,
    };
  }

  return null;
}

export async function loadAuthToken(): Promise<string | null> {
  const session = await loadSessionTokens();
  return session?.token ?? null;
}

export async function clearAuthToken(): Promise<void> {
  await Keychain.resetGenericPassword({
    service: AUTH_SERVICE,
  });
}
