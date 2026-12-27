import { setVapidDetails } from 'web-push';
import { VAPID_PUBLIC_KEY, VAPID_SUBJECT } from './vapidConfig';

let vapidConfigured = false;

/**
 * Lazily configures web-push VAPID details on the server.
 * Fails closed (returns false) if VAPID_PRIVATE_KEY is missing in environment variables.
 */
export function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;

  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || VAPID_PUBLIC_KEY)?.trim();
  const subject = (process.env.VAPID_SUBJECT || VAPID_SUBJECT)?.trim();

  if (!privateKey || !publicKey || !subject) {
    console.error('[VAPID] VAPID_PRIVATE_KEY is not configured in server environment.');
    return false;
  }

  try {
    setVapidDetails(subject, publicKey, privateKey);
    vapidConfigured = true;
    return true;
  } catch (err) {
    console.error('[VAPID] Failed to initialize VAPID details:', err);
    return false;
  }
}
