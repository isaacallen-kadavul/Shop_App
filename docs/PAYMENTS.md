# Payment integration

FreshCart uses a server-created Razorpay Order and the official Flutter checkout plugin. The app sends only the gateway's public key, provider order ID, amount and currency to the checkout SDK. The backend uses the private key to create/check provider orders and verify payments. FreshCart never collects or sends raw card number, CVV, UPI PIN or banking credentials.

The Flutter success callback is treated as untrusted input. The API validates the `HMAC-SHA256(order_id|payment_id, key_secret)` signature, fetches that payment over the authenticated server-to-server Razorpay API, compares provider order/amount/currency and requires a captured payment. The separately configured webhook is validated with an HMAC over the original raw body and is the asynchronous reconciliation path. Events are deduplicated. Authorized/failed/client-only results do not mark an order paid.

## Configuration

Keep `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` blank in examples and local templates. In production:

1. Create separate Razorpay test/live credentials through the merchant dashboard.
2. Set `PAYMENT_GATEWAY=razorpay` only after configuring test credentials in the backend host's secret store. The key ID must use the `rzp_test_` prefix for test mode.
3. Keep `RAZORPAY_LIVE_ENABLED=false`. A key beginning `rzp_live_` is ignored unless this second switch is explicitly set to `true`; production environment validation also requires explicit HTTPS, mail, tax, delivery and payment settings.
4. Configure `https://<API_DOMAIN>/api/v1/payments/webhooks/razorpay` and the same webhook secret in the hosting secret store. Subscribe to `payment.captured` and `payment.failed`.
5. Keep `PAYMENT_COD_ENABLED=false` until COD operations, delivery coverage and cash reconciliation are ready. Turn it on only if the business supports COD.
6. Test test-mode orders, failed/cancelled/captured payment flows, abandoned checkout expiry, late-capture full refunds, duplicate/retried webhooks, and mismatched amount/order callbacks before switching to live mode.

Online checkout inventory is held for `ONLINE_PAYMENT_RESERVATION_MINUTES` (default 30). Before release, the backend asks Razorpay for payment attempts and leaves stock reserved while any attempt is unsettled. If a verified capture arrives after the local order expires, fulfillment remains cancelled and a full normal refund is queued. Refund requests use Razorpay's `X-Refund-Idempotency` with a stable per-payment key and the worker reconciles pending refund state from Razorpay. A provider refund reported as failed is surfaced as `REFUND_FAILED` for operations to review. Each API instance runs the periodic maintenance loop; database state guards prevent double stock restoration and Razorpay idempotency protects concurrent refund retries. High-volume deployments can move this loop to a dedicated worker.

The Razorpay SDK may display supported payment methods (cards, UPI, netbanking or wallets) according to the merchant account and region. These are handled inside the gateway checkout. Google Play Billing is not used for physical grocery purchases; review the current Play payments policy before adding digital purchases.

Provider references: [Razorpay Flutter plugin events/options](https://razorpay.com/docs/payments/payment-gateway/flutter-integration/standard/payment-methods/api/), [Razorpay server-side order and checkout flow](https://razorpay.com/docs/payments/payment-gateway/flutter-integration/standard/integration-steps/), and [webhook signature validation](https://razorpay.com/docs/webhooks/validate-test/).

The customer app blocks cancellation of paid online orders. Customer-initiated refunds of otherwise valid paid orders still require support handling; the automated refund queue covers only a captured payment whose inventory reservation expired.
