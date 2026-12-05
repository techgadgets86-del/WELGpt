"use client";

import { useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot() {
  return typeof navigator !== "undefined" ? navigator.onLine : true;
}

function getServerOnlineSnapshot() {
  return true;
}

/**
 * Slim non-blocking offline status banner so routine logging continues smoothly offline
 * and clearly communicates when live AI sync will resume.
 */
export function OfflineBanner() {
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    getServerOnlineSnapshot
  );

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="mb-3 sm:mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200 flex items-center gap-2.5"
    >
      <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
      <span>
        You&apos;re offline &mdash; your routine stays available locally and will sync when you&apos;re back online.
      </span>
    </div>
  );
}
