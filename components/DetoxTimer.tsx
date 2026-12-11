"use client";

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Square, BrainCircuit, CheckCircle2 } from "lucide-react";
import { Capacitor } from "@capacitor/core";
import {
  ANDROID_HIGH_CHANNEL_ID,
  ensureAndroidNotificationChannel,
  getPermissionStatus,
  requestNotificationPermission,
  showInstantNotification,
} from "@/lib/advancedNotifications";

const DETOX_NOTIF_ID = 42001;

function playCompletionChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof window.AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.12);
      gain.gain.setValueAtTime(0.06, ctx.currentTime + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + idx * 0.12 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.12);
      osc.stop(ctx.currentTime + idx * 0.12 + 0.36);
    });
  } catch {
    // Audio playback blocked
  }
}

export default function DetoxTimer() {
  const [duration, setDuration] = useState<number>(0);
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [isActive, setIsActive] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const endTimeRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isActive || !endTimeRef.current) return;

    const tick = () => {
      if (!endTimeRef.current) return;
      const remaining = Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000));
      setTimeLeft(remaining);

      if (remaining <= 0) {
        endTimeRef.current = null;
        setIsActive(false);
        setIsCompleted(true);
        playCompletionChime();
        showInstantNotification({
          title: "WelGPT Detox Complete!",
          body: "Your receptor reset timer finished. Great focus.",
          url: "/detox",
          tag: "welbuddy-detox-complete",
        }).catch(() => null);
      }
    };

    const interval = setInterval(tick, 500);
    return () => clearInterval(interval);
  }, [isActive]);

  const startDetox = (seconds: number) => {
    const endMs = Date.now() + seconds * 1000;
    endTimeRef.current = endMs;
    setDuration(seconds);
    setTimeLeft(seconds);
    setIsCompleted(false);
    setIsActive(true);

    // Ensure OS notification permission is requested on click so completion notification arrives
    if (getPermissionStatus() === "default") {
      requestNotificationPermission().catch(() => null);
    }

    if (Capacitor.isNativePlatform()) {
      ensureAndroidNotificationChannel()
        .then(async () => {
          const { LocalNotifications } = await import("@capacitor/local-notifications");
          await LocalNotifications.cancel({ notifications: [{ id: DETOX_NOTIF_ID }] }).catch(
            () => null
          );
          await LocalNotifications.schedule({
            notifications: [
              {
                id: DETOX_NOTIF_ID,
                title: "WelGPT Detox Complete!",
                body: "Your receptor reset timer finished. Great focus.",
                channelId: ANDROID_HIGH_CHANNEL_ID,
                schedule: { at: new Date(endMs), allowWhileIdle: true },
                extra: { url: "/detox" },
              },
            ],
          });
        })
        .catch(() => null);
    }
  };

  const stopDetox = () => {
    endTimeRef.current = null;
    setIsActive(false);
    setIsCompleted(false);
    setTimeLeft(0);
    setDuration(0);

    if (Capacitor.isNativePlatform()) {
      import("@capacitor/local-notifications")
        .then(({ LocalNotifications }) =>
          LocalNotifications.cancel({ notifications: [{ id: DETOX_NOTIF_ID }] })
        )
        .catch(() => null);
    }
  };

  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  const progress = duration > 0 ? 1 - timeLeft / duration : 0;

  return (
    <div className="mt-16 p-6 sm:p-8 md:p-12 rounded-[2rem] border border-white/10 bg-[#050510]/50 relative overflow-hidden backdrop-blur-xl">
      {/* Background ambient glow */}
      <div
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] rounded-full blur-[100px] opacity-20 pointer-events-none transition-colors duration-1000"
        style={{
          backgroundColor: isActive
            ? `rgb(${255 * (1 - progress)}, ${100 + 155 * progress}, 255)`
            : "rgba(124, 58, 237, 0.5)",
        }}
      />

      <div className="flex flex-col items-center relative z-10">
        <div className="flex items-center gap-3 mb-2">
          <BrainCircuit className="text-fuchsia-400" />
          <h2 className="text-xl sm:text-2xl font-bold tracking-widest uppercase font-mono text-white text-center">
            Receptor Reset Protocol
          </h2>
        </div>
        <p className="text-gray-400 text-center max-w-md mb-10 text-sm">
          Initiate a distraction fast. The focus visualizer tracks wall-clock progress and notifies you on completion.
        </p>

        {/* Neuro-Core Visualizer */}
        <div className="relative w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center mb-10">
          {[1, 2, 3].map((ring) => (
            <motion.div
              key={ring}
              animate={{ rotate: isActive ? 360 : 0 }}
              transition={{ duration: 20 * ring, repeat: Infinity, ease: "linear" }}
              className="absolute inset-0 rounded-full border border-white/5"
              style={{
                width: `${100 + ring * 20}%`,
                height: `${100 + ring * 20}%`,
                top: `-${ring * 10}%`,
                left: `-${ring * 10}%`,
              }}
            />
          ))}

          {/* Liquid Core */}
          <div className="relative w-44 h-44 sm:w-48 sm:h-48 rounded-full overflow-hidden border-2 border-white/10 bg-black/50 shadow-[inset_0_0_50px_rgba(0,0,0,0.8)]">
            <motion.div
              className="absolute bottom-0 left-0 right-0 w-full bg-gradient-to-t from-emerald-500 to-cyan-400 opacity-80"
              initial={{ height: "0%" }}
              animate={{ height: `${progress * 100}%` }}
              transition={{ duration: 0.5, ease: "easeInOut" }}
            />
            <motion.div
              className="absolute inset-0 bg-gradient-to-b from-rose-600/40 to-orange-500/20 mix-blend-overlay"
              initial={{ opacity: 1 }}
              animate={{ opacity: 1 - progress }}
            />

            <div className="absolute inset-0 flex flex-col items-center justify-center mix-blend-difference text-white">
              <span className="font-mono text-3xl sm:text-4xl font-bold tracking-tighter">
                {isActive ? formatTime(timeLeft) : "00:00:00"}
              </span>
              <span className="text-xs tracking-widest uppercase mt-1 opacity-70">
                {isActive
                  ? `${Math.round(progress * 100)}% Cleansed`
                  : isCompleted
                    ? "Complete"
                    : "Awaiting Protocol"}
              </span>
            </div>
          </div>

          <AnimatePresence>
            {isActive && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 pointer-events-none"
              >
                {[...Array(12)].map((_, i) => (
                  <motion.div
                    key={i}
                    className="absolute top-1/2 left-1/2 w-1.5 h-1.5 bg-emerald-400 rounded-full"
                    animate={{
                      x: [0, Math.cos(i * 30) * (100 + ((i * 17) % 50))],
                      y: [0, Math.sin(i * 30) * (100 + ((i * 23) % 50))],
                      opacity: [1, 0],
                      scale: [1, 0],
                    }}
                    transition={{
                      duration: 2 + ((i * 7) % 2),
                      repeat: Infinity,
                      delay: ((i * 11) % 20) / 10,
                    }}
                  />
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {isCompleted && (
          <div className="mb-6 px-4 py-2.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-xs sm:text-sm font-semibold flex items-center gap-2">
            <CheckCircle2 size={16} className="shrink-0" />
            <span>Protocol Complete! Receptor reset notification sent.</span>
          </div>
        )}

        {/* Controls */}
        {!isActive ? (
          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4">
            <button
              type="button"
              onClick={() => startDetox(60)}
              className="px-6 py-3 rounded-full border border-white/10 hover:bg-white/5 text-gray-300 font-mono text-sm uppercase tracking-wider transition-colors"
            >
              1 Min Test
            </button>
            <button
              type="button"
              onClick={() => startDetox(3600)}
              className="px-6 py-3 rounded-full border border-white/10 hover:bg-white/5 text-gray-300 font-mono text-sm uppercase tracking-wider transition-colors"
            >
              1 Hour
            </button>
            <button
              type="button"
              onClick={() => startDetox(86400)}
              className="px-8 py-3 rounded-full bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-mono text-sm uppercase tracking-wider transition-colors shadow-[0_0_20px_rgba(192,132,252,0.4)]"
            >
              24 Hours
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={stopDetox}
            className="flex items-center gap-2 px-8 py-3 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-400 hover:bg-rose-500/20 font-mono text-sm uppercase tracking-wider transition-colors"
          >
            <Square size={16} /> Abort Protocol
          </button>
        )}
      </div>
    </div>
  );
}
