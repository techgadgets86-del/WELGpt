"use client";

import React, { useState, useEffect, useCallback, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { X, Copy, Check, Gift, CheckCircle2, RefreshCw, Share2, LogIn, Loader2 } from "lucide-react";
import confetti from "canvas-confetti";
import Link from "next/link";
import { useAuth } from "@/lib/AuthContext";

const subscribeNoop = () => () => {};

interface ReferralRewardModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ReferralSummaryState {
  referralCode: string;
  shareUrl: string;
  referralCount: number;
  goalCount: number;
  isRewardUnlocked: boolean;
  referralProExpiresAt: string | null;
}

function copyToClipboardSafe(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text: string): boolean {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export default function ReferralRewardModal({ isOpen, onClose }: ReferralRewardModalProps) {
  const { user, profile } = useAuth();
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [summary, setSummary] = useState<ReferralSummaryState | null>(null);
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);

  const isFullAccount = Boolean(user && !user.isAnonymous);

  const fetchReferralStatus = useCallback(async (celebrateIfNew = false) => {
    if (!user || user.isAnonymous) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/referrals/me", {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await res.json();
      if (!res.ok || data.ok === false) {
        throw new Error(data.error || "Could not load referral progress.");
      }
      if (data.requiresAccount) {
        setSummary(null);
        return;
      }
      const next: ReferralSummaryState = {
        referralCode: data.referralCode,
        shareUrl: data.shareUrl,
        referralCount: Number(data.referralCount || 0),
        goalCount: Number(data.goalCount || 3),
        isRewardUnlocked: Boolean(data.isRewardUnlocked),
        referralProExpiresAt: data.referralProExpiresAt || null,
      };
      setSummary(next);

      if (celebrateIfNew && next.isRewardUnlocked && typeof window !== "undefined") {
        const celebKey = `welgpt_ref_celebrated_${user.uid}`;
        if (!localStorage.getItem(celebKey)) {
          localStorage.setItem(celebKey, "1");
          try {
            confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } });
          } catch {}
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load referral progress.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!isOpen || !isFullAccount) return;
    fetchReferralStatus(true);
  }, [isOpen, isFullAccount, fetchReferralStatus]);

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

  const fallbackCode = profile?.referralCode || (user?.uid ? user.uid.replace(/[^A-Za-z0-9]/g, "").substring(0, 8).toUpperCase() : "");
  const referralCode = summary?.referralCode || fallbackCode;
  const shareUrl = summary?.shareUrl || (referralCode ? `https://welgpt.space/quiz?ref=${encodeURIComponent(referralCode)}` : "https://welgpt.space/quiz");
  const goalCount = summary?.goalCount || 3;
  const referralCount = Math.min(goalCount, summary?.referralCount ?? profile?.referralCount ?? 0);
  const totalCount = summary?.referralCount ?? profile?.referralCount ?? 0;
  const isUnlocked = Boolean(summary?.isRewardUnlocked || (profile?.referralProExpiresAt && Date.parse(profile.referralProExpiresAt) > Date.now()));
  const expiresLabel = (() => {
    const raw = summary?.referralProExpiresAt || profile?.referralProExpiresAt;
    if (!raw) return null;
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  })();

  const handleCopy = async () => {
    const ok = await copyToClipboardSafe(shareUrl);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleNativeShare = async () => {
    const text = "What is your digital Attention Age? I just took the free 2-minute WelGPT focus audit and my score was eye-opening.";
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "WelGPT Attention Age Audit", text, url: shareUrl });
        return;
      } catch {
        // User cancelled or unsupported — fall back to copy
      }
    }
    await handleCopy();
  };

  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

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

            {/* Sticky Header */}
            <div className="shrink-0 flex items-center justify-between gap-3 px-5 sm:px-7 py-4 border-b border-white/10 bg-[#0e0e24]/95 backdrop-blur-md z-20">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-violet-500/10 text-violet-300 border border-violet-500/20">
                <Gift size={14} className="text-violet-400 shrink-0" />
                <span>Viral Community Pass</span>
              </div>
              <div className="flex items-center gap-2">
                {isFullAccount && (
                  <button
                    type="button"
                    onClick={() => fetchReferralStatus(true)}
                    disabled={loading}
                    aria-label="Refresh referral progress"
                    className="w-9 h-9 rounded-full bg-white/5 hover:bg-white/15 text-gray-300 border border-white/10 flex items-center justify-center shrink-0 transition-colors disabled:opacity-50"
                  >
                    <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close referral modal"
                  className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/15 flex items-center justify-center shrink-0 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-7 py-5 relative z-10">
              <h3 className="text-xl sm:text-2xl font-extrabold text-white mb-1.5 tracking-tight">
                Unlock 1 Month Pro Free
              </h3>
              <p className="text-xs text-gray-400 font-light leading-relaxed mb-5">
                Zero credit card needed. When 3 friends complete the 2-minute <strong>Attention Age Audit</strong> using your personal link, your account automatically unlocks 30 days of Pro.
              </p>

              {!isFullAccount ? (
                <div className="p-5 sm:p-6 rounded-2xl bg-[#141432] border border-violet-500/30 text-center space-y-4">
                  <p className="text-sm text-gray-200 font-medium">
                    Sign in with Google or Email to claim your personal invite link and track your 3 friends in real time.
                  </p>
                  <Link
                    href="/login?redirect=/"
                    onClick={onClose}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-bold transition-colors shadow-lg shadow-violet-600/30"
                  >
                    <LogIn size={16} />
                    <span>Sign In to Unlock Invite Link</span>
                  </Link>
                </div>
              ) : (
                <>
                  {errorMsg && (
                    <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                      {errorMsg}
                    </div>
                  )}

                  {/* 3-Step Milestone Progress Bar */}
                  <div className="p-4 sm:p-5 rounded-2xl bg-[#141432] border border-white/5 mb-5">
                    <div className="flex items-center justify-between text-xs font-medium mb-3">
                      <span className="text-gray-300">Verified Friend Progress</span>
                      <span className="font-mono text-violet-400 font-bold flex items-center gap-1.5">
                        {loading && <Loader2 size={12} className="animate-spin" />}
                        {totalCount} / {goalCount} Completed
                      </span>
                    </div>

                    <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden mb-4">
                      <motion.div
                        className="h-full bg-gradient-to-r from-violet-500 to-teal-400"
                        initial={{ width: "0%" }}
                        animate={{ width: `${Math.min(100, (referralCount / goalCount) * 100)}%` }}
                        transition={{ duration: 0.45 }}
                      />
                    </div>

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
                            <p className="font-semibold text-[11px]">Friend {step}</p>
                            <span className="text-[10px] opacity-75">
                              {completedStep ? "Verified" : "Pending"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Unlocked Banner */}
                  {isUnlocked && (
                    <div className="mb-5 p-4 rounded-2xl bg-teal-500/10 border border-teal-500/30 text-center">
                      <p className="text-teal-300 font-bold text-sm">
                        Pro Protocol Unlocked!
                      </p>
                      <p className="text-xs text-gray-300 mt-0.5">
                        Your 30 days of complimentary AI Coach &amp; NSDR deep work access are active
                        {expiresLabel ? ` through ${expiresLabel}` : ""}.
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
                        type="button"
                        onClick={handleCopy}
                        className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 shrink-0"
                      >
                        {copied ? <Check size={14} className="text-teal-300" /> : <Copy size={14} />}
                        <span>{copied ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                  </div>

                  {/* Quick Share Buttons */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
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

                  {canNativeShare && (
                    <button
                      type="button"
                      onClick={handleNativeShare}
                      className="w-full py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 text-xs font-semibold flex items-center justify-center gap-2 transition-all"
                    >
                      <Share2 size={14} />
                      <span>Share via Device Menu</span>
                    </button>
                  )}

                  <p className="text-[11px] text-gray-500 text-center mt-4 leading-relaxed">
                    Progress updates automatically when a friend finishes the quiz with your link. Self-referrals and duplicate submissions are filtered automatically.
                  </p>
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
