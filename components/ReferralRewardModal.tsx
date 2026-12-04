"use client";

import React, { useState, useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { X, Copy, Check, Gift, CheckCircle2 } from "lucide-react";
import confetti from "canvas-confetti";
import { useAuth } from "@/lib/AuthContext";

const subscribeNoop = () => () => {};

interface ReferralRewardModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ReferralRewardModal({ isOpen, onClose }: ReferralRewardModalProps) {
  const { user } = useAuth();
  const [copied, setCopied] = useState(false);
  const [referralCount, setReferralCount] = useState(() => {
    if (typeof window === "undefined") return 1;
    try {
      const stored = localStorage.getItem("welgpt_referrals_completed");
      const parsed = stored ? parseInt(stored, 10) : 1;
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 1;
    } catch {
      return 1;
    }
  });
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);

  const referralCode = user?.uid ? user.uid.substring(0, 8).toUpperCase() : "FOCUS77";
  const shareUrl = `https://welgpt.space/quiz?ref=${referralCode}`;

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

  const handleCopy = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleSimulateFriendInvite = () => {
    const next = Math.min(3, referralCount + 1);
    setReferralCount(next);
    localStorage.setItem("welgpt_referrals_completed", next.toString());
    if (next === 3) {
      localStorage.setItem("welgpt_pro_unlocked", "true");
      try {
        confetti({
          particleCount: 100,
          spread: 70,
          origin: { y: 0.6 }
        });
      } catch {}
    }
  };

  const isUnlocked = referralCount >= 3;

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(0.75rem+env(safe-area-inset-bottom))] pl-[calc(0.75rem+env(safe-area-inset-left))] pr-[calc(0.75rem+env(safe-area-inset-right))]"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.95, y: 20 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.95, y: 20 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Unlock 1 Month Pro Free"
            className="w-full max-w-lg max-h-full flex flex-col bg-[#0e0e24] border border-violet-500/30 rounded-2xl sm:rounded-3xl shadow-2xl relative overflow-hidden"
          >
            {/* Background ambient glow */}
            <div className="absolute top-0 right-0 w-48 h-48 bg-violet-600/20 rounded-full blur-3xl pointer-events-none" />

            {/* Sticky Header with Badge & Close Button */}
            <div className="shrink-0 flex items-center justify-between gap-3 px-5 sm:px-7 py-4 border-b border-white/10 bg-[#0e0e24]/95 backdrop-blur-md z-20">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-violet-500/10 text-violet-300 border border-violet-500/20">
                <Gift size={14} className="text-violet-400 shrink-0" />
                <span>Viral Community Pass</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close referral modal"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/15 flex items-center justify-center shrink-0 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-7 py-5 relative z-10">
              <h3 className="text-xl sm:text-2xl font-extrabold text-white mb-1.5 tracking-tight">
                Unlock 1 Month Pro Free
              </h3>
              <p className="text-xs text-gray-400 font-light leading-relaxed mb-5">
                Zero credit card needed. When 3 friends complete the 2-minute <strong>Attention Age Audit</strong> using your link, your account immediately unlocks all Pro features.
              </p>

              {/* 3-Step Milestone Progress Bar */}
              <div className="p-4 sm:p-5 rounded-2xl bg-[#141432] border border-white/5 mb-5">
                <div className="flex items-center justify-between text-xs font-medium mb-3">
                  <span className="text-gray-300">Invite Progress</span>
                  <span className="font-mono text-violet-400 font-bold">
                    {referralCount} / 3 Completed
                  </span>
                </div>

                {/* Progress Line */}
                <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden mb-4">
                  <motion.div
                    className="h-full bg-gradient-to-r from-violet-500 to-teal-400"
                    initial={{ width: "0%" }}
                    animate={{ width: `${(referralCount / 3) * 100}%` }}
                    transition={{ duration: 0.5 }}
                  />
                </div>

                {/* Milestones */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  {[1, 2, 3].map((step) => {
                    const completedStep = step <= referralCount;
                    return (
                      <div
                        key={step}
                        className={`p-2.5 sm:p-3 rounded-xl border text-xs transition-all ${
                          completedStep
                            ? "bg-violet-600/20 border-violet-500/40 text-white"
                            : "bg-white/[0.02] border-white/5 text-gray-500"
                        }`}
                      >
                        <div className="flex items-center justify-center mb-1">
                          {completedStep ? (
                            <CheckCircle2 size={16} className="text-teal-400" />
                          ) : (
                            <span className="w-4 h-4 rounded-full border border-gray-600 text-[10px] flex items-center justify-center font-mono">
                              {step}
                            </span>
                          )}
                        </div>
                        <p className="font-semibold text-[11px]">
                          Friend {step}
                        </p>
                        <span className="text-[10px] opacity-75">
                          {completedStep ? "Audit Taken" : "Pending"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Unlocked Celebration Banner */}
              {isUnlocked && (
                <div className="mb-5 p-4 rounded-2xl bg-teal-500/10 border border-teal-500/30 text-center">
                  <p className="text-teal-300 font-bold text-sm">
                    🎉 Pro Protocol Unlocked!
                  </p>
                  <p className="text-xs text-gray-300 mt-0.5">
                    Your 30 days of complimentary AI Coach &amp; NSDR deep work access are active.
                  </p>
                </div>
              )}

              {/* Referral Link Box */}
              <div className="mb-5">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-2">
                  Your Unique Invite Link
                </label>
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[#090918] border border-white/10">
                  <span className="flex-1 text-xs font-mono text-gray-300 truncate pl-2">
                    {shareUrl}
                  </span>
                  <button
                    onClick={handleCopy}
                    className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 shrink-0"
                  >
                    {copied ? <Check size={14} className="text-teal-300" /> : <Copy size={14} />}
                    <span>{copied ? "Copied" : "Copy"}</span>
                  </button>
                </div>
              </div>

              {/* Quick Share Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                <a
                  href={`https://api.whatsapp.com/send?text=${encodeURIComponent(
                    `What is your digital Attention Age? I just took the WelGPT focus audit and my score was eye-opening. Take the free 2-min audit here: ${shareUrl}`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-3 px-4 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center justify-center gap-2 transition-all"
                >
                  <span>Share to WhatsApp</span>
                </a>

                <a
                  href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(
                    `My attention age is aging faster than my biological age due to dopamine fragmentation. Check your Attention Age free: ${shareUrl}`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-3 px-4 rounded-xl bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/30 text-sky-300 text-xs font-bold flex items-center justify-center gap-2 transition-all"
                >
                  <span>Post on X / Twitter</span>
                </a>
              </div>

              {/* Demo / Testing button */}
              {!isUnlocked && (
                <div className="text-center pt-1">
                  <button
                    onClick={handleSimulateFriendInvite}
                    className="text-[10px] text-gray-500 hover:text-gray-400 underline font-mono"
                  >
                    [Simulate friend completing audit]
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
