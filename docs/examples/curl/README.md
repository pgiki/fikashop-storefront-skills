# curl examples

Shell scripts for non-TypeScript integrators. Set `API_BASE` and the `PARTNER_ID` supplied for your store; these scripts deliberately do not assume partner `1` is available to you.

| Script | Phase |
| ------ | ----- |
| [smoke-test.sh](smoke-test.sh) | Bootstrap — categories + empty basket |
| [list-ranges.sh](list-ranges.sh) | Optional — public product groups (`RANGE_ID=` for detail + products) |
| [add-to-cart.sh](add-to-cart.sh) | Add product (`PRODUCT_ID`, prints the generated `SESSION_ID`) |
| [add-voucher.sh](add-voucher.sh) | Apply promo code (`VOUCHER_CODE`, reuse `SESSION_ID`) |
| [remove-voucher.sh](remove-voucher.sh) | Remove a promo code (`VOUCHER_CODE`, reuse `SESSION_ID`) |
| [shipping-quote.sh](shipping-quote.sh) | Shipping methods (`SESSION_ID` required) |
| [checkout-cod.sh](checkout-cod.sh) | Place a cash/COD order from an existing basket |
| [capture-payment.sh](capture-payment.sh) | Post-checkout capture (`REFERENCE`; Bearer optional) |
| [poll-payment-states.sh](poll-payment-states.sh) | Lightweight payment poll (`ORDER_ID`, checkout `SESSION_ID`, guest token or Bearer) |
| [hosted-checkout-create.sh](hosted-checkout-create.sh) | Optional hosted checkout — partner server creates a session (`PARTNER_CHECKOUT_KEY`, `SESSION_ID`, return URLs) |
| [hosted-checkout-verify.sh](hosted-checkout-verify.sh) | Optional hosted checkout — verify/retrieve a session server-side (`SESSION_PUBLIC_ID`, `PARTNER_CHECKOUT_KEY`) |

Typical sequence:

```bash
export API_BASE="https://api.fikashop.app"
export PARTNER_ID="YOUR_PARTNER_ID"
./smoke-test.sh
PRODUCT_ID="YOUR_PRODUCT_ID" ./add-to-cart.sh   # note SESSION_ID from output
export SESSION_ID="SID:ANON:..."
./shipping-quote.sh
```

To place COD after the basket and shipping quote, provide `BASKET_ID`, `SHIPPING_METHOD_CODE`, and the shipping address variables documented in [checkout-cod.sh](checkout-cod.sh). Keep and reuse the same `IDEMPOTENCY_KEY` only when retrying that checkout attempt. Guest checkout requires the store/deployment setting to allow it.
