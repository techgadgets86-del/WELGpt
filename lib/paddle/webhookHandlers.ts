import {
  Customer,
  CustomerNotification,
  Subscription,
  SubscriptionNotification,
  SubscriptionCreatedNotification,
  Transaction,
  TransactionNotification,
} from '@paddle/paddle-node-sdk';
import { upsertCustomer, upsertSubscription, syncUserAccess } from './db';
import { getPaddleServer } from './server';
import { recordReferralConversion } from '@/lib/referrals';

export type AnyCustomerPayload = Customer | CustomerNotification;
export type AnySubscriptionPayload = Subscription | SubscriptionNotification | SubscriptionCreatedNotification;
export type AnyTransactionPayload = Transaction | TransactionNotification;

function extractCustomData(raw: unknown): { userId: string | null; referral: string | null } {
  if (!raw || typeof raw !== 'object') {
    return { userId: null, referral: null };
  }
  const cd = raw as Record<string, unknown>;
  const userId = typeof cd.userId === 'string' && cd.userId.trim() ? cd.userId.trim().slice(0, 128) : null;
  const referral = typeof cd.referral === 'string' && cd.referral.trim() ? cd.referral.trim().slice(0, 64) : null;
  return { userId, referral };
}

/**
 * Handles customer.created and customer.updated events.
 * Mirrors customer state into database.
 */
export async function handleCustomerEvent(customer: AnyCustomerPayload): Promise<void> {
  console.log(`[Paddle Webhook] Processing customer event: ${customer.id} (${customer.email})`);
  const { userId } = extractCustomData((customer as { customData?: unknown }).customData);

  await upsertCustomer({
    customer_id: customer.id,
    email: customer.email,
    user_id: userId,
    created_at: customer.createdAt,
    updated_at: customer.updatedAt,
  });
}

/**
 * Handles subscription.created, subscription.updated, subscription.canceled,
 * subscription.activated, subscription.past_due, subscription.paused, subscription.resumed.
 * Mirrors subscription state and syncs user access.
 */
export async function handleSubscriptionEvent(subscription: AnySubscriptionPayload): Promise<void> {
  console.log(`[Paddle Webhook] Processing subscription event: ${subscription.id} status=${subscription.status}`);

  // Extract primary price and product IDs from subscription items
  const primaryItem = subscription.items?.[0];
  const priceId = primaryItem?.price?.id || '';
  const productId = primaryItem?.price?.productId || primaryItem?.product?.id || '';
  const { userId, referral } = extractCustomData((subscription as { customData?: unknown }).customData);

  let customerEmail: string | null = null;

  // Ensure customer exists in database (and link exact Firebase UID when provided)
  if (subscription.customerId) {
    try {
      const paddle = getPaddleServer();
      const customer = await paddle.customers.get(subscription.customerId);
      if (customer) {
        customerEmail = customer.email || null;
        await upsertCustomer({
          customer_id: customer.id,
          email: customer.email,
          user_id: userId,
          created_at: customer.createdAt,
          updated_at: customer.updatedAt,
        });
      }
    } catch (err) {
      console.warn(`[Paddle Webhook] Could not fetch customer ${subscription.customerId} details:`, err);
    }
  }

  await upsertSubscription({
    subscription_id: subscription.id,
    customer_id: subscription.customerId,
    status: subscription.status,
    price_id: priceId,
    product_id: productId,
    scheduled_change_action: subscription.scheduledChange?.action || null,
    scheduled_change_at: subscription.scheduledChange?.effectiveAt || null,
    created_at: subscription.createdAt,
    updated_at: subscription.updatedAt,
  });

  // Record 25% referral/partner commission attribution for newly active or trialing subscriptions
  const s = String(subscription.status || '').toLowerCase();
  if (s === 'active' || s === 'trialing') {
    try {
      const rawUnit = primaryItem?.price?.unitPrice?.amount;
      const amountCents = rawUnit !== undefined ? Number(rawUnit) : 0;
      const currency = primaryItem?.price?.unitPrice?.currencyCode || subscription.currencyCode || 'USD';
      await recordReferralConversion({
        code: referral,
        referredUid: userId,
        customerId: subscription.customerId,
        customerEmail,
        subscriptionId: subscription.id,
        amountCents: Number.isFinite(amountCents) ? amountCents : 0,
        currency,
      });
    } catch (err) {
      console.warn('[Paddle Webhook] Referral conversion record warning:', err);
    }
  }
}

/**
 * Handles transaction.completed event.
 * Ensures customer and payment records are mirrored and attributes 25% referral conversions.
 */
export async function handleTransactionCompleted(transaction: AnyTransactionPayload): Promise<void> {
  console.log(`[Paddle Webhook] Processing transaction.completed: ${transaction.id}`);
  const { userId, referral } = extractCustomData((transaction as { customData?: unknown }).customData);

  let customerEmail: string | null = null;

  if (transaction.customerId) {
    try {
      const paddle = getPaddleServer();
      const customer = await paddle.customers.get(transaction.customerId);
      if (customer) {
        customerEmail = customer.email || null;
        await upsertCustomer({
          customer_id: customer.id,
          email: customer.email,
          user_id: userId,
          created_at: customer.createdAt,
          updated_at: customer.updatedAt,
        });
      }
    } catch (err) {
      console.warn(`[Paddle Webhook] Could not fetch customer for transaction ${transaction.id}:`, err);
    }

    // Sync user access
    await syncUserAccess(transaction.customerId);
  }

  try {
    const totals = (transaction as { details?: { totals?: { total?: string; currencyCode?: string } } }).details?.totals;
    const rawTotal = totals?.total;
    const amountCents = rawTotal !== undefined ? Number(rawTotal) : 0;
    const currency = totals?.currencyCode || (transaction as { currencyCode?: string }).currencyCode || 'USD';
    await recordReferralConversion({
      code: referral,
      referredUid: userId,
      customerId: transaction.customerId || null,
      customerEmail,
      transactionId: transaction.id,
      subscriptionId: (transaction as { subscriptionId?: string | null }).subscriptionId || null,
      amountCents: Number.isFinite(amountCents) ? amountCents : 0,
      currency,
    });
  } catch (err) {
    console.warn('[Paddle Webhook] Referral transaction conversion warning:', err);
  }
}
