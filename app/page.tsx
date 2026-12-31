"use client";

import { useRouter } from "next/navigation";
import { useAuth, type RoutineTask } from "@/lib/AuthContext";
import { useState, useEffect, useRef, useSyncExternalStore } from "react";
import PremiumModal from "@/components/PremiumModal";
import { Brain, Loader2, Activity, Sparkles, RotateCcw, LogIn, Bell, Check, X, Share, AlertCircle, Clock } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useAdvancedNotifications } from "@/lib/useAdvancedNotifications";
import { captureRefFromUrl } from "@/lib/referralClient";
import { auth } from "@/lib/firebase";
import { signInAnonymously } from "firebase/auth";
import {
  parseQuizParamsFromSearch,
  buildRoutineFromQuiz,
  QUIZ_COMPLETED_KEY,
  QUIZ_RESULT_KEY,
  QUIZ_URL,
  type QuizRoutineResult,
} from "@/lib/quizRoutineBuilder";
import {
  classifyPlanTask,
  saveUnifiedPlan,
  toggleUnifiedTaskCompletion,
  readLocalUnifiedPlan,
  getLocalDateString,
  resetPlanForNewDay,
  saveMissedTasksNotice,
  readMissedTasksNotice,
  dismissMissedTasksNotice,
  getMissedScheduledTasksToday,
  PLAN_UPDATED_EVENT,
  ACTIVE_GOALS_KEY,
  recordDailyProgressSnapshot,
  WELBUDDY_TASKS_DATE_KEY,
  type MissedTasksNotice,
  type TaggedPlanTask,
} from "@/lib/unifiedPlanSync";
import { resetRoutineSyncedTasksCompletion } from "@/lib/welbuddyTaskSync";

const subscribeNoop = () => () => {};
function getGreetingSnapshot(): string {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

export default function Home() {
  const { user, profile, profileLoaded, updateUserData, toggleTaskComplete, loading } = useAuth();
  const {
    permission: notifPermission,
    isSubscribed: notifSubscribed,
    isPWA: notifIsPWA,
    isIOS: notifIsIOS,
    isSupported: notifSupported,
    enableNotifications,
    setIsModalOpen: setNotifModalOpen,
  } = useAdvancedNotifications();
  const router = useRouter();
  const [showPremium, setShowPremium] = useState(false);
  const [quizResult, setQuizResult] = useState<QuizRoutineResult | null>(null);
  const freshQuizRef = useRef(false);
  const persistedQuizRef = useRef(false);
  const rolloverCheckedDateRef = useRef<string | null>(null);
  const [suggestedPlan, setSuggestedPlan] = useState<{
    date: string;
    morning: RoutineTask[];
    afternoon: RoutineTask[];
    evening: RoutineTask[];
    coachMessage: string;
  } | null>(null);
  const [notifDismissed, setNotifDismissed] = useState(false);
  const [notifStatusMsg, setNotifStatusMsg] = useState<string | null>(null);
  const [isEnablingNotifs, setIsEnablingNotifs] = useState(false);
  const [yesterdayMissedNotice, setYesterdayMissedNotice] = useState<MissedTasksNotice | null>(null);
  const [missedTodayTasks, setMissedTodayTasks] = useState<TaggedPlanTask[]>([]);
  const [missedTodayDismissed, setMissedTodayDismissed] = useState(false);
  
  // Selection state for goals
  
  const [onboardingStep, setOnboardingStep] = useState(0);
  const [feeling, setFeeling] = useState("");
  const [obstacle, setObstacle] = useState("");
  const [timeCommitment, setTimeCommitment] = useState("");
  const [dayType, setDayType] = useState("");
  const [fitnessLevel, setFitnessLevel] = useState("");
  const [isBuilding, setIsBuilding] = useState(false);
  const [hasPlan, setHasPlan] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [generatedPlanPreview, setGeneratedPlanPreview] = useState<any>(null);

  const feelings = ["Great", "Good", "Okay", "Stressed", "Tired"];
  const obstacles = ["Time", "Motivation", "Energy", "Consistency"];
  const timeCommitments = ["5-10 mins", "15-30 mins", "30-60 mins", "1+ hour"];
  const dayTypes = ["9 to 5", "Student", "Flexible", "Hectic"];
  const fitnessLevels = ["Beginner", "Intermediate", "Advanced"];

  const handleBuildPlan = () => {
    setOnboardingStep(1);
  };

  // Ingest personalized quiz result from URL (?quiz=done...) or localStorage asynchronously to avoid cascading effect renders
  useEffect(() => {
    if (typeof window === "undefined") return;
    // Always preserve ?ref= into localStorage + .welgpt.space cookie BEFORE stripping query params
    captureRefFromUrl();
    const payload = parseQuizParamsFromSearch(window.location.search);
    if (payload) {
      const built = buildRoutineFromQuiz(payload);
      freshQuizRef.current = true;
      persistedQuizRef.current = false;
      try {
        localStorage.setItem(QUIZ_COMPLETED_KEY, "1");
        localStorage.setItem(QUIZ_RESULT_KEY, JSON.stringify(built));
        saveUnifiedPlan(built.dailyPlan, {
          goals: built.goals,
          coachMessage: built.coachMessage,
          quizResult: built,
        });
      } catch {}
      window.history.replaceState({}, "", "/");
      if (!auth.currentUser) {
        signInAnonymously(auth).catch(() => {});
      }
      queueMicrotask(() => {
        setQuizResult(built);
        setSelectedGoals(built.goals);
        setHasPlan(true);
      });
      return;
    }

    try {
      const local = readLocalUnifiedPlan();
      if (local.quizResult?.dailyPlan?.date) {
        saveUnifiedPlan(local.plan || local.quizResult.dailyPlan, {
          goals: local.goals,
          coachMessage: local.coachMessage,
          quizResult: local.quizResult,
        });
        queueMicrotask(() => {
          setQuizResult(local.quizResult);
        });
      }
    } catch {}
  }, []);

  // Keep local unified store (Routine, WelBuddy, Sensei, Meditation, Quotes) synced ONLY when profile plan is for today
  useEffect(() => {
    if (!profile?.dailyPlan?.date) return;
    if (profile.dailyPlan.date !== getLocalDateString()) return;
    saveUnifiedPlan(profile.dailyPlan, {
      goals: profile.goals,
      coachMessage: profile.coachMessage,
    });
  }, [profile?.dailyPlan, profile?.goals, profile?.coachMessage]);

  // Persist quiz routine into Firestore once auth and profile have resolved
  useEffect(() => {
    if (!user || !profileLoaded || !quizResult || persistedQuizRef.current) return;
    const shouldWrite = freshQuizRef.current || !profile?.dailyPlan?.date;
    if (!shouldWrite) return;

    persistedQuizRef.current = true;
    freshQuizRef.current = false;
    updateUserData({
      dailyPlan: quizResult.dailyPlan,
      goals: quizResult.goals,
      coachMessage: quizResult.coachMessage,
      recentActivity: [
        "Completed Cognitive Focus Quiz & Generated Routine",
        ...(profile?.recentActivity || []),
      ].slice(0, 10),
    });
  }, [user, profileLoaded, profile?.dailyPlan, profile?.recentActivity, quizResult, updateUserData]);

  const [isAdjustingPlan, setIsAdjustingPlan] = useState(false);

  // Check for daily rollover: IMMEDIATELY reset checkmarks for the new local day (even for guests/local plans),
  // then fetch an optional AI adaptation suggestion without blocking or losing any tasks.
  useEffect(() => {
    const local = readLocalUnifiedPlan();
    const candidatePlan = profile?.dailyPlan?.date ? profile.dailyPlan : local.plan;
    if (!candidatePlan || isAdjustingPlan) return;

    const todayDate = getLocalDateString();
    if (candidatePlan.date === todayDate || rolloverCheckedDateRef.current === todayDate) {
      return;
    }

    rolloverCheckedDateRef.current = todayDate;
    const prevSnapshot = candidatePlan;
    recordDailyProgressSnapshot(prevSnapshot);

    // 1. Immediately refresh checkmarks for today across Home, Routine, WelBuddy Scheduler & WelBuddy Tasks
    const {
      plan: refreshedPlan,
      completedYesterday,
      totalYesterday,
      missedTitles,
    } = resetPlanForNewDay(prevSnapshot, todayDate);
    const rolloverMsg =
      missedTitles.length > 0
        ? `Welcome back — you missed ${missedTitles.length} task${missedTitles.length === 1 ? "" : "s"} yesterday (${completedYesterday}/${totalYesterday} done). Your routine is refreshed for today.`
        : completedYesterday > 0
        ? `New day ready (${completedYesterday}/${totalYesterday} completed yesterday) — your routine is refreshed for today.`
        : `New day ready — your routine is refreshed for today.`;

    saveUnifiedPlan(refreshedPlan, {
      goals: profile?.goals || local.goals || [],
      coachMessage: rolloverMsg,
      syncToWelBuddy: true,
      isNewDayRollover: true,
    });
    try {
      localStorage.setItem(WELBUDDY_TASKS_DATE_KEY, todayDate);
    } catch {}
    if (missedTitles.length > 0) {
      const notice: MissedTasksNotice = {
        date: todayDate,
        previousDate: prevSnapshot.date,
        missedTitles,
        completedYesterday,
        totalYesterday,
        dismissed: false,
      };
      saveMissedTasksNotice(notice);
      queueMicrotask(() => setYesterdayMissedNotice(notice));
    }
    resetRoutineSyncedTasksCompletion();

    if (quizResult) {
      setQuizResult((prev) => (prev ? { ...prev, dailyPlan: refreshedPlan, coachMessage: rolloverMsg } : prev));
    }
    if (user && profile?.dailyPlan?.date) {
      updateUserData({
        dailyPlan: refreshedPlan,
        coachMessage: rolloverMsg,
      }).catch(() => {});
    }

    // 2. Request optional AI adaptation (server now has deterministic HTTP 200 fallback)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsAdjustingPlan(true);

    fetch('/api/plan-generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'adjust_daily',
        goals: profile?.goals || local.goals || [],
        previousPlan: prevSnapshot,
        localDate: todayDate,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.plan && data.source === 'ai') {
          setSuggestedPlan({
            date: todayDate,
            morning: Array.isArray(data.plan.morning) ? data.plan.morning : [],
            afternoon: Array.isArray(data.plan.afternoon) ? data.plan.afternoon : [],
            evening: Array.isArray(data.plan.evening) ? data.plan.evening : [],
            coachMessage:
              data.coachMessage ||
              "Based on yesterday, WelBuddy prepared an adapted focus protocol for today.",
          });
        }
      })
      .catch((err) => {
        console.warn('[WelBuddy Rollover] AI suggestion deferred:', err);
      })
      .finally(() => setIsAdjustingPlan(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.dailyPlan, user, quizResult]);

  const handleApplySuggestedPlan = async () => {
    if (!suggestedPlan) return;
    const nextPlan = {
      date: suggestedPlan.date,
      morning: suggestedPlan.morning,
      afternoon: suggestedPlan.afternoon,
      evening: suggestedPlan.evening,
    };
    saveUnifiedPlan(nextPlan, {
      goals: profile?.goals || selectedGoals,
      coachMessage: suggestedPlan.coachMessage,
    });
    await updateUserData({
      dailyPlan: nextPlan,
      coachMessage: suggestedPlan.coachMessage,
    });
    setSuggestedPlan(null);
  };

  const handleKeepCurrentPlan = async () => {
    if (profile?.dailyPlan) {
      const todayDate = getLocalDateString();
      const resetPlan = {
        date: todayDate,
        morning: (Array.isArray(profile.dailyPlan.morning) ? profile.dailyPlan.morning : []).map((t) => ({
          ...t,
          completed: false,
        })),
        afternoon: (Array.isArray(profile.dailyPlan.afternoon) ? profile.dailyPlan.afternoon : []).map((t) => ({
          ...t,
          completed: false,
        })),
        evening: (Array.isArray(profile.dailyPlan.evening) ? profile.dailyPlan.evening : []).map((t) => ({
          ...t,
          completed: false,
        })),
      };
      saveUnifiedPlan(resetPlan, {
        goals: profile?.goals || selectedGoals,
        coachMessage: profile?.coachMessage,
      });
      await updateUserData({ dailyPlan: resetPlan });
    }
    setSuggestedPlan(null);
  };

  const handleEnableLockScreenAlerts = () => {
    if (isEnablingNotifs) return;
    setIsEnablingNotifs(true);
    setNotifStatusMsg(null);
    enableNotifications()
      .then((res) => {
        if (res.success) {
          setNotifStatusMsg("Lock-screen alerts active even when the app is closed.");
        } else if (res.error) {
          setNotifStatusMsg(res.error);
        }
      })
      .catch(() => {
        setNotifStatusMsg("Could not enable notifications. Please check device permissions.");
      })
      .finally(() => {
        setIsEnablingNotifs(false);
      });
  };

  const completeOnboarding = async () => {
    if (profile && !profile.isPremium) {
      if ((profile.aiPlanTokens || 0) <= 0) {
        setShowPremium(true);
        return;
      }
    }
    
    setIsBuilding(true);
    try {
      const res = await fetch('/api/plan-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_new',
          goals: selectedGoals,
          feeling,
          obstacle,
          timeCommitment,
          dayType,
          fitnessLevel
        })
      });
      const data = await res.json();
      
      if (data.plan) {
        data.plan.date = getLocalDateString();
        
        // Deduct token
        if (profile && !profile.isPremium) {
          updateUserData({ aiPlanTokens: (profile.aiPlanTokens || 0) - 1 });
        }

        setGeneratedPlanPreview({
          plan: data.plan,
          coachMessage: data.coachMessage || "I've built a custom plan to help you reach your goals."
        });
        // Analytics
        import('@/lib/firebase').then(({ analytics }) => {
          if (analytics) {
            import('firebase/analytics').then(({ logEvent }) => {
              logEvent(analytics, 'plan_created');
            });
          }
        }).catch(e => console.log(e));

        setOnboardingStep(6); // Go to step 6 to preview the plan
      } else if (data.error) {
        alert("WelBuddy Error: " + data.error);
      } else {
        alert("WelBuddy returned an invalid plan. Please try again.");
      }
    } catch (err) {
      console.error("Error generating plan:", err);
      setOnboardingStep(0);
    }
    setIsBuilding(false);
  };

  const handleSavePlan = () => {
    if (generatedPlanPreview) {
      const newPlan = { ...generatedPlanPreview.plan, date: getLocalDateString() };
      saveUnifiedPlan(newPlan, {
        goals: selectedGoals,
        coachMessage: generatedPlanPreview.coachMessage,
      });
      if (user) {
        updateUserData({ 
          preferences: { ...profile?.preferences, feeling, obstacle, timeCommitment, dayType, fitnessLevel },
          recentActivity: ["Generated AI Wellness Plan", ...(profile?.recentActivity || [])].slice(0, 10),
          dailyPlan: newPlan,
          goals: selectedGoals,
          coachMessage: generatedPlanPreview.coachMessage
        });
      }
    }
    setOnboardingStep(0);
    setHasPlan(true);
  };

  const [selectedGoals, setSelectedGoals] = useState<string[]>([]);
  
  // Sync with Firestore profile goals
  useEffect(() => {
    if (profile?.goals && profile.goals.length > 0) {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setSelectedGoals(profile.goals);
    }
  }, [profile?.goals]);

  const toggleGoal = (goal: string) => {
    let newGoals = [];
    if (selectedGoals.includes(goal)) {
      newGoals = selectedGoals.filter(g => g !== goal);
    } else {
      newGoals = [...selectedGoals, goal];
    }
    setSelectedGoals(newGoals);
    try {
      localStorage.setItem(ACTIVE_GOALS_KEY, JSON.stringify(newGoals));
      window.dispatchEvent(new CustomEvent(PLAN_UPDATED_EVENT));
    } catch {}
    // Auto-save to backend
    if (user) {
      updateUserData({ goals: newGoals });
    }
  };

  const goals = ["Better Sleep", "Less Stress", "Better Fitness", "Posture", "Nutrition", "Focus", "Dopamine Detox", "Better Habits"];

  
  // Dynamic Greeting Logic (hydration-safe)
  const timeOfDay = useSyncExternalStore(subscribeNoop, getGreetingSnapshot, () => "Welcome");
  const firstName = user?.displayName ? user.displayName.split(' ')[0] : "";
  
  const activePlan = profile?.dailyPlan?.date ? profile.dailyPlan : quizResult?.dailyPlan || null;
  const activeCoachMessage = profile?.coachMessage || quizResult?.coachMessage;

  // Hydrate & refresh missed-task notices (yesterday's rollover + today's overdue scheduled tasks)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncMissed = () => {
      const notice = readMissedTasksNotice(getLocalDateString());
      setYesterdayMissedNotice(notice);
      const local = readLocalUnifiedPlan();
      const planToCheck = profile?.dailyPlan?.date
        ? profile.dailyPlan
        : quizResult?.dailyPlan?.date
        ? quizResult.dailyPlan
        : local.plan;
      setMissedTodayTasks(getMissedScheduledTasksToday(planToCheck));
    };

    queueMicrotask(syncMissed);
    const interval = setInterval(syncMissed, 60000);
    window.addEventListener(PLAN_UPDATED_EVENT, syncMissed);
    window.addEventListener("focus", syncMissed);
    const onVis = () => {
      if (document.visibilityState === "visible") syncMissed();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(interval);
      window.removeEventListener(PLAN_UPDATED_EVENT, syncMissed);
      window.removeEventListener("focus", syncMissed);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [profile?.dailyPlan, quizResult?.dailyPlan]);

  const handleToggleHomeTask = async (taskId: string, completed: boolean) => {
    await toggleUnifiedTaskCompletion(taskId, completed, { profile, updateUserData });
    if (quizResult) {
      const updatedPlan = {
        ...quizResult.dailyPlan,
        morning: Array.isArray(quizResult.dailyPlan.morning)
          ? quizResult.dailyPlan.morning.map((t) => (t.id === taskId ? { ...t, completed } : t))
          : [],
        afternoon: Array.isArray(quizResult.dailyPlan.afternoon)
          ? quizResult.dailyPlan.afternoon.map((t) => (t.id === taskId ? { ...t, completed } : t))
          : [],
        evening: Array.isArray(quizResult.dailyPlan.evening)
          ? quizResult.dailyPlan.evening.map((t) => (t.id === taskId ? { ...t, completed } : t))
          : [],
      };
      const updatedResult: QuizRoutineResult = { ...quizResult, dailyPlan: updatedPlan };
      setQuizResult(updatedResult);
      try {
        localStorage.setItem(QUIZ_RESULT_KEY, JSON.stringify(updatedResult));
      } catch {}
    }
  };

  // Calculate Live Progress
  let progressPercent = 0;
  if (activePlan) {
    let total = 0;
    let completed = 0;
    (['morning', 'afternoon', 'evening'] as const).forEach((timeBlock) => {
      const blockList = activePlan[timeBlock];
      if (!Array.isArray(blockList)) return;
      blockList.forEach((task: RoutineTask) => {
        total++;
        if (task.completed) completed++;
      });
    });
    if (total > 0) progressPercent = Math.round((completed / total) * 100);
  }

  const showDashboard = hasPlan || Boolean(activePlan);
  
  // Dynamic Subtitle Logic
  let subtitle = "What do you want to improve?";
  if (showDashboard) {
    if (progressPercent === 100) subtitle = "You crushed your entire daily plan. Rest well!";
    else if (profile?.streak && profile.streak > 1) subtitle = `You're on a ${profile.streak}-day streak 🔥 Keep the momentum going!`;
    else subtitle = "Your personalized plan is ready for action.";
  }

  if (loading) {
    return (
      <div className="w-full animate-pulse">
        <div className="w-full text-center mb-10">
          <div className="h-6 w-32 bg-white/10 rounded-full mx-auto mb-4"></div>
          <div className="h-12 w-64 bg-white/10 rounded-xl mx-auto mb-4"></div>
          <div className="h-4 w-48 bg-white/5 rounded-full mx-auto"></div>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
          {[1, 2, 3].map(i => (
            <div key={i} className="bg-[#111127] border border-white/5 rounded-3xl p-6 h-48"></div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto relative z-10 pt-8  min-h-full flex pb-[160px] md:pb-12 flex-col items-center">
      <AnimatePresence>
        {onboardingStep > 0 && (
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-[#0a0a1a]/95 backdrop-blur-xl flex flex-col items-center justify-center p-6"
          >
            {isBuilding ? (
              <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} className="flex flex-col items-center text-center">
                <Loader2 size={48} className="text-violet-500 animate-spin mb-6" />
                <h2 className="text-2xl font-bold text-white mb-2">Building your plan...</h2>
                <p className="text-gray-400">Analyzing your profile and goals</p>
              </motion.div>
            ) : onboardingStep === 6 && generatedPlanPreview ? (
              <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} className="flex flex-col items-center w-full max-w-md">
                <h2 className="text-3xl font-black text-transparent bg-clip-text bg-gradient-to-r from-violet-400 to-teal-400 mb-2 text-center">Your WelGPT Plan</h2>
                <p className="text-gray-300 font-medium mb-8 text-center">Built around your goals: {selectedGoals.join(', ')}</p>
                
                <div className="bg-[#111127] border border-white/10 rounded-3xl p-6 w-full mb-8 max-h-[50vh] overflow-y-auto">
                  <div className="space-y-6">
                    {generatedPlanPreview.plan.morning && generatedPlanPreview.plan.morning.length > 0 && (
                      <div>
                        <h4 className="text-violet-400 font-bold text-xs uppercase tracking-wider mb-3">Morning</h4>
                        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                        {generatedPlanPreview.plan.morning.map((task: any, i: number) => (
                          <div key={task.id} className={`flex items-center gap-3 ${i < generatedPlanPreview.plan.morning.length - 1 ? ' border-b border-white/5 mb-4' : ''}`}>
                            <span className="text-2xl">☀️</span>
                            <span className="font-bold text-lg text-white">{task.title}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {generatedPlanPreview.plan.afternoon && generatedPlanPreview.plan.afternoon.length > 0 && (
                      <div>
                        <h4 className="text-teal-400 font-bold text-xs uppercase tracking-wider mb-3">Afternoon</h4>
                        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                        {generatedPlanPreview.plan.afternoon.map((task: any, i: number) => (
                          <div key={task.id} className={`flex items-center gap-3 ${i < generatedPlanPreview.plan.afternoon.length - 1 ? ' border-b border-white/5 mb-4' : ''}`}>
                            <span className="text-2xl">⚡</span>
                            <span className="font-bold text-lg text-white">{task.title}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {generatedPlanPreview.plan.evening && generatedPlanPreview.plan.evening.length > 0 && (
                      <div>
                        <h4 className="text-orange-400 font-bold text-xs uppercase tracking-wider mb-3">Evening</h4>
                        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                        {generatedPlanPreview.plan.evening.map((task: any, i: number) => (
                          <div key={task.id} className={`flex items-center gap-3 ${i < generatedPlanPreview.plan.evening.length - 1 ? ' border-b border-white/5 mb-4' : ''}`}>
                            <span className="text-2xl">🌙</span>
                            <span className="font-bold text-lg text-white">{task.title}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                
                <button 
                  onClick={handleSavePlan}
                  className="w-full px-8 py-4 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white rounded-2xl font-bold text-lg shadow-[0_0_30px_rgba(124,58,237,0.3)] transition-all hover:scale-105"
                >
                  SAVE & START TODAY
                </button>
              </motion.div>
            ) : (
              <motion.div 
                initial={{ y: 50, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
                className="bg-[#111127] border border-white/10 rounded-3xl p-8 w-full max-w-md"
              >
                {onboardingStep === 1 && (
                  <>
                    <div className="flex justify-between items-center mb-6">
                      <span className="text-gray-500 text-sm font-bold tracking-widest">STEP 1/5</span>
                    </div>
                    <h2 className="text-2xl font-bold text-white mb-6 text-center">How are you feeling today?</h2>
                    <div className="grid grid-cols-2 gap-3 mb-8">
                      {feelings.map(f => (
                        <button 
                          key={f} onClick={() => setFeeling(f)}
                          className={`p-4 rounded-xl font-bold transition-all ${feeling === f ? 'bg-violet-600 text-white border-2 border-violet-400 shadow-[0_0_15px_rgba(124,58,237,0.4)]' : 'bg-white/5 text-gray-400 hover:bg-white/10 border-2 border-transparent'}`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                    <button 
                      onClick={() => setOnboardingStep(2)} disabled={!feeling}
                      className="w-full py-4 bg-white text-black rounded-xl font-bold transition-all disabled:opacity-50 hover:scale-105"
                    >
                      Continue
                    </button>
                  </>
                )}

                {onboardingStep === 2 && (
                  <>
                    <div className="flex justify-between items-center mb-6">
                      <button onClick={() => setOnboardingStep(1)} className="text-gray-400 hover:text-white">← Back</button>
                      <span className="text-gray-500 text-sm font-bold tracking-widest">STEP 2/5</span>
                    </div>
                    <h2 className="text-2xl font-bold text-white mb-6 text-center">What&apos;s holding you back the most?</h2>
                    <div className="grid grid-cols-2 gap-3 mb-8">
                      {obstacles.map(o => (
                        <button 
                          key={o} onClick={() => setObstacle(o)}
                          className={`p-4 rounded-xl font-bold transition-all ${obstacle === o ? 'bg-violet-600 text-white border-2 border-violet-400 shadow-[0_0_15px_rgba(124,58,237,0.4)]' : 'bg-white/5 text-gray-400 hover:bg-white/10 border-2 border-transparent'}`}
                        >
                          {o}
                        </button>
                      ))}
                    </div>
                    <button 
                      onClick={() => setOnboardingStep(3)} disabled={!obstacle}
                      className="w-full py-4 bg-white text-black rounded-xl font-bold transition-all disabled:opacity-50 hover:scale-105"
                    >
                      Continue
                    </button>
                  </>
                )}

                {onboardingStep === 3 && (
                  <>
                    <div className="flex justify-between items-center mb-6">
                      <button onClick={() => setOnboardingStep(2)} className="text-gray-400 hover:text-white">← Back</button>
                      <span className="text-gray-500 text-sm font-bold tracking-widest">STEP 3/5</span>
                    </div>
                    <h2 className="text-2xl font-bold text-white mb-6 text-center">How much time can you commit daily?</h2>
                    <div className="grid grid-cols-2 gap-3 mb-8">
                      {timeCommitments.map(t => (
                        <button 
                          key={t} onClick={() => setTimeCommitment(t)}
                          className={`p-4 rounded-xl font-bold transition-all ${timeCommitment === t ? 'bg-violet-600 text-white border-2 border-violet-400 shadow-[0_0_15px_rgba(124,58,237,0.4)]' : 'bg-white/5 text-gray-400 hover:bg-white/10 border-2 border-transparent'}`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                    <button 
                      onClick={() => setOnboardingStep(4)} disabled={!timeCommitment}
                      className="w-full py-4 bg-white text-black rounded-xl font-bold transition-all disabled:opacity-50 hover:scale-105"
                    >
                      Continue
                    </button>
                  </>
                )}

                {onboardingStep === 4 && (
                  <>
                    <div className="flex justify-between items-center mb-6">
                      <button onClick={() => setOnboardingStep(3)} className="text-gray-400 hover:text-white">← Back</button>
                      <span className="text-gray-500 text-sm font-bold tracking-widest">STEP 4/5</span>
                    </div>
                    <h2 className="text-2xl font-bold text-white mb-6 text-center">What does your typical day look like?</h2>
                    <div className="grid grid-cols-2 gap-3 mb-8">
                      {dayTypes.map(d => (
                        <button 
                          key={d} onClick={() => setDayType(d)}
                          className={`p-4 rounded-xl font-bold transition-all ${dayType === d ? 'bg-violet-600 text-white border-2 border-violet-400 shadow-[0_0_15px_rgba(124,58,237,0.4)]' : 'bg-white/5 text-gray-400 hover:bg-white/10 border-2 border-transparent'}`}
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                    <button 
                      onClick={() => setOnboardingStep(5)} disabled={!dayType}
                      className="w-full py-4 bg-white text-black rounded-xl font-bold transition-all disabled:opacity-50 hover:scale-105"
                    >
                      Continue
                    </button>
                  </>
                )}

                {onboardingStep === 5 && (
                  <>
                    <div className="flex justify-between items-center mb-6">
                      <button onClick={() => setOnboardingStep(4)} className="text-gray-400 hover:text-white">← Back</button>
                      <span className="text-gray-500 text-sm font-bold tracking-widest">STEP 5/5</span>
                    </div>
                    <h2 className="text-2xl font-bold text-white mb-6 text-center">What is your current wellness/fitness level?</h2>
                    <div className="grid grid-cols-1 gap-3 mb-8">
                      {fitnessLevels.map(fl => (
                        <button 
                          key={fl} onClick={() => setFitnessLevel(fl)}
                          className={`p-4 rounded-xl font-bold transition-all ${fitnessLevel === fl ? 'bg-teal-500 text-white border-2 border-teal-300 shadow-[0_0_15px_rgba(20,184,166,0.4)]' : 'bg-white/5 text-gray-400 hover:bg-white/10 border-2 border-transparent'}`}
                        >
                          {fl}
                        </button>
                      ))}
                    </div>
                    <button 
                      onClick={completeOnboarding} disabled={!fitnessLevel}
                      className="w-full py-4 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white rounded-xl font-bold shadow-[0_0_20px_rgba(124,58,237,0.4)] disabled:opacity-50 hover:scale-105 transition-all"
                    >
                      Generate Plan
                    </button>
                  </>
                )}
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      
      {!showDashboard ? (
        /* 1. HERO & ONBOARDING (Tell us what you want to improve) - ONLY SHOW FOR NEW USERS */
        <div className="w-full text-center mb-12 mt-12">
          <h2 className="text-xs sm:text-sm font-bold tracking-widest text-teal-300 uppercase mb-2">Welcome to WelBuddy AI</h2>
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-black text-transparent bg-clip-text bg-gradient-to-r from-violet-400 via-teal-300 to-fuchsia-400 tracking-tight mb-4 drop-shadow-sm">
            Mental &amp; Business Co-Pilot
          </h1>
          
          <p className="text-gray-300 mb-8 font-medium text-sm sm:text-base max-w-xl mx-auto leading-relaxed">
            The best AI assistant for the wellness of your mental &amp; business life. {subtitle}
          </p>
          
          <div className="flex flex-wrap justify-center gap-3 mb-10 max-w-2xl mx-auto">
            {goals.map(goal => (
              <button
                key={goal}
                onClick={() => toggleGoal(goal)}
                className={`px-6 py-3 rounded-full border transition-all text-sm font-bold ${
                  selectedGoals.includes(goal) 
                    ? 'bg-violet-600 border-violet-500 text-white shadow-[0_0_15px_rgba(124,58,237,0.4)]'
                    : 'bg-[#111127] border-white/10 text-gray-400 hover:border-white/30 hover:text-white'
                }`}
              >
                {goal}
              </button>
            ))}
          </div>
          
          <button 
            onClick={() => {
              if (!user) {
                router.push('/login');
                return;
              }
              handleBuildPlan();
            }}
            disabled={selectedGoals.length === 0}
            className="w-full max-w-sm mx-auto px-8 py-4 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white rounded-2xl font-bold text-lg shadow-[0_0_30px_rgba(124,58,237,0.3)] transition-all hover:scale-105 disabled:opacity-50 disabled:hover:scale-100"
          >
            {!user ? "SIGN IN TO BUILD PLAN" : "BUILD MY PLAN"}
          </button>
        </div>
      ) : (
        /* DASHBOARD (ONLY SHOW IF THEY HAVE A PLAN) */
        <div className="w-full">
          {/* Header */}
          <div className="w-full text-center mb-10">
            {firstName && <h2 className="text-xl font-bold tracking-widest text-white mb-2">{timeOfDay}, {firstName} 👋</h2>}
            <h1 className="text-4xl md:text-5xl font-black text-transparent bg-clip-text bg-gradient-to-r from-violet-400 to-teal-400 tracking-tight mb-4 drop-shadow-sm">
              WelBuddy Dashboard
            </h1>
            <p className="text-gray-300 font-medium">{subtitle}</p>
          </div>

          {/* Missed-Task Check-In Notice (Yesterday Rollover or Today Overdue) */}
          {yesterdayMissedNotice ? (
            <div className="w-full max-w-md mx-auto mb-6 p-4 rounded-2xl bg-gradient-to-br from-amber-500/15 via-[#17122b] to-[#111127] border border-amber-400/40 shadow-[0_0_24px_rgba(245,158,11,0.12)]">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertCircle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-200">
                      Missed Yesterday &bull; Fresh Start Today
                    </p>
                    <p className="text-xs sm:text-sm text-gray-200 mt-1 leading-relaxed">
                      You missed{" "}
                      <strong className="text-white">
                        {yesterdayMissedNotice.missedTitles.length}{" "}
                        {yesterdayMissedNotice.missedTitles.length === 1 ? "task" : "tasks"}
                      </strong>{" "}
                      from your plan yesterday:{" "}
                      <span className="text-amber-100 font-medium">
                        {yesterdayMissedNotice.missedTitles.slice(0, 2).join(", ")}
                        {yesterdayMissedNotice.missedTitles.length > 2
                          ? ` +${yesterdayMissedNotice.missedTitles.length - 2} more`
                          : ""}
                      </span>
                      . Never miss twice &mdash; your routine is reset for today.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    dismissMissedTasksNotice();
                    setYesterdayMissedNotice(null);
                  }}
                  className="text-gray-400 hover:text-white transition-colors shrink-0"
                  aria-label="Dismiss missed task notice"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="flex items-center gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => {
                    const names = yesterdayMissedNotice.missedTitles.slice(0, 3).join(", ");
                    router.push(
                      `/coach?prompt=${encodeURIComponent(
                        `I missed these tasks from my plan yesterday: ${names}. Help me adjust today's plan realistically so I stay consistent.`
                      )}`
                    );
                  }}
                  className="flex-1 py-2 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Sparkles size={13} />
                  <span>Adjust with WelBuddy</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    dismissMissedTasksNotice();
                    setYesterdayMissedNotice(null);
                  }}
                  className="py-2 px-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-gray-200 font-semibold text-xs transition-colors"
                >
                  Got it
                </button>
              </div>
            </div>
          ) : missedTodayTasks.length > 0 && !missedTodayDismissed ? (
            <div className="w-full max-w-md mx-auto mb-6 p-4 rounded-2xl bg-gradient-to-br from-amber-500/15 via-[#17122b] to-[#111127] border border-amber-400/35 shadow-[0_0_24px_rgba(245,158,11,0.1)]">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Clock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-200">
                      Missed Plan Task Check-In
                    </p>
                    <p className="text-xs text-gray-200 mt-1">
                      You missed{" "}
                      <strong className="text-white">
                        {missedTodayTasks.length} scheduled{" "}
                        {missedTodayTasks.length === 1 ? "task" : "tasks"}
                      </strong>{" "}
                      from today&apos;s plan:
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMissedTodayDismissed(true)}
                  className="text-gray-400 hover:text-white transition-colors shrink-0"
                  aria-label="Dismiss overdue task notice"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="mt-3 space-y-2">
                {missedTodayTasks.slice(0, 3).map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-black/30 border border-white/10"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white truncate">{t.title}</p>
                      <p className="text-[11px] font-mono text-amber-200/80">{t.time}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => router.push(t.hubLink.href)}
                        className="px-2.5 py-1 rounded-lg bg-violet-500/25 hover:bg-violet-500/40 border border-violet-400/35 text-[11px] font-semibold text-violet-100 transition-colors"
                      >
                        Do Now
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleHomeTask(t.id, true)}
                        className="px-2 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/35 text-[11px] font-semibold text-emerald-200 transition-colors"
                        aria-label={`Mark ${t.title} done`}
                      >
                        <Check size={12} />
                      </button>
                    </div>
                  </div>
                ))}
                {missedTodayTasks.length > 3 && (
                  <p className="text-[11px] text-amber-200/80 px-1">
                    +{missedTodayTasks.length - 3} more missed earlier today.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  const names = missedTodayTasks.slice(0, 3).map((t) => t.title).join(", ");
                  router.push(
                    `/coach?prompt=${encodeURIComponent(
                      `I missed these scheduled tasks earlier today: ${names}. Help me reschedule or simplify the rest of my day.`
                    )}`
                  );
                }}
                className="w-full mt-3 py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-gray-200 transition-colors"
              >
                Reschedule in WelBuddy
              </button>
            </div>
          ) : null}

          {/* 4. WELBUDDY CO-PILOT (TOP PRIORITY DUAL-ENGINE MOAT) */}
          <div className="w-full max-w-md mx-auto mb-12">
            <div 
              onClick={() => router.push('/coach')}
              className="bg-gradient-to-b from-[#1a1a3a] to-[#111127] border border-violet-500/50 rounded-3xl p-8 text-center relative overflow-hidden group cursor-pointer shadow-[0_0_30px_rgba(124,58,237,0.15)] mb-6"
            >
              <div className="absolute top-0 right-0 w-32 h-32 bg-violet-500/20 blur-3xl rounded-full" />
              
              <div className="flex justify-center mb-4 relative z-10">
                <div className="flex items-center gap-2 px-3 py-1 bg-violet-500/20 border border-violet-500/30 rounded-full">
                  <Brain size={18} className="text-teal-300" />
                  <span className="text-xs font-bold uppercase tracking-wider text-violet-200">WelBuddy™ Co-Pilot</span>
                </div>
              </div>
              <p className="text-2xl text-white font-medium leading-relaxed relative z-10 tracking-tight">
                {activeCoachMessage || "Dual engine active: Business execution locked, nervous system protected."}
              </p>
            </div>

            {quizResult?.summary && (
              <div className="mb-6 p-4 rounded-2xl bg-[#111127] border border-indigo-500/30 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="px-2.5 py-1 rounded-full bg-indigo-500/20 text-indigo-300 font-bold">
                    Quiz Calibrated
                  </span>
                  <span className="text-gray-300">
                    Attention Age: <strong className="text-rose-400">{quizResult.summary.age}y</strong>
                  </span>
                  <span className="text-gray-300">
                    Fragmentation: <strong className="text-amber-400">{quizResult.summary.frag}/100</strong>
                  </span>
                  <span className="text-gray-300">
                    Goal: <strong className="text-emerald-400">+{quizResult.summary.reclaim}h/day</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => router.push(QUIZ_URL)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-violet-300 hover:text-white transition-colors"
                >
                  <RotateCcw size={12} />
                  <span>Retake Quiz</span>
                </button>
              </div>
            )}
            
            <div className="flex flex-col md:flex-row items-center justify-between gap-4 p-6 bg-[#111127] border border-white/10 rounded-3xl">
              <p className="text-gray-300 font-medium">Need focus sprint or vagus reset?</p>
              <button 
                onClick={() => router.push('/coach')}
                className="w-full md:w-auto px-6 py-3 bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white rounded-xl font-bold transition-all flex items-center justify-center gap-2 shadow-sm"
              >
                <Brain size={18} className="text-teal-300" />
                Talk with WelBuddy
              </button>
            </div>
          </div>

          {/* 2. YOUR PLAN TODAY */}
          <div className="w-full max-w-md mx-auto mb-12">
            <h3 className="text-gray-400 font-bold tracking-widest uppercase text-sm mb-6 text-center">Your WelGPT Plan</h3>

            {suggestedPlan && (
              <div className="mb-5 p-4 rounded-2xl bg-gradient-to-br from-violet-950/70 to-[#111127] border border-violet-400/40 shadow-[0_0_24px_rgba(124,58,237,0.18)]">
                <div className="flex items-start gap-2.5 mb-2">
                  <Sparkles className="w-4 h-4 text-teal-300 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-violet-200">
                      WelBuddy Suggested Today&apos;s Adaptation
                    </p>
                    <p className="text-xs text-gray-300 mt-1 leading-relaxed">
                      {suggestedPlan.coachMessage}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 mt-3">
                  <button
                    type="button"
                    onClick={handleApplySuggestedPlan}
                    className="flex-1 py-2 px-3 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Check size={14} />
                    <span>Apply Adaptation</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleKeepCurrentPlan}
                    className="flex-1 py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-gray-200 font-semibold text-xs transition-colors"
                  >
                    Keep My Routine
                  </button>
                </div>
              </div>
            )}
            
            <div className="bg-[#111127] border border-white/10 rounded-3xl p-6 mb-6">
               <div className="space-y-6">
                  {activePlan?.morning && activePlan.morning.length > 0 && (
                    <div>
                      <h4 className="text-violet-400 font-bold text-xs uppercase tracking-wider mb-3">Morning</h4>
                      {activePlan.morning.map((task, i) => {
                        const hub = classifyPlanTask(task);
                        return (
                          <div key={task.id} onClick={() => handleToggleHomeTask(task.id, !task.completed)} className={`flex items-start gap-3 cursor-pointer hover:opacity-85 transition-opacity pb-4 ${i < activePlan.morning.length - 1 ? 'border-b border-white/5 mb-4' : ''}`}>
                            <span className="text-2xl shrink-0">{task.completed ? '✅' : '☀️'}</span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className={`font-bold text-base sm:text-lg ${task.completed ? 'text-gray-500 line-through' : 'text-white'}`}>{task.title}</span>
                                {task.time && <span className="text-[11px] font-mono text-violet-300/80 shrink-0">{task.time}</span>}
                              </div>
                              {task.desc && <p className="text-xs text-gray-400 mt-0.5 leading-relaxed">{task.desc}</p>}
                              {!task.completed && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    router.push(hub.href);
                                  }}
                                  className="mt-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/5 hover:bg-violet-500/20 border border-white/10 hover:border-violet-400/40 text-[11px] font-semibold text-violet-200 transition-colors"
                                >
                                  <span>{hub.label}</span>
                                  <span>&rarr;</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {activePlan?.afternoon && activePlan.afternoon.length > 0 && (
                    <div>
                      <h4 className="text-teal-400 font-bold text-xs uppercase tracking-wider mb-3">Afternoon</h4>
                      {activePlan.afternoon.map((task, i) => {
                        const hub = classifyPlanTask(task);
                        return (
                          <div key={task.id} onClick={() => handleToggleHomeTask(task.id, !task.completed)} className={`flex items-start gap-3 cursor-pointer hover:opacity-85 transition-opacity pb-4 ${i < activePlan.afternoon.length - 1 ? 'border-b border-white/5 mb-4' : ''}`}>
                            <span className="text-2xl shrink-0">{task.completed ? '✅' : '⚡'}</span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className={`font-bold text-base sm:text-lg ${task.completed ? 'text-gray-500 line-through' : 'text-white'}`}>{task.title}</span>
                                {task.time && <span className="text-[11px] font-mono text-teal-300/80 shrink-0">{task.time}</span>}
                              </div>
                              {task.desc && <p className="text-xs text-gray-400 mt-0.5 leading-relaxed">{task.desc}</p>}
                              {!task.completed && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    router.push(hub.href);
                                  }}
                                  className="mt-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/5 hover:bg-teal-500/20 border border-white/10 hover:border-teal-400/40 text-[11px] font-semibold text-teal-200 transition-colors"
                                >
                                  <span>{hub.label}</span>
                                  <span>&rarr;</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {activePlan?.evening && activePlan.evening.length > 0 && (
                    <div>
                      <h4 className="text-orange-400 font-bold text-xs uppercase tracking-wider mb-3">Evening</h4>
                      {activePlan.evening.map((task, i) => {
                        const hub = classifyPlanTask(task);
                        return (
                          <div key={task.id} onClick={() => handleToggleHomeTask(task.id, !task.completed)} className={`flex items-start gap-3 cursor-pointer hover:opacity-85 transition-opacity pb-4 ${i < activePlan.evening.length - 1 ? 'border-b border-white/5 mb-4' : ''}`}>
                            <span className="text-2xl shrink-0">{task.completed ? '✅' : '🌙'}</span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className={`font-bold text-base sm:text-lg ${task.completed ? 'text-gray-500 line-through' : 'text-white'}`}>{task.title}</span>
                                {task.time && <span className="text-[11px] font-mono text-orange-300/80 shrink-0">{task.time}</span>}
                              </div>
                              {task.desc && <p className="text-xs text-gray-400 mt-0.5 leading-relaxed">{task.desc}</p>}
                              {!task.completed && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    router.push(hub.href);
                                  }}
                                  className="mt-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/5 hover:bg-orange-500/20 border border-white/10 hover:border-orange-400/40 text-[11px] font-semibold text-orange-200 transition-colors"
                                >
                                  <span>{hub.label}</span>
                                  <span>&rarr;</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
               </div>
            </div>
            
            <button 
              onClick={() => router.push('/routine')}
              className="w-full py-4 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white rounded-2xl font-bold text-lg transition-all shadow-[0_0_20px_rgba(124,58,237,0.3)]"
            >
              VIEW TODAY&apos;S PLAN
            </button>

            {(!user || user.isAnonymous) && (
              <button
                onClick={() => router.push('/login')}
                className="w-full mt-3 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <LogIn size={14} />
                <span>Sign in to sync this routine across devices</span>
              </button>
            )}

            {!notifDismissed && notifSupported && !notifSubscribed && notifPermission !== 'denied' && (
              <div className="mt-4 p-4 rounded-2xl bg-[#111127] border border-teal-500/30 relative">
                <button
                  type="button"
                  onClick={() => setNotifDismissed(true)}
                  aria-label="Dismiss notification prompt"
                  className="absolute top-3 right-3 text-gray-500 hover:text-white transition-colors p-1"
                >
                  <X size={14} />
                </button>
                <div className="flex items-start gap-3 pr-5">
                  <div className="p-2 rounded-xl bg-teal-500/15 text-teal-300 shrink-0 mt-0.5">
                    <Bell size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-white">
                      {notifIsIOS && !notifIsPWA
                        ? "Install on iPhone / iPad for Lock-Screen Alerts"
                        : "Lock-Screen Reminders (Works When App Is Off)"}
                    </p>
                    {notifIsIOS && !notifIsPWA ? (
                      <p className="text-xs text-gray-400 mt-1 leading-relaxed">
                        Apple delivers push alerts when the app is closed only for Home Screen apps: tap{" "}
                        <Share className="w-3.5 h-3.5 inline text-teal-300 mx-0.5" />{" "}
                        <strong className="text-gray-200">Share</strong> &rarr;{" "}
                        <strong className="text-gray-200">Add to Home Screen</strong>, open WelBuddy from there, and tap Enable.
                      </p>
                    ) : (
                      <>
                        <p className="text-xs text-gray-400 mt-1 leading-relaxed">
                          Get morning protocol, focus block, and evening unwind nudges even when WelBuddy is closed.
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-3">
                          <button
                            type="button"
                            onClick={handleEnableLockScreenAlerts}
                            disabled={isEnablingNotifs}
                            className="px-3.5 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-xs transition-colors disabled:opacity-60"
                          >
                            {isEnablingNotifs ? "Enabling..." : "Enable Lock-Screen Alerts"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setNotifModalOpen(true)}
                            className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 text-xs font-semibold transition-colors"
                          >
                            Customize Times
                          </button>
                        </div>
                      </>
                    )}
                    {notifStatusMsg && (
                      <p className="text-[11px] text-teal-300 mt-2 leading-relaxed">{notifStatusMsg}</p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="w-full h-px bg-gradient-to-r from-transparent via-white/10 to-transparent my-10" />

          {/* 3. YOUR PROGRESS */}
          <div className="w-full max-w-md mx-auto mb-6 text-center">
            
            <div className="bg-[#111127] border border-white/10 rounded-3xl p-8 text-left">
              <div className="mb-8">
                <div className="flex justify-between items-end mb-3">
                  <span className="text-white font-bold text-xl">Today</span>
                  <span className="text-teal-400 font-bold">{progressPercent}% complete</span>
                </div>
                <div className="w-full h-4 bg-white/5 rounded-full overflow-hidden">
                  <div className={`h-full bg-gradient-to-r from-teal-400 to-emerald-400 rounded-full shadow-[0_0_10px_rgba(45,212,191,0.5)]`} style={{ width: `${progressPercent}%` }} />
                </div>
              </div>
              
              <div className="pt-6 border-t border-white/5">
                <div className="flex flex-col gap-2">
                  <span className="text-white font-bold text-lg">Streak</span>
                  <div className="flex items-center gap-2">
                    <span className="text-xl">🔥</span>
                    <span className="text-orange-400 font-bold">{profile?.streak || 0} days</span>
                  </div>
                  <p className="text-gray-400 text-sm mt-1 leading-relaxed">
                    {progressPercent === 100 
                      ? "Incredible job! You've secured your streak for today." 
                      : (progressPercent > 0 ? "Complete the rest of your plan to build your streak." : "Complete one more activity to start your streak.")}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      

      {/* RECENT ACTIVITY FEED */}
      {showDashboard && profile?.recentActivity && profile.recentActivity.length > 0 && (
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
          className="mt-6 p-6 md:p-8 rounded-3xl bg-[#111127] border border-white/10 w-full"
        >
          <div className="flex items-center gap-3 mb-6">
            <Activity className="text-teal-400" size={24} />
            <h3 className="text-xl font-bold text-white">Recent Activity Log</h3>
          </div>
          <div className="flex flex-col gap-4">
            {profile.recentActivity.map((activity, i) => (
              <div key={i} className="flex items-start gap-4 p-4 rounded-2xl bg-white/5 border border-white/5">
                <div className="p-2 rounded-full bg-teal-500/20 text-teal-400 mt-1">
                  <Sparkles size={16} />
                </div>
                <div>
                  <p className="text-white font-medium">{activity}</p>
                </div>
              </div>
            ))}
          </div>
        </motion.div>
      )}

      <PremiumModal isOpen={showPremium} onClose={() => setShowPremium(false)} />
    </div>
  );
}