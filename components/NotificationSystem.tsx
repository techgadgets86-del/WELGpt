"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useAuth } from "@/lib/AuthContext";
import { motion, AnimatePresence } from "framer-motion";
import { Bell, X, Sparkles, Brain, Activity } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  getNotificationPreferences,
  showInstantNotification,
  type NotificationPreferences,
} from "@/lib/advancedNotifications";

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  icon: "bell" | "meditation" | "routine" | "streak";
  timestamp: Date;
  read: boolean;
  actionUrl?: string;
}

function parse24HourTime(timeStr: string): { h: number; m: number } | null {
  if (!timeStr) return null;
  const parts = timeStr.split(":");
  if (parts.length !== 2) return null;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return { h, m };
}

function parse12HourTime(timeStr: string): { h: number; m: number } | null {
  if (!timeStr) return null;
  const match = timeStr.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!match) return null;
  let h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const ampm = match[3].toUpperCase();
  if (ampm === "PM" && h !== 12) h += 12;
  if (ampm === "AM" && h === 12) h = 0;
  return { h, m };
}

function isWithinCatchUpWindow(
  targetH: number,
  targetM: number,
  curH: number,
  curM: number
): boolean {
  const curTotal = curH * 60 + curM;
  const targetTotal = targetH * 60 + targetM;
  const diff = (curTotal - targetTotal + 1440) % 1440;
  return diff >= 0 && diff <= 1;
}

export default function NotificationSystem() {
  const { profile } = useAuth();
  const router = useRouter();
  const [activeToasts, setActiveToasts] = useState<AppNotification[]>([]);
  const [prefs, setPrefs] = useState<NotificationPreferences>(() => getNotificationPreferences());
  const triggeredIdsRef = useRef<Set<string>>(new Set());

  const triggerToast = useCallback((toast: AppNotification) => {
    if (triggeredIdsRef.current.has(toast.id)) return;
    triggeredIdsRef.current.add(toast.id);

    setActiveToasts((prev) => [...prev, toast]);

    // Deliver native / Service Worker OS banner whenever system permission is granted
    showInstantNotification({
      title: toast.title,
      body: toast.message,
      url: toast.actionUrl || "/coach",
      tag: toast.id,
    }).catch(() => null);

    // Auto remove floating UI toast after 6 seconds
    setTimeout(() => {
      setActiveToasts((prev) => prev.filter((t) => t.id !== toast.id));
    }, 6000);
  }, []);

  const removeToast = (id: string) => {
    setActiveToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Sync live changes from the Notifications popup menu
  useEffect(() => {
    const handlePrefsUpdated = (e: Event) => {
      const custom = e as CustomEvent<NotificationPreferences>;
      if (custom.detail) {
        setPrefs(custom.detail);
      } else {
        setPrefs(getNotificationPreferences());
      }
    };
    window.addEventListener("welbuddy_notification_prefs_updated", handlePrefsUpdated);
    return () => {
      window.removeEventListener("welbuddy_notification_prefs_updated", handlePrefsUpdated);
    };
  }, []);

  // Poll every 15s for configured protocol schedules and today's plan tasks
  useEffect(() => {
    const checkSchedules = () => {
      const now = new Date();
      const currentHour = now.getHours();
      const currentMinute = now.getMinutes();
      const todayIso = now.toISOString().split("T")[0];
      const dayKey = now.toDateString();

      // 1. Morning Activation
      if (prefs.lockScreenEnabled && prefs.morningAlert) {
        const morning = parse24HourTime(prefs.morningTime);
        if (morning && isWithinCatchUpWindow(morning.h, morning.m, currentHour, currentMinute)) {
          triggerToast({
            id: `pref-morning-${dayKey}-${prefs.morningTime}`,
            title: "WelBuddy • Morning Activation",
            message: "Start your morning protocol to lock in executive focus and calm.",
            icon: "streak",
            timestamp: now,
            read: false,
            actionUrl: "/routine",
          });
        }
      }

      // 2. Midday Focus Sprint
      if (prefs.lockScreenEnabled && prefs.middayFocus) {
        const midday = parse24HourTime(prefs.middayTime);
        if (midday && isWithinCatchUpWindow(midday.h, midday.m, currentHour, currentMinute)) {
          triggerToast({
            id: `pref-midday-${dayKey}-${prefs.middayTime}`,
            title: "WelBuddy • Midday Focus & Posture",
            message: "Reset your spine and protect your afternoon deep-work block.",
            icon: "routine",
            timestamp: now,
            read: false,
            actionUrl: "/coach?tab=tasks",
          });
        }
      }

      // 3. Evening Downregulation
      if (prefs.lockScreenEnabled && prefs.eveningDownregulation) {
        const evening = parse24HourTime(prefs.eveningTime);
        if (evening && isWithinCatchUpWindow(evening.h, evening.m, currentHour, currentMinute)) {
          triggerToast({
            id: `pref-evening-${dayKey}-${prefs.eveningTime}`,
            title: "WelBuddy • Evening Downregulation",
            message: "Transition out of work mode with vagus unwind breathing.",
            icon: "meditation",
            timestamp: now,
            read: false,
            actionUrl: "/meditation",
          });
        }
      }

      // 4. Hydration & Breathwork intervals
      if (prefs.lockScreenEnabled && prefs.hydrationNudges && prefs.hydrationFrequencyHours > 0) {
        if (
          currentHour >= 8 &&
          currentHour <= 21 &&
          currentMinute <= 1 &&
          currentHour % prefs.hydrationFrequencyHours === 0
        ) {
          triggerToast({
            id: `pref-hydration-${dayKey}-${currentHour}`,
            title: "WelBuddy • Hydration & NS Reset",
            message: "Drink water and drop your shoulders for 30 seconds.",
            icon: "meditation",
            timestamp: now,
            read: false,
            actionUrl: "/routine",
          });
        }
      }

      // 5. Scheduled tasks from user's daily plan
      if (profile?.dailyPlan && profile.dailyPlan.date === todayIso) {
        (["morning", "afternoon", "evening"] as const).forEach((timeOfDay) => {
          const tasks = profile.dailyPlan?.[timeOfDay];
          if (Array.isArray(tasks)) {
            tasks.forEach((task) => {
              if (!task.completed && task.time) {
                const parsed = parse12HourTime(task.time) || parse24HourTime(task.time);
                if (parsed && parsed.h === currentHour && parsed.m === currentMinute) {
                  triggerToast({
                    id: `routine-task-${task.id}-${dayKey}`,
                    title: "WelBuddy • Routine Reminder",
                    message: `It's time for: ${task.title}`,
                    icon: "routine",
                    timestamp: now,
                    read: false,
                    actionUrl: "/routine",
                  });
                }
              }
            });
          }
        });
      }
    };

    checkSchedules();
    const checkInterval = setInterval(checkSchedules, 15000);
    return () => clearInterval(checkInterval);
  }, [profile, prefs, triggerToast]);

  // Expose manual trigger helpers for console debugging
  useEffect(() => {
    const win = window as unknown as {
      triggerWelGptMeditation?: () => void;
      triggerWelGptRoutine?: () => void;
    };
    win.triggerWelGptMeditation = () => {
      triggerToast({
        id: `meditation-demo-${Date.now()}`,
        title: "Hyper-Real Meditation",
        message: "Breathe in for 4 seconds, exhale slowly for 6.",
        icon: "meditation",
        timestamp: new Date(),
        read: false,
        actionUrl: "/meditation",
      });
    };

    win.triggerWelGptRoutine = () => {
      triggerToast({
        id: `routine-demo-${Date.now()}`,
        title: "Routine Check-in",
        message: "Ready to execute your next focus block?",
        icon: "routine",
        timestamp: new Date(),
        read: false,
        actionUrl: "/routine",
      });
    };
  }, [triggerToast]);

  const getIcon = (type: string) => {
    switch (type) {
      case "meditation":
        return <Brain className="text-teal-400" size={20} />;
      case "routine":
        return <Activity className="text-violet-400" size={20} />;
      case "streak":
        return <Sparkles className="text-orange-400" size={20} />;
      default:
        return <Bell className="text-gray-400" size={20} />;
    }
  };

  return (
    <div className="fixed top-4 right-4 z-[100] flex flex-col gap-3 pointer-events-none w-full max-w-sm px-4 md:px-0">
      <AnimatePresence>
        {activeToasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 20, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 500, damping: 30 }}
            className="bg-[#111127]/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-[0_10px_40px_-10px_rgba(0,0,0,0.5)] p-4 flex gap-4 pointer-events-auto relative overflow-hidden group cursor-pointer"
            onClick={() => {
              if (toast.actionUrl) {
                router.push(toast.actionUrl);
                removeToast(toast.id);
              }
            }}
          >
            <div
              className={`absolute top-0 left-0 w-full h-1 opacity-50 ${
                toast.icon === "meditation" ? "bg-teal-500" : "bg-violet-500"
              }`}
            />

            <div
              className={`p-2 rounded-xl bg-white/5 h-fit ${
                toast.icon === "meditation"
                  ? "border border-teal-500/20 shadow-[0_0_15px_rgba(45,212,191,0.2)]"
                  : "border border-violet-500/20 shadow-[0_0_15px_rgba(124,58,237,0.2)]"
              }`}
            >
              {getIcon(toast.icon)}
            </div>

            <div className="flex-1 pt-1">
              <h4 className="text-white font-bold text-sm mb-1">{toast.title}</h4>
              <p className="text-gray-400 text-xs leading-relaxed">{toast.message}</p>

              {toast.actionUrl && (
                <div className="mt-2 text-xs font-semibold text-violet-400 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1">
                  Tap to view action &rarr;
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                removeToast(toast.id);
              }}
              aria-label="Dismiss notification"
              className="absolute top-2 right-2 p-1.5 text-gray-500 hover:text-white rounded-lg transition-colors opacity-0 group-hover:opacity-100"
            >
              <X size={14} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
