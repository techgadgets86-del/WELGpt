"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { RefreshCw, Loader2, X, Sparkles, List, Play, Plus, Activity, Headphones } from "lucide-react";
import { useAudioFrequencies } from "@/lib/useAudioFrequencies";
import { auth, db } from "@/lib/firebase";
import { onAuthStateChanged, User } from "firebase/auth";
import { collection, addDoc, onSnapshot, query, orderBy } from "firebase/firestore";
import { useEffect } from "react";
import { AnimatePresence } from "framer-motion";
import RoutineTracker, { INITIAL_MORNING_TASKS, INITIAL_AFTERNOON_TASKS, INITIAL_EVENING_TASKS, Task } from "@/components/RoutineTracker";
import { syncAllRoutineExercises } from "@/lib/welbuddyTaskSync";
import { useUnifiedPlan, getLocalDateString, resetPlanForNewDay, DAILY_ROLLOVER_EVENT } from "@/lib/unifiedPlanSync";
import Link from "next/link";
interface SavedRoutine { id: string; title: string; tasks: Task[]; createdAt?: string; }



export default function RoutinePage() {
  const { plan: unifiedPlan, quizResult, focusThemeLabel, progressPercent, source, toggleTask, applyPlan } = useUnifiedPlan();
  const [morning, setMorning] = useState<Task[]>(INITIAL_MORNING_TASKS);
  const [afternoon, setAfternoon] = useState<Task[]>(INITIAL_AFTERNOON_TASKS);
  const [evening, setEvening] = useState<Task[]>(INITIAL_EVENING_TASKS);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [rolloverBanner, setRolloverBanner] = useState<string | null>(null);
  const [custom, setCustom] = useState<Task[]>([]);
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customPrompt, setCustomPrompt] = useState("");

  useEffect(() => {
    const onRollover = (e: Event) => {
      const detail = (e as CustomEvent<{ message?: string }>).detail;
      setRolloverBanner(detail?.message || "New day started — your daily routine has been refreshed!");
    };
    window.addEventListener(DAILY_ROLLOVER_EVENT, onRollover);
    return () => window.removeEventListener(DAILY_ROLLOVER_EVENT, onRollover);
  }, []);

  // Sync Daily Routine with the active unified plan (only trusting today's date for checkmarks)
  useEffect(() => {
    if (unifiedPlan) {
      const today = getLocalDateString();
      const isStale = Boolean(unifiedPlan.date && unifiedPlan.date !== today);
      const cleanList = (list: Task[] | undefined, fallback: Task[]) => {
        const base = list && list.length > 0 ? list : fallback;
        return isStale ? base.map((t) => ({ ...t, completed: false })) : base;
      };
      queueMicrotask(() => {
        setMorning(cleanList(unifiedPlan.morning, INITIAL_MORNING_TASKS));
        setAfternoon(cleanList(unifiedPlan.afternoon, INITIAL_AFTERNOON_TASKS));
        setEvening(cleanList(unifiedPlan.evening, INITIAL_EVENING_TASKS));
      });
    }
  }, [unifiedPlan]);

  // Wrap task toggles so toggling default tasks materializes today's plan (persists + syncs to Progress + resets tomorrow)
  const handleToggleRoutineTask = async (taskId: string, completed: boolean) => {
    const today = getLocalDateString();
    if (!unifiedPlan) {
      const mapList = (list: Task[]) =>
        list.map((t) => (t.id === taskId ? { ...t, completed } : t));
      const nextMorning = mapList(morning);
      const nextAfternoon = mapList(afternoon);
      const nextEvening = mapList(evening);
      setMorning(nextMorning);
      setAfternoon(nextAfternoon);
      setEvening(nextEvening);
      await applyPlan({
        date: today,
        morning: nextMorning,
        afternoon: nextAfternoon,
        evening: nextEvening,
      });
      return;
    }
    await toggleTask(taskId, completed);
  };

  const handleResetToday = async () => {
    const today = getLocalDateString();
    const { plan: fresh } = resetPlanForNewDay(
      { date: today, morning, afternoon, evening },
      today
    );
    setMorning(fresh.morning);
    setAfternoon(fresh.afternoon);
    setEvening(fresh.evening);
    await applyPlan(fresh);
    setRolloverBanner("Today's checkmarks cleared — fresh start ready.");
  };

  const todayFormatted = new Date().toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  // Persist draft prompt across page navigations
  useEffect(() => {
    const saved = localStorage.getItem("welgpt_draft_routine_prompt");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved) setCustomPrompt(saved);
  }, []);

  const handlePromptChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setCustomPrompt(val);
    localStorage.setItem("welgpt_draft_routine_prompt", val);
  };
  const [isGeneratingCustom, setIsGeneratingCustom] = useState(false);
  const { playingId, toggleSound } = useAudioFrequencies();
  const [user, setUser] = useState<User | null>(null);
  const [savedRoutines, setSavedRoutines] = useState<SavedRoutine[]>([]);
  const [showRoutinesMenu, setShowRoutinesMenu] = useState(false);
  const [currentCustomTitle, setCurrentCustomTitle] = useState("Custom Protocol");

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        const q = query(collection(db, `users/${currentUser.uid}/customRoutines`), orderBy("createdAt", "desc"));
        const unsubDb = onSnapshot(q, (snapshot) => {
          const routines = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as unknown as SavedRoutine));
          setSavedRoutines(routines);
        });
        return () => unsubDb();
      } else {
        setSavedRoutines([]);
      }
    });
    return () => unsubscribe();
  }, []);

  const launchSavedRoutine = (routine: SavedRoutine) => {
    setCustom(routine.tasks);
    setCurrentCustomTitle(routine.title);
    setShowRoutinesMenu(false);
    // Auto-sync routine exercises to WelBuddy Tasks
    if (routine.tasks) {
      syncAllRoutineExercises({ customTasks: routine.tasks });
    }
  };

  
  const handleGenerateCustom = async () => {
    if (!customPrompt.trim()) return;
    setIsGeneratingCustom(true);
    try {
      const res = await fetch("/api/custom-routine", { 
        method: "POST",
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: customPrompt })
      });
      const data = await res.json();
      if (data && data.tasks) {
        const newRoutine = {
          title: customPrompt,
          tasks: data.tasks,
          createdAt: new Date().toISOString()
        };
        
        if (user) {
          await addDoc(collection(db, `users/${user.uid}/customRoutines`), newRoutine);
        }
        
        setCustom(data.tasks);
        setCurrentCustomTitle(customPrompt);
        setShowCustomModal(false);
        setCustomPrompt("");

        // Automatically add generated exercises to WelBuddy Tasks!
        syncAllRoutineExercises({ customTasks: data.tasks });
      }
    } catch (err) {
      console.error(err);
    }
    setIsGeneratingCustom(false);
  };

  const handleOptimize = async () => {
    setIsOptimizing(true);
    try {
      const res = await fetch("/api/routine-optimize", { method: "POST" });
      const data = await res.json();
      if (data && data.morning && data.evening) {
        const nextAfternoon = Array.isArray(data.afternoon) ? data.afternoon : afternoon;
        setMorning(data.morning);
        setAfternoon(nextAfternoon);
        setEvening(data.evening);
        // Save into unified plan store so Home, WelBuddy, Sensei, Meditation & Quotes stay synced!
        await applyPlan({
          date: getLocalDateString(),
          morning: data.morning,
          afternoon: nextAfternoon,
          evening: data.evening,
        });
      }
    } catch (err) {
      console.error(err);
    }
    setIsOptimizing(false);
  };

  return (
    <div className="max-w-5xl mx-auto relative z-10 pt-2 sm:pt-4 min-h-full flex pb-12 sm:pb-16 flex-col">
      <header className="mb-6 md:mb-10 flex flex-col md:flex-row md:items-end justify-between gap-4 md:gap-6">
        <div>
          <motion.h1 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-3xl md:text-5xl font-bold mb-2 md:mb-4 tracking-tight text-white"
          >
            Daily <span className="text-transparent bg-clip-text bg-gradient-to-r from-violet-400 to-teal-400">Routine.</span>
          </motion.h1>
          <motion.p 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              transition={{ delay: 0.2 }}
              className="text-gray-400 text-sm md:text-lg max-w-2xl"
          >
            Your unified daily schedule synced with your WelGPT Plan, WelBuddy, Sensei, and Meditation Hub.
          </motion.p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-gray-200 text-xs font-mono font-semibold">
              Today · {todayFormatted}
            </span>
            {source !== "none" ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-500/15 border border-teal-400/30 text-teal-200 text-xs font-semibold">
                <Sparkles size={12} />
                <span>
                  Synced with {quizResult?.summary ? `Quiz Plan (${quizResult.summary.age}y · ${quizResult.summary.frag}/100)` : "Your WelGPT Plan"} &bull; {focusThemeLabel} &bull; {progressPercent}% Done
                </span>
              </span>
            ) : (
              <Link
                href="/quiz"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/35 text-violet-200 text-xs font-semibold transition-colors"
              >
                <Sparkles size={12} />
                <span>Take the 2-Min Quiz to Personalize This Routine &rarr;</span>
              </Link>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 sm:gap-4 self-stretch sm:self-start md:self-end">
          <motion.button 
            onClick={() => toggleSound("routine_focus", "noise", "brown")}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.3 }}
            className={`flex-1 sm:flex-initial justify-center flex items-center gap-2 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-full border text-xs sm:text-sm transition-colors touch-manipulation ${
              playingId === "routine_focus"
                ? "bg-fuchsia-500/20 border-fuchsia-500/50 text-fuchsia-400"
                : "bg-white/5 hover:bg-white/10 border-white/10 text-gray-300"
            }`}
          >
            {playingId === "routine_focus" ? <Activity size={15} className="animate-pulse" /> : <Headphones size={15} />}
            <span>{playingId === "routine_focus" ? "Focus Active" : "Focus Audio"}</span>
          </motion.button>
          <motion.button 
            onClick={() => setShowRoutinesMenu(true)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.3 }}
            className="flex-1 sm:flex-initial justify-center flex items-center gap-2 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-full bg-teal-500/10 hover:bg-teal-500/20 border border-teal-500/20 text-teal-400 font-medium text-xs sm:text-sm transition-colors touch-manipulation"
          >
            <List size={15} />
            <span>My Routines</span>
          </motion.button>
          <motion.button 
            onClick={handleResetToday}
            className="flex-1 sm:flex-initial justify-center flex items-center gap-2 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 text-xs sm:text-sm transition-colors touch-manipulation"
            title="Clear today's checkmarks"
          >
            <RefreshCw size={14} />
            <span>Reset Today</span>
          </motion.button>
          <motion.button 
            onClick={handleOptimize}
            disabled={isOptimizing}
            className="flex-1 sm:flex-initial justify-center flex items-center gap-2 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-white text-xs sm:text-sm transition-colors disabled:opacity-50 touch-manipulation"
          >
            {isOptimizing ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
            <span>{isOptimizing ? "Optimizing..." : "AI Optimize"}</span>
          </motion.button>
        </div>
      </header>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.4 }}
      >
        {rolloverBanner && (
          <div className="mb-4 p-3.5 rounded-2xl bg-teal-500/15 border border-teal-400/35 flex items-center justify-between gap-3 text-xs sm:text-sm text-teal-100">
            <span className="flex items-center gap-2 font-medium">
              <Sparkles size={15} className="text-teal-300 shrink-0" />
              {rolloverBanner}
            </span>
            <button
              type="button"
              onClick={() => setRolloverBanner(null)}
              className="text-teal-300/80 hover:text-white transition-colors"
              aria-label="Dismiss"
            >
              <X size={16} />
            </button>
          </div>
        )}
        <RoutineTracker
          morningTasks={morning}
          afternoonTasks={afternoon}
          eveningTasks={evening}
          customTasks={custom}
          customTitle={currentCustomTitle}
          onGenerateCustom={() => setShowCustomModal(true)}
          onToggleTask={handleToggleRoutineTask}
        />
      </motion.div>

      {/* Custom Routine Modal */}
      <AnimatePresence>
        {showCustomModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="w-full max-w-lg bg-[#111127] rounded-3xl border border-white/10 p-8 shadow-2xl relative"
            >
              <button 
                onClick={() => setShowCustomModal(false)}
                className="absolute top-6 right-6 text-gray-400 hover:text-white transition-colors"
              >
                <X size={24} />
              </button>
              
              <div className="flex items-center gap-3 mb-6">
                <div className="p-3 bg-fuchsia-500/20 text-fuchsia-400 rounded-xl">
                  <Sparkles size={24} />
                </div>
                <h2 className="text-2xl font-bold text-white">Custom Protocol</h2>
              </div>
              
              <p className="text-gray-400 mb-6">
                What are your specific needs and goals for today? The AI will generate a highly optimized sequence of tasks for you.
              </p>
              
              <textarea
                value={customPrompt}
                onChange={handlePromptChange}
                placeholder="e.g. 'I need to recover from a marathon', or 'I have a big presentation at 2pm and need to stay sharp'"
                className="w-full h-32 bg-white/5 border border-white/10 rounded-xl p-4 text-white placeholder:text-gray-600 focus:outline-none focus:border-fuchsia-500 transition-colors mb-6 resize-none"
              />
              
              <button
                onClick={handleGenerateCustom}
                disabled={isGeneratingCustom || !customPrompt.trim()}
                className="w-full py-4 rounded-xl font-bold text-white transition-all disabled:opacity-50 disabled:cursor-not-allowed bg-fuchsia-600 hover:bg-fuchsia-500 flex items-center justify-center gap-2"
              >
                {isGeneratingCustom ? <Loader2 size={20} className="animate-spin" /> : <Sparkles size={20} />}
                {isGeneratingCustom ? "Generating Protocol..." : "Generate AI Protocol"}
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Saved Routines Menu Modal */}
      <AnimatePresence>
        {showRoutinesMenu && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="w-full max-w-lg max-h-[80vh] overflow-y-auto bg-[#111127] rounded-3xl border border-white/10 p-8 shadow-2xl relative"
            >
              <button 
                onClick={() => setShowRoutinesMenu(false)}
                className="absolute top-6 right-6 text-gray-400 hover:text-white transition-colors"
              >
                <X size={24} />
              </button>
              
              <div className="flex items-center gap-3 mb-6">
                <div className="p-3 bg-teal-500/20 text-teal-400 rounded-xl">
                  <List size={24} />
                </div>
                <h2 className="text-2xl font-bold text-white">My Custom Routines</h2>
              </div>
              
              {!user ? (
                <div className="text-center p-8 bg-white/5 rounded-2xl border border-white/10">
                  <p className="text-gray-400 mb-4">Please log in to save and view your custom AI routines.</p>
                </div>
              ) : savedRoutines.length === 0 ? (
                <div className="text-center p-8 bg-white/5 rounded-2xl border border-white/10">
                  <p className="text-gray-400 mb-4">You haven&apos;t generated any custom routines yet.</p>
                </div>
              ) : (
                <div className="space-y-3 mb-6">
                  {savedRoutines.map((routine) => (
                    <div 
                      key={routine.id}
                      onClick={() => launchSavedRoutine(routine)}
                      className="p-4 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl cursor-pointer transition-colors flex justify-between items-center group"
                    >
                      <div>
                        <h3 className="text-white font-semibold flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-fuchsia-500" />
                          {routine.title}
                        </h3>
                        <p className="text-sm text-gray-400">{routine.tasks?.length || 0} Tasks</p>
                      </div>
                      <Play size={18} className="text-gray-500 group-hover:text-white transition-colors" />
                    </div>
                  ))}
                </div>
              )}

              <button
                onClick={() => { setShowRoutinesMenu(false); setShowCustomModal(true); }}
                className="w-full py-4 mt-4 rounded-xl font-bold text-teal-400 transition-all bg-teal-500/10 hover:bg-teal-500/20 border border-teal-500/20 flex items-center justify-center gap-2"
              >
                <Plus size={20} />
                Create New Routine
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}