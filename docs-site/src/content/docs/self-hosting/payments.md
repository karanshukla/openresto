---
title: Card holds and deposits (Stripe)
description: Take a card or a deposit with online bookings to protect against no-shows, through your own Stripe account.
sidebar:
  order: 7
---

Card holds and deposits are optional and off by default. Until Stripe keys are configured, OpenResto takes no payment details and the settings are hidden from the admin. Money goes to your own Stripe account; OpenResto never sees card numbers, because guests enter them on Stripe's hosted checkout page.

Each location picks one of:

- **No card needed:** the default. Bookings work as before.
- **Card hold:** the guest saves a card with Stripe when booking. Nothing is charged. If the guest doesn't come, or cancels after the cutoff, staff can charge the no-show fee from the booking.
- **Deposit:** the guest pays when booking. Cancelling before the cutoff refunds it automatically. Otherwise staff deduct it from the bill or refund it.

The amount is a fee per guest plus an optional flat amount per booking, and can start from a minimum party size. Bookings made by staff in the admin never ask for a card.

## 1. Get your Stripe keys

In the [Stripe dashboard](https://dashboard.stripe.com/apikeys), copy the **secret key**. Use a test key (`sk_test_…`) first; switch to the live key once a test booking works end to end. A restricted key also works if it can write Checkout Sessions, Customers, PaymentIntents, PaymentMethods and Refunds.

## 2. Add the webhook

Stripe tells OpenResto when a guest has finished paying. A booking that needs a card or deposit is confirmed only when that message arrives.

1. In Stripe, open **Developers → Webhooks** and add an endpoint.
2. Set the URL to `https://<your-domain>/api/payments/stripe/webhook`.
3. Select the events `checkout.session.completed` and `checkout.session.expired`.
4. Copy the endpoint's **signing secret** (`whsec_…`).

OpenResto rejects any webhook whose signature doesn't match, and handles a retried event only once.

## 3. Add them to `.env`

```dotenv
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
```

Both must be set; if either is empty, payments stay off. Recreate the backend container so it loads them:

```bash
docker compose up -d
```

Stripe sends guests back to the booking page on your site after checkout, so make sure your [website URL](/self-hosting/domains-and-urls/) is right.

## 4. Set the policy per location

In the admin, open **Locations**, choose the location, and open **Card hold or deposit** on the **Bookings** tab. Set the mode, the amount per guest and/or flat amount, the currency (a three-letter code such as `eur`), and the cancellation cutoff in hours (24 by default).

Each booking keeps the amount and cutoff it was made under, so changing the policy later doesn't change existing bookings.

## What guests see

The booking form states the amount and the cutoff before the guest books, and the button reads **Continue to payment**. The table is held while the guest is on Stripe's page. If they leave without paying, the booking is removed once the checkout expires (about 30 minutes) and the table becomes available again. The confirmation email and the booking page repeat the policy and the amount.

Only cards are accepted. Banks may ask the guest to approve the card (3-D Secure) during checkout.

## What staff do

Open the booking in the admin. For a card hold on a no-show or a late cancellation, **Charge** takes the fee from the saved card, and **Waive fee** releases the card instead. For a deposit, **Refund deposit** returns it. Every charge, refund and waiver is recorded in the activity log. Only signed-in staff can move money; API keys can't.

A no-show charge happens without the guest present, so the bank can still ask the guest to approve it. When that happens the booking says so. Ask the guest to pay in person, or waive the fee.

## Your policy is yours

OpenResto applies the amounts and cutoff you set; it doesn't decide whether a fee is fair or allowed. Card-on-file and no-show rules vary by country and by card network. Check what applies where you trade, state the policy clearly on your site, and follow your Stripe account's terms.
