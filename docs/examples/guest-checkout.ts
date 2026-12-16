/**
 * Guest checkout when storefront.allow_anonymous_checkout is enabled.
 * POST /shop/api/checkout/ with SID:ANON session only.
 */
import { PARTNER_ID, shopApi } from './client-setup';

async function guestCheckout(
  sessionId: string,
  basketId: number,
  shippingMethodCode: string,
  shippingAddress: Record<string, unknown>,
  idempotencyKey: string,
  guestEmail?: string,
) {
  const body = {
    basket: basketId,
    ...(guestEmail ? { guest_email: guestEmail } : {}),
    shipping_method_code: shippingMethodCode,
    shipping_address: shippingAddress,
    payment: {
      cash: {
        enabled: true,
        variant: 'cash',
        input_fields: {},
      },
    },
  };

  const res = await shopApi(`/checkout/?partner=${PARTNER_ID}`, {
    method: 'POST',
    sessionId,
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.json();
    throw new Error(JSON.stringify(err));
  }

  const order = await res.json() as {
    id: number;
    payments?: unknown[];
    guest_access_token?: string;
  };
  return {
    order,
    needsPayment: (order.payments?.length ?? 0) > 0,
    guestAccessToken: order.guest_access_token,
  };
}

export { guestCheckout };
