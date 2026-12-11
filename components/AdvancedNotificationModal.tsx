"use client";

import { useState, useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Bell,
  X,
  Clock,
  Zap,
  Moon,
  Droplets,
  Dumbbell,
  Share2,
  Lock,
  CheckCircle2,
  Smartphone,
} from "lucide-react";
import { useAdvancedNotifications } from "@/lib/useAdvancedNotifications";
import {
  checkAndroidExactAlarmStatus,
  openAndroidExactAlarmSettings,
  sendInstantTestNotification,
  syncPreferencesToServer,
  type NotificationPreferences,
} from "@/lib/advancedNotifications";
import { useAuth } from "@/lib/AuthContext";

const subscribeNoop = () => () => {};

const GLASS_GRAIN_SVG =
  "data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='1'/%3E%3C/svg%3E";

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export default function AdvancedNotificationModal({ isOpen, onClose }: Props) {
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const { user } = useAuth();
  const {
    permission,
    isPWA,
    isIOS,
    isAndroid,
    preferences,
    updatePreferences,
    enableNotifications,
    triggerLockScreenTest,
  } = useAdvancedNotifications();

  const [countdown, setCountdown] = useState<number | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [isActivating, setIsActivating] = useState(false);
  const [isTestingNow, setIsTestingNow] = useState(false);
  const [syncStatus, setSyncStatus] = useState<{
    state: "idle" | "syncing" | "synced" | "error";
    text: string;
  }>({ state: "idle", text: "Runs even when closed" });
  const [exactAlarmStatus, setExactAlarmStatus] = useState<
    "granted" | "denied" | "prompt" | "not_applicable"
  >("not_applicable");

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    if (isAndroid) {
      checkAndroidExactAlarmStatus().then((status) => {
        if (active) setExactAlarmStatus(status);
      });
    }
    if (permission === "granted") {
      syncPreferencesToServer(preferences, user?.uid).then((res) => {
        if (!active) return;
        if (res.synced) {
          setSyncStatus({
            state: "synced",
            text: `Cloud schedule synced (${res.timezone})`,
          });
        } else if (res.error) {
          setSyncStatus({
            state: "error",
            text: res.error,
          });
        }
      });
    }
    return () => {
      active = false;
    };
  }, [isOpen, isAndroid, permission, preferences, user?.uid]);

  const handleUpdatePrefs = async (partial: Partial<NotificationPreferences>) => {
    updatePreferences(partial);
    if (permission !== "granted") return;
    setSyncStatus({ state: "syncing", text: "Syncing schedule..." });
    const nextPrefs = { ...preferences, ...partial };
    const res = await syncPreferencesToServer(nextPrefs, user?.uid);
    if (res.synced) {
      setSyncStatus({
        state: "synced",
        text: `Cloud schedule synced (${res.timezone})`,
      });
    } else {
      setSyncStatus({
        state: "error",
        text: res.error || "Could not sync schedule to cloud.",
      });
    }
  };

  // Handle test countdown (server push message sets final status accurately)
  useEffect(() => {
    if (countdown === null) return;
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
      return () => clearTimeout(timer);
    }
    const doneTimer = setTimeout(() => {
      setCountdown(null);
    }, 0);
    return () => clearTimeout(doneTimer);
  }, [countdown]);

  // Auto-clear toast message
  useEffect(() => {
    if (!testResult) return;
    const t = setTimeout(() => setTestResult(null), 6000);
    return () => clearTimeout(t);
  }, [testResult]);

  // Lock body scroll and close on Escape while popup menu is open
  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  const handleStartTest = async () => {
    setTestResult(null);
    setCountdown(5);
    try {
      const res = await triggerLockScreenTest(5);
      setCountdown(null);
      setTestResult(res.message);
    } catch (e: unknown) {
      setCountdown(null);
      setTestResult(e instanceof Error ? e.message : "Failed to trigger test.");
    }
  };

  const handleTestNow = async () => {
    if (isTestingNow) return;
    setIsTestingNow(true);
    setTestResult(null);
    try {
      const res = await sendInstantTestNotification(user?.uid);
      setTestResult(res.message);
    } catch (e: unknown) {
      setTestResult(e instanceof Error ? e.message : "Instant test failed.");
    } finally {
      setIsTestingNow(false);
    }
  };

  const handleEnable = async () => {
    setIsActivating(true);
    try {
      const res = await enableNotifications();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("welbuddy_notifications_status_changed"));
      }
      if (res.success) {
        setTestResult("Lock-screen alerts active even when the app is closed.");
      } else if (res.error) {
        setTestResult(res.error);
      }
    } finally {
      setIsActivating(false);
    }
  };

  if (!mounted || !isOpen) return null;

  const isGranted = permission === "granted";
  const isDenied = permission === "denied";

  const content = (
    <AnimatePresence>
      <motion.div
        key="glass-notif-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16 }}
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label="Notification Settings"
        className="fixed inset-0 z-[9999] bg-slate-950/55 backdrop-blur-md flex items-center justify-center md:items-start md:justify-end p-3 sm:p-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <motion.div
          key="glass-notif-panel"
          initial={{ opacity: 0, scale: 0.96, y: -10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: -10 }}
          transition={{ type: "spring", stiffness: 380, damping: 32 }}
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-[420px] max-h-[84dvh] flex flex-col overflow-hidden rounded-[26px] bg-gradient-to-b from-white/[0.14] via-[#131836]/80 to-[#090c1e]/90 backdrop-blur-2xl backdrop-saturate-150 border border-white/20 ring-1 ring-inset ring-white/15 shadow-[0_28px_90px_-14px_rgba(0,0,0,0.85),0_0_45px_rgba(45,212,191,0.14)] text-white md:mt-10 md:mr-2"
        >
          {/* Subtle frosted-glass grain texture & specular edge */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.045] mix-blend-overlay z-0"
            style={{ backgroundImage: `url("${GLASS_GRAIN_SVG}")` }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-white/45 to-transparent z-10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 -right-12 w-44 h-44 rounded-full bg-teal-400/20 blur-3xl z-0"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 -left-12 w-44 h-44 rounded-full bg-violet-500/20 blur-3xl z-0"
          />

          {/* Sticky Glass Header */}
          <div className="relative z-10 shrink-0 px-4 py-3.5 border-b border-white/15 bg-white/[0.04] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/[0.08] border border-white/20 flex items-center justify-center shrink-0 shadow-inner">
                <Bell className="w-4 h-4 text-teal-300" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm sm:text-base font-bold tracking-tight text-white">
                    Notifications
                  </h3>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                      isGranted
                        ? "bg-emerald-400/15 text-emerald-300 border-emerald-400/30"
                        : isDenied
                        ? "bg-rose-400/15 text-rose-300 border-rose-400/30"
                        : "bg-amber-400/15 text-amber-200 border-amber-400/30"
                    }`}
                  >
                    {isGranted ? "Active" : isDenied ? "Blocked" : "Off"}
                  </span>
                </div>
                <p className="text-[11px] text-gray-300/80 truncate">
                  Background &amp; lock-screen nudges
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications menu"
              className="p-2 rounded-full bg-white/[0.08] hover:bg-white/20 border border-white/15 text-gray-200 hover:text-white transition-colors shrink-0 min-w-[36px] min-h-[36px] flex items-center justify-center touch-manipulation"
            >
              <X size={16} />
            </button>
          </div>

          {/* Scrollable Glass Body */}
          <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3.5 space-y-3 no-scrollbar">
            {/* Compact Status & Activation Card */}
            <div className="p-3.5 rounded-2xl bg-white/[0.07] border border-white/15 space-y-2.5 shadow-inner">
              <p className="text-xs text-gray-200 leading-relaxed">
                {isGranted
                  ? "System alerts are enabled. Scheduled protocols will arrive even when WelBuddy is closed or your screen is locked."
                  : isDenied
                  ? "Notifications are blocked in browser settings. Tap the site settings icon in your address bar and allow Notifications."
                  : "Allow notifications so WelBuddy can nudge your morning brief, focus sprint, and evening unwind while the app is off."}
              </p>

              {isIOS && !isPWA && (
                <div className="p-2.5 rounded-xl bg-violet-500/15 border border-violet-400/30 flex items-start gap-2 text-[11px] text-violet-100 leading-relaxed">
                  <Share2 className="w-4 h-4 text-teal-300 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">iPhone / iPad:</strong> Tap{" "}
                    <span className="underline">Share</span> &rarr;{" "}
                    <span className="underline">Add to Home Screen</span>, then open from your Home Screen and tap Enable.
                  </span>
                </div>
              )}

              {isAndroid && (
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/25 space-y-1.5 text-[11px] text-emerald-100 leading-relaxed">
                  <div className="flex items-start gap-2">
                    <Smartphone className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                    <span>
                      {!isPWA ? (
                        <>
                          <strong className="text-white">Android PWA:</strong> Tap browser{" "}
                          <span className="underline">Menu &rarr; Install app</span> so high-priority alerts wake your lock screen even when the browser is closed. On Samsung/Xiaomi/OnePlus, set{" "}
                          <span className="underline">Battery &rarr; Unrestricted</span> for zero delay.
                        </>
                      ) : (
                        <>
                          <strong className="text-white">Android High-Priority Push Ready:</strong> For instant wake on Samsung/Xiaomi/OnePlus phones, set WelGPT / Chrome battery usage to{" "}
                          <span className="underline">Unrestricted</span>.
                        </>
                      )}
                    </span>
                  </div>
                  {(exactAlarmStatus === "prompt" || exactAlarmStatus === "denied") && (
                    <button
                      type="button"
                      onClick={async () => {
                        const updated = await openAndroidExactAlarmSettings();
                        setExactAlarmStatus(updated);
                      }}
                      className="w-full py-1.5 px-3 rounded-lg bg-emerald-400/20 hover:bg-emerald-400/30 border border-emerald-400/40 text-emerald-200 font-semibold text-[11px] transition-colors"
                    >
                      Allow Exact Alarm Timing (Android Settings)
                    </button>
                  )}
                </div>
              )}

              {!isGranted && !isDenied && (
                <button
                  type="button"
                  onClick={handleEnable}
                  disabled={isActivating}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-teal-400 to-emerald-400 hover:from-teal-300 hover:to-emerald-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-teal-500/20 transition-all active:scale-[0.98] disabled:opacity-60 touch-manipulation"
                >
                  <Bell size={14} />
                  {isActivating ? "Enabling Alerts..." : "Enable Lock-Screen Alerts"}
                </button>
              )}

              {isGranted && (
                <div className="space-y-2 pt-1">
                  {countdown !== null ? (
                    <div className="w-full py-2 px-3 rounded-xl bg-teal-500/15 border border-teal-400/35 text-teal-200 text-xs font-semibold flex items-center justify-center gap-2">
                      <Lock size={13} className="text-teal-300 animate-pulse" />
                      <span>Lock phone now &bull; {countdown}s</span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleTestNow}
                        disabled={isTestingNow}
                        className="py-2 px-3 rounded-xl bg-teal-400/15 hover:bg-teal-400/25 border border-teal-400/35 text-teal-200 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors touch-manipulation disabled:opacity-60"
                      >
                        <Bell size={13} className="text-teal-300 shrink-0" />
                        <span>{isTestingNow ? "Sending..." : "Test Now"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleStartTest}
                        className="py-2 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-gray-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors touch-manipulation"
                      >
                        <Zap size={13} className="text-amber-300 shrink-0" />
                        <span>5s Lock Test</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {testResult && (
                <div className="p-2.5 rounded-xl bg-teal-500/15 border border-teal-400/30 text-teal-200 text-[11px] flex items-start gap-2 leading-relaxed">
                  <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-teal-300" />
                  <span>{testResult}</span>
                </div>
              )}
            </div>

            {/* Alert Channels */}
            <div className="space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-widest text-gray-300/75 px-1">
                Scheduled Protocol Channels
              </p>

              {/* 1. Morning Briefing */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.09] border border-white/10 transition-colors">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="p-2 rounded-xl bg-amber-400/15 border border-amber-400/20 text-amber-300 shrink-0">
                    <Zap size={14} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">Morning Activation</div>
                    <div className="text-[11px] text-gray-300/75 truncate">Daily brief &amp; top goals</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 ml-auto">
                  <input
                    type="time"
                    aria-label="Morning notification time"
                    value={preferences.morningTime}
                    onChange={(e) => handleUpdatePrefs({ morningTime: e.target.value })}
                    className="bg-white/[0.08] border border-white/15 rounded-lg px-2 py-1 text-[11px] text-white [color-scheme:dark]"
                  />
                  <button
                    type="button"
                    role="switch"
                    aria-checked={preferences.morningAlert}
                    aria-label="Toggle morning activation notifications"
                    onClick={() => handleUpdatePrefs({ morningAlert: !preferences.morningAlert })}
                    className={`w-10 h-6 rounded-full transition-colors relative shrink-0 ${
                      preferences.morningAlert ? "bg-teal-400" : "bg-white/20"
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
                        preferences.morningAlert ? "translate-x-5" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* 2. Routine Exercise Sync */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.09] border border-white/10 transition-colors">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="p-2 rounded-xl bg-teal-400/15 border border-teal-400/20 text-teal-300 shrink-0">
                    <Dumbbell size={14} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">Routine Exercise Alerts</div>
                    <div className="text-[11px] text-gray-300/75 truncate">Syncs with scheduled workouts</div>
                  </div>
                </div>
                <div className="flex items-center shrink-0 ml-auto">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={preferences.routineExercises}
                    aria-label="Toggle routine exercise alerts"
                    onClick={() => handleUpdatePrefs({ routineExercises: !preferences.routineExercises })}
                    className={`w-10 h-6 rounded-full transition-colors relative shrink-0 ${
                      preferences.routineExercises ? "bg-teal-400" : "bg-white/20"
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
                        preferences.routineExercises ? "translate-x-5" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* 3. Midday Focus */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.09] border border-white/10 transition-colors">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="p-2 rounded-xl bg-indigo-400/15 border border-indigo-400/20 text-indigo-300 shrink-0">
                    <Clock size={14} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">Midday Focus &amp; Posture</div>
                    <div className="text-[11px] text-gray-300/75 truncate">Deep-work &amp; spine reset</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 ml-auto">
                  <input
                    type="time"
                    aria-label="Midday notification time"
                    value={preferences.middayTime}
                    onChange={(e) => handleUpdatePrefs({ middayTime: e.target.value })}
                    className="bg-white/[0.08] border border-white/15 rounded-lg px-2 py-1 text-[11px] text-white [color-scheme:dark]"
                  />
                  <button
                    type="button"
                    role="switch"
                    aria-checked={preferences.middayFocus}
                    aria-label="Toggle midday focus notifications"
                    onClick={() => handleUpdatePrefs({ middayFocus: !preferences.middayFocus })}
                    className={`w-10 h-6 rounded-full transition-colors relative shrink-0 ${
                      preferences.middayFocus ? "bg-teal-400" : "bg-white/20"
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
                        preferences.middayFocus ? "translate-x-5" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* 4. Evening Downregulation */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.09] border border-white/10 transition-colors">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="p-2 rounded-xl bg-violet-400/15 border border-violet-400/20 text-violet-300 shrink-0">
                    <Moon size={14} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">Evening Downregulation</div>
                    <div className="text-[11px] text-gray-300/75 truncate">Vagus unwind &amp; sleep prep</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 ml-auto">
                  <input
                    type="time"
                    aria-label="Evening notification time"
                    value={preferences.eveningTime}
                    onChange={(e) => handleUpdatePrefs({ eveningTime: e.target.value })}
                    className="bg-white/[0.08] border border-white/15 rounded-lg px-2 py-1 text-[11px] text-white [color-scheme:dark]"
                  />
                  <button
                    type="button"
                    role="switch"
                    aria-checked={preferences.eveningDownregulation}
                    aria-label="Toggle evening downregulation notifications"
                    onClick={() =>
                      handleUpdatePrefs({ eveningDownregulation: !preferences.eveningDownregulation })
                    }
                    className={`w-10 h-6 rounded-full transition-colors relative shrink-0 ${
                      preferences.eveningDownregulation ? "bg-teal-400" : "bg-white/20"
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
                        preferences.eveningDownregulation ? "translate-x-5" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* 5. Hydration Nudges */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.09] border border-white/10 transition-colors">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="p-2 rounded-xl bg-sky-400/15 border border-sky-400/20 text-sky-300 shrink-0">
                    <Droplets size={14} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">Hydration &amp; Breathwork</div>
                    <div className="text-[11px] text-gray-300/75 truncate">
                      Every {preferences.hydrationFrequencyHours}h reset
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 ml-auto">
                  <select
                    aria-label="Hydration interval"
                    value={preferences.hydrationFrequencyHours}
                    onChange={(e) =>
                      handleUpdatePrefs({ hydrationFrequencyHours: Number(e.target.value) })
                    }
                    className="bg-white/[0.08] border border-white/15 rounded-lg px-2 py-1 text-[11px] text-white [color-scheme:dark]"
                  >
                    <option value={1}>1h</option>
                    <option value={2}>2h</option>
                    <option value={3}>3h</option>
                  </select>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={preferences.hydrationNudges}
                    aria-label="Toggle hydration nudges"
                    onClick={() => handleUpdatePrefs({ hydrationNudges: !preferences.hydrationNudges })}
                    className={`w-10 h-6 rounded-full transition-colors relative shrink-0 ${
                      preferences.hydrationNudges ? "bg-teal-400" : "bg-white/20"
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
                        preferences.hydrationNudges ? "translate-x-5" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Sticky Glass Footer */}
          <div className="relative z-10 shrink-0 px-4 py-3 border-t border-white/15 bg-white/[0.04] flex items-center justify-between gap-3">
            <span
              className={`text-[11px] truncate ${
                syncStatus.state === "synced"
                  ? "text-emerald-300"
                  : syncStatus.state === "error"
                    ? "text-amber-300"
                    : "text-gray-300/75"
              }`}
              title={syncStatus.text}
            >
              {syncStatus.text}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white font-semibold text-xs transition-colors touch-manipulation shrink-0"
            >
              Done
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );

  return createPortal(content, document.body);
}
