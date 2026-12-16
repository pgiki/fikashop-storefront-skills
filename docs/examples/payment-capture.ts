/**
 * Post-checkout payment capture + polling.
 * GET order → POST /payments/process/{reference}/ → poll the order
 */
import { API_BASE, PARTNER_ID, shopApi, type TokenStore } from './client-setup';

type Order = {
  id: number;
  status?: string;
  payments?: Array<{
    reference: string;
    status: string;
    payment_method?: { input_fields?: Array<{ code: string; is_required?: boolean }> };
  }>;
};

const ACTIONABLE = new Set(['waiting', 'pending', 'preauth', 'error', 'failed']);
const SUCCESS = new Set(['confirmed', 'success', 'settled', 'paid']);

function safePaymentRedirect(url: string): string {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:') {
    throw new Error('Payment provider returned a non-HTTPS redirect URL.');
  }
  return parsed.toString();
}

async function loadOrder(
  orderId: number,
  sessionId: string,
  tokens?: TokenStore,
  orderToken?: string,
) {
  const res = await shopApi(`/orders/${orderId}/`, { sessionId, tokens, orderToken });
  if (!res.ok) throw new Error(`order ${orderId} failed: ${res.status}`);
  return res.json() as Promise<Order>;
}

async function capturePayment(
  reference: string,
  inputFields: Record<string, string>,
  tokens?: TokenStore,
) {
  const headers = new Headers({
    'X-Partner-Id': PARTNER_ID,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  });
  const accessToken = await tokens?.getAccessToken();
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(`${API_BASE}/payments/process/${reference}/`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ action: 'capture', input_fields: inputFields }),
  });
  const data = await res.json() as {
    status?: string;
    redirect_url?: string;
    detail?: string;
  };
  return { ok: res.ok, data };
}

async function pollPaymentStates(
  orderId: number,
  sessionId: string,
  tokens?: TokenStore,
  orderToken?: string,
  opts: { intervalMs?: number; maxAttempts?: number } = {},
) {
  const intervalMs = opts.intervalMs ?? 3000;
  const maxAttempts = opts.maxAttempts ?? 40;

  for (let i = 0; i < maxAttempts; i++) {
    const order = await loadOrder(orderId, sessionId, tokens, orderToken);
    const statuses = (order.payments ?? []).map((payment) => payment.status.toLowerCase());
    if (statuses.length > 0 && statuses.every((status) => SUCCESS.has(status))) {
      return { done: true, order };
    }
    if (statuses.length > 0 && statuses.every((status) => !ACTIONABLE.has(status))) {
      return { done: true, order };
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return { done: false };
}

async function completeOrderPayment(
  orderId: number,
  sessionId: string,
  tokens: TokenStore | undefined,
  inputFields: Record<string, string>,
  orderToken?: string,
) {
  const order = await loadOrder(orderId, sessionId, tokens, orderToken);
  const payment = order.payments?.find((p) => ACTIONABLE.has(p.status));
  if (!payment?.reference) {
    return { step: 'no_payment_needed' as const, order };
  }

  const capture = await capturePayment(payment.reference, inputFields, tokens);
  if (capture.data.status === 'redirect' && capture.data.redirect_url) {
    return { step: 'redirect' as const, url: safePaymentRedirect(capture.data.redirect_url) };
  }
  if (capture.data.status === 'error' || !capture.ok) {
    throw new Error(capture.data.detail ?? 'Payment capture failed');
  }

  await pollPaymentStates(orderId, sessionId, tokens, orderToken);
  const refreshed = await loadOrder(orderId, sessionId, tokens, orderToken);
  return { step: 'done' as const, order: refreshed };
}

export {
  capturePayment,
  completeOrderPayment,
  loadOrder,
  pollPaymentStates,
  safePaymentRedirect,
  ACTIONABLE,
  SUCCESS,
};
