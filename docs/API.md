# FreshCart API

All endpoints are under `/api/v1`. JSON amounts are integer INR paise (`100` = ₹1). Authenticated commerce endpoints require `Authorization: Bearer <access token>`. A guest shopping token can still be used for catalog, cart and wishlist APIs, but a signed-in account is required for addresses, checkout, orders and cancellations.

## Addresses

- `GET /addresses` — signed-in user's addresses, default first.
- `POST /addresses` — create address. Required: `label`, `recipientName`, `phone`, `line1`, `locality`, `city`, `state`, six-digit `postalCode`; optional `line2`, `deliveryNotes`, `isDefault`.
- `PUT /addresses/:addressId` — replace the editable address fields.
- `DELETE /addresses/:addressId` — delete an owned address. If it was default, another saved address is promoted.

Order creation snapshots the delivery address, so later address edits do not alter past orders.

## Checkout and customer orders

- `GET /checkout/quote` — recalculates current cart prices, comparison-price savings, per-product tax, delivery charge and total. It also reports whether COD or online checkout is configured. The quote is informational and recalculated again in the order transaction.
- `POST /orders/checkout` — body: `{ "addressId": "uuid", "paymentMethod": "COD" | "ONLINE" }`. No price, discount, tax or total is accepted from the client. The API checks ownership, product status and stock; atomically reserves inventory, snapshots line prices/taxes/address and clears the cart.
- `GET /orders?page=1&limit=25` — order history.
- `GET /orders/:orderId` — owned order details and delivery history.
- `POST /orders/:orderId/cancel` — only a placed COD order can be cancelled by the customer. Paid or later-stage orders require support; online cancellation is disabled to avoid cancelling while a gateway payment is still settling.
- `POST /orders/:orderId/payment` — returns the existing Razorpay payment session for an unpaid online order so checkout can be retried.
- `POST /payments/razorpay/verify` — body: `providerOrderId`, `providerPaymentId`, `signature`. The server validates the checkout HMAC and fetches the payment from Razorpay; only a captured payment with matching order, currency and amount is marked paid.

Order statuses advance only in this sequence: `PLACED → CONFIRMED → PACKED → OUT_FOR_DELIVERY → DELIVERED`. Customer cancellation is a separate `CANCELLED` status.

## Admin

Admin access requires an account whose database role has been explicitly promoted. Use `npm run db:promote-admin -- user@example.com` with the production database environment set; do not create a default admin credential.

Product create/update requests may set `taxRateBps` (integer basis points from `0` to `10000`, or `null` to use `TAX_RATE_BPS`). Configure the applicable rate for each product with the business tax adviser before accepting live orders; the template fallback is zero.

- `GET /admin/orders?page=1&limit=25&status=PLACED` — paginated queue, optional status filter.
- `GET /admin/orders/:orderId` — order/customer details.
- `PATCH /admin/orders/:orderId/status` — body `{ "status": "CONFIRMED", "note": "Optional delivery note" }`; one step at a time.
- `POST /admin/orders/:orderId/cod-payment` — mark a delivered COD order paid after staff confirms cash collection.

## Payment webhook

Configure Razorpay to call `POST https://<api-host>/api/v1/payments/webhooks/razorpay` and subscribe to `payment.captured` and `payment.failed`. The route reads the raw request bytes and verifies `X-Razorpay-Signature` before parsing the JSON, deduplicates `X-Razorpay-Event-Id`, checks amount/currency/order association, and does not mark `payment.authorized` as paid. Keep the webhook secret private.

## Account deletion

- `POST /auth/account-deletion/request` with `{ "email": "..." }` sends a time-limited email confirmation and returns an enumeration-safe response.
- `POST /auth/account-deletion/confirm` with `{ "token": "..." }` consumes the one-time token, removes account/address/cart/wishlist data and anonymizes personal delivery details on retained orders.
- `DELETE /auth/me` performs the same deletion for the signed-in app user.
