"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Sparkles,
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  ShieldCheck,
  Brain,
  Copy,
  Check,
  AlertTriangle,
  Download,
  FileText,
  Headphones,
  Volume2,
  Play,
  Pause,
  Printer,
  X,
  LogIn,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  buildRoutineFromQuiz,
  QUIZ_COMPLETED_KEY,
  QUIZ_GOAL_OPTIONS,
  QUIZ_RESULT_KEY,
  SCHEDULE_STYLE_OPTIONS,
  type ScheduleStyle,
} from "@/lib/quizRoutineBuilder";
import { useAuth } from "@/lib/AuthContext";
import { saveUnifiedPlan } from "@/lib/unifiedPlanSync";
import { captureRefFromUrl, trackReferralEvent } from "@/lib/referralClient";

interface Question {
  id: number;
  category: string;
  title: string;
  subtitle: string;
  options: Array<{
    label: string;
    description: string;
    scoreWeight: number; // 1 (great) to 4 (high fragmentation)
    icon: string;
  }>;
}

const QUESTIONS: Question[] = [
  {
    id: 1,
    category: "Screen Time & Friction",
    title: "How many hours per day do you spend on your phone or non-work screens?",
    subtitle: "Be honest. This establishes your baseline digital stimulation exposure.",
    options: [
      { label: "Under 2.5 hours", description: "Minimal screen dependence; high discipline", scoreWeight: 1, icon: "🟢" },
      { label: "3 to 5 hours", description: "Average modern consumer; moderate distraction", scoreWeight: 2, icon: "🟡" },
      { label: "6 to 8 hours", description: "Heavy digital fragmentation; frequent app switching", scoreWeight: 3, icon: "🟠" },
      { label: "8+ hours daily", description: "Severe digital overload; dopamine receptor fatigue", scoreWeight: 4, icon: "🔴" },
    ],
  },
  {
    id: 2,
    category: "Morning Neurochemistry",
    title: "What is the first thing you do within 5 minutes of waking up?",
    subtitle: "Morning dopamine spikes set your cognitive focus trajectory for the entire day.",
    options: [
      { label: "Reach for phone & check notifications / feeds", description: "High cortisol & immediate dopamine spike", scoreWeight: 4, icon: "📱" },
      { label: "Hit snooze repeatedly, feel heavy brain fog", description: "Circadian mismatch & sleep inertia", scoreWeight: 3, icon: "⏰" },
      { label: "Drink water, get natural sunlight or stretch", description: "Biological circadian alignment (Huberman protocol)", scoreWeight: 1, icon: "☀️" },
      { label: "Varies day to day, lack a structured morning routine", description: "Inconsistent behavioral anchoring", scoreWeight: 2, icon: "🌀" },
    ],
  },
  {
    id: 3,
    category: "Deep Work Capacity",
    title: "How long can you sustain deep, uninterrupted focus before feeling an urge to check another tab or phone?",
    subtitle: "Measures your prefrontal cortex attention span under zero external stimulation.",
    options: [
      { label: "Under 10 minutes", description: "Severe attention fragmentation; constant tab-hopping", scoreWeight: 4, icon: "⚡" },
      { label: "15 to 25 minutes", description: "Short burst capacity (classic Pomodoro limit)", scoreWeight: 3, icon: "⏱️" },
      { label: "30 to 50 minutes", description: "Moderate cognitive stamina; occasional drift", scoreWeight: 2, icon: "🎯" },
      { label: "60 to 90+ minutes", description: "Elite ultradian rhythm mastery; deep flow state", scoreWeight: 1, icon: "🧘" },
    ],
  },
  {
    id: 4,
    category: "Energy & Circadian Stability",
    title: "Do you experience an acute afternoon energy crash around 2:00 PM – 4:00 PM?",
    subtitle: "Correlates with adenosine accumulation, glycemic volatility, and dopamine crashes.",
    options: [
      { label: "Almost every single day", description: "Need caffeine, sugar, or mindless scrolling to survive", scoreWeight: 4, icon: "😴" },
      { label: "3 to 4 days a week", description: "Noticeable slump that ruins late afternoon productivity", scoreWeight: 3, icon: "📉" },
      { label: "Occasionally when sleep is poor", description: "Generally resilient with moderate recovery", scoreWeight: 2, icon: "⚖️" },
      { label: "Rarely or never", description: "Stable metabolic energy and sustained mental drive", scoreWeight: 1, icon: "⚡" },
    ],
  },
  {
    id: 5,
    category: "Habit Psychology & Streaks",
    title: "What happens when your habit streak breaks after 4 or 5 days?",
    subtitle: "Reveals your behavioral resilience vs. cognitive all-or-nothing trap.",
    options: [
      { label: "I abandon the routine completely for weeks", description: "The 'What-the-Hell' psychological effect", scoreWeight: 4, icon: "❌" },
      { label: "I feel intense guilt, struggle for days to restart", description: "Negative emotional friction; friction loops", scoreWeight: 3, icon: "😔" },
      { label: "I restart after a couple of sluggish days", description: "Moderate bounce-back but inconsistent", scoreWeight: 2, icon: "🔄" },
      { label: "I forgive and immediately execute the next day", description: "The 'Never Miss Twice' James Clear rule", scoreWeight: 1, icon: "🛡️" },
    ],
  },
  {
    id: 6,
    category: "Sleep Latency & Nighttime Anxiety",
    title: "How easily do you fall into deep, restorative sleep at night?",
    subtitle: "Dopamine over-saturation at night prevents melatonin release.",
    options: [
      { label: "Toss and turn for 45+ mins with racing thoughts", description: "Cognitive hyperarousal; unspent mental tension", scoreWeight: 4, icon: "🌪️" },
      { label: "Scroll in bed until exhaustion forces me to sleep", description: "Blue light melatonin suppression; dopamine trap", scoreWeight: 4, icon: "📲" },
      { label: "Takes 20–30 mins; average quality", description: "Moderate sleep architecture efficiency", scoreWeight: 2, icon: "🌙" },
      { label: "Fall asleep within 15 mins, wake up fully refreshed", description: "Optimal autonomic recovery (high HRV)", scoreWeight: 1, icon: "✨" },
    ],
  },
  {
    id: 7,
    category: "Nutrition & Brain Fog",
    title: "How often does your diet or eating habits trigger cognitive brain fog?",
    subtitle: "Gut-brain axis signaling directly impacts executive function.",
    options: [
      { label: "Daily (heavy post-meal slumps, sugar cravings)", description: "High glycemic swings impairing prefrontal cortex", scoreWeight: 4, icon: "🍩" },
      { label: "Several times a week after takeout or snacks", description: "Frequent inflammatory cognitive blunting", scoreWeight: 3, icon: "🍔" },
      { label: "Rarely; I try to eat balanced, whole foods", description: "Good metabolic baseline", scoreWeight: 2, icon: "🥗" },
      { label: "Never; precise fueling for high cognitive output", description: "Ketone/glucose optimization for focus", scoreWeight: 1, icon: "🥑" },
    ],
  },
  {
    id: 8,
    category: "Accountability Structure",
    title: "What daily system do you currently use to keep yourself accountable?",
    subtitle: "Willpower without automated systems has an 82% failure rate after 14 days.",
    options: [
      { label: "Zero system — purely relying on raw willpower", description: "Guaranteed willpower depletion and relapse", scoreWeight: 4, icon: "🧠" },
      { label: "Generic notes app or basic to-do list", description: "Passive checklists that lack behavioral psychology", scoreWeight: 3, icon: "📝" },
      { label: "Multiple fragmented apps (timer + habit + calendar)", description: "Tool overload; high maintenance overhead", scoreWeight: 2, icon: "📱" },
      { label: "Looking for an all-in-one adaptive AI protocol", description: "Ready for structured neuroscience-backed systems", scoreWeight: 1, icon: "⚡" },
    ],
  },
  {
    id: 9,
    category: "Primary Target Breakthrough",
    title: "What single breakthrough would transform your life the most in the next 30 days?",
    subtitle: "We will tailor your 21-day WelGPT protocol around this exact objective.",
    options: [
      { label: "Reclaim 3+ hours daily of deep, focused work", description: "Double career/creative output; eliminate procrastination", scoreWeight: 2, icon: "🚀" },
      { label: "Completely break screen addiction & dopamine scrolling", description: "Re-sensitize receptors; restore calm mental clarity", scoreWeight: 3, icon: "🛑" },
      { label: "Build an unbreakable daily routine & morning streak", description: "Automate habits so discipline requires zero mental effort", scoreWeight: 2, icon: "✅" },
      { label: "Optimize mind + body (NSDR recovery, clean nutrition)", description: "Total high-performance bio-psychology overhaul", scoreWeight: 1, icon: "🧬" },
    ],
  },
  {
    id: 10,
    category: "Commitment Horizon",
    title: "Are you ready to commit to a 21-day structured protocol with daily AI coaching?",
    subtitle: "Neuroplasticity requires 21 continuous days to wire new basal ganglia pathways.",
    options: [
      { label: "100% committed — I need a real, brutal breakthrough", description: "Optimal readiness for rapid neurochemical reset", scoreWeight: 1, icon: "🔥" },
      { label: "Ready to test a 7-day free trial first", description: "Low-friction validation of the protocol", scoreWeight: 2, icon: "🛡️" },
      { label: "Curious, but skeptical of self-improvement apps", description: "We will prove it with objective screen-time reductions", scoreWeight: 2, icon: "🧐" },
    ],
  },
];

export default function AppQuizPage() {
  const router = useRouter();
  const { user, updateUserData } = useAuth();
  const [currentStep, setCurrentStep] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [selectedOptionIndex, setSelectedOptionIndex] = useState<Record<number, number>>({});
  const [showGoalStep, setShowGoalStep] = useState(false);
  const [selectedGoals, setSelectedGoals] = useState<string[]>(["Focus", "Better Habits"]);
  const [scheduleStyle, setScheduleStyle] = useState<ScheduleStyle>("standard");
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStage, setProcessingStage] = useState(0);
  const [showResult, setShowResult] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloadingImage, setDownloadingImage] = useState(false);
  const [auditId, setAuditId] = useState("89K4X");
  const [refCode, setRefCode] = useState("");
  const [showOneTimeModal, setShowOneTimeModal] = useState(false);
  const [activeAudioTrack, setActiveAudioTrack] = useState<string | null>(null);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);

  const oscillatorsRef = useRef<OscillatorNode[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const stageTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Compute final diagnostic scores
  const totalScore = Object.values(answers).reduce((a, b) => a + b, 0);
  const maxPossible = QUESTIONS.length * 4;
  const minPossible = QUESTIONS.length * 1;
  const normalizedSeverity = Math.min(
    100,
    Math.max(25, Math.round(((totalScore - minPossible) / (maxPossible - minPossible)) * 100))
  );

  const attentionAge = Math.min(52, Math.max(26, 24 + Math.round((normalizedSeverity / 100) * 16)));
  const dopamineFragmentationIndex = normalizedSeverity;
  const annualHoursLost = Math.round(500 + (normalizedSeverity / 100) * 850);
  const dailyFocusReclaimHours = (1.5 + (normalizedSeverity / 100) * 1.8).toFixed(1);

  const qWeightsArray = useMemo(() => QUESTIONS.map((q) => answers[q.id] || 2), [answers]);
  const qWeights = qWeightsArray.join(",");
  const qOptsArray = useMemo(() => QUESTIONS.map((q) => selectedOptionIndex[q.id] ?? 0), [selectedOptionIndex]);
  const qOpts = qOptsArray.join(",");
  const goalIdx = selectedOptionIndex[9] ?? 0;

  const builtRoutine = useMemo(
    () =>
      buildRoutineFromQuiz({
        age: attentionAge,
        frag: dopamineFragmentationIndex,
        reclaim: dailyFocusReclaimHours,
        q: qWeightsArray,
        goalIdx,
        auditId,
        selectedGoals,
        opts: qOptsArray,
        scheduleStyle,
      }),
    [
      attentionAge,
      dopamineFragmentationIndex,
      dailyFocusReclaimHours,
      qWeightsArray,
      goalIdx,
      auditId,
      selectedGoals,
      qOptsArray,
      scheduleStyle,
    ]
  );

  const homeRoutineUrl = `/?quiz=done&age=${attentionAge}&frag=${dopamineFragmentationIndex}&reclaim=${dailyFocusReclaimHours}&q=${encodeURIComponent(
    qWeights
  )}&goal=${goalIdx}&goals=${encodeURIComponent(selectedGoals.join(","))}&opts=${encodeURIComponent(
    qOpts
  )}&sched=${encodeURIComponent(scheduleStyle)}&auditId=${encodeURIComponent(auditId)}${
    refCode ? `&ref=${encodeURIComponent(refCode)}` : ""
  }`;

  const clearAudioResources = useCallback(() => {
    oscillatorsRef.current.forEach((osc) => {
      try {
        osc.stop();
        osc.disconnect();
      } catch {}
    });
    oscillatorsRef.current = [];
    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.close().catch(() => {});
      } catch {}
      audioCtxRef.current = null;
    }
  }, []);

  const clearStageTimers = useCallback(() => {
    stageTimersRef.current.forEach((t) => clearTimeout(t));
    stageTimersRef.current = [];
  }, []);

  // Capture referral parameter safely on mount (URL + localStorage + cookie) and clean up audio/timers on unmount
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const ref = captureRefFromUrl();
        if (ref) {
          queueMicrotask(() => setRefCode(ref));
        }
      } catch {}
    }

    return () => {
      clearAudioResources();
      clearStageTimers();
    };
  }, [clearAudioResources, clearStageTimers]);

  // Persist generated routine once when result screen becomes visible (syncs ALL hubs) & track referral completion
  useEffect(() => {
    if (!showResult || typeof window === "undefined") return;
    try {
      saveUnifiedPlan(builtRoutine.dailyPlan, {
        goals: builtRoutine.goals,
        coachMessage: builtRoutine.coachMessage,
        quizResult: builtRoutine,
      });
      localStorage.setItem(QUIZ_COMPLETED_KEY, "1");
      localStorage.setItem(QUIZ_RESULT_KEY, JSON.stringify(builtRoutine));
    } catch {}
    if (user) {
      updateUserData({
        dailyPlan: builtRoutine.dailyPlan,
        goals: builtRoutine.goals,
        coachMessage: builtRoutine.coachMessage,
      }).catch(() => {});
    }
    if (refCode && auditId) {
      const sentKey = `welgpt_ref_quiz_${auditId}`;
      try {
        if (!localStorage.getItem(sentKey)) {
          localStorage.setItem(sentKey, "1");
          const p = user ? user.getIdToken().catch(() => null) : Promise.resolve(null);
          p.then((idToken) =>
            trackReferralEvent({ refCode, event: "quiz_completed", auditId, idToken })
          ).catch(() => {});
        }
      } catch {}
    }
  }, [showResult, builtRoutine, user, updateUserData, refCode, auditId]);

  const stopAudio = useCallback(() => {
    clearAudioResources();
    setIsPlayingAudio(false);
    setActiveAudioTrack(null);
  }, [clearAudioResources]);

  const playBinauralTone = (trackKey: string, freqL: number, freqR: number) => {
    if (activeAudioTrack === trackKey && isPlayingAudio) {
      stopAudio();
      return;
    }
    stopAudio();

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.01, ctx.currentTime);
      masterGain.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + 0.8);
      masterGain.connect(ctx.destination);

      const oscL = ctx.createOscillator();
      oscL.type = "sine";
      oscL.frequency.setValueAtTime(freqL, ctx.currentTime);

      const pannerL = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (pannerL) {
        pannerL.pan.setValueAtTime(-0.85, ctx.currentTime);
        oscL.connect(pannerL);
        pannerL.connect(masterGain);
      } else {
        oscL.connect(masterGain);
      }

      const oscR = ctx.createOscillator();
      oscR.type = "sine";
      oscR.frequency.setValueAtTime(freqR, ctx.currentTime);

      const pannerR = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (pannerR) {
        pannerR.pan.setValueAtTime(0.85, ctx.currentTime);
        oscR.connect(pannerR);
        pannerR.connect(masterGain);
      } else {
        oscR.connect(masterGain);
      }

      oscL.start();
      oscR.start();

      oscillatorsRef.current = [oscL, oscR];
      setActiveAudioTrack(trackKey);
      setIsPlayingAudio(true);
    } catch (err) {
      console.error("Audio playback error:", err);
    }
  };

  const escapeHtml = (value: unknown): string =>
    String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const handlePrintBlueprint = () => {
    const printWindow = window.open("", "_blank", "noopener,noreferrer");
    if (!printWindow) return;
    printWindow.opener = null;
    const safeAuditId = escapeHtml(auditId);
    const renderRow = (item: { time: string; title: string; desc: string }) =>
      `<div class="time-row"><div class="time-lbl">${escapeHtml(item.time)}</div><div><strong>${escapeHtml(item.title)}:</strong> ${escapeHtml(item.desc)}</div></div>`;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>WelGPT 21-Day Neuro-Detox Blueprint - Patient Audit WG-${safeAuditId}</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #fff; color: #111; line-height: 1.6; margin: 0; padding: 40px; }
          .header { border-bottom: 2px solid #000; padding-bottom: 20px; margin-bottom: 30px; display: flex; justify-content: space-between; align-items: flex-end; }
          .badge { background: #fee2e2; color: #991b1b; padding: 4px 12px; border-radius: 9999px; font-weight: bold; font-size: 12px; }
          .stat-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 15px; margin: 25px 0; }
          .stat-box { border: 1px solid #e2e8f0; border-radius: 12px; padding: 15px; background: #f8fafc; }
          .stat-val { font-size: 26px; font-weight: 800; color: #0f172a; margin: 4px 0; }
          .stat-lbl { font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 600; }
          h2 { border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; margin-top: 35px; color: #0f172a; }
          .time-row { display: flex; gap: 20px; padding: 10px 0; border-bottom: 1px dashed #cbd5e1; }
          .time-lbl { font-weight: 700; width: 100px; color: #4338ca; }
          .footer { margin-top: 50px; padding-top: 20px; border-top: 1px solid #cbd5e1; font-size: 12px; color: #64748b; text-align: center; }
          @media print { body { padding: 20px; } }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1 style="margin:0; font-size: 28px;">WELGPT COGNITIVE CLINICAL AUDIT</h1>
            <p style="margin:4px 0 0; color: #64748b; font-size: 14px;">21-Day Neurochemical Recalibration Protocol</p>
          </div>
          <div style="text-align:right;">
            <span class="badge">DEFICIT DETECTED</span>
            <p style="margin:4px 0 0; font-size: 12px; font-family: monospace;">AUDIT ID: WG-${safeAuditId}</p>
          </div>
        </div>
        <div class="stat-grid">
          <div class="stat-box">
            <div class="stat-lbl">Cognitive Attention Age</div>
            <div class="stat-val" style="color: #e11d48;">${escapeHtml(attentionAge)} Years</div>
          </div>
          <div class="stat-box">
            <div class="stat-lbl">Dopamine Fragmentation</div>
            <div class="stat-val" style="color: #d97706;">${escapeHtml(dopamineFragmentationIndex)}/100</div>
          </div>
          <div class="stat-box">
            <div class="stat-lbl">Annual Hours Lost</div>
            <div class="stat-val" style="color: #e11d48;">${escapeHtml(annualHoursLost)} hrs</div>
          </div>
          <div class="stat-box">
            <div class="stat-lbl">Projected Focus Gain</div>
            <div class="stat-val" style="color: #059669;">+${escapeHtml(dailyFocusReclaimHours)} hrs/day</div>
          </div>
        </div>
        <h2>Your Personalized Daily Protocol</h2>
        ${[
          ...builtRoutine.dailyPlan.morning,
          ...builtRoutine.dailyPlan.afternoon,
          ...builtRoutine.dailyPlan.evening,
        ]
          .map(renderRow)
          .join("")}
        <div class="footer">
          <p>© ${new Date().getFullYear()} WelGPT Applied Cognitive Ergonomics · Verified Clinical Protocol</p>
        </div>
      </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 500);
  };

  const getSuggestedGoalsForQ9 = (optionIndex: number, currentAnswers: Record<number, number>): string[] => {
    const suggested = new Set<string>();
    if (optionIndex === 0) suggested.add("Focus");
    else if (optionIndex === 1) suggested.add("Dopamine Detox");
    else if (optionIndex === 2) suggested.add("Better Habits");
    else {
      suggested.add("Better Fitness");
      suggested.add("Nutrition");
    }

    if ((currentAnswers[1] ?? 0) >= 3) suggested.add("Dopamine Detox");
    if ((currentAnswers[6] ?? 0) >= 3) suggested.add("Better Sleep");
    if ((currentAnswers[4] ?? 0) >= 3) suggested.add("Less Stress");
    if ((currentAnswers[7] ?? 0) >= 3) suggested.add("Nutrition");
    if (suggested.size < 2) suggested.add("Better Habits");
    return Array.from(suggested).slice(0, 4);
  };

  const handleToggleGoal = (goalId: string) => {
    setSelectedGoals((prev) => {
      if (prev.includes(goalId)) {
        return prev.length > 1 ? prev.filter((g) => g !== goalId) : prev;
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), goalId];
      }
      return [...prev, goalId];
    });
  };

  const handleSelectOption = (questionId: number, weight: number, optionIndex: number) => {
    const updated = { ...answers, [questionId]: weight };
    setAnswers(updated);
    setSelectedOptionIndex((prev) => ({ ...prev, [questionId]: optionIndex }));

    if (questionId === 9) {
      // Smart-prefill goals & wake rhythm right before the interactive Goal Focus step
      setSelectedGoals(getSuggestedGoalsForQ9(optionIndex, updated));
      if ((updated[2] ?? 2) === 1 && (updated[6] ?? 2) <= 2) {
        setScheduleStyle("early");
      } else if ((updated[2] ?? 2) >= 3 && (updated[6] ?? 2) >= 4) {
        setScheduleStyle("late");
      } else {
        setScheduleStyle("standard");
      }
      setShowGoalStep(true);
      return;
    }

    if (currentStep < QUESTIONS.length - 1) {
      setCurrentStep(currentStep + 1);
    } else {
      setIsProcessing(true);
      runProcessingStages();
    }
  };

  const handleBack = () => {
    if (showGoalStep) {
      setShowGoalStep(false);
      setCurrentStep(8); // Return to Q9
      return;
    }
    if (currentStep === 9) {
      setShowGoalStep(true);
      return;
    }
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  const runProcessingStages = () => {
    clearStageTimers();
    const stages = [
      "Analyzing baseline digital stimulation exposure...",
      "Calculating dopamine receptor down-regulation index...",
      "Simulating 21-day prefrontal cortex neuroplasticity curve...",
      "Synthesizing your personalized WelGPT Protocol & Scorecard...",
    ];

    stages.forEach((_, idx) => {
      const t = setTimeout(() => {
        setProcessingStage(idx);
        if (idx === stages.length - 1) {
          const doneTimer = setTimeout(() => {
            setAuditId(Math.random().toString(36).substring(2, 7).toUpperCase());
            setIsProcessing(false);
            setShowResult(true);
          }, 900);
          stageTimersRef.current.push(doneTimer);
        }
      }, (idx + 1) * 750);
      stageTimersRef.current.push(t);
    });
  };

  const currentQ = QUESTIONS[currentStep];
  const totalDisplaySteps = QUESTIONS.length + 1;
  const displayStepNumber = showGoalStep ? 10 : currentStep === 9 ? 11 : currentStep + 1;
  const progressPercent = Math.round((displayStepNumber / totalDisplaySteps) * 100);

  const handleCopyScorecard = () => {
    const text = `🧠 My Attention & Dopamine Diagnostic Audit (WelGPT):
• Attention Age: ${attentionAge} years old
• Dopamine Fragmentation: ${dopamineFragmentationIndex}/100
• Lost to Micro-Distractions: ${annualHoursLost} hrs/year
• Projected 21-Day Focus Gain: +${dailyFocusReclaimHours} hrs/day

Take the free 2-minute diagnostic audit: https://app.welgpt.space/quiz`;

    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleDownloadImage = () => {
    setDownloadingImage(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        setDownloadingImage(false);
        return;
      }

      const drawRoundRect = (
        c: CanvasRenderingContext2D,
        x: number,
        y: number,
        w: number,
        h: number,
        r: number
      ) => {
        if (typeof c.roundRect === "function") {
          c.beginPath();
          c.roundRect(x, y, w, h, r);
        } else {
          c.beginPath();
          c.moveTo(x + r, y);
          c.arcTo(x + w, y, x + w, y + h, r);
          c.arcTo(x + w, y + h, x, y + h, r);
          c.arcTo(x, y + h, x, y, r);
          c.arcTo(x, y, x + w, y, r);
          c.closePath();
        }
      };

      const bgGrad = ctx.createLinearGradient(0, 0, 1080, 1350);
      bgGrad.addColorStop(0, "#080b18");
      bgGrad.addColorStop(0.5, "#0b0f24");
      bgGrad.addColorStop(1, "#030611");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, 1080, 1350);

      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.strokeStyle = "rgba(99, 102, 241, 0.4)";
      ctx.lineWidth = 3;
      drawRoundRect(ctx, 80, 100, 920, 1150, 40);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 38px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
      ctx.fillText("WELGPT AUDIT REPORT", 140, 220);

      ctx.fillStyle = "#fb7185";
      ctx.font = "900 84px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
      ctx.fillText(`${attentionAge} YEARS`, 140, 360);

      canvas.toBlob((blob) => {
        if (!blob) {
          setDownloadingImage(false);
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `welgpt-attention-audit-${attentionAge}yo.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        setDownloadingImage(false);
      }, "image/png");
    } catch (err) {
      console.error(err);
      setDownloadingImage(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#070714] text-white flex flex-col justify-between selection:bg-indigo-500/30 font-sans pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* Background Glow */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div className="absolute -top-40 -left-40 w-96 h-96 bg-indigo-600/15 rounded-full blur-[140px]" />
        <div className="absolute top-1/2 -right-40 w-96 h-96 bg-purple-600/15 rounded-full blur-[140px]" />
        <div className="absolute -bottom-40 left-1/3 w-96 h-96 bg-pink-600/10 rounded-full blur-[140px]" />
      </div>

      {/* Top Header */}
      <header className="relative z-10 w-full max-w-4xl mx-auto px-4 sm:px-6 pt-5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-full.png" alt="WelGPT" className="h-6 w-auto object-contain opacity-95" />
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-white/80">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Neuroscience-Backed Audit</span>
          </div>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-white transition-colors"
          >
            <LogIn className="w-3.5 h-3.5 text-violet-300" />
            <span>Sign In</span>
          </Link>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="relative z-10 w-full max-w-2xl mx-auto px-4 sm:px-6 py-6 sm:py-8 flex-1 flex flex-col justify-center">
        {/* VIEW 1: QUESTIONS FLOW */}
        {!isProcessing && !showResult && !showGoalStep && (
          <motion.div
            key={currentStep}
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="w-full"
          >
            {/* Progress Bar */}
            <div className="mb-6 sm:mb-8">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-2 font-mono">
                <span className="uppercase tracking-wider text-indigo-400 font-bold">{currentQ.category}</span>
                <span>
                  Step {displayStepNumber} of {totalDisplaySteps} ({progressPercent}%)
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500"
                  initial={{ width: `${((displayStepNumber - 1) / totalDisplaySteps) * 100}%` }}
                  animate={{ width: `${progressPercent}%` }}
                  transition={{ duration: 0.4 }}
                />
              </div>
            </div>

            {/* Question Title & Subtitle */}
            <div className="mb-6 sm:mb-8">
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white mb-2 leading-snug">
                {currentQ.title}
              </h1>
              <p className="text-sm text-slate-400 leading-relaxed font-light">{currentQ.subtitle}</p>
            </div>

            {/* Options List */}
            <div className="space-y-3">
              {currentQ.options.map((option, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSelectOption(currentQ.id, option.scoreWeight, idx)}
                  className="w-full text-left p-4 sm:p-5 rounded-2xl bg-slate-900/70 border border-slate-800/80 hover:border-indigo-500/60 hover:bg-slate-800/60 transition-all duration-200 flex items-start gap-4 group active:scale-[0.99] shadow-sm hover:shadow-indigo-500/10"
                >
                  <span className="text-2xl shrink-0 mt-0.5">{option.icon}</span>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-white text-sm sm:text-base group-hover:text-indigo-300 transition-colors">
                      {option.label}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5 font-light">{option.description}</p>
                  </div>
                  <div className="w-5 h-5 rounded-full border border-slate-700 flex items-center justify-center shrink-0 mt-1 group-hover:border-indigo-400 group-hover:bg-indigo-500/20 transition-all">
                    <ArrowRight className="w-3 h-3 text-slate-500 group-hover:text-indigo-300 transition-colors" />
                  </div>
                </button>
              ))}
            </div>

            {/* Back Button */}
            {currentStep > 0 && (
              <div className="mt-6">
                <button
                  onClick={handleBack}
                  className="inline-flex items-center gap-2 text-xs text-slate-400 hover:text-white transition-colors font-medium"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Previous question</span>
                </button>
              </div>
            )}
          </motion.div>
        )}

        {/* VIEW 1B: INTERACTIVE MULTI-GOAL & WAKE RHYTHM PICKER */}
        {!isProcessing && !showResult && showGoalStep && (
          <motion.div
            key="goal-picker"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="w-full"
          >
            {/* Progress Bar */}
            <div className="mb-6 sm:mb-8">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-2 font-mono">
                <span className="uppercase tracking-wider text-teal-400 font-bold">
                  Personalize Goals &amp; Rhythm
                </span>
                <span>
                  Step {displayStepNumber} of {totalDisplaySteps} ({progressPercent}%)
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-purple-500 to-teal-400"
                  initial={{ width: `${((displayStepNumber - 1) / totalDisplaySteps) * 100}%` }}
                  animate={{ width: `${progressPercent}%` }}
                  transition={{ duration: 0.4 }}
                />
              </div>
            </div>

            <div className="mb-5">
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white mb-2 leading-snug">
                Which goals should WelBuddy build your routine &amp; tasks around?
              </h1>
              <p className="text-sm text-slate-400 leading-relaxed font-light">
                Pick 1 to 4 priorities. Every task in your Daily Routine &amp; WelBuddy Tasks will be uniquely generated for your choices.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 mb-6">
              {QUIZ_GOAL_OPTIONS.map((goal) => {
                const isSelected = selectedGoals.includes(goal.id);
                return (
                  <button
                    key={goal.id}
                    type="button"
                    onClick={() => handleToggleGoal(goal.id)}
                    className={`w-full text-left p-3.5 sm:p-4 rounded-2xl border transition-all duration-200 flex items-start gap-3 active:scale-[0.99] ${
                      isSelected
                        ? "bg-gradient-to-r from-indigo-600/25 via-violet-600/20 to-teal-500/15 border-teal-400/70 shadow-[0_0_20px_rgba(45,212,191,0.12)]"
                        : "bg-slate-900/70 border-slate-800/80 hover:border-indigo-500/50 hover:bg-slate-800/60"
                    }`}
                  >
                    <span className="text-xl shrink-0 mt-0.5">{goal.icon}</span>
                    <div className="flex-1 min-w-0">
                      <p className={`font-bold text-sm ${isSelected ? "text-white" : "text-slate-100"}`}>
                        {goal.label}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5 font-light leading-snug">
                        {goal.desc}
                      </p>
                    </div>
                    <div
                      className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5 transition-all ${
                        isSelected
                          ? "bg-teal-400 border-teal-300 text-slate-950"
                          : "border-slate-600"
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Wake-Up Rhythm Selector */}
            <div className="mb-6 p-4 rounded-2xl bg-slate-900/60 border border-slate-800">
              <p className="text-xs font-mono uppercase tracking-wider text-indigo-300 font-bold mb-2.5">
                Preferred Wake-Up Rhythm
              </p>
              <div className="grid grid-cols-3 gap-2">
                {SCHEDULE_STYLE_OPTIONS.map((opt) => {
                  const active = scheduleStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setScheduleStyle(opt.id)}
                      className={`p-2.5 rounded-xl border text-center transition-all ${
                        active
                          ? "bg-violet-600/30 border-violet-400 text-white"
                          : "bg-slate-950/60 border-slate-800 text-slate-400 hover:text-white"
                      }`}
                    >
                      <p className="text-xs font-bold leading-tight">{opt.label}</p>
                      <p className="text-[10px] font-mono text-teal-300 mt-0.5">{opt.wakeTime}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleBack}
                className="inline-flex items-center gap-2 text-xs text-slate-400 hover:text-white transition-colors font-medium"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Previous question</span>
              </button>

              <button
                type="button"
                disabled={selectedGoals.length === 0}
                onClick={() => {
                  setShowGoalStep(false);
                  setCurrentStep(9);
                }}
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-white hover:bg-slate-100 text-black font-extrabold text-xs uppercase tracking-wider transition-all disabled:opacity-40 shadow-lg hover:scale-[1.02] active:scale-95"
              >
                <span>Continue ({selectedGoals.length} selected)</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}

        {/* VIEW 2: PROCESSING SIMULATION SCREEN */}
        {isProcessing && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="text-center py-12 flex flex-col items-center justify-center"
          >
            <div className="relative w-24 h-24 mb-8">
              <div className="absolute inset-0 rounded-full border-2 border-indigo-500/20 animate-ping" />
              <div className="absolute inset-0 rounded-full border-2 border-t-indigo-500 border-r-purple-500 border-b-transparent border-l-transparent animate-spin" />
              <div className="absolute inset-4 rounded-full bg-slate-900/90 flex items-center justify-center backdrop-blur-md border border-slate-800">
                <Brain className="w-8 h-8 text-indigo-400 animate-pulse" />
              </div>
            </div>

            <h2 className="text-xl sm:text-2xl font-bold text-white mb-3">
              Building Your Personalized Routine...
            </h2>
            <p className="text-sm text-indigo-300 font-mono tracking-wide h-6 transition-all duration-300">
              {[
                "Analyzing baseline digital stimulation exposure...",
                "Calculating dopamine receptor down-regulation index...",
                "Simulating 21-day prefrontal cortex neuroplasticity curve...",
                "Synthesizing your personalized WelGPT Protocol & Scorecard...",
              ][processingStage]}
            </p>

            <div className="w-64 h-1.5 rounded-full bg-slate-800 overflow-hidden mt-8 mx-auto">
              <motion.div
                className="h-full bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500"
                initial={{ width: "10%" }}
                animate={{ width: "95%" }}
                transition={{ duration: 3.1, ease: "linear" }}
              />
            </div>
          </motion.div>
        )}

        {/* VIEW 3: PERSONALIZED RESULT & DIRECT APP HOMEPAGE CTA */}
        {showResult && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-6"
          >
            {/* Attention Age Reveal Banner */}
            <div className="text-center mb-4">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-500/10 text-rose-400 border border-rose-500/20 mb-3">
                <AlertTriangle className="w-3.5 h-3.5" />
                Attention Deficit Detected
              </span>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
                Your Attention Age is{" "}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-rose-400 to-pink-500 font-mono">
                  {attentionAge} Years
                </span>
              </h1>
              <p className="text-sm text-slate-400 max-w-lg mx-auto mt-2 font-light">
                Due to modern digital fragmentation, your cognitive focus capacity is aging faster than your chronological biological age.
              </p>
            </div>

            {/* Primary Routine Launch Card */}
            <div className="p-6 sm:p-8 rounded-3xl bg-gradient-to-r from-indigo-950/70 via-purple-950/50 to-slate-950/90 border border-indigo-500/40 shadow-xl text-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 mb-3">
                <Sparkles className="w-3.5 h-3.5" />
                Custom Routine Generated
              </span>

              <h3 className="text-2xl sm:text-3xl font-extrabold text-white mb-2">
                {builtRoutine.personaTitle || "Your Personalized Daily Routine Is Ready"}
              </h3>
              <p className="text-sm text-slate-300 max-w-md mx-auto mb-3 font-light">
                Built uniquely for your goals, {attentionAge}-year attention age, and {dopamineFragmentationIndex}/100 fragmentation baseline.
              </p>

              {/* Selected Goal Pills */}
              <div className="flex flex-wrap items-center justify-center gap-1.5 mb-5">
                {builtRoutine.goals.map((g) => (
                  <span
                    key={g}
                    className="px-2.5 py-1 rounded-full bg-teal-500/15 border border-teal-400/35 text-teal-200 text-[11px] font-bold"
                  >
                    {QUIZ_GOAL_OPTIONS.find((opt) => opt.id === g)?.icon || "✨"} {g}
                  </span>
                ))}
              </div>

              {/* Complete 3-Block Routine Preview */}
              <div className="max-w-lg mx-auto mb-5 p-4 rounded-2xl bg-slate-950/70 border border-indigo-500/25 text-left space-y-3 text-xs">
                <div>
                  <span className="font-bold text-violet-300 uppercase tracking-wider block mb-1">
                    ☀️ Morning
                  </span>
                  <div className="space-y-1">
                    {builtRoutine.dailyPlan.morning.map((t) => (
                      <div key={t.id} className="flex items-center justify-between gap-2">
                        <span className="text-white font-semibold truncate">{t.title}</span>
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">{t.time}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="border-t border-white/5 pt-2.5">
                  <span className="font-bold text-teal-300 uppercase tracking-wider block mb-1">
                    ⚡ Afternoon
                  </span>
                  <div className="space-y-1">
                    {builtRoutine.dailyPlan.afternoon.map((t) => (
                      <div key={t.id} className="flex items-center justify-between gap-2">
                        <span className="text-white font-semibold truncate">{t.title}</span>
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">{t.time}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="border-t border-white/5 pt-2.5">
                  <span className="font-bold text-orange-300 uppercase tracking-wider block mb-1">
                    🌙 Evening
                  </span>
                  <div className="space-y-1">
                    {builtRoutine.dailyPlan.evening.map((t) => (
                      <div key={t.id} className="flex items-center justify-between gap-2">
                        <span className="text-white font-semibold truncate">{t.title}</span>
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">{t.time}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <p className="text-[11px] font-mono text-emerald-300 mb-5 flex items-center justify-center gap-1.5">
                <Check className="w-3.5 h-3.5" />
                <span>Auto-synced to your Daily Routine &amp; WelBuddy Tasks</span>
              </p>

              <div className="flex flex-col items-center gap-3">
                <button
                  type="button"
                  onClick={() => router.replace(homeRoutineUrl)}
                  className="inline-flex items-center justify-center gap-3 w-full sm:w-auto px-10 py-4 rounded-full bg-white hover:bg-slate-100 text-black font-extrabold text-sm uppercase tracking-wider transition-all duration-300 shadow-xl hover:scale-105 active:scale-95 group"
                >
                  <span>Start My Routine Free</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </button>

                <button
                  type="button"
                  onClick={() => router.push("/coach?tab=tasks")}
                  className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full bg-teal-500/15 hover:bg-teal-500/25 border border-teal-400/35 text-teal-200 font-semibold text-xs tracking-wide transition-all"
                >
                  <span>Open My Personalized WelBuddy Tasks</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>

                <Link
                  href={refCode ? `/pricing?ref=${encodeURIComponent(refCode)}` : "/pricing"}
                  className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/30 text-indigo-200 font-semibold text-xs tracking-wide transition-all"
                >
                  <span>Or Unlock Full 21-Day Protocol (7 Days Free)</span>
                </Link>
              </div>
            </div>

            {/* Scorecard Container */}
            <div className="relative p-6 sm:p-8 rounded-3xl bg-gradient-to-b from-slate-900/95 to-slate-950/95 border border-indigo-500/30 shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between pb-5 border-b border-slate-800/80">
                <div className="flex items-center gap-2.5">
                  <span className="text-xl">🧠</span>
                  <div>
                    <h2 className="font-extrabold text-white text-base tracking-tight">WelGPT Cognitive Audit</h2>
                    <p className="text-[11px] text-slate-400">Verified Neuro-Diagnostic Assessment</p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-mono uppercase tracking-widest text-slate-500">Baseline Score</span>
                  <p className="text-xl font-bold font-mono text-indigo-400">
                    {dopamineFragmentationIndex}
                    <span className="text-xs text-slate-500">/100</span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3.5 my-5">
                <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800/80">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Time Lost</span>
                  <p className="text-xl sm:text-2xl font-extrabold text-rose-400 font-mono mt-1">
                    {annualHoursLost} <span className="text-xs font-normal">hrs/yr</span>
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800/80">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Reclaimable</span>
                  <p className="text-xl sm:text-2xl font-extrabold text-emerald-400 font-mono mt-1">
                    +{dailyFocusReclaimHours} <span className="text-xs font-normal">hrs/day</span>
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-800/80 text-xs text-slate-400">
                <span className="font-mono text-[11px]">Audit ID: WG-{auditId}</span>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    onClick={handleDownloadImage}
                    disabled={downloadingImage}
                    className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-semibold transition-all active:scale-95"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{downloadingImage ? "Generating..." : "Save Image"}</span>
                  </button>
                  <button
                    onClick={handleCopyScorecard}
                    className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold transition-all active:scale-95"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
                    <span>{copied ? "Copied!" : "Copy"}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Micro-Transaction Blueprint & Binaural Audio Vault */}
            <div className="p-6 rounded-3xl bg-slate-900/60 border border-slate-800 hover:border-indigo-500/40 transition-all text-left shadow-lg">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shrink-0 text-indigo-400">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-bold text-white text-sm sm:text-base">Prefer No Subscription?</h4>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold">
                        $9.99 Once
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1 max-w-md">
                      Get your 21-Day Neuro-Detox Blueprint PDF + 432Hz/528Hz Binaural Audio Vault.
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setShowOneTimeModal(true)}
                  className="sm:shrink-0 px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs tracking-wide transition-all border border-slate-700 flex items-center justify-center gap-2"
                >
                  <Headphones className="w-4 h-4 text-indigo-400" />
                  <span>Preview &amp; Unlock</span>
                </button>
              </div>
            </div>

            <div className="text-center pt-2">
              <button
                onClick={() => {
                  clearStageTimers();
                  stopAudio();
                  setAnswers({});
                  setSelectedOptionIndex({});
                  setShowGoalStep(false);
                  setSelectedGoals(["Focus", "Better Habits"]);
                  setScheduleStyle("standard");
                  setCurrentStep(0);
                  setShowResult(false);
                }}
                className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-300 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Retake the Focus Audit</span>
              </button>
            </div>
          </motion.div>
        )}

        {/* TIER 2 MODAL: AUDIO VAULT & 21-DAY BLUEPRINT PREVIEW */}
        <AnimatePresence>
          {showOneTimeModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
              onClick={() => {
                stopAudio();
                setShowOneTimeModal(false);
              }}
            >
              <motion.div
                initial={{ scale: 0.95, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.95, y: 20 }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-xl bg-slate-900 border border-indigo-500/30 rounded-3xl p-6 sm:p-8 shadow-2xl relative max-h-[90dvh] overflow-y-auto no-scrollbar"
              >
                <button
                  onClick={() => {
                    stopAudio();
                    setShowOneTimeModal(false);
                  }}
                  aria-label="Close modal"
                  className="absolute top-5 right-5 p-2 rounded-full bg-slate-800 text-slate-300 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>

                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs font-bold uppercase tracking-widest text-indigo-400 bg-indigo-500/10 px-2.5 py-1 rounded-full border border-indigo-500/20">
                    One-Time Purchase · $9.99
                  </span>
                </div>

                <h3 className="text-2xl font-extrabold text-white mb-2">
                  The 21-Day Blueprint &amp; Binaural Vault
                </h3>
                <p className="text-xs text-slate-300 font-light mb-6">
                  Calibrated specifically to your {attentionAge}-year Attention Age audit.
                </p>

                <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 mb-6">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                      <Headphones className="w-3.5 h-3.5 text-indigo-400" />
                      Live Frequency Synthesizer
                    </span>
                    {isPlayingAudio && (
                      <span className="flex items-center gap-1 text-[11px] text-emerald-400 font-mono animate-pulse">
                        <Volume2 className="w-3 h-3" /> Playing Tone
                      </span>
                    )}
                  </div>

                  <div className="space-y-2">
                    {[
                      { key: "alpha", title: "Alpha Flow (10 Hz)", desc: "Dual carrier for deep focus", freqL: 200, freqR: 210 },
                      { key: "theta", title: "Theta Reset (6 Hz)", desc: "Dopamine restoration", freqL: 150, freqR: 156 },
                      { key: "solfeggio", title: "Solfeggio 432 Hz", desc: "Reduce cortisol", freqL: 432, freqR: 432 },
                      { key: "nsdr", title: "10-Min Guided NSDR", desc: "Nervous system reset", freqL: 180, freqR: 184 },
                    ].map((track) => {
                      const isCurrent = activeAudioTrack === track.key && isPlayingAudio;
                      return (
                        <div
                          key={track.key}
                          className="flex items-center justify-between p-3 rounded-xl bg-slate-900/80 border border-slate-800/80"
                        >
                          <div>
                            <p className="font-bold text-white text-xs sm:text-sm">{track.title}</p>
                            <p className="text-[11px] text-slate-400">{track.desc}</p>
                          </div>
                          <button
                            onClick={() => playBinauralTone(track.key, track.freqL, track.freqR)}
                            className={`p-2.5 rounded-xl font-semibold text-xs ${
                              isCurrent ? "bg-rose-500/20 text-rose-300" : "bg-indigo-600 text-white"
                            }`}
                          >
                            {isCurrent ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3">
                  <button
                    onClick={handlePrintBlueprint}
                    className="w-full py-3.5 px-4 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-indigo-300 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Print / Save 21-Day Blueprint (PDF)</span>
                  </button>

                  <Link
                    href={refCode ? `/pricing?tier=blueprint&ref=${encodeURIComponent(refCode)}` : "/pricing?tier=blueprint"}
                    className="w-full py-4 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-black font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-2"
                  >
                    <span>Instant Complete License ($9.99 Once)</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer */}
      <footer className="relative z-10 w-full max-w-4xl mx-auto px-6 py-5 text-center text-xs text-slate-500 border-t border-slate-800/60 flex flex-col sm:flex-row items-center justify-between gap-3 font-mono">
        <span>© {new Date().getFullYear()} WelGPT · The Attention &amp; Performance OS</span>
        <div className="flex items-center gap-4 text-slate-400">
          <Link href="/ai-assistant" className="hover:text-white transition-colors">AI Assistant</Link>
          <Link href="/blog" className="hover:text-white transition-colors">Science</Link>
          <Link href="/pricing" className="hover:text-white transition-colors">Pricing</Link>
        </div>
      </footer>
    </div>
  );
}
