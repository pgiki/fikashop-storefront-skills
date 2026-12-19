/**
 * Partner-server hosted checkout flow.
 *
 * 1. Create a hosted session from the shopper's existing Session-Id.
 * 2. Redirect the browser to session.url (?token=…).
 * 3. Retrieve the session server-side and fulfill only when payment_status === 'paid'.
 *
 * The partner checkout key stays on your server. The hosted capability belongs
 * only to the hosted page (sent as X-Hosted-Checkout-Token) — never log it or
 * send it to /payments/process/.
 */

export type HostedCheckoutConfig = {
  apiBase: string;
  partnerId: string;
  /** sk_fika_{test|live}_… — server-side only; created in FikaShop Admin/Mobile → API keys (shown once) or supplied by the FikaShop operator. */
  partnerCheckoutKey: string;
  /** Optional platform API key when ApiGatewayMiddleWare is enabled. */
  platformApiKey?: string;
  /** Existing shopper Session-Id that owns the open partner basket. */
  sessionId: string;
};

export type CreateHostedSessionInput = {
  successUrl: string;
  cancelUrl: string;
  failureUrl?: string;
  clientReferenceId?: string;
  metadata?: Record<string, string>;
  customerEmail?: string;
  customerName?: string;
  customerPhone?: string;
  expiresIn?: number;
  idempotencyKey: string;
};

export type HostedCheckoutSession = {
  id: string;
  object: 'checkout.session';
  status: 'open' | 'payment_failed' | 'complete' | 'cancelled' | 'expired';
  payment_status: 'unpaid' | 'processing' | 'failed' | 'paid';
  amount_total: string;
  currency: string;
  client_reference_id?: string | null;
  metadata?: Record<string, string>;
  customer_email?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  basket_id: number;
  order_id?: number | null;
  order_number?: string | null;
  retryable: boolean;
  success_url: string;
  cancel_url: string;
  failure_url?: string | null;
  expires_at: string;
  created_at?: string;
  url?: string;
  basket?: Record<string, unknown>;
  partner?: Record<string, unknown>;
};

function partnerHeaders(config: HostedCheckoutConfig): Record<string, string> {
  if (!config.partnerCheckoutKey) {
    throw new Error('Set the server-side partner checkout key created in FikaShop Admin/Mobile → API keys (or supplied by FikaShop).');
  }
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Partner-Checkout-Key': config.partnerCheckoutKey,
    'X-Partner-Id': config.partnerId,
  };
  if (config.platformApiKey) headers.Authorization = `Api-Key ${config.platformApiKey}`;
  return headers;
}

async function createHostedCheckoutSession(
  config: HostedCheckoutConfig,
  input: CreateHostedSessionInput,
): Promise<HostedCheckoutSession> {
  const body: Record<string, unknown> = {
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
  };
  if (input.failureUrl) body.failure_url = input.failureUrl;
  if (input.clientReferenceId) body.client_reference_id = input.clientReferenceId;
  if (input.metadata) body.metadata = input.metadata;
  if (input.customerEmail) body.customer_email = input.customerEmail;
  if (input.customerName) body.customer_name = input.customerName;
  if (input.customerPhone) body.customer_phone = input.customerPhone;
  if (input.expiresIn != null) body.expires_in = input.expiresIn;

  const res = await fetch(`${config.apiBase}/shop/api/checkout/sessions/`, {
    method: 'POST',
    headers: {
      ...partnerHeaders(config),
      'Content-Type': 'application/json',
      'Session-Id': config.sessionId,
      'Idempotency-Key': input.idempotencyKey,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`Hosted session create failed (${res.status}): ${await res.text()}`);
  }
  return res.json() as Promise<HostedCheckoutSession>;
}

async function retrieveHostedCheckoutSession(
  config: HostedCheckoutConfig,
  sessionId: string,
): Promise<HostedCheckoutSession> {
  const res = await fetch(
    `${config.apiBase}/shop/api/checkout/sessions/${encodeURIComponent(sessionId)}/`,
    { headers: partnerHeaders(config) },
  );
  if (!res.ok) {
    throw new Error(`Hosted session retrieve failed (${res.status}): ${await res.text()}`);
  }
  return res.json() as Promise<HostedCheckoutSession>;
}

async function expireHostedCheckoutSession(
  config: HostedCheckoutConfig,
  sessionId: string,
): Promise<HostedCheckoutSession> {
  const res = await fetch(
    `${config.apiBase}/shop/api/checkout/sessions/${encodeURIComponent(sessionId)}/expire/`,
    { method: 'POST', headers: partnerHeaders(config) },
  );
  if (!res.ok) {
    throw new Error(`Hosted session expire failed (${res.status}): ${await res.text()}`);
  }
  return res.json() as Promise<HostedCheckoutSession>;
}

/**
 * Hosted-page helpers. Call these only from the page that received ?token=…
 * from session.url; keep the capability in X-Hosted-Checkout-Token.
 */
async function resolveHostedSessionForPage(
  apiBase: string,
  capability: string,
  accessToken?: string,
): Promise<HostedCheckoutSession> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Hosted-Checkout-Token': capability,
  };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const res = await fetch(`${apiBase}/shop/api/checkout/sessions/resolve/`, { headers });
  if (!res.ok) {
    throw new Error(`Hosted session resolve failed (${res.status})`);
  }
  return res.json() as Promise<HostedCheckoutSession>;
}

async function fetchHostedPaymentStatus(
  apiBase: string,
  capability: string,
  accessToken?: string,
): Promise<HostedCheckoutSession> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Hosted-Checkout-Token': capability,
  };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const res = await fetch(`${apiBase}/shop/api/checkout/sessions/payment-status/`, { headers });
  if (!res.ok) {
    throw new Error(`Hosted payment status failed (${res.status})`);
  }
  return res.json() as Promise<HostedCheckoutSession>;
}

/**
 * Partner-side return URL substitution (mirrors what the hosted page does with
 * the stored templates). Values are URL-encoded; if none of the three
 * placeholders is present, session_id/status/order_id query params are appended.
 */
function buildPartnerReturnUrl(
  template: string,
  session: Pick<HostedCheckoutSession, 'id' | 'order_id' | 'order_number'>,
  outcome: 'success' | 'cancelled' | 'expired' | 'failure',
): string {
  const replacements: Record<string, string> = {
    CHECKOUT_SESSION_ID: session.id,
    ORDER_ID: session.order_id == null ? '' : String(session.order_id),
    ORDER_NUMBER: session.order_number ?? '',
  };
  let usedTemplate = false;
  let target = template.trim();
  for (const [key, value] of Object.entries(replacements)) {
    const placeholder = `{${key}}`;
    if (!target.includes(placeholder)) continue;
    target = target.split(placeholder).join(encodeURIComponent(value));
    usedTemplate = true;
  }
  const url = new URL(target);
  if (!usedTemplate) {
    url.searchParams.set('session_id', session.id);
    url.searchParams.set('status', outcome);
    if (session.order_id != null) url.searchParams.set('order_id', String(session.order_id));
  }
  return url.toString();
}

export {
  buildPartnerReturnUrl,
  createHostedCheckoutSession,
  expireHostedCheckoutSession,
  fetchHostedPaymentStatus,
  resolveHostedSessionForPage,
  retrieveHostedCheckoutSession,
};
