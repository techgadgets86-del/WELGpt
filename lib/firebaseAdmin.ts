import type { App } from 'firebase-admin/app';
import type { Firestore } from 'firebase-admin/firestore';
import type { Auth } from 'firebase-admin/auth';
import type { Messaging } from 'firebase-admin/messaging';

// Lazy loader functions so firebase-admin is only initialized at runtime when accessed
let firebaseApp: App | null = null;
let cachedDb: Firestore | null = null;

export function hasFirebaseAdminCredentials(): boolean {
  return Boolean(
    process.env.FIREBASE_PROJECT_ID &&
      process.env.FIREBASE_CLIENT_EMAIL &&
      process.env.FIREBASE_PRIVATE_KEY
  );
}

function getOrInitApp(): App | null {
  if (firebaseApp) return firebaseApp;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { getApps, initializeApp, cert, getApp } = require('firebase-admin/app');
    if (getApps().length > 0) {
      firebaseApp = getApp();
      return firebaseApp;
    }

    const projectId = process.env.FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

    if (projectId && clientEmail && privateKey) {
      try {
        firebaseApp = initializeApp({
          credential: cert({
            projectId,
            clientEmail,
            privateKey,
          }),
        });
        return firebaseApp;
      } catch (e) {
        console.warn('[FirebaseAdmin] Failed initializing with cert:', e);
        return null;
      }
    }

    // Avoid calling initializeApp without credentials on non-GCP hosts (e.g. Hostinger),
    // which otherwise stalls on GCP metadata lookups and throws unhandled rejections.
    return null;
  } catch (e) {
    console.warn('[FirebaseAdmin] firebase-admin package unavailable:', e);
    return null;
  }
}

function getCachedDb(app: App): Firestore {
  if (cachedDb) return cachedDb;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { getFirestore } = require('firebase-admin/firestore');
  const db: Firestore = getFirestore(app);
  try {
    db.settings({ preferRest: true });
  } catch {
    // Ignore if settings were already applied on this Firestore instance
  }
  cachedDb = db;
  return db;
}

// Proxied lazy exports so module load never throws on serverless functions
export const adminDb: Firestore = new Proxy({} as Firestore, {
  get(_target, prop) {
    const app = getOrInitApp();
    if (!app) return () => ({});
    try {
      const db = getCachedDb(app);
      const record = db as unknown as Record<PropertyKey, unknown>;
      const value = record[prop];
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(db) : value;
    } catch {
      return () => ({});
    }
  },
});

export const adminAuth: Auth = new Proxy({} as Auth, {
  get(_target, prop) {
    const app = getOrInitApp();
    if (!app) {
      return async () => {
        throw new Error('Firebase Admin Auth is not configured');
      };
    }
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getAuth } = require('firebase-admin/auth');
      const auth = getAuth(app);
      const record = auth as unknown as Record<PropertyKey, unknown>;
      const value = record[prop];
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(auth) : value;
    } catch (e) {
      return async () => {
        throw new Error(`Firebase Admin Auth unavailable: ${e instanceof Error ? e.message : 'unknown'}`);
      };
    }
  },
});

export const adminMessaging: Messaging = new Proxy({} as Messaging, {
  get(_target, prop) {
    const app = getOrInitApp();
    if (!app) return () => ({});
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getMessaging } = require('firebase-admin/messaging');
      const messaging = getMessaging(app);
      const record = messaging as unknown as Record<PropertyKey, unknown>;
      const value = record[prop];
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(messaging) : value;
    } catch {
      return () => ({});
    }
  },
});
