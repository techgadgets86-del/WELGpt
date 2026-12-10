"use client";

import { Bell } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useSyncExternalStore } from "react";
import { getPermissionStatus } from "@/lib/advancedNotifications";

function subscribePermission(callback: () => void) {
  window.addEventListener("welbuddy_notification_prefs_updated", callback);
  window.addEventListener("welbuddy_notifications_status_changed", callback);
  window.addEventListener("focus", callback);
  return () => {
    window.removeEventListener("welbuddy_notification_prefs_updated", callback);
    window.removeEventListener("welbuddy_notifications_status_changed", callback);
    window.removeEventListener("focus", callback);
  };
}

function getPromptSnapshot() {
  return getPermissionStatus() !== "granted";
}

function getServerPromptSnapshot() {
  return false;
}

export default function NotificationBell() {
  const hasPrompt = useSyncExternalStore(
    subscribePermission,
    getPromptSnapshot,
    getServerPromptSnapshot
  );

  const handleOpenNotifications = () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("welbuddy_open_notifications_modal"));
    }
  };

  return (
    <button
      type="button"
      onClick={handleOpenNotifications}
      title="Lock-Screen & Background Notifications"
      aria-label="Lock-Screen Notifications"
      className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.12] border border-white/10 hover:border-teal-400/40 backdrop-blur-md transition-all relative group flex items-center justify-center touch-manipulation min-w-[40px] min-h-[40px] shadow-sm"
    >
      <Bell size={19} className="text-gray-300 group-hover:text-teal-300 transition-colors" />

      <AnimatePresence>
        {hasPrompt && (
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            exit={{ scale: 0 }}
            className="absolute top-1.5 right-1.5 w-2 h-2 bg-teal-400 rounded-full border-2 border-[#111127] shadow-[0_0_8px_rgba(45,212,191,0.8)]"
          />
        )}
      </AnimatePresence>
    </button>
  );
}
