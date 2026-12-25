"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Sparkles, Share2, Download, Image as ImageIcon, PaintBucket, Loader2, ArrowRight, Brain } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import * as htmlToImage from "html-to-image";
import { useAuth } from "@/lib/AuthContext";
import { useUnifiedPlan, scoreQuoteForTheme, FOCUS_THEME_LABELS, type FocusTheme } from "@/lib/unifiedPlanSync";
import OFFLINE_QUOTES from "@/lib/fallback-quotes.json";
import FALLBACK_IMAGES from "@/lib/fallback-images.json";

const CURATED_THEME_QUOTES: Record<FocusTheme, Array<{ quote: string; author: string }>> = {
  focus: [
    { quote: "Guard one 90-minute block of single-tab focus today, and you outpace a week of fragmented busyness.", author: "WelGPT Focus Protocol" },
    { quote: "Attention is the currency of your mind—spend it deliberately on what moves your life forward.", author: "WelGPT Neuro-Lab" },
    { quote: "Clarity arrives the moment you close the extra tabs and commit to the one task in front of you.", author: "WelGPT Operator" },
  ],
  detox: [
    { quote: "When you drop cheap dopamine loops, your natural drive and quiet confidence return faster than you expect.", author: "WelGPT Detox Protocol" },
    { quote: "Restraint from constant scrolling is not restriction—it is reclaiming ownership of your own thoughts.", author: "WelGPT Neuro-Lab" },
    { quote: "Silence resets what notifications break; give your nervous system room to breathe before you react.", author: "WelGPT Stoic Guide" },
  ],
  habits: [
    { quote: "Never miss twice: one imperfect day is human, but restarting today makes the habit unbreakable.", author: "WelGPT Behavioral Systems" },
    { quote: "Motivation gets you started on day one; small, automatic anchors carry you through day twenty-one.", author: "WelGPT Daily OS" },
    { quote: "Execute the next small block on your schedule—discipline compounds quietly into identity.", author: "WelGPT Habit Lab" },
  ],
  sleep: [
    { quote: "A calm evening is tomorrow's competitive edge; dim the lights and let your nervous system recover deeply.", author: "WelGPT Circadian Engine" },
    { quote: "Rest is not the opposite of productivity—it is the biological fuel that restores razor-sharp focus.", author: "WelGPT Recovery Lab" },
    { quote: "Peace comes from slowing the breath, lowering the noise, and honoring your body's natural rhythm.", author: "WelGPT NSDR Guide" },
  ],
  energy: [
    { quote: "Move the body first and the mind follows—clean energy turns resistance into steady momentum.", author: "WelGPT Somatic Protocol" },
    { quote: "Steady fuel, deliberate breath, and daily movement keep your prefrontal cortex sharp all afternoon.", author: "WelGPT Bio-Sync" },
    { quote: "Strength is built when you choose physical alignment over screen fatigue.", author: "WelGPT Sensei" },
  ],
};

const PAPER_TEXTURES = [
  "https://images.unsplash.com/photo-1601662528567-526cd06f6582?q=80&w=1080&auto=format&fit=crop", // standard crumpled
  "https://images.unsplash.com/photo-1615800098779-1be32e60cca3?q=80&w=1080&auto=format&fit=crop", // parchment
  "https://images.unsplash.com/photo-1586075010923-2dd4570fb338?q=80&w=1080&auto=format&fit=crop", // folded white
  "https://images.unsplash.com/photo-1603513492128-ba7bc9b3e143?q=80&w=1080&auto=format&fit=crop", // soft crumpled
  "https://images.unsplash.com/photo-1620392348544-59e663a8a0cb?q=80&w=1080&auto=format&fit=crop"  // stained paper
];



export default function InspirationPage() {
  const { logActivity, addXP } = useAuth();
  const {
    focusTheme,
    focusThemeLabel,
    goals,
    quizResult,
    nextPendingTask,
    progressPercent,
    source: planSource,
    hydrated,
  } = useUnifiedPlan();

  const [selectedTheme, setSelectedTheme] = useState<FocusTheme>("focus");
  const [userPickedTheme, setUserPickedTheme] = useState(false);
  const [quote, setQuote] = useState(CURATED_THEME_QUOTES.focus[0].quote);
  const [author, setAuthor] = useState(CURATED_THEME_QUOTES.focus[0].author);
  const [isLoading, setIsLoading] = useState(false);
  const [isAiTailoring, setIsAiTailoring] = useState(false);
  const [bgMode, setBgMode] = useState<"gradient" | "realistic" | "paper">("gradient");
  const [bgSeed, setBgSeed] = useState(1);
  const [isGenerating, setIsGenerating] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  const activeTheme = userPickedTheme ? selectedTheme : focusTheme;

  const pickThemeMatchedQuote = (theme: FocusTheme) => {
    const matchedOffline = OFFLINE_QUOTES.filter((q) => scoreQuoteForTheme(q.quote, theme) > 0);
    const pool = [...CURATED_THEME_QUOTES[theme], ...matchedOffline];
    if (pool.length === 0) return OFFLINE_QUOTES[Math.floor(Math.random() * OFFLINE_QUOTES.length)];
    return pool[Math.floor(Math.random() * pool.length)];
  };

  // Auto-sync initial quote with the user's active Plan/Quiz focus theme
  useEffect(() => {
    if (!hydrated || userPickedTheme) return;
    const curated = CURATED_THEME_QUOTES[focusTheme][0];
    if (curated) {
      queueMicrotask(() => {
        setSelectedTheme(focusTheme);
        setQuote(curated.quote);
        setAuthor(curated.author);
      });
    }
  }, [hydrated, focusTheme, userPickedTheme]);

  const fetchNewQuote = async (themeOverride?: FocusTheme) => {
    const targetTheme = themeOverride || activeTheme;
    setIsLoading(true);
    setBgSeed(Date.now());
    setTimeout(() => {
      const next = pickThemeMatchedQuote(targetTheme);
      setQuote(next.quote);
      setAuthor(next.author);
      setIsLoading(false);
    }, 280);
  };

  const handleAiTailorQuote = async () => {
    setIsAiTailoring(true);
    setBgSeed(Date.now());
    try {
      const res = await fetch("/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          focusTheme: activeTheme,
          focusThemeLabel: FOCUS_THEME_LABELS[activeTheme],
          goals,
          nextTaskTitle: nextPendingTask?.title,
          attentionAge: quizResult?.summary?.age,
          fragmentationScore: quizResult?.summary?.frag,
        }),
      });
      const data = await res.json();
      if (data?.quote && data?.author) {
        setQuote(data.quote);
        setAuthor(data.author);
        addXP(5);
        logActivity("Generated AI quote synced to daily plan");
      } else {
        const next = pickThemeMatchedQuote(activeTheme);
        setQuote(next.quote);
        setAuthor(next.author);
      }
    } catch {
      const next = pickThemeMatchedQuote(activeTheme);
      setQuote(next.quote);
      setAuthor(next.author);
    } finally {
      setIsAiTailoring(false);
    }
  };

  const generateImageDataUrl = async () => {
    if (!cardRef.current) return null;
    
    // Add skipFonts or use a fallback to prevent hanging on Google Fonts in Next.js
    const options = {
      quality: 1.0,
      pixelRatio: 2, // High resolution for IG
      cacheBust: true, // Fixes Safari caching issues
      backgroundColor: bgMode === "paper" ? "#f5f5f5" : "#0f0f23", // Fallback background
      fontEmbedCSS: '', // Prevents hanging on font fetches
    };
    
    try {
      // Run it once to "warm up" the cache (common iOS/Safari fix for missing images)
      await htmlToImage.toPng(cardRef.current, options);
      // Run it a second time for the actual render
      return await htmlToImage.toPng(cardRef.current, options);
    } catch (e) {
      console.error("htmlToImage failed:", e);
      alert("Failed to generate image. Please try another background mode.");
      return null;
    }
  };

  const handleDownload = async () => {
    setIsGenerating(true);
    try {
      const dataUrl = await generateImageDataUrl();
      if (!dataUrl) return;
      const link = document.createElement("a");
      link.download = `welgpt-quote-${Date.now()}.png`;
      link.href = dataUrl;
      link.click();
    } catch (error) {
      console.error("Error downloading image", error);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleShare = async () => {
    setIsGenerating(true);
    try {
      const dataUrl = await generateImageDataUrl();
      if (!dataUrl) return;

      if (navigator.share) {
        const blob = await (await fetch(dataUrl)).blob();
        const file = new File([blob], "quote.png", { type: "image/png" });
        
        const shareData = {
          title: "WelGPT Inspiration",
          text: `"${quote}" - ${author}\n\nGenerated by WelBuddy.`,
          url: "https://app.welgpt.space",
        };

        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            ...shareData,
            files: [file],
          });
        } else {
          // Fallback to share text/link only, then download image automatically
          await navigator.share(shareData);
          handleDownload();
        }
      } else {
        // Fallback to download if web share isn't available
        handleDownload();
      }
    } catch (error) {
      console.error("Error sharing image", error);
      alert("Failed to open share sheet. You can download the image instead.");
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto relative z-10 pt-8 pb-32 sm:pb-20 w-full flex flex-col items-center justify-start min-h-full">
      <header className="mb-8 text-center">
        <motion.div 
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            className="inline-flex items-center justify-center p-4 rounded-full mb-4"
        >
          <Image src="/logo-icon.png" alt="WelGPT" width={40} height={40} className="object-contain" priority />
        </motion.div>
        <motion.h1 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-3xl md:text-5xl font-bold mb-3 tracking-tight text-white"
        >
          Daily <span className="text-transparent bg-clip-text bg-gradient-to-r from-teal-400 to-violet-400">Inspiration.</span>
        </motion.h1>
        <p className="text-sm text-gray-400 max-w-md mx-auto">
          Mindset shifts matched to your active WelGPT plan, focus theme, and next pending protocol.
        </p>
      </header>

      {/* Synced Plan Banner */}
      <div className="w-full max-w-lg mb-5 px-2 sm:px-0">
        <div className="p-3.5 rounded-2xl bg-[#111127]/90 border border-teal-400/25 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles size={14} className="text-teal-300 shrink-0" />
            <span className="text-xs font-semibold text-teal-200 truncate">
              {planSource !== "none"
                ? `Synced: ${focusThemeLabel} • ${progressPercent}% Complete`
                : `Theme: ${FOCUS_THEME_LABELS[activeTheme]}`}
            </span>
          </div>
          {nextPendingTask ? (
            <Link
              href={nextPendingTask.hubLink.href}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-violet-500/20 hover:bg-violet-500/35 border border-violet-400/35 text-[11px] font-semibold text-violet-200 transition-colors max-w-full truncate"
            >
              <span className="truncate">Next: {nextPendingTask.title}</span>
              <ArrowRight size={11} className="shrink-0" />
            </Link>
          ) : (
            <Link
              href="/routine"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-300 hover:text-white"
            >
              <span>View Plan</span>
              <ArrowRight size={11} />
            </Link>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-1.5 mt-3">
          {(Object.keys(FOCUS_THEME_LABELS) as FocusTheme[]).map((tKey) => (
            <button
              key={tKey}
              type="button"
              onClick={() => {
                setUserPickedTheme(true);
                setSelectedTheme(tKey);
                fetchNewQuote(tKey);
              }}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                activeTheme === tKey
                  ? "bg-teal-500/20 border-teal-400/45 text-teal-200"
                  : "bg-white/5 border-white/10 text-gray-400 hover:text-white"
              }`}
            >
              {FOCUS_THEME_LABELS[tKey]}
            </button>
          ))}
        </div>
      </div>

      {/* Mode Toggles */}
      <motion.div 
        initial={{ opacity: 0 }} 
        animate={{ opacity: 1 }} 
        className="flex items-center bg-[#111127] rounded-full p-1 border border-white/10 mb-8 overflow-x-auto no-scrollbar max-w-full"
      >
        <button 
          onClick={() => setBgMode("gradient")}
          className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all whitespace-nowrap ${bgMode === "gradient" ? "bg-white/10 text-white" : "text-gray-400 hover:text-gray-200"}`}
        >
          <PaintBucket size={16} /> Gradient
        </button>
        <button 
          onClick={() => setBgMode("realistic")}
          className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all whitespace-nowrap ${bgMode === "realistic" ? "bg-white/10 text-white" : "text-gray-400 hover:text-gray-200"}`}
        >
          <ImageIcon size={16} /> Realistic AI
        </button>
        <button 
          onClick={() => setBgMode("paper")}
          className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all whitespace-nowrap ${bgMode === "paper" ? "bg-white/10 text-white" : "text-gray-400 hover:text-gray-200"}`}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg> 
          Vintage Paper
        </button>
      </motion.div>

      {/* The Downloadable Quote Card */}
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="w-full max-w-lg relative px-2 sm:px-0"
      >
        <div 
          ref={cardRef} 
          className="relative rounded-3xl overflow-hidden aspect-[4/5] sm:aspect-square flex flex-col items-center justify-center p-8 sm:p-12 text-center border border-white/20 shadow-2xl"
          style={{ backgroundColor: bgMode === "paper" ? "#f5f5f5" : "#0f0f23" }}
        >
          {/* Background Layer (iOS Safari Safe Rendering) */}
          <AnimatePresence mode="wait">
            {bgMode === "gradient" ? (
              <motion.div 
                key="gradient"
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="absolute inset-0 bg-gradient-to-br from-violet-600/40 via-[#0f0f23] to-teal-600/40"
              />
            ) : bgMode === "realistic" ? (
              <motion.img 
                key={`img-${bgSeed}`}
                initial={{ opacity: 0 }} animate={{ opacity: 0.6 }} exit={{ opacity: 0 }} transition={{ duration: 1 }}
                className="absolute inset-0 w-full h-full object-cover"
                crossOrigin="anonymous"
                src={FALLBACK_IMAGES[(bgSeed + 5) % FALLBACK_IMAGES.length]}
                alt="realistic background"
              />
            ) : (
              <motion.img 
                key={`paper-${bgSeed}`}
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}
                className="absolute inset-0 w-full h-full object-cover opacity-50 mix-blend-normal"
                crossOrigin="anonymous"
                src={PAPER_TEXTURES[bgSeed % PAPER_TEXTURES.length]}
                alt="vintage paper"
              />
            )}
          </AnimatePresence>
          
          {/* Content Layer */}
          <div className="relative z-10 w-full">
            {/* Native img tag instead of next/image for better html-to-image support */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img 
              src="/logo-icon.png" 
              alt="WelGPT" 
              width={32} 
              height={32} 
              className={`mx-auto mb-4 sm:mb-8 w-8 h-8 sm:w-10 sm:h-10 ${bgMode === "paper" ? "opacity-30 invert" : "opacity-80"}`} 
            />
            <h2 className={`text-xl sm:text-2xl md:text-3xl font-serif italic leading-relaxed mb-4 sm:mb-6 ${bgMode === "paper" ? "text-[#2a2a2a] font-medium" : "text-white font-medium drop-shadow-md"}`}>
              &quot;{quote}&quot;
            </h2>
            <p className={`text-xs sm:text-sm tracking-widest uppercase ${bgMode === "paper" ? "text-[#555] font-semibold" : "text-gray-300 font-medium drop-shadow-md"}`}>
              — {author}
            </p>
          </div>
          
          {/* Watermark for sharing */}
          <div className={`absolute bottom-4 sm:bottom-6 left-0 right-0 text-center z-10 opacity-50`}>
            <p className={`text-[9px] sm:text-[10px] font-mono tracking-widest ${bgMode === "paper" ? "text-gray-500" : "text-white"}`}>APP.WELGPT.SPACE</p>
          </div>
        </div>
      </motion.div>

      {/* Action Buttons */}
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.4 }}
        className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 mt-8 sm:mt-10 w-full px-4 sm:px-0"
      >
        <button 
          onClick={() => fetchNewQuote()}
          disabled={isLoading || isAiTailoring}
          className="flex items-center justify-center w-full sm:w-auto gap-2 px-6 py-3.5 sm:py-3 rounded-full bg-white/10 hover:bg-white/20 text-white font-medium transition-colors border border-white/5 disabled:opacity-50"
        >
          {isLoading ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
          {isLoading ? "Matching..." : "New Quote"}
        </button>
        <button 
          onClick={handleAiTailorQuote}
          disabled={isAiTailoring || isLoading}
          className="flex items-center justify-center w-full sm:w-auto gap-2 px-6 py-3.5 sm:py-3 rounded-full bg-violet-600/80 hover:bg-violet-500 text-white font-medium transition-colors border border-violet-400/40 disabled:opacity-50"
        >
          {isAiTailoring ? <Loader2 size={18} className="animate-spin" /> : <Brain size={18} />}
          {isAiTailoring ? "Tailoring..." : "AI Tailor to Task"}
        </button>
        <button 
          onClick={handleDownload}
          disabled={isGenerating}
          className="flex items-center justify-center w-full sm:w-auto gap-2 px-6 py-3.5 sm:py-3 rounded-full bg-white/10 hover:bg-white/20 text-white font-medium transition-colors border border-white/5 disabled:opacity-50"
        >
          {isGenerating ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
          {isGenerating ? "Saving..." : "Save Image"}
        </button>
        <button 
          onClick={handleShare}
          disabled={isGenerating}
          className="flex items-center justify-center w-full sm:w-auto gap-2 px-6 py-3.5 sm:py-3 rounded-full bg-gradient-to-r from-[#f09433] via-[#dc2743] to-[#bc1888] hover:opacity-90 text-white font-medium transition-opacity shadow-lg shadow-pink-500/20 disabled:opacity-50"
        >
          {isGenerating ? <Loader2 size={18} className="animate-spin" /> : <Share2 size={18} />}
          {isGenerating ? "Preparing..." : "Share to IG"}
        </button>
      </motion.div>
    </div>
  );
}
