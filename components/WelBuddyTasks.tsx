"use client";

import { useState, useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  CheckSquare,
  Plus,
  Trash2,
  Sparkles,
  Zap,
  Brain,
  Clock,
  Check,
  Activity,
  Bell,
  X,
  RotateCcw,
  ArrowRight,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useRouter } from "next/navigation";
import {
  WelBuddyTask,
  syncPlanToWelBuddyTasks,
  getSavedWelBuddyTasks,
  saveWelBuddyTasks,
} from "@/lib/welbuddyTaskSync";
import {
  getLocalDateString,
  useUnifiedPlan,
  WELBUDDY_TASKS_DATE_KEY,
} from "@/lib/unifiedPlanSync";
import { QUIZ_GOAL_OPTIONS } from "@/lib/quizRoutineBuilder";

export type { WelBuddyTask };

const subscribeNoop = () => () => {};

function getGoalIcon(goalId: string): string {
  return QUIZ_GOAL_OPTIONS.find((g) => g.id === goalId)?.icon || "✨";
}

function getPeriodBadge(period?: string, time?: string): string {
  const icon = period === "morning" ? "☀️" : period === "afternoon" ? "⚡" : period === "evening" ? "🌙" : "📋";
  return time ? `${icon} ${time}` : `${icon} Routine`;
}

function playHapticTone(freq = 520, duration = 0.08) {
  if (typeof window === "undefined") return;
  try {
    const AudioContext =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof window.AudioContext }).webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.04, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {}
}

// Universal starter tasks shown ONLY when the user has not yet taken the Quiz or created a plan
const STARTER_TASKS: WelBuddyTask[] = [
  {
    id: "starter_1",
    title: "Morning Sunlight & 500ml Hydration Anchor",
    category: "wellness",
    priority: "quick",
    estimatedMinutes: 10,
    completed: false,
    createdAt: Date.now() - 3600000,
    goalTag: "Better Habits",
  },
  {
    id: "starter_2",
    title: "25m Single-Tab Deep Focus Block",
    category: "sprint",
    priority: "high",
    estimatedMinutes: 25,
    completed: false,
    createdAt: Date.now() - 7200000,
    goalTag: "Focus",
  },
  {
    id: "starter_3",
    title: "10m Afternoon NSDR Dopamine Reset",
    category: "wellness",
    priority: "quick",
    estimatedMinutes: 10,
    completed: false,
    createdAt: Date.now() - 10800000,
    goalTag: "Less Stress",
  },
  {
    id: "starter_4",
    title: "Evening Digital Sunset & Blue-Light Cutoff",
    category: "wellness",
    priority: "medium",
    estimatedMinutes: 15,
    completed: false,
    createdAt: Date.now() - 14400000,
    goalTag: "Better Sleep",
  },
];

export default function WelBuddyTasks({
  onSelectTaskForChat,
}: {
  onSelectTaskForChat?: (taskTitle: string) => void;
}) {
  const router = useRouter();
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const { plan, goals, quizResult, focusThemeLabel, source, toggleTask, hydrated } = useUnifiedPlan();
  const [tasks, setTasks] = useState<WelBuddyTask[]>([]);
  const [filter, setFilter] = useState<"all" | "sprint" | "wellness" | "custom">("all");
  const [showAddModal, setShowAddModal] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState<"business" | "wellness" | "sprint">("wellness");
  const [newPriority, setNewPriority] = useState<"high" | "medium" | "quick">("high");
  const [newMinutes, setNewMinutes] = useState(30);
  const [breakingDownId, setBreakingDownId] = useState<string | null>(null);

  // Hydrate, roll over on new local day, and sync 100% of active Quiz/Home plan tasks into WelBuddy Tasks
  useEffect(() => {
    if (!hydrated) return;

    const loadTasks = () => {
      const today = getLocalDateString();
      const storedDate = localStorage.getItem(WELBUDDY_TASKS_DATE_KEY);
      const isNewDay = storedDate !== today;

      if (isNewDay) {
        const existing = getSavedWelBuddyTasks();
        if (existing.length > 0) {
          const rolled = existing
            .filter((t) => t.fromRoutine || !t.completed)
            .map((t) =>
              t.fromRoutine
                ? {
                    ...t,
                    completed: false,
                    subTasks: t.subTasks?.map((st) => ({ ...st, completed: false })),
                  }
                : t
            );
          localStorage.setItem(WELBUDDY_TASKS_DATE_KEY, today);
          saveWelBuddyTasks(rolled);
        }
      }

      if (plan && (plan.morning?.length || plan.afternoon?.length || plan.evening?.length)) {
        const planForSync =
          plan.date && plan.date !== today
            ? {
                ...plan,
                date: today,
                morning: (plan.morning || []).map((t) => ({ ...t, completed: false })),
                afternoon: (plan.afternoon || []).map((t) => ({ ...t, completed: false })),
                evening: (plan.evening || []).map((t) => ({ ...t, completed: false })),
              }
            : plan;

        syncPlanToWelBuddyTasks(planForSync, {
          goals,
          replaceStalePlanTasks: true,
        });
        localStorage.setItem(WELBUDDY_TASKS_DATE_KEY, today);
        setTasks(getSavedWelBuddyTasks());
        return;
      }

      let current = getSavedWelBuddyTasks();
      if (current.length === 0) {
        current = STARTER_TASKS.map((t) => ({ ...t, completed: false }));
        localStorage.setItem(WELBUDDY_TASKS_DATE_KEY, today);
        saveWelBuddyTasks(current);
      }
      setTasks(current);
    };

    loadTasks();

    const handleTaskListEvent = () => {
      const current = getSavedWelBuddyTasks();
      if (current.length > 0) setTasks(current);
    };
    const onVis = () => {
      if (document.visibilityState === "visible") loadTasks();
    };
    const midnightTimer = setInterval(loadTasks, 60_000);

    window.addEventListener("welbuddy_tasks_updated", handleTaskListEvent);
    window.addEventListener("welgpt_plan_updated", loadTasks);
    window.addEventListener("welgpt_daily_rollover", loadTasks);
    window.addEventListener("focus", loadTasks);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("storage", handleTaskListEvent);
    return () => {
      clearInterval(midnightTimer);
      window.removeEventListener("welbuddy_tasks_updated", handleTaskListEvent);
      window.removeEventListener("welgpt_plan_updated", loadTasks);
      window.removeEventListener("welgpt_daily_rollover", loadTasks);
      window.removeEventListener("focus", loadTasks);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("storage", handleTaskListEvent);
    };
  }, [hydrated, plan, goals]);

  const saveTasks = (updated: WelBuddyTask[]) => {
    setTasks(updated);
    localStorage.setItem(WELBUDDY_TASKS_DATE_KEY, getLocalDateString());
    saveWelBuddyTasks(updated);
  };

  const handleToggleTask = (id: string) => {
    const target = tasks.find((t) => t.id === id);
    if (!target) return;
    const nextState = !target.completed;
    playHapticTone(nextState ? 680 : 340, nextState ? 0.1 : 0.06);

    const updated = tasks.map((t) => {
      if (t.id === id) {
        return {
          ...t,
          completed: nextState,
          subTasks: t.subTasks?.map((s) => ({ ...s, completed: nextState })),
        };
      }
      return t;
    });
    saveTasks(updated);

    // Bi-directional sync back to Home, Routine, WelBuddy Scheduler, Progress Dashboard, & Firestore
    if (target.fromRoutine && target.routineSourceId) {
      toggleTask(target.routineSourceId, nextState).catch(() => {});
    }
  };

  const handleToggleSubTask = (taskId: string, subId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target || !target.subTasks) return;

    const subUpdated = target.subTasks.map((s) =>
      s.id === subId ? { ...s, completed: !s.completed } : s
    );
    const allCompleted = subUpdated.every((s) => s.completed);
    const shouldFlipParent = allCompleted && !target.completed;

    const updated = tasks.map((t) =>
      t.id === taskId
        ? { ...t, subTasks: subUpdated, completed: allCompleted ? true : t.completed }
        : t
    );
    playHapticTone(580, 0.08);
    saveTasks(updated);

    if (shouldFlipParent && target.fromRoutine && target.routineSourceId) {
      toggleTask(target.routineSourceId, true).catch(() => {});
    }
  };

  const handleDeleteTask = (id: string) => {
    const updated = tasks.filter((t) => t.id !== id);
    saveTasks(updated);
    playHapticTone(280, 0.08);
  };

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    const newTask: WelBuddyTask = {
      id: `task_${Date.now()}`,
      title: newTitle.trim(),
      category: newCategory,
      priority: newPriority,
      estimatedMinutes: Number(newMinutes) || 30,
      completed: false,
      createdAt: Date.now(),
      fromRoutine: false,
      goalTag: goals[0] || undefined,
    };

    const updated = [newTask, ...tasks];
    saveTasks(updated);
    setNewTitle("");
    setShowAddModal(false);
    playHapticTone(620, 0.1);
  };

  // AI Task Decomposition
  const handleBreakdownTask = async (task: WelBuddyTask) => {
    setBreakingDownId(task.id);
    playHapticTone(500, 0.08);

    try {
      const res = await fetch("/api/welbuddy/synthesize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskTitle: task.title,
          mode: "task_breakdown",
        }),
      });

      const data = await res.json();
      if (data.success && Array.isArray(data.tasks)) {
        const subTasks = data.tasks.slice(0, 3).map((st: { id: string; title: string }, i: number) => ({
          id: `sub_${Date.now()}_${i}`,
          title: st.title,
          completed: false,
        }));

        const updated = tasks.map((t) => (t.id === task.id ? { ...t, subTasks } : t));
        saveTasks(updated);
        playHapticTone(720, 0.12);
      }
    } catch (err) {
      console.error("Task breakdown failed:", err);
      const fallbackSubs = [
        { id: `sub_${Date.now()}_1`, title: "Define the simplest concrete win for this task", completed: false },
        { id: `sub_${Date.now()}_2`, title: "Silence notifications & run a focused timer block", completed: false },
        { id: `sub_${Date.now()}_3`, title: "Check it off & take a 2m breath reset", completed: false },
      ];
      const updated = tasks.map((t) => (t.id === task.id ? { ...t, subTasks: fallbackSubs } : t));
      saveTasks(updated);
    } finally {
      setBreakingDownId(null);
    }
  };

  const handleLaunchSprint = (task: WelBuddyTask) => {
    localStorage.setItem("welgpt_active_task", task.title);
    playHapticTone(600, 0.1);
    router.push("/detox");
  };

  const filteredTasks = tasks.filter((t) => {
    if (filter === "all") return true;
    if (filter === "custom") return t.category === "business" || !t.fromRoutine;
    return t.category === filter;
  });

  const completedCount = tasks.filter((t) => t.completed).length;
  const progressPercent = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;
  const hasPersonalizedPlan = source !== "none" && Boolean(plan);

  useEffect(() => {
    if (!showAddModal || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowAddModal(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showAddModal]);

  return (
    <div className="h-full w-full max-w-4xl mx-auto px-1 sm:px-2 py-2 sm:py-3 overflow-y-auto overflow-x-hidden no-scrollbar pb-20 sm:pb-10">
      {/* Top Banner Stats */}
      <div className="bg-[#111127] border border-white/10 rounded-2xl p-3.5 sm:p-5 mb-4 sm:mb-5 shadow-lg relative overflow-hidden">
        <div className="absolute top-0 right-0 w-48 h-48 bg-violet-600/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 relative z-10 min-w-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-full bg-violet-500/20 border border-violet-500/30 text-violet-300 font-mono text-[10px] font-bold uppercase tracking-wider">
                {hasPersonalizedPlan ? "Goal-Synced Tasks" : "WelBuddy Tasks"}
              </span>
              <span className="text-gray-400 text-xs">
                &bull; {tasks.length} Total &bull; {completedCount} Done
              </span>
            </div>
            <h2 className="text-lg sm:text-2xl font-black text-white tracking-tight leading-tight">
              {hasPersonalizedPlan
                ? quizResult?.personaTitle || focusThemeLabel
                : "Your Daily Action Hub"}
            </h2>
            <p className="text-gray-400 text-xs sm:text-sm mt-1 leading-relaxed">
              {hasPersonalizedPlan
                ? `Uniquely tailored to your goals${goals.length ? `: ${goals.join(" · ")}` : ""}. Check-offs sync automatically with Home & Routine.`
                : "Build momentum with focused action steps synced directly to your daily routine."}
            </p>

            {/* Goal Pills */}
            {goals.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                {goals.map((g) => (
                  <span
                    key={g}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-500/15 border border-teal-400/30 text-teal-200 text-[10px] font-bold"
                  >
                    <span>{getGoalIcon(g)}</span>
                    <span>{g}</span>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => router.push("/quiz")}
              className="px-3 py-2.5 rounded-xl bg-white/5 hover:bg-violet-500/20 border border-white/10 hover:border-violet-400/40 text-violet-200 hover:text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-all shadow-sm touch-manipulation min-h-[40px]"
              title="Retake Quiz to refresh your goals and tasks"
            >
              <RotateCcw size={13} className="shrink-0" />
              <span className="truncate">{hasPersonalizedPlan ? "Retake Quiz" : "Take Quiz"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined") {
                  window.dispatchEvent(new CustomEvent("welbuddy_open_notifications_modal"));
                }
              }}
              className="px-3 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 hover:text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-all shadow-sm touch-manipulation min-h-[40px]"
              title="Configure Lock-Screen & Background Notifications"
            >
              <Bell size={14} className="text-teal-400 shrink-0" />
              <span className="truncate">Lock Alerts</span>
            </button>

            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="col-span-2 sm:col-span-1 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-[0_0_20px_rgba(124,58,237,0.3)] transition-all touch-manipulation min-h-[40px]"
            >
              <Plus size={16} className="shrink-0" />
              <span>New Task</span>
            </button>
          </div>
        </div>

        {/* Quiz Personalization CTA when no quiz plan exists yet */}
        {!hasPersonalizedPlan && (
          <button
            type="button"
            onClick={() => router.push("/quiz")}
            className="mt-3.5 w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600/20 to-teal-500/15 hover:from-violet-600/30 hover:to-teal-500/25 border border-violet-400/35 text-left transition-all relative z-10"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles size={14} className="text-teal-300 shrink-0" />
              <span className="text-xs font-semibold text-white truncate">
                Take the 2-Min Quiz to tailor your tasks &amp; routine to your exact goals
              </span>
            </div>
            <ArrowRight size={14} className="text-teal-300 shrink-0" />
          </button>
        )}

        {/* Progress Bar */}
        <div className="mt-3.5 pt-3.5 border-t border-white/5 flex items-center gap-3 relative z-10">
          <div className="flex-1 bg-white/5 rounded-full h-2 overflow-hidden border border-white/5 min-w-0">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${progressPercent}%` }}
              transition={{ duration: 0.5, ease: "easeOut" }}
              className="h-full bg-gradient-to-r from-teal-400 via-violet-500 to-purple-500"
            />
          </div>
          <span className="text-xs font-mono font-bold text-teal-300 shrink-0">
            {progressPercent}% Complete
          </span>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3.5">
        <div className="grid grid-cols-4 sm:flex items-center gap-1 bg-[#111127] p-1 rounded-xl border border-white/10 text-xs w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`px-2 sm:px-2.5 py-1.5 rounded-lg font-bold transition-all truncate text-[11px] sm:text-xs touch-manipulation text-center ${
              filter === "all" ? "bg-violet-600 text-white shadow-sm" : "text-gray-400 hover:text-white"
            }`}
          >
            All ({tasks.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter("sprint")}
            className={`px-2 sm:px-2.5 py-1.5 rounded-lg font-bold transition-all truncate text-[11px] sm:text-xs flex items-center justify-center gap-1 touch-manipulation ${
              filter === "sprint" ? "bg-violet-600 text-white shadow-sm" : "text-gray-400 hover:text-white"
            }`}
          >
            <span>🎯</span>
            <span className="truncate">Sprints</span>
          </button>
          <button
            type="button"
            onClick={() => setFilter("wellness")}
            className={`px-2 sm:px-2.5 py-1.5 rounded-lg font-bold transition-all truncate text-[11px] sm:text-xs flex items-center justify-center gap-1 touch-manipulation ${
              filter === "wellness" ? "bg-violet-600 text-white shadow-sm" : "text-gray-400 hover:text-white"
            }`}
          >
            <span>🧘</span>
            <span className="truncate">Wellness</span>
          </button>
          <button
            type="button"
            onClick={() => setFilter("custom")}
            className={`px-2 sm:px-2.5 py-1.5 rounded-lg font-bold transition-all truncate text-[11px] sm:text-xs flex items-center justify-center gap-1 touch-manipulation ${
              filter === "custom" ? "bg-violet-600 text-white shadow-sm" : "text-gray-400 hover:text-white"
            }`}
          >
            <span>✨</span>
            <span className="truncate">Custom</span>
          </button>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 px-1">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[10px] font-mono text-emerald-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            {hasPersonalizedPlan ? "Quiz Goals Synced" : "Routine Synced"}
          </span>
          {tasks.some((t) => t.completed && !t.fromRoutine) && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm("Clear completed custom tasks?")) {
                  saveTasks(tasks.filter((t) => t.fromRoutine || !t.completed));
                }
              }}
              className="text-[11px] font-mono text-gray-500 hover:text-rose-400 transition-colors whitespace-nowrap"
            >
              Clear Done
            </button>
          )}
        </div>
      </div>

      {/* Task List */}
      <div className="space-y-3">
        <AnimatePresence>
          {filteredTasks.length === 0 ? (
            <div className="text-center py-12 px-4 border border-dashed border-white/10 rounded-2xl bg-[#111127]/50">
              <CheckSquare size={36} className="mx-auto text-gray-600 mb-3" />
              <p className="text-white font-bold text-sm">No tasks in this category.</p>
              <p className="text-gray-500 text-xs mt-1">
                Add a custom task above or retake the Quiz to tailor your plan.
              </p>
            </div>
          ) : (
            filteredTasks.map((task) => {
              const isBreaking = breakingDownId === task.id;
              return (
                <motion.div
                  key={task.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className={`p-3 sm:p-4 rounded-2xl border transition-all min-w-0 overflow-hidden ${
                    task.completed
                      ? "bg-[#111127]/40 border-white/5 opacity-65"
                      : "bg-[#111127] border-white/10 hover:border-violet-500/40 shadow-sm"
                  }`}
                >
                  <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
                    {/* Checkbox */}
                    <button
                      type="button"
                      onClick={() => handleToggleTask(task.id)}
                      aria-label={task.completed ? "Mark incomplete" : "Mark complete"}
                      className="mt-0.5 text-gray-400 hover:text-teal-400 transition-colors shrink-0 touch-manipulation"
                    >
                      {task.completed ? (
                        <div className="w-5 h-5 rounded-md bg-teal-500/20 border border-teal-400/60 flex items-center justify-center text-teal-300">
                          <Check size={13} className="stroke-[3]" />
                        </div>
                      ) : (
                        <div className="w-5 h-5 rounded-md border border-white/20 hover:border-teal-400 transition-colors" />
                      )}
                    </button>

                    {/* Task Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mb-1.5">
                        {/* Goal Tag Pill */}
                        {task.goalTag && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-500/15 text-teal-200 border border-teal-400/30 inline-flex items-center gap-1">
                            <span>{getGoalIcon(task.goalTag)}</span>
                            <span>{task.goalTag}</span>
                          </span>
                        )}

                        {/* Priority Badge */}
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider font-mono ${
                            task.priority === "high"
                              ? "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                              : task.priority === "quick"
                              ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                              : "bg-blue-500/20 text-blue-300 border border-blue-500/30"
                          }`}
                        >
                          {task.priority === "high" ? "🔥 High Impact" : task.priority === "quick" ? "⚡ Quick Win" : "📌 Standard"}
                        </span>

                        {/* Routine Period / Time Origin Badge */}
                        {task.fromRoutine && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold inline-flex items-center gap-1 font-mono max-w-full truncate">
                            {getPeriodBadge(task.period, task.routineTime)}
                          </span>
                        )}

                        {/* Time estimate */}
                        <span className="text-[10px] font-mono text-gray-500 flex items-center gap-0.5 ml-auto shrink-0">
                          <Clock size={11} /> {task.estimatedMinutes}m
                        </span>
                      </div>

                      {/* Title */}
                      <p
                        className={`text-sm sm:text-base font-semibold leading-snug break-words transition-all ${
                          task.completed ? "line-through text-gray-500" : "text-white"
                        }`}
                      >
                        {task.title}
                      </p>

                      {/* Description from personalized plan */}
                      {task.planDescription && (
                        <p className="text-xs text-gray-400 mt-1 leading-relaxed break-words line-clamp-2">
                          {task.planDescription}
                        </p>
                      )}

                      {/* Sub-tasks breakdown if present */}
                      {task.subTasks && task.subTasks.length > 0 && (
                        <div className="mt-3 pl-2.5 border-l-2 border-violet-500/30 space-y-2">
                          <p className="text-[10px] font-mono uppercase font-bold text-violet-300 tracking-wider">
                            WelBuddy Sub-Steps:
                          </p>
                          {task.subTasks.map((st) => (
                            <div key={st.id} className="flex items-start gap-2 min-w-0">
                              <button
                                type="button"
                                onClick={() => handleToggleSubTask(task.id, st.id)}
                                className="text-gray-400 hover:text-teal-400 shrink-0 mt-0.5"
                              >
                                {st.completed ? (
                                  <div className="w-3.5 h-3.5 rounded bg-teal-500/20 border border-teal-400/60 flex items-center justify-center text-teal-300">
                                    <Check size={9} />
                                  </div>
                                ) : (
                                  <div className="w-3.5 h-3.5 rounded border border-white/20" />
                                )}
                              </button>
                              <span
                                className={`text-xs break-words min-w-0 ${
                                  st.completed ? "line-through text-gray-500" : "text-gray-300"
                                }`}
                              >
                                {st.title}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Action buttons under task */}
                      {!task.completed && (
                        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2 mt-3 pt-2.5 border-t border-white/5">
                          {/* AI Breakdown Button */}
                          {(!task.subTasks || task.subTasks.length === 0) && (
                            <button
                              type="button"
                              onClick={() => handleBreakdownTask(task)}
                              disabled={isBreaking}
                              className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-violet-500/20 border border-white/10 hover:border-violet-500/30 text-gray-300 hover:text-white text-[11px] sm:text-xs font-medium flex items-center justify-center sm:justify-start gap-1.5 transition-all min-h-[34px] touch-manipulation"
                            >
                              <Sparkles
                                size={12}
                                className={`shrink-0 ${isBreaking ? "animate-spin text-violet-400" : "text-violet-400"}`}
                              />
                              <span className="truncate">{isBreaking ? "Breaking Down..." : "AI Breakdown"}</span>
                            </button>
                          )}

                          {/* Launch focus timer */}
                          <button
                            type="button"
                            onClick={() => handleLaunchSprint(task)}
                            className="px-2.5 py-1.5 rounded-lg bg-teal-500/10 hover:bg-teal-500/20 border border-teal-500/20 hover:border-teal-500/40 text-teal-300 text-[11px] sm:text-xs font-medium flex items-center justify-center sm:justify-start gap-1.5 transition-all min-h-[34px] touch-manipulation"
                          >
                            <Zap size={12} className="shrink-0" />
                            <span className="truncate">Flow Sprint</span>
                          </button>

                          {/* Routine Link if from routine */}
                          {task.fromRoutine && (
                            <button
                              type="button"
                              onClick={() => router.push(`/routine`)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 text-emerald-300 text-[11px] sm:text-xs font-medium flex items-center justify-center sm:justify-start gap-1.5 transition-all min-h-[34px] touch-manipulation"
                            >
                              <Activity size={12} className="shrink-0" />
                              <span className="truncate">In Routine</span>
                            </button>
                          )}

                          {/* Ask in Chat */}
                          {onSelectTaskForChat && (
                            <button
                              type="button"
                              onClick={() =>
                                onSelectTaskForChat(
                                  `Help me execute this task efficiently: "${task.title}"${
                                    task.goalTag ? ` (my goal: ${task.goalTag})` : ""
                                  }. What is the exact step-by-step strategy?`
                                )
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white text-[11px] sm:text-xs font-medium flex items-center justify-center sm:justify-start gap-1.5 transition-all min-h-[34px] touch-manipulation"
                            >
                              <Brain size={12} className="shrink-0" />
                              <span className="truncate">Strategize</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Delete Button */}
                    <button
                      type="button"
                      onClick={() => handleDeleteTask(task.id)}
                      className="text-gray-500 hover:text-rose-400 p-1.5 rounded-lg hover:bg-white/5 transition-colors shrink-0"
                      title="Delete task"
                      aria-label="Delete task"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </motion.div>
              );
            })
          )}
        </AnimatePresence>
      </div>

      {/* Add Task Modal */}
      {mounted &&
        showAddModal &&
        createPortal(
          <div
            onClick={() => setShowAddModal(false)}
            role="dialog"
            aria-modal="true"
            aria-label="New WelBuddy Task"
            className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/65 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 30 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md max-h-[88dvh] overflow-y-auto bg-gradient-to-b from-white/[0.12] via-[#131836]/88 to-[#090c1e]/95 backdrop-blur-2xl border border-white/20 rounded-t-3xl sm:rounded-3xl p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-5 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Plus size={18} className="text-violet-300" /> New WelBuddy Task
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  aria-label="Close new task modal"
                  className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-gray-200 hover:text-white transition-colors"
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleAddTask} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-300 uppercase tracking-wider mb-1.5">
                    Task Title
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Finish study chapter with phone in another room"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/15 text-white placeholder:text-gray-500 text-sm outline-none focus:border-violet-400 transition-colors"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-300 uppercase tracking-wider mb-1.5">
                      Category
                    </label>
                    <select
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value as "business" | "wellness" | "sprint")}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/15 text-white text-xs outline-none focus:border-violet-400 [color-scheme:dark]"
                    >
                      <option value="wellness">🧘 Wellness</option>
                      <option value="sprint">🎯 Focus Sprint</option>
                      <option value="business">💼 Work / Custom</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-300 uppercase tracking-wider mb-1.5">
                      Priority
                    </label>
                    <select
                      value={newPriority}
                      onChange={(e) => setNewPriority(e.target.value as "high" | "medium" | "quick")}
                      className="w-full px-3 py-2 rounded-xl bg-white/[0.06] border border-white/15 text-white text-xs outline-none focus:border-violet-400 [color-scheme:dark]"
                    >
                      <option value="high">🔥 High Impact</option>
                      <option value="medium">📌 Standard</option>
                      <option value="quick">⚡ Quick Win (&lt;15m)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-300 uppercase tracking-wider mb-1.5">
                    Estimated Minutes: {newMinutes}m
                  </label>
                  <input
                    type="range"
                    min="5"
                    max="120"
                    step="5"
                    value={newMinutes}
                    onChange={(e) => setNewMinutes(Number(e.target.value))}
                    className="w-full accent-violet-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="px-4 py-2 rounded-xl text-gray-300 hover:text-white text-xs font-bold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-white text-xs font-bold hover:from-violet-500 hover:to-purple-500 shadow-sm"
                  >
                    Create Task
                  </button>
                </div>
              </form>
            </motion.div>
          </div>,
          document.body
        )}
    </div>
  );
}
