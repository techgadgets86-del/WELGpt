// Public VAPID configuration for Web Push Notifications (client-safe).
// The private key MUST ONLY be read server-side via lib/vapidServer.ts from process.env.VAPID_PRIVATE_KEY.

export const VAPID_PUBLIC_KEY =
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
  'BLlvjIYxXGn-j-rwfzoOThVojfEN_x06TeYoNchq6gJbKOaK_b0bFhyAoH2aCAKSuIqqtLNyYDQp4P_chB5iBW0';

export const VAPID_SUBJECT =
  process.env.VAPID_SUBJECT ||
  'mailto:support@welgpt.space';
