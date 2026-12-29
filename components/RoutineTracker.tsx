"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { motion, AnimatePresence } from "framer-motion";
import { Check, Sun, Moon, CloudSun, Sparkles, Target, Clock, Brain, Dumbbell } from "lucide-react";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import confetti from "canvas-confetti";
import TimerModal from "./routine/TimerModal";
import BiohackingStack from "./BiohackingStack";
import { 
  syncAllRoutineExercises, 
  syncExerciseToWelBuddyTasks, 
  isExerciseTask 
} from "@/lib/welbuddyTaskSync";
import { classifyPlanTask, getLocalDateString, toggleUnifiedTaskCompletion } from "@/lib/unifiedPlanSync";

export interface Task {
  id: string;
  time: string;
  title: string;
  desc: string;
  completed?: boolean;
}

export const INITIAL_MORNING_TASKS: Task[] = [
  { id: "m1", time: "07:00 AM", title: "Cellular Hydration", desc: "Drink 500ml of water with a pinch of sea salt for electrolytes." },
  { id: "m2", time: "07:15 AM", title: "Photon Absorption", desc: "10-15 minutes of direct sunlight viewing to spike morning cortisol." },
  { id: "m3", time: "07:45 AM", title: "Kinetic Activation", desc: "20 minutes of Zone 2 movement or mobility stretching." },
  { id: "m4", time: "08:30 AM", title: "Deep Work Block", desc: "90 minutes of hyper-focused flow state with zero distractions." }
];


export const INITIAL_AFTERNOON_TASKS: Task[] = [
  { id: "a1", time: "01:00 PM", title: "Circadian Lunch", desc: "High protein, low glycemic meal to avoid post-prandial somnolence (carb crash)." },
  { id: "a2", time: "01:30 PM", title: "Non-Sleep Deep Rest", desc: "10-20 minutes of NSDR or meditation to reset dopamine baseline." },
  { id: "a3", time: "03:00 PM", title: "Physiological Sighs", desc: "3 sets of double-inhale physiological sighs to offload carbon dioxide and reduce stress." },
  { id: "a4", time: "05:00 PM", title: "Anaerobic Threshold", desc: "High-intensity resistance training or cardiovascular interval work." }
];

export const INITIAL_EVENING_TASKS: Task[] = [
  { id: "e1", time: "08:00 PM", title: "Lux Reduction", desc: "Dim all overhead artificial lighting to signal melatonin production." },
  { id: "e2", time: "08:30 PM", title: "Digital Sunset", desc: "Strict blue-light blocking. Put all screens in another room." },
  { id: "e3", time: "09:00 PM", title: "Neuro-Supplements", desc: "Magnesium L-Threonate & Apigenin protocol." },
  { id: "e4", time: "09:30 PM", title: "Yoga Nidra", desc: "Non-sleep deep rest (NSDR) to transition into deep Delta sleep." }
];

export default function RoutineTracker({ morningTasks = INITIAL_MORNING_TASKS, afternoonTasks = INITIAL_AFTERNOON_TASKS, eveningTasks = INITIAL_EVENING_TASKS, customTasks = [], customTitle = "Custom Routine", onGenerateCustom, onToggleTask }: { morningTasks?: Task[], afternoonTasks?: Task[], eveningTasks?: Task[], customTasks?: Task[], customTitle?: string, onGenerateCustom?: () => void, onToggleTask?: (taskId: string, completed: boolean) => void }) {
  const [activeTab, setActiveTab] = useState<"morning" | "afternoon" | "evening" | "custom">("morning");
  const [completed, setCompleted] = useState<Set<string>>(new Set());
  const router = useRouter();
  const { addXP, profile, updateUserData, toggleTaskComplete, user, setShowGuestModal } = useAuth();
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);

  const handleGenerateCustom = () => {
    if (user?.isAnonymous) {
      setShowGuestModal(true);
      return;
    }
    if (onGenerateCustom) {
      onGenerateCustom();
    }
  };

  useEffect(() => {
    const today = getLocalDateString();
    const initialCompleted = new Set<string>();
    [...morningTasks, ...afternoonTasks, ...eveningTasks, ...customTasks].forEach((t) => {
      if (t.completed) initialCompleted.add(t.id);
    });
    // Only merge Firestore profile checkmarks when profile.dailyPlan is strictly for TODAY
    if (profile?.dailyPlan?.date === today) {
      (['morning', 'afternoon', 'evening'] as const).forEach((time) => {
        profile.dailyPlan![time]?.forEach((t) => {
          if (t.completed) initialCompleted.add(t.id);
        });
      });
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCompleted(initialCompleted);

    // Auto-sync real routine exercises into WelBuddy Tasks (skip defaults when user has a plan)
    syncAllRoutineExercises({
      routineTasks: [...morningTasks, ...afternoonTasks, ...eveningTasks],
      customTasks,
      dailyPlan: profile?.dailyPlan?.date === today ? profile.dailyPlan : undefined,
      skipDefaults: Boolean(profile?.dailyPlan?.date || morningTasks !== INITIAL_MORNING_TASKS),
    });
  }, [profile?.dailyPlan, morningTasks, afternoonTasks, eveningTasks, customTasks]);

  const currentTasks = activeTab === "morning" ? morningTasks : activeTab === "afternoon" ? afternoonTasks : activeTab === "evening" ? eveningTasks : customTasks;
  const progress = currentTasks.length > 0 ? Math.round((currentTasks.filter(t => completed.has(t.id)).length / currentTasks.length) * 100) : 0;

  const toggleTask = async (id: string) => {
    try { await Haptics.impact({ style: ImpactStyle.Light }); } catch(e) {}
    
    const isCompleting = !completed.has(id);
    setCompleted(prev => {
      const newSet = new Set(prev);
      if (isCompleting) {
        newSet.add(id);
        addXP(10); // Reward XP for task completion!
        if (currentTasks.every((t) => newSet.has(t.id))) {
          try { Haptics.notification({ type: NotificationType.Success }); } catch(e) {}
          confetti({
            particleCount: 150,
            spread: 70,
            origin: { y: 0.6 },
            colors: ['#2dd4bf', '#8b5cf6', '#a78bfa']
          });
        }
      } else {
        newSet.delete(id);
      }
      return newSet;
    });

    // Propagate completion across Home, Quiz cache, WelBuddy Scheduler, WelBuddy Tasks, and Firestore
    if (onToggleTask) {
      await onToggleTask(id, isCompleting);
    } else {
      await toggleUnifiedTaskCompletion(id, isCompleting, { profile, updateUserData });
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto">
      
      {/* Header & Tabs */}
      <div className="flex flex-col md:flex-row justify-between items-center mb-12 gap-6">
        
        {/* Tab Switcher - Responsive for mobile */}
        <div className="flex bg-[#111127] border border-white/10 p-1 sm:p-1.5 rounded-2xl w-full md:w-auto overflow-x-auto no-scrollbar snap-x scroll-smooth">
          <button
            onClick={() => setActiveTab("morning")}
            className={`relative flex-1 md:flex-initial flex-shrink-0 whitespace-nowrap flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-medium transition-colors touch-manipulation ${
              activeTab === "morning" ? "text-white" : "text-gray-400 hover:text-white"
            }`}
          >
            {activeTab === "morning" && (
              <motion.div layoutId="routineTab" className="absolute inset-0 bg-violet-600 rounded-xl" />
            )}
            <Sun size={16} className="relative z-10 shrink-0" />
            <span className="relative z-10">
              <span className="inline sm:hidden">Morning</span>
              <span className="hidden sm:inline">Morning Protocol</span>
            </span>
          </button>
          <button
            onClick={() => setActiveTab("afternoon")}
            className={`relative flex-1 md:flex-initial flex-shrink-0 whitespace-nowrap flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-medium transition-colors touch-manipulation ${
              activeTab === "afternoon" ? "text-white" : "text-gray-400 hover:text-white"
            }`}
          >
            {activeTab === "afternoon" && (
              <motion.div layoutId="routineTab" className="absolute inset-0 bg-amber-600 rounded-xl" />
            )}
            <CloudSun size={16} className="relative z-10 shrink-0" />
            <span className="relative z-10">
              <span className="inline sm:hidden">Afternoon</span>
              <span className="hidden sm:inline">Afternoon Protocol</span>
            </span>
          </button>
          <button
            onClick={() => setActiveTab("evening")}
            className={`relative flex-1 md:flex-initial flex-shrink-0 whitespace-nowrap flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-medium transition-colors touch-manipulation ${
              activeTab === "evening" ? "text-white" : "text-gray-400 hover:text-white"
            }`}
          >
            {activeTab === "evening" && (
              <motion.div layoutId="routineTab" className="absolute inset-0 bg-indigo-600 rounded-xl" />
            )}
            <Moon size={16} className="relative z-10 shrink-0" />
            <span className="relative z-10">
              <span className="inline sm:hidden">Evening</span>
              <span className="hidden sm:inline">Evening Protocol</span>
            </span>
          </button>
          <button
            onClick={() => { setActiveTab("custom"); if (customTasks.length === 0) handleGenerateCustom(); }}
            className={`relative flex-1 md:flex-initial flex-shrink-0 whitespace-nowrap flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-medium transition-colors touch-manipulation ${
              activeTab === "custom" ? "text-white" : "text-gray-400 hover:text-white"
            }`}
          >
            {activeTab === "custom" && (
              <motion.div layoutId="routineTab" className="absolute inset-0 bg-fuchsia-600 rounded-xl" />
            )}
            <Sparkles size={16} className="relative z-10 shrink-0" />
            <span className="relative z-10 truncate max-w-[120px] sm:max-w-none">{customTitle}</span>
          </button>
        </div>

        {/* Progress Bar */}
        <div className="flex items-center gap-4 w-full md:w-1/3">
          <span className="text-gray-400 text-sm font-medium w-12">{progress}%</span>
          <div className="flex-1 h-3 bg-white/5 rounded-full overflow-hidden relative border border-white/10">
            <motion.div 
              initial={{ width: 0 }}
              animate={{ width: `${progress}%` }}
              transition={{ duration: 0.5, ease: "easeOut" }}
              className={`absolute top-0 left-0 h-full ${activeTab === "morning" ? "bg-violet-500" : activeTab === "afternoon" ? "bg-teal-500" : activeTab === "evening" ? "bg-indigo-500" : "bg-fuchsia-500"}`}
            />
          </div>
        </div>

      </div>

      {/* Timeline */}
      <div className="relative">
        {/* Vertical Line */}
        <div className="absolute left-[27px] top-4 bottom-4 w-0.5 bg-white/5" />

        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ duration: 0.3 }}
            className="space-y-8 relative"
          >
            {activeTab === "custom" && currentTasks.length === 0 && (
              <div className="text-center p-12 bg-white/5 border border-white/10 rounded-2xl">
                <Sparkles size={32} className="text-fuchsia-400 mx-auto mb-4" />
                <h3 className="text-xl font-semibold text-white mb-2">No {customTitle}</h3>
                <p className="text-gray-400 mb-6">Prompt the AI to generate a highly specific protocol for you.</p>
                <button onClick={handleGenerateCustom} className="px-6 py-3 rounded-full bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-medium transition-colors">
                  Generate Protocol
                </button>
              </div>
            )}
            {currentTasks.map((task, index) => {
              const isDone = completed.has(task.id);
              
              return (
                <div key={task.id} className="flex gap-6 relative z-10 group">
                  
                  {/* Glowing Checkbox Node */}
                  <div className="relative shrink-0 mt-1">
                    {/* The connector line glow overlay */}
                    {isDone && index !== currentTasks.length - 1 && (
                      <motion.div 
                        initial={{ height: 0 }}
                        animate={{ height: "4rem" }}
                        className={`absolute left-[11px] top-6 w-0.5 ${activeTab === "morning" ? "bg-violet-500" : activeTab === "afternoon" ? "bg-teal-500" : activeTab === "evening" ? "bg-indigo-500" : "bg-fuchsia-500"} shadow-[0_0_10px_rgba(124,58,237,0.5)] z-0`}
                      />
                    )}
                    
                    <button 
                      onClick={() => toggleTask(task.id)}
                      className={`relative w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all duration-300 z-10 bg-[#070714] ${
                        isDone 
                          ? (activeTab === "morning" ? "border-violet-500 bg-violet-500 shadow-[0_0_15px_rgba(124,58,237,0.6)]" : activeTab === "afternoon" ? "border-teal-500 bg-teal-500 shadow-[0_0_15px_rgba(20,184,166,0.6)]" : activeTab === "evening" ? "border-indigo-500 bg-indigo-500 shadow-[0_0_15px_rgba(99,102,241,0.6)]" : "border-fuchsia-500 bg-fuchsia-500 shadow-[0_0_15px_rgba(217,70,239,0.6)]")
                          : "border-gray-600 hover:border-gray-400"
                      }`}
                    >
                      <motion.div
                        initial={{ scale: 0 }}
                        animate={{ scale: isDone ? 1 : 0 }}
                        transition={{ type: "spring", stiffness: 300, damping: 20 }}
                      >
                        <Check size={14} className="text-white" />
                      </motion.div>
                    </button>
                  </div>

                  {/* Task Card */}
                  <motion.div 
                    onClick={() => toggleTask(task.id)}
                    whileHover={{ scale: 1.01 }}
                    whileTap={{ scale: 0.98 }}
                    className={`flex-1 p-6 rounded-2xl border cursor-pointer transition-all duration-300 ${
                      isDone 
                        ? "bg-white/5 border-white/20" 
                        : "bg-[#111127] border-white/5 hover:border-white/15"
                    }`}
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className={`text-xl font-semibold transition-colors duration-300 ${isDone ? "text-gray-300 line-through decoration-gray-500" : "text-white"}`}>
                          {task.title}
                        </h3>
                        {isExerciseTask(task.title, task.desc) && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-300 border border-teal-500/30 flex items-center gap-1 font-semibold">
                            ⚡ In WelBuddy Tasks
                          </span>
                        )}
                      </div>
                      <span className={`font-mono text-sm px-3 py-1 rounded-full ${isDone ? "bg-white/5 text-gray-500" : "bg-white/10 text-gray-300"}`}>
                        {task.time}
                      </span>
                    </div>
                    <p className={`text-sm transition-colors duration-300 ${isDone ? "text-gray-600" : "text-gray-400"}`}>
                      {task.desc}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3 mt-4">
                      {/* Timer & Tutorial Button for all tasks */}
                      {!isDone && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedTask(task);
                          }}
                          className="w-full sm:w-fit justify-center px-4 py-3 sm:py-2 bg-indigo-600/20 hover:bg-indigo-600/40 border border-indigo-500/30 rounded-xl sm:rounded-lg text-indigo-300 font-medium text-sm flex items-center gap-2 transition-colors"
                        >
                          <Clock size={16} />
                          Timer &amp; Tutorial
                        </button>
                      )}

                      {/* Intentional Cross-Hub Action Button (Sensei / Meditation / Nutrition / WelBuddy) */}
                      {!isDone && (() => {
                        const hub = classifyPlanTask(task);
                        const colorClass =
                          hub.hub === "sensei"
                            ? "bg-orange-500/15 hover:bg-orange-500/30 border-orange-400/35 text-orange-200"
                            : hub.hub === "meditation"
                            ? "bg-teal-600/20 hover:bg-teal-600/40 border-teal-500/30 text-teal-200"
                            : hub.hub === "nutrition"
                            ? "bg-emerald-600/20 hover:bg-emerald-600/35 border-emerald-500/30 text-emerald-200"
                            : "bg-violet-600/20 hover:bg-violet-600/35 border-violet-500/30 text-violet-200";
                        return (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (hub.hub === "sensei") syncExerciseToWelBuddyTasks(task);
                              router.push(hub.href);
                            }}
                            className={`w-full sm:w-fit justify-center px-4 py-3 sm:py-2 border rounded-xl sm:rounded-lg font-medium text-sm flex items-center gap-2 transition-colors ${colorClass}`}
                          >
                            {hub.hub === "sensei" ? <Dumbbell size={16} /> : hub.hub === "meditation" ? <Sparkles size={16} /> : <Brain size={16} />}
                            <span>{hub.label}</span>
                          </button>
                        );
                      })()}

                      {/* WelBuddy Task Sync shortcut for Exercises */}
                      {isExerciseTask(task.title, task.desc) && !isDone && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            syncExerciseToWelBuddyTasks(task);
                            router.push("/coach");
                          }}
                          className="w-full sm:w-fit justify-center px-4 py-3 sm:py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl sm:rounded-lg text-gray-200 font-medium text-sm flex items-center gap-2 transition-colors"
                          title="Open this exercise in WelBuddy Tasks"
                        >
                          <Brain size={16} />
                          WelBuddy Task
                        </button>
                      )}
                    </div>
                  </motion.div>
                </div>
              );
            })}
          </motion.div>
        </AnimatePresence>

        {/* 100% Completion Message */}
        <AnimatePresence>
          {progress === 100 && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: -20 }}
              className="mt-12 p-8 rounded-3xl bg-gradient-to-r from-violet-600/20 to-teal-600/20 border border-emerald-500/30 text-center relative overflow-hidden"
            >
              <div className="absolute inset-0 bg-emerald-500/10 blur-3xl rounded-3xl" />
              <Sparkles size={32} className="text-emerald-400 mx-auto mb-4" />
              <h2 className="text-2xl font-bold text-white mb-2">Protocol Optimized</h2>
              <p className="text-gray-300 max-w-md mx-auto">
                You have successfully executed your {activeTab} regimen. Your neurochemistry is fully primed for optimal performance.
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Clinical Biohacking Compound & Hardware Recommendations */}
        <BiohackingStack activePeriod={activeTab} />
      </div>

      {/* Global Timer & Tutorial Modal */}
      <TimerModal 
        isOpen={!!selectedTask} 
        onClose={() => setSelectedTask(null)} 
        task={selectedTask} 
      />
    </div>
  );
}
