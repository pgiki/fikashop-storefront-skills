/**
 * Minimal fetch client for the storefront examples.
 *
 * Replace API_BASE, PARTNER_ID, and (if using login) OIDC_CLIENT_ID with the
 * values supplied for your integration. Frameworks expose public environment
 * variables differently; inject those values here rather than assuming
 * `process.env` exists in browser/native code. Placeholders fail fast with a
 * clear error instead of silently calling the wrong store/currency.
 */
const API_BASE = 'https://api.fikashop.app';
const PARTNER_ID = 'YOUR_PARTNER_ID';
// Optional display currency (e.g. 'USD'). Leave unset to render base-currency
// amounts; never hard-code a list — supported codes come from
// GET /checkout/payment-methods/currencies/. Only set after the shopper picks one.
const CURRENCY: string | undefined = undefined;
const OIDC_ISS = 'https://oidc.fikachu.com';
const OIDC_CLIENT_ID = 'YOUR_PUBLIC_OIDC_CLIENT_ID';
const SESSION_STORAGE_KEY = 'fikashop_session_id';

function assertConfigured(): void {
  if (!PARTNER_ID || PARTNER_ID === 'YOUR_PARTNER_ID') {
    throw new Error(
      'Set PARTNER_ID to the store numeric ID or code supplied for your integration ' +
        '(the examples ship with a YOUR_PARTNER_ID placeholder).',
    );
  }
}

/**
 * Append `?partner={PARTNER_ID}` (or `&partner=…`) to a shop path.
 * Required on catalogue/shipping/payment-method/checkout calls: the
 * X-Partner-Id header alone does not filter GET /products/ or /ranges/.
 */
function withPartnerQuery(path: string): string {
  assertConfigured();
  const separator = path.includes('?') ? '&' : '?';
  return `${path}${separator}partner=${encodeURIComponent(PARTNER_ID)}`;
}

type TokenStore = {
  getAccessToken: () => string | null | Promise<string | null>;
  getRefreshToken: () => string | null | Promise<string | null>;
  setTokens: (access: string, refresh?: string) => void | Promise<void>;
  clear: () => void | Promise<void>;
};

type SessionStorageLike = {
  getItem: (key: string) => string | null | Promise<string | null>;
  setItem: (key: string, value: string) => void | Promise<void>;
};

type ShopRequestInit = RequestInit & {
  sessionId: string;
  tokens?: TokenStore;
  orderToken?: string;
};

function browserSessionStorage(): SessionStorageLike {
  if (typeof window === 'undefined' || !window.localStorage) {
    throw new Error('Provide a persistent SessionStorageLike adapter in this environment.');
  }
  return window.localStorage;
}

function apiHostname(baseUrl: string): string {
  return new URL(baseUrl).hostname;
}

async function loadOrCreateSessionId(
  baseUrl = API_BASE,
  authType: 'ANON' | 'AUTH' = 'ANON',
  storage: SessionStorageLike = browserSessionStorage(),
): Promise<string> {
  const hostname = apiHostname(baseUrl);
  const stored = await storage.getItem(SESSION_STORAGE_KEY);
  if (stored && stored.includes(`:${hostname}:`)) {
    if (authType === 'AUTH' && stored.startsWith('SID:ANON:')) {
      const upgraded = stored.replace('SID:ANON:', 'SID:AUTH:');
      await storage.setItem(SESSION_STORAGE_KEY, upgraded);
      return upgraded;
    }
    return stored;
  }

  const uuid = globalThis.crypto?.randomUUID?.();
  if (!uuid) {
    throw new Error('crypto.randomUUID is unavailable; provide a UUID v4 implementation.');
  }
  const sessionId = `SID:${authType}:${hostname}:${uuid}`;
  await storage.setItem(SESSION_STORAGE_KEY, sessionId);
  return sessionId;
}

let refreshInFlight: Promise<string | null> | null = null;

async function refreshAccessToken(tokens: TokenStore): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  if (!OIDC_CLIENT_ID || OIDC_CLIENT_ID === 'YOUR_PUBLIC_OIDC_CLIENT_ID') {
    throw new Error('Set OIDC_CLIENT_ID to the public client id supplied for your integration.');
  }

  refreshInFlight = (async () => {
    const refresh = await tokens.getRefreshToken();
    if (!refresh) return null;
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refresh,
      client_id: OIDC_CLIENT_ID,
    });
    const res = await fetch(`${OIDC_ISS}/token/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!res.ok) {
      await tokens.clear();
      return null;
    }
    const data = (await res.json()) as { access_token: string; refresh_token?: string };
    await tokens.setTokens(data.access_token, data.refresh_token ?? refresh);
    return data.access_token;
  })();

  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

async function shopApi(path: string, options: ShopRequestInit): Promise<Response> {
  assertConfigured();
  const headers = new Headers(options.headers);
  headers.set('X-Partner-Id', PARTNER_ID);
  if (CURRENCY) headers.set('X-Currency', CURRENCY);
  headers.set('Session-Id', options.sessionId);
  headers.set('Accept', 'application/json');
  if (options.orderToken) headers.set('X-Order-Token', options.orderToken);
  const access = await options.tokens?.getAccessToken();
  if (access) headers.set('Authorization', `Bearer ${access}`);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const url = `${API_BASE}/shop/api${path.startsWith('/') ? path : `/${path}`}`;
  const request = { ...options, headers };
  delete (request as Partial<ShopRequestInit>).sessionId;
  delete (request as Partial<ShopRequestInit>).tokens;
  delete (request as Partial<ShopRequestInit>).orderToken;

  let res = await fetch(url, request);
  if (res.status === 401 && options.tokens) {
    const newAccess = await refreshAccessToken(options.tokens);
    if (newAccess) {
      headers.set('Authorization', `Bearer ${newAccess}`);
      res = await fetch(url, request);
    }
  }
  return res;
}

async function startSession(sessionId: string, tokens: TokenStore) {
  const res = await shopApi('/start-session/', { sessionId, tokens });
  if (!res.ok) throw new Error(`start-session failed: ${res.status}`);
  return res.json() as Promise<{
    user: Record<string, unknown>;
    basket_id: number;
    baskets: Array<Record<string, unknown>>;
  }>;
}

export {
  API_BASE,
  PARTNER_ID,
  loadOrCreateSessionId,
  shopApi,
  startSession,
  withPartnerQuery,
  type SessionStorageLike,
  type TokenStore,
};
