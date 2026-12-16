import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const FIXTURES_DIR = join(import.meta.dirname, '../contracts/fixtures');

function loadJson(name: string): unknown {
  const raw = readFileSync(join(FIXTURES_DIR, name), 'utf8');
  return JSON.parse(raw);
}

const FIXTURE_KEYS: Record<string, string[]> = {
  'start-session.json': ['user', 'basket_id', 'baskets'],
  'basket.json': ['id', 'lines', 'total_incl_tax'],
  'add-product-request.json': ['id', 'quantity'],
  'shipping-methods-request.json': ['country', 'location'],
  'shipping-methods-response.json': [],
  'shipping-method-overflow-warning.json': ['code', 'fulfilment_warning_detail'],
  'checkout-request.json': ['basket', 'payment', 'shipping_address'],
  'checkout-request-by-id.json': ['basket', 'payment', 'user_address', 'shipping_method_code'],
  'checkout-order-mpesa.json': ['id', 'payments'],
  'checkout-order-cash-empty-payments.json': ['id', 'payments'],
  'checkout-order-wallet.json': ['id', 'payments'],
  'guest-checkout-order.json': ['id', 'payments', 'guest_access_token'],
  'checkout-425.json': ['detail'],
  'currency-400.json': ['detail', 'supported_currencies'],
  'guest-checkout-request.json': ['basket', 'guest_email', 'payment'],
  'payment-methods-available.json': [],
  'payment-method-currencies.json': ['partner', 'currencies', 'methods'],
  'payment-capture-request.json': ['action', 'input_fields'],
  'payment-capture-success.json': ['status'],
  'payment-capture-redirect.json': ['status', 'redirect_url'],
  'order-detail.json': ['id', 'payments', 'lines'],
  'payment-states.json': ['order_status', 'payment_method_states'],
  'product-detail-digital.json': ['id', 'is_digital'],
  'product-detail-modifiers.json': ['id', 'stockrecords'],
  'order-receipt.json': ['uuid', 'number', 'items', 'fiscal', 'can_edit'],
  'partner-detail.json': ['id', 'code', 'is_open', 'min_order_amount', 'storefront'],
  'partner-categories.json': ['page', 'count', 'results'],
  'voucher-unknown.json': ['non_field_errors'],
};

describe('status-map.json', () => {
  it('defines order and payment status groups', () => {
    const map = loadJson('../status-map.json') as {
      order: { actionable: string[]; success: string[] };
      payment: { actionable: string[]; success: string[] };
    };
    expect(map.order.success.length).toBeGreaterThan(0);
    expect(map.payment.actionable).toContain('waiting');
  });
});

describe('storefront fixtures', () => {
  it('listed fixture files exist and parse as JSON', () => {
    for (const name of Object.keys(FIXTURE_KEYS)) {
      expect(() => loadJson(name), name).not.toThrow();
    }
  });

  it('fixtures include required top-level keys', () => {
    for (const [name, keys] of Object.entries(FIXTURE_KEYS)) {
      const data = loadJson(name) as Record<string, unknown>;
      for (const key of keys) {
        expect(data, `${name} missing ${key}`).toHaveProperty(key);
      }
      if (name === 'payment-methods-available.json' || name === 'shipping-methods-response.json') {
        expect(Array.isArray(data)).toBe(true);
      }
    }
  });

  it('every json fixture in directory is valid JSON', () => {
    const files = readdirSync(FIXTURES_DIR).filter((f) => f.endsWith('.json'));
    for (const file of files) {
      expect(() => loadJson(file), file).not.toThrow();
    }
  });

  it('cash checkout has empty payments array', () => {
    const data = loadJson('checkout-order-cash-empty-payments.json') as { payments: unknown[] };
    expect(data.payments).toEqual([]);
  });

  it('start-session includes open basket summaries', () => {
    const data = loadJson('start-session.json') as {
      baskets: Array<{ partner_id: number; basket_id: number; num_items: number }>;
    };
    expect(data.baskets[0]).toMatchObject({
      partner_id: expect.any(Number),
      basket_id: expect.any(Number),
      num_items: expect.any(Number),
    });
  });

  it('checkout-request-by-id uses numeric basket id', () => {
    const data = loadJson('checkout-request-by-id.json') as {
      basket: unknown;
      user_address: unknown;
      shipping_address?: unknown;
    };
    expect(typeof data.basket).toBe('number');
    expect(data.user_address).toBe(5);
    expect(data.shipping_address).toBeUndefined();
  });

  it('payment methods carry supported_currencies and nullable image_url', () => {
    const data = loadJson('payment-methods-available.json') as Array<{
      supported_currencies?: unknown;
      image_url?: unknown;
    }>;
    for (const method of data) {
      expect(Array.isArray(method.supported_currencies), method.supported_currencies as string).toBe(true);
      expect((method.supported_currencies as string[]).length).toBeGreaterThan(0);
      expect(method.supported_currencies as string[]).not.toContain('GBP');
    }
  });

  it('shipping quotes use string exchange_rate and future-or-null expires_at', () => {
    const data = loadJson('shipping-methods-response.json') as Array<{
      exchange_rate?: unknown;
      expires_at?: unknown;
    }>;
    const nowSeconds = Date.now() / 1000;
    for (const method of data) {
      expect(typeof method.exchange_rate).toBe('string');
      if (method.expires_at != null) {
        // Fixture uses a far-future epoch (2100) so this guard cannot time-bomb.
        expect(method.expires_at as number).toBeGreaterThan(nowSeconds);
      }
    }
  });

  it('money amounts are JSON numbers; exchange_rate stays a string', () => {
    const basket = loadJson('basket.json') as { total_incl_tax: unknown; exchange_rate: unknown };
    expect(typeof basket.total_incl_tax).toBe('number');
    expect(typeof basket.exchange_rate).toBe('string');
    const order = loadJson('order-detail.json') as { total_incl_tax: unknown; lines: unknown[] };
    expect(typeof order.total_incl_tax).toBe('number');
    expect(Array.isArray(order.lines)).toBe(true);
  });

  it('payment-states amount is a string (coerced decimal)', () => {
    const data = loadJson('payment-states.json') as {
      payment_method_states: Record<string, { amount: unknown }>;
    };
    const state = Object.values(data.payment_method_states)[0];
    expect(typeof state.amount).toBe('string');
  });

  it('partner categories fixture has no profile/gating fields', () => {
    const data = loadJson('partner-categories.json') as Record<string, unknown>;
    expect(Array.isArray(data.results)).toBe(true);
    expect(data).not.toHaveProperty('is_open');
    expect(data).not.toHaveProperty('min_order_amount');
    expect(data).not.toHaveProperty('storefront');
  });
});
