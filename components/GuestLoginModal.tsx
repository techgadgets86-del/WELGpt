"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Lock, LogIn, X } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { useRouter } from "next/navigation";

const subscribeNoop = () => () => {};

export default function GuestLoginModal() {
  const { showGuestModal, setShowGuestModal } = useAuth();
  const router = useRouter();
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);

  useEffect(() => {
    if (!showGuestModal || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowGuestModal(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [showGuestModal, setShowGuestModal]);

  if (!mounted || !showGuestModal) return null;

  return createPortal(
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={() => setShowGuestModal(false)}
        className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(0.75rem+env(safe-area-inset-bottom))] bg-[#0a0a1a]/80 backdrop-blur-sm"
      >
        <motion.div
          initial={{ scale: 0.9, y: 20 }}
          animate={{ scale: 1, y: 0 }}
          exit={{ scale: 0.9, y: 20 }}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-label="Unlock This Feature"
          className="w-full max-w-md max-h-full flex flex-col bg-[#111127] border border-white/10 rounded-2xl sm:rounded-3xl shadow-2xl relative overflow-hidden"
        >
          <div className="absolute top-0 right-0 w-32 h-32 bg-violet-500/20 blur-[60px] pointer-events-none rounded-full" />

          <div className="shrink-0 flex items-center justify-end px-5 pt-4 relative z-20">
            <button
              type="button"
              onClick={() => setShowGuestModal(false)}
              aria-label="Close modal"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/15 flex items-center justify-center transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 sm:px-8 pb-6 sm:pb-8 pt-2 relative z-10">
            <div className="flex justify-center mb-5">
              <div className="p-4 bg-white/5 rounded-2xl border border-white/10">
                <Lock size={32} className="text-violet-400" />
              </div>
            </div>

            <h2 className="text-2xl font-bold text-center text-white mb-2">
              Unlock This Feature
            </h2>
            <p className="text-center text-gray-400 text-sm mb-7">
              This feature requires a free account to securely sync your personalized AI metrics and routines.
            </p>

            <div className="space-y-3">
              <button
                onClick={() => {
                  setShowGuestModal(false);
                  router.push("/login");
                }}
                className="w-full py-3.5 rounded-xl font-bold text-black bg-white hover:bg-gray-200 transition-colors flex items-center justify-center gap-2"
              >
                <LogIn size={20} />
                Create Free Account
              </button>
              <button
                onClick={() => setShowGuestModal(false)}
                className="w-full py-3.5 rounded-xl font-medium text-gray-400 hover:bg-white/5 transition-colors"
              >
                Maybe Later
              </button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body
  );
}
