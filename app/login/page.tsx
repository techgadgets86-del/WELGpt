"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { motion, AnimatePresence } from "framer-motion";
import {
  LogIn,
  Mail,
  Lock,
  UserPlus,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  LogOut,
} from "lucide-react";
import Image from "next/image";
import { auth, googleProvider, db } from "@/lib/firebase";
import {
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  linkWithPopup,
  signInWithCredential,
  GoogleAuthProvider,
  EmailAuthProvider,
  linkWithCredential,
  signInAnonymously,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
} from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";
import { isOfficialAdminEmail } from "@/lib/adminAuth";

function getSafeRedirectTarget(): string {
  if (typeof window === "undefined") return "/";
  const params = new URLSearchParams(window.location.search);
  const redirect = params.get("redirect");
  if (
    redirect &&
    redirect.startsWith("/") &&
    !redirect.startsWith("//") &&
    !redirect.includes("\\") &&
    !/[\r\n\t\u0000-\u001f\u007f]/.test(redirect)
  ) {
    return redirect;
  }
  return "/";
}

function isSwitchRequested(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("switch") === "1";
}

function mapFirebaseAuthError(error: unknown): string {
  const err = error as { code?: string; message?: string };
  const code = err?.code || "";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Invalid email or password. Please check your credentials and try again.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Try signing in instead.";
    case "auth/weak-password":
      return "Password must be at least 6 characters long.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/too-many-requests":
      return "Too many failed attempts. Please wait a moment or reset your password.";
    case "auth/network-request-failed":
      return "Network error. Please check your internet connection and try again.";
    case "auth/user-disabled":
      return "This account has been disabled. Contact support@welgpt.space.";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "Google sign-in window was closed before completing. Please try again.";
    case "auth/popup-blocked":
      return "Pop-up was blocked by your browser. Redirecting to Google Sign-In...";
    case "auth/unauthorized-domain":
      return "This domain is not authorized for OAuth popups in Firebase Console. Please use Email sign-in or contact support.";
    case "auth/account-exists-with-different-credential":
      return "An account already exists with this email using a different sign-in method (try Email/Password).";
    case "auth/requires-recent-login":
      return "Please sign out and sign back in before completing this action.";
    default:
      return (err?.message || "An authentication error occurred.")
        .replace(/^Firebase:\s*/i, "")
        .replace(/\s*\(auth\/[^)]+\)\.?$/, "");
  }
}

export default function LoginPage() {
  const router = useRouter();
  const { user, profile, loading: authLoading } = useAuth();
  const [isRegistering, setIsRegistering] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const [redirectTarget, setRedirectTarget] = useState("/");
  const [switchMode, setSwitchMode] = useState(false);

  useEffect(() => {
    setRedirectTarget(getSafeRedirectTarget());
    setSwitchMode(isSwitchRequested());
  }, []);

  // Complete any pending Google Redirect fallback flow (mobile / popup-blocked browsers)
  useEffect(() => {
    let active = true;
    getRedirectResult(auth)
      .then((result) => {
        if (!active || !result?.user) return;
        const target = getSafeRedirectTarget();
        router.replace(target);
      })
      .catch((error: unknown) => {
        if (!active) return;
        const code = (error as { code?: string })?.code;
        if (code && code !== "auth/no-current-user") {
          setErrorMsg(mapFirebaseAuthError(error));
        }
      });
    return () => {
      active = false;
    };
  }, [router]);

  // Redirect already-signed-in full (non-anonymous) users unless switching accounts or lacking admin rights for target
  useEffect(() => {
    if (authLoading || !user || user.isAnonymous || switchMode) return;
    const isTargetingAdmin =
      redirectTarget === "/analytics" || redirectTarget === "/command-center";
    if (isTargetingAdmin && !isOfficialAdminEmail(user.email)) {
      return;
    }
    router.replace(redirectTarget);
  }, [user, authLoading, router, redirectTarget, switchMode]);

  const handleGoogleSignIn = async () => {
    setErrorMsg("");
    setSuccessMsg("");
    setLoading(true);

    // Snapshot any in-memory guest profile BEFORE opening the popup so the browser keeps the click gesture synchronous
    const guestProfileSnapshot =
      auth.currentUser?.isAnonymous && profile ? { ...profile } : null;

    try {
      if (auth.currentUser && auth.currentUser.isAnonymous) {
        try {
          await linkWithPopup(auth.currentUser, googleProvider);
        } catch (linkError: unknown) {
          const code = (linkError as { code?: string })?.code;
          if (code === "auth/credential-already-in-use" || code === "auth/email-already-in-use") {
            const cred = GoogleAuthProvider.credentialFromError(
              linkError as Parameters<typeof GoogleAuthProvider.credentialFromError>[0]
            );
            if (cred) {
              await signInWithCredential(auth, cred);
            } else {
              await signInWithRedirect(auth, googleProvider);
              return;
            }
          } else if (
            code === "auth/popup-blocked" ||
            code === "auth/operation-not-supported-in-this-environment"
          ) {
            await signInWithRedirect(auth, googleProvider);
            return;
          } else {
            throw linkError;
          }
        }
      } else {
        try {
          await signInWithPopup(auth, googleProvider);
        } catch (popupError: unknown) {
          const code = (popupError as { code?: string })?.code;
          if (
            code === "auth/popup-blocked" ||
            code === "auth/operation-not-supported-in-this-environment"
          ) {
            await signInWithRedirect(auth, googleProvider);
            return;
          }
          throw popupError;
        }
      }

      // Migrate guest metrics if the user upgraded/signed into a different UID
      if (auth.currentUser && guestProfileSnapshot) {
        setDoc(
          doc(db, "users", auth.currentUser.uid),
          {
            goals: guestProfileSnapshot.goals || [],
            dailyPlan: guestProfileSnapshot.dailyPlan || null,
          },
          { merge: true }
        ).catch(() => {});
      }

      setSwitchMode(false);
      router.replace(redirectTarget);
    } catch (error: unknown) {
      console.error("Authentication Error", error);
      setErrorMsg(mapFirebaseAuthError(error));
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMsg("Please enter your email address.");
      return;
    }
    if (isRegistering && password.length < 6) {
      setErrorMsg("Password must be at least 6 characters long.");
      return;
    }

    setLoading(true);
    try {
      if (isRegistering) {
        if (auth.currentUser && auth.currentUser.isAnonymous) {
          try {
            const cred = EmailAuthProvider.credential(cleanEmail, password);
            await linkWithCredential(auth.currentUser, cred);
          } catch (linkError: unknown) {
            const code = (linkError as { code?: string })?.code;
            if (code === "auth/credential-already-in-use" || code === "auth/email-already-in-use") {
              await signInWithEmailAndPassword(auth, cleanEmail, password);
            } else {
              throw linkError;
            }
          }
        } else {
          await createUserWithEmailAndPassword(auth, cleanEmail, password);
        }
      } else {
        await signInWithEmailAndPassword(auth, cleanEmail, password);
      }

      setSwitchMode(false);
      router.replace(redirectTarget);
    } catch (error: unknown) {
      console.error("Email Auth Error", error);
      setErrorMsg(mapFirebaseAuthError(error));
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordReset = async () => {
    setErrorMsg("");
    setSuccessMsg("");
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMsg("Enter your email address above first, then click Forgot password.");
      return;
    }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setSuccessMsg(`Password reset email sent to ${cleanEmail}. Check your inbox.`);
    } catch (error: unknown) {
      setErrorMsg(mapFirebaseAuthError(error));
    } finally {
      setLoading(false);
    }
  };

  const handleGuestSignIn = async () => {
    setErrorMsg("");
    setSuccessMsg("");
    try {
      setLoading(true);
      if (!auth.currentUser) {
        await signInAnonymously(auth);
      }
      setSwitchMode(false);
      router.replace(redirectTarget === "/analytics" || redirectTarget === "/command-center" ? "/" : redirectTarget);
    } catch (error: unknown) {
      console.error("Guest Sign In Error", error);
      setErrorMsg(mapFirebaseAuthError(error));
    } finally {
      setLoading(false);
    }
  };

  const handleSwitchSignOut = async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      await signOut(auth);
    } catch {
      // Ignore sign out error
    } finally {
      setLoading(false);
    }
  };

  const isTargetingAdmin =
    redirectTarget === "/analytics" || redirectTarget === "/command-center";
  const showNonAdminWarning =
    user && !user.isAnonymous && isTargetingAdmin && !isOfficialAdminEmail(user.email);

  return (
    <div className="fixed inset-0 flex flex-col items-center bg-[#050510] overflow-y-auto p-4 py-8 pt-[calc(2rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))]">
      <motion.div
        animate={{ scale: [1, 1.1, 1], opacity: [0.15, 0.25, 0.15] }}
        transition={{ duration: 10, repeat: Infinity, ease: "easeInOut" }}
        className="fixed top-1/4 left-1/4 w-[60vw] h-[60vw] bg-violet-600 blur-[120px] rounded-full pointer-events-none mix-blend-screen"
      />
      <motion.div
        animate={{ scale: [1, 1.2, 1], opacity: [0.1, 0.2, 0.1] }}
        transition={{ duration: 12, repeat: Infinity, ease: "easeInOut" }}
        className="fixed bottom-1/4 right-1/4 w-[50vw] h-[50vw] bg-teal-500 blur-[120px] rounded-full pointer-events-none mix-blend-screen"
      />

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-[400px] z-10 my-auto"
      >
        <div className="bg-white/5 border border-white/10 backdrop-blur-3xl shadow-2xl overflow-hidden rounded-3xl p-8">
          <div className="text-center pb-6">
            <motion.div
              whileHover={{ scale: 1.05 }}
              className="inline-flex mx-auto p-3 rounded-2xl bg-white/10 border border-white/20 mb-4 backdrop-blur-xl"
            >
              <Image src="/logo-icon.png" alt="WelGPT" width={40} height={40} className="drop-shadow-lg" />
            </motion.div>
            <h1 className="text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-b from-white to-white/60">
              WelGPT
            </h1>
            <p className="text-gray-400 mt-2">
              Sync your circadian metrics.
            </p>
          </div>

          {showNonAdminWarning && (
            <div className="mb-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex flex-col gap-2">
              <p>
                Signed in as <strong>{user.email}</strong>, which does not have admin access for{" "}
                <span className="font-mono">{redirectTarget}</span>. Sign in with an official company email below.
              </p>
              <button
                type="button"
                onClick={handleSwitchSignOut}
                className="inline-flex items-center gap-1.5 text-amber-300 hover:text-white font-semibold self-start"
              >
                <LogOut size={14} /> Sign out of current account
              </button>
            </div>
          )}

          {user && !user.isAnonymous && switchMode && !showNonAdminWarning && (
            <div className="mb-4 p-3 rounded-xl bg-white/5 border border-white/10 text-gray-300 text-xs flex items-center justify-between gap-2">
              <span className="truncate">Signed in as <strong>{user.email}</strong></span>
              <button
                type="button"
                onClick={handleSwitchSignOut}
                className="inline-flex items-center gap-1 text-red-400 hover:text-red-300 font-semibold shrink-0"
              >
                <LogOut size={14} /> Sign out
              </button>
            </div>
          )}

          <div className="space-y-4">
            <AnimatePresence mode="wait">
              {errorMsg && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
                  <div className="flex items-start gap-2 p-3 bg-red-500/10 border border-red-500/50 text-red-400 rounded-xl mb-4">
                    <AlertCircle size={18} className="shrink-0 mt-0.5" />
                    <p className="text-sm font-medium">{errorMsg}</p>
                  </div>
                </motion.div>
              )}
              {successMsg && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
                  <div className="flex items-start gap-2 p-3 bg-emerald-500/10 border border-emerald-500/50 text-emerald-300 rounded-xl mb-4">
                    <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
                    <p className="text-sm font-medium">{successMsg}</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <form onSubmit={handleEmailAuth} className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-300">Email</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 h-5 w-5" />
                  <input
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="w-full pl-10 pr-4 py-3 bg-black/20 border border-white/10 text-white placeholder:text-gray-600 focus:outline-none focus:ring-2 focus:ring-violet-500 h-12 rounded-xl transition-all"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium text-gray-300">Password</label>
                  {!isRegistering && (
                    <button
                      type="button"
                      onClick={handlePasswordReset}
                      disabled={loading}
                      className="text-xs text-violet-400 hover:text-violet-300 transition-colors"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 h-5 w-5" />
                  <input
                    type={showPassword ? "text" : "password"}
                    autoComplete={isRegistering ? "new-password" : "current-password"}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={isRegistering ? 6 : undefined}
                    className="w-full pl-10 pr-11 py-3 bg-black/20 border border-white/10 text-white placeholder:text-gray-600 focus:outline-none focus:ring-2 focus:ring-violet-500 h-12 rounded-xl transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300 transition-colors"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 flex items-center justify-center gap-2 text-base font-bold bg-violet-600 hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl shadow-[0_0_15px_rgba(139,92,246,0.3)] transition-all"
              >
                {loading ? "Processing..." : isRegistering ? <><UserPlus className="h-5 w-5" /> Create Account</> : <><LogIn className="h-5 w-5" /> Sign In</>}
              </button>
            </form>

            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsRegistering(!isRegistering);
                  setErrorMsg("");
                  setSuccessMsg("");
                }}
                className="text-sm text-gray-400 hover:text-white transition-colors"
              >
                {isRegistering ? "Already have an account? Sign In" : "Need an account? Register"}
              </button>
            </div>

            <div className="relative flex items-center py-2">
              <div className="flex-grow border-t border-white/5"></div>
              <span className="flex-shrink-0 mx-4 text-xs font-mono text-gray-500 uppercase tracking-widest">Or</span>
              <div className="flex-grow border-t border-white/5"></div>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignIn}
                className="w-full h-12 flex items-center justify-center gap-3 bg-white text-black hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl font-bold shadow-lg transition-all"
              >
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                </svg>
                Sign in with Google
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={handleGuestSignIn}
                className="w-full h-12 flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 text-white disabled:opacity-50 disabled:cursor-not-allowed border border-white/10 rounded-xl font-semibold transition-all"
              >
                {auth.currentUser?.isAnonymous ? "Continue Guest Session" : "Continue as Guest"}
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
