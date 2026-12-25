"use client";

import { useEffect } from "react";
import { useAuth } from "@/lib/AuthContext";
import { useRouter, usePathname } from "next/navigation";
import { useRef, useSyncExternalStore } from "react";
import { Loader2, ShieldAlert } from "lucide-react";
import { isOfficialAdminEmail } from "@/lib/adminAuth";
import { QUIZ_COMPLETED_KEY, QUIZ_URL } from "@/lib/quizRoutineBuilder";
import Link from "next/link";

const subscribeNoop = () => () => {};

function hasReturningQuizAccess(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("quiz") === "done") return true;
    return localStorage.getItem(QUIZ_COMPLETED_KEY) === "1";
  } catch {
    return false;
  }
}

export default function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, profile, loading, profileLoaded } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const didRedirectRef = useRef(false);
  const isClient = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const isInterviewHost =
    isClient &&
    typeof window !== "undefined" &&
    window.location.hostname.toLowerCase().startsWith("interviews.");

  const isPublicRoute = (path: string) =>
    path === "/login" ||
    path === "/quiz" ||
    path === "/pricing" ||
    path === "/welcome" ||
    path === "/download" ||
    path.startsWith("/interview") ||
    path.startsWith("/welbuddy") ||
    path.startsWith("/ai-assistant") ||
    path.startsWith("/blog");

  const isAdminRoute = (path: string) =>
    path === "/analytics" || path === "/command-center";

  const isUserAdmin = isOfficialAdminEmail(user?.email);

  const hasUsedApp = Boolean(
    profile?.dailyPlan?.date ||
      (profile?.recentActivity && profile.recentActivity.length > 0) ||
      (profile?.xp && profile.xp > 0) ||
      (profile?.goals && profile.goals.length > 0)
  );

  const hasQuizAccess = isClient && hasReturningQuizAccess();
  const shouldRedirectToQuiz =
    isClient &&
    !isInterviewHost &&
    pathname === "/" &&
    !loading &&
    !hasQuizAccess &&
    (!user || (profileLoaded && !hasUsedApp));

  useEffect(() => {
    if (pathname !== "/") {
      didRedirectRef.current = false;
    }
    if (!isClient || loading) return;

    if (isAdminRoute(pathname)) {
      if (!user) {
        router.push(`/login?redirect=${encodeURIComponent(pathname)}`);
      } else if (!isUserAdmin) {
        router.push("/dashboard");
      }
      return;
    }

    if (shouldRedirectToQuiz) {
      if (!didRedirectRef.current) {
        didRedirectRef.current = true;
        router.replace(QUIZ_URL);
      }
      return;
    }

    if (pathname !== "/" && !user && !isPublicRoute(pathname)) {
      const redirectSuffix = pathname ? `?redirect=${encodeURIComponent(pathname)}` : "";
      router.push(`/login${redirectSuffix}`);
    }
  }, [
    isClient,
    user,
    loading,
    shouldRedirectToQuiz,
    router,
    pathname,
    isUserAdmin,
  ]);

  // Wait for hydration and auth loading before rendering gated routes
  if (!isClient) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0a0a1a]">
        <Loader2 className="w-8 h-8 text-violet-500 animate-spin" />
      </div>
    );
  }

  // Dedicated hiring subdomain (interviews.welgpt.com) bypasses login & quiz gates immediately
  if (isInterviewHost || pathname.startsWith("/interview")) {
    return <>{children}</>;
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0a0a1a]">
        <Loader2 className="w-8 h-8 text-violet-500 animate-spin" />
      </div>
    );
  }

  // Admin routes access check
  if (isAdminRoute(pathname)) {
    if (!user || !isUserAdmin) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-[#070714] text-white p-6 text-center">
          <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mb-4">
            <ShieldAlert className="w-8 h-8 text-rose-400" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">Admin Access Required</h2>
          <p className="text-sm text-slate-400 max-w-md mb-6">
            The analytics and command center dashboards require authorization with an official company email address.
          </p>
          <div className="flex gap-3">
            <Link
              href={`/login?redirect=${encodeURIComponent(pathname)}&switch=1`}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition-all"
            >
              Sign In with Company Email
            </Link>
            <Link
              href="/dashboard"
              className="px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 font-semibold text-sm transition-all border border-white/10"
            >
              Return to App
            </Link>
          </div>
        </div>
      );
    }
    return <>{children}</>;
  }

  // Allow home route immediately when returning from quiz or already completed quiz
  if (pathname === "/") {
    if (hasQuizAccess) {
      return <>{children}</>;
    }
    if (!user || !profileLoaded || !hasUsedApp) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-[#0a0a1a] gap-3">
          <Loader2 className="w-8 h-8 text-violet-500 animate-spin" />
          <p className="text-xs text-gray-400 tracking-wide">Opening your 2-minute focus quiz...</p>
        </div>
      );
    }
    return <>{children}</>;
  }

  // Public pages render without blocking
  if (isPublicRoute(pathname)) {
    return <>{children}</>;
  }

  // If not loading, and no user, but not on public page, return null while redirecting
  if (!user) {
    return null;
  }

  return <>{children}</>;
}
