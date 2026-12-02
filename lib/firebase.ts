import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, browserLocalPersistence, setPersistence } from "firebase/auth";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  Firestore,
} from "firebase/firestore";
import { getAnalytics, isSupported, Analytics } from "firebase/analytics";

const firebaseConfig = {
  apiKey: "AIzaSyAZD3pVM4FFiRbxRDhzOdeI-Ksg4IoSl1o",
  authDomain: "welgpt-c7d90.firebaseapp.com",
  projectId: "welgpt-c7d90",
  storageBucket: "welgpt-c7d90.firebasestorage.app",
  messagingSenderId: "89627019187",
  appId: "1:89627019187:web:ca3611d25f6685a2472dc6",
};

// Initialize Firebase (prevent double initialization in Next.js)
const isNewApp = getApps().length === 0;
const app = isNewApp ? initializeApp(firebaseConfig) : getApp();
const auth = getAuth(app);

// Ensure persistent local auth state in browser contexts
if (typeof window !== "undefined") {
  setPersistence(auth, browserLocalPersistence).catch(() => {});
}

let db: Firestore;
if (isNewApp && typeof window !== "undefined") {
  try {
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    });
  } catch {
    db = getFirestore(app);
  }
} else {
  db = getFirestore(app);
}

const googleProvider = new GoogleAuthProvider();
// Always allow choosing or switching Google accounts cleanly (critical for admin / multi-account)
googleProvider.setCustomParameters({
  prompt: "select_account",
});

// Initialize Analytics (Client-side only)
let analytics: Analytics | null = null;
if (typeof window !== "undefined") {
  isSupported().then((yes) => yes && (analytics = getAnalytics(app)));
}

export { app, auth, db, googleProvider, analytics };
