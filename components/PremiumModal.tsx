"use client";

import { motion, AnimatePresence } from "framer-motion";
import { Check, X, Crown, Sparkles, Minus } from "lucide-react";
import { useState, useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/lib/AuthContext";
import { useRevenueCat } from "@/lib/useRevenueCat";
import { getPaddle } from "@/lib/paddle/client";
import { getStoredRef } from "@/lib/referralClient";
import { Paddle } from "@paddle/paddle-js";

const subscribeNoop = () => () => {};

interface PremiumModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function PremiumModal({ isOpen, onClose }: PremiumModalProps) {
  const [isProcessing, setIsProcessing] = useState(false);
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const { user, updateUserData } = useAuth();
  const { purchasePackage, packages, restorePurchases } = useRevenueCat();
  const [paddle, setPaddle] = useState<Paddle>();

  useEffect(() => {
    // Only init Paddle on web
    if (typeof window !== "undefined") {
      getPaddle().then((paddleInstance) => {
        if (paddleInstance) setPaddle(paddleInstance);
      }).catch((e) => {
        console.error("Paddle init error:", e);
      });
    }
  }, []);

  // Lock body scroll and support Escape key while modal is open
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

  const handleSubscribe = async () => {
    setIsProcessing(true);

    // Paddle Web Checkout — enabled on ALL Web AND Desktop/Mobile PWA installs!
    // Only native Capacitor mobile shells use RevenueCat.
    const isNativeCapacitor =
      typeof window !== "undefined" &&
      (navigator.userAgent.includes("Capacitor") ||
        Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()));

    if (typeof window !== "undefined" && !isNativeCapacitor) {
      setIsProcessing(false);
      if (!paddle?.Initialized) {
        alert("Payment system is still initializing. Please wait a second.");
        return;
      }

      const storedRef = getStoredRef();
      const customData: Record<string, string> = {};
      if (user?.uid) customData.userId = user.uid;
      if (storedRef) customData.referral = storedRef;

      paddle.Checkout.open({
        settings: {
          displayMode: "overlay",
          variant: "one-page",
          theme: "dark",
          successUrl: `${window.location.origin}/welcome`
        },
        items: [{
          priceId: process.env.NEXT_PUBLIC_PADDLE_PRICE_PREMIUM_MONTH || process.env.NEXT_PUBLIC_PADDLE_PRICE_PRO_MONTH || "pri_01m30qhbzrs6gyp4nddqnszyat",
          quantity: 1
        }],
        customer: user?.email ? { email: user.email } : undefined,
        customData: Object.keys(customData).length > 0 ? customData : undefined
      });
      return;
    }

    // Attempt RevenueCat Mobile Native Purchase
    let success = false;
    if (packages && packages.length > 0) {
      success = await purchasePackage(packages[0]);
    }

    if (success) {
      await updateUserData({ isPremium: true, aiPlanTokens: 999, aiChatTokens: 9999 });
      alert("Welcome to WelGPT Adaptive Premium! All limits have been removed.");
      onClose();
    } else if (packages && packages.length > 0) {
      alert("Purchase was cancelled or failed. Please try again.");
    }

    setIsProcessing(false);
  };

  const handleRestore = async () => {
    setIsProcessing(true);
    const restored = await restorePurchases();
    if (restored) {
      await updateUserData({ isPremium: true, aiPlanTokens: 999, aiChatTokens: 9999 });
      alert("Welcome back! Your premium access has been restored.");
      onClose();
    } else {
      alert("No active premium subscription found to restore.");
    }
    setIsProcessing(false);
  };

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 md:p-6 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(0.75rem+env(safe-area-inset-bottom))] pl-[calc(0.75rem+env(safe-area-inset-left))] pr-[calc(0.75rem+env(safe-area-inset-right))]"
        >
          <motion.div
            initial={{ scale: 0.95, y: 16 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.95, y: 16 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="WelGPT Adaptive Premium Pricing"
            className="w-full max-w-4xl max-h-full flex flex-col bg-gradient-to-b from-[#111127] to-[#0a0a1a] rounded-2xl sm:rounded-3xl border border-violet-500/30 shadow-2xl relative overflow-hidden"
          >
            {/* Background glow */}
            <div className="absolute top-0 right-0 w-64 h-64 bg-violet-500/10 blur-[100px] rounded-full pointer-events-none" />
            <div className="absolute bottom-0 left-0 w-64 h-64 bg-teal-500/10 blur-[100px] rounded-full pointer-events-none" />

            {/* Sticky always-visible header with Close (X) button */}
            <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 md:px-8 py-3.5 sm:py-4 border-b border-white/10 bg-[#111127]/95 backdrop-blur-md z-20">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-violet-500/20 text-violet-300 text-xs sm:text-sm font-bold tracking-wider uppercase border border-violet-500/30 shadow-[0_0_15px_rgba(124,58,237,0.2)]">
                <Crown size={14} className="shrink-0" />
                <span className="truncate">WelGPT Adaptive Premium</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close pricing modal"
                className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/15 flex items-center justify-center shrink-0 transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            {/* Scrollable body constrained to usable display height */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 md:px-8 py-5 sm:py-6 relative z-10">
              <div className="text-center mb-6 sm:mb-8">
                <h2 className="text-2xl sm:text-4xl md:text-5xl font-black text-white mb-4 leading-tight tracking-tight">
                  WelGPT <span className="text-transparent bg-clip-text bg-gradient-to-r from-violet-400 to-teal-400">adapts to you.</span>
                </h2>

                <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-2 sm:gap-3 text-gray-400 font-medium text-xs sm:text-sm">
                  <span>Today</span>
                  <span className="hidden sm:inline">&rarr;</span>
                  <span className="sm:hidden">&darr;</span>
                  <span className="text-white">You take action</span>
                  <span className="hidden sm:inline">&rarr;</span>
                  <span className="sm:hidden">&darr;</span>
                  <span className="text-violet-400">WelGPT learns</span>
                  <span className="hidden sm:inline">&rarr;</span>
                  <span className="sm:hidden">&darr;</span>
                  <span className="text-teal-400">Tomorrow&apos;s plan changes</span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 mb-6 sm:mb-8">
                {/* FREE TIER */}
                <div className="bg-white/5 border border-white/10 rounded-2xl sm:rounded-3xl p-5 sm:p-7 flex flex-col">
                  <h3 className="text-xl sm:text-2xl font-bold text-gray-300 mb-1.5">Free</h3>
                  <p className="text-gray-400 text-xs sm:text-sm mb-4 pb-4 border-b border-white/5">The foundational wellness toolkit.</p>

                  <div className="space-y-3 flex-1">
                    {[
                      "Standard Daily Plan",
                      "Unlimited General AI Chat",
                      "5 Personalized AI Messages",
                      "Basic Nutrition Tracking",
                      "Basic Meditation Library",
                      "Standard Analytics"
                    ].map((feat, i) => (
                      <div key={i} className="flex items-center gap-3 text-gray-300">
                        <Minus size={16} className="text-gray-500 shrink-0" />
                        <span className="text-sm">{feat}</span>
                      </div>
                    ))}
                    <div className="flex items-center gap-3 text-gray-400 opacity-75 mt-3 pt-3 border-t border-white/5">
                      <span className="text-xs uppercase tracking-wider font-bold border border-gray-600 px-2 py-0.5 rounded text-gray-400">Ad-Supported</span>
                    </div>
                  </div>
                </div>

                {/* PREMIUM TIER */}
                <div className="bg-gradient-to-b from-violet-900/40 to-teal-900/20 border border-violet-500/40 rounded-2xl sm:rounded-3xl p-5 sm:p-7 flex flex-col relative shadow-[0_0_30px_rgba(124,58,237,0.15)]">
                  <div className="mb-3">
                    <span className="inline-block bg-gradient-to-r from-violet-500 to-teal-500 text-white text-[11px] font-bold px-3.5 py-1 rounded-full uppercase tracking-widest shadow-lg">
                      Recommended
                    </span>
                  </div>

                  <h3 className="text-xl sm:text-2xl font-black text-white mb-1.5">Premium</h3>
                  <p className="text-violet-300 text-xs sm:text-sm mb-4 pb-4 border-b border-violet-500/20">The adaptive personalization engine.</p>

                  <div className="space-y-3 flex-1">
                    {[
                      "Adaptive Daily Plans",
                      "Unlimited WelBuddy AI Co-Pilot",
                      "Unlimited AI Plan Generations",
                      "Personalized Nutrition Logic",
                      "Adaptive Training Routines",
                      "Advanced Health Analytics"
                    ].map((feat, i) => (
                      <div key={i} className="flex items-center gap-3 text-white">
                        <Check size={18} className="text-teal-400 shrink-0" />
                        <span className="text-sm font-bold">{feat}</span>
                      </div>
                    ))}
                    <div className="flex items-center gap-3 text-emerald-400 mt-3 pt-3 border-t border-violet-500/20">
                      <Sparkles size={16} className="shrink-0" />
                      <span className="text-sm font-bold">Completely Ad-Free</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="max-w-md mx-auto text-center pb-2">
                <button
                  onClick={handleSubscribe}
                  disabled={isProcessing}
                  className="w-full flex items-center justify-center gap-3 py-4 sm:py-5 rounded-2xl font-black tracking-wide text-white text-base sm:text-lg bg-gradient-to-r from-violet-600 to-teal-600 hover:scale-[1.01] transition-transform shadow-[0_0_30px_rgba(45,212,191,0.3)] mb-3 uppercase disabled:opacity-80 disabled:scale-100"
                >
                  {isProcessing ? (
                    <>
                      <motion.div
                        animate={{ rotate: 360 }}
                        transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
                        className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full"
                      />
                      <span>Processing Securely...</span>
                    </>
                  ) : (
                    "Unlock Adaptive Premium"
                  )}
                </button>
                <p className="text-gray-400 text-xs sm:text-sm">Cancel anytime. Only $9.99/month.</p>
                <button
                  onClick={handleRestore}
                  disabled={isProcessing}
                  className="mt-3 text-xs font-bold text-gray-400 hover:text-white uppercase tracking-widest transition-colors"
                >
                  Restore Purchases
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
