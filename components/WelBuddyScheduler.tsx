"use client";

import { useState, useEffect } from "react";
import {
  Check,
  Sparkles,
  Download,
  ArrowRight,
  RotateCcw,
  Bell,
} from "lucide-react";
import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import {
  classifyPlanTask,
  getLocalDateString,
  isDefaultWelBuddySchedule,
  planToWelBuddyBlocks,
  useUnifiedPlan,
  WELBUDDY_SCHEDULE_DATE_KEY,
} from "@/lib/unifiedPlanSync";
import { buildRoutineFromQuiz, QUIZ_GOAL_OPTIONS } from "@/lib/quizRoutineBuilder";

export interface RoutineBlock {
  id: string;
  time: string;
  startHour: number;
  startMinute: number;
  durationMinutes: number;
  title: string;
  category: "circadian" | "deep_work" | "recovery" | "nutrition" | "sleep";
  description: string;
  completed: boolean;
}

const DEFAULT_WELBUDDY_ID_SET = new Set(["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8"]);

function getGoalIcon(goalId: string): string {
  return QUIZ_GOAL_OPTIONS.find((g) => g.id === goalId)?.icon || "✨";
}

const DEFAULT_ROUTINE: RoutineBlock[] = [
  {
    id: "r1",
    time: "07:00 AM",
    startHour: 7,
    startMinute: 0,
    durationMinutes: 20,
    title: "Circadian Sunlight & Hydration Anchor",
    category: "circadian",
    description:
      "Get 10-15 mins of outdoor optic flow to set the master suprachiasmatic circadian clock and release cortisol for daytime alertness.",
    completed: false,
  },
  {
    id: "r2",
    time: "08:30 AM",
    startHour: 8,
    startMinute: 30,
    durationMinutes: 90,
    title: "90m Ultradian Flow Sprint #1",
    category: "deep_work",
    description:
      "Single highest-leverage priority. All phone notifications blocked, single-tab focus, calm dopamine engagement.",
    completed: false,
  },
  {
    id: "r3",
    time: "12:00 PM",
    startHour: 12,
    startMinute: 0,
    durationMinutes: 45,
    title: "Metabolic Refueling & Post-Meal Micro-Walk",
    category: "nutrition",
    description:
      "High protein, low-glycemic lunch followed by a 10-minute walk to blunt glucose spikes and avoid afternoon cognitive slump.",
    completed: false,
  },
  {
    id: "r4",
    time: "02:00 PM",
    startHour: 14,
    startMinute: 0,
    durationMinutes: 15,
    title: "10m Dopamine NSDR Reboot (Non-Sleep Deep Rest)",
    category: "recovery",
    description:
      "Restore basal striatal dopamine levels and reset autonomic nervous system to reverse afternoon brain fog without caffeine crash.",
    completed: false,
  },
  {
    id: "r5",
    time: "03:30 PM",
    startHour: 15,
    startMinute: 30,
    durationMinutes: 60,
    title: "60m Focused Execution Block #2",
    category: "deep_work",
    description:
      "Complete your second priority deliverable with distractions turned off before transitioning to evening recovery.",
    completed: false,
  },
  {
    id: "r6",
    time: "06:30 PM",
    startHour: 18,
    startMinute: 30,
    durationMinutes: 30,
    title: "Somatic Vagus Reset & Physical Decompression",
    category: "recovery",
    description:
      "Spinal decompression, slow diaphragmatic nasal breathing, and physical boundary shift away from screens.",
    completed: false,
  },
  {
    id: "r7",
    time: "09:30 PM",
    startHour: 21,
    startMinute: 30,
    durationMinutes: 45,
    title: "Digital Sunset & Melatonin Architecture",
    category: "circadian",
    description:
      "Dim overhead lights, switch devices to night shift, and warm shower to trigger cooling for sleep initiation.",
    completed: false,
  },
  {
    id: "r8",
    time: "10:30 PM",
    startHour: 22,
    startMinute: 30,
    durationMinutes: 480,
    title: "Restorative Deep Sleep Chamber (8 Hours)",
    category: "sleep",
    description:
      "Cool room (65-68°F), total blackout, allowing glymphatic clearance of metabolic waste and memory consolidation.",
    completed: false,
  },
];

function playTone(freq = 480, duration = 0.06) {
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

export default function WelBuddyScheduler({
  onOptimizeInChat,
}: {
  onOptimizeInChat?: (prompt: string) => void;
}) {
  const router = useRouter();
  const { plan, goals, quizResult, focusThemeLabel, source, toggleTask, applyPlan, hydrated } =
    useUnifiedPlan();
  const [blocks, setBlocks] = useState<RoutineBlock[]>([]);
  const [copiedCalendar, setCopiedCalendar] = useState(false);

  useEffect(() => {
    if (!hydrated) return;

    const loadSaved = () => {
      const today = getLocalDateString();
      const storedDate = localStorage.getItem(WELBUDDY_SCHEDULE_DATE_KEY);
      const isNewDay = storedDate !== today;
      const saved = localStorage.getItem("welbuddy_routine_schedule");

      let parsed: RoutineBlock[] | null = null;
      if (saved) {
        try {
          const maybe = JSON.parse(saved);
          if (Array.isArray(maybe) && maybe.length > 0) {
            parsed = maybe;
          }
        } catch {}
      }

      // When a personalized Quiz/Home plan exists, ALWAYS mirror it accurately (preserving genuinely custom blocks)
      if (plan && (plan.morning?.length || plan.afternoon?.length || plan.evening?.length)) {
        const planForToday =
          plan.date && plan.date !== today
            ? {
                ...plan,
                date: today,
                morning: (plan.morning || []).map((t) => ({ ...t, completed: false })),
                afternoon: (plan.afternoon || []).map((t) => ({ ...t, completed: false })),
                evening: (plan.evening || []).map((t) => ({ ...t, completed: false })),
              }
            : plan;

        const converted = planToWelBuddyBlocks(planForToday);
        const planIds = new Set(converted.map((b) => b.id));

        const preservedCustom =
          !isNewDay && parsed && !isDefaultWelBuddySchedule(parsed)
            ? parsed.filter(
                (b) =>
                  !planIds.has(b.id) &&
                  !DEFAULT_WELBUDDY_ID_SET.has(b.id) &&
                  !b.id.startsWith("quiz-") &&
                  !/^[mae]\d+$/.test(b.id)
              )
            : [];

        const merged = [...converted, ...preservedCustom].sort(
          (a, b) => a.startHour * 60 + a.startMinute - (b.startHour * 60 + b.startMinute)
        );
        setBlocks(merged);
        localStorage.setItem("welbuddy_routine_schedule", JSON.stringify(merged));
        localStorage.setItem(WELBUDDY_SCHEDULE_DATE_KEY, today);
        return;
      }

      if (parsed) {
        if (isNewDay) {
          parsed = parsed.map((b) => ({ ...b, completed: false }));
          localStorage.setItem("welbuddy_routine_schedule", JSON.stringify(parsed));
          localStorage.setItem(WELBUDDY_SCHEDULE_DATE_KEY, today);
        }
        setBlocks(parsed);
      } else {
        const freshDefaults = DEFAULT_ROUTINE.map((b) => ({ ...b, completed: false }));
        setBlocks(freshDefaults);
        localStorage.setItem("welbuddy_routine_schedule", JSON.stringify(freshDefaults));
        localStorage.setItem(WELBUDDY_SCHEDULE_DATE_KEY, today);
      }
    };

    loadSaved();

    const onVis = () => {
      if (document.visibilityState === "visible") loadSaved();
    };
    const midnightTimer = setInterval(loadSaved, 60_000);

    window.addEventListener("welbuddy_routine_updated", loadSaved);
    window.addEventListener("welgpt_plan_updated", loadSaved);
    window.addEventListener("welgpt_daily_rollover", loadSaved);
    window.addEventListener("focus", loadSaved);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("storage", loadSaved);
    return () => {
      clearInterval(midnightTimer);
      window.removeEventListener("welbuddy_routine_updated", loadSaved);
      window.removeEventListener("welgpt_plan_updated", loadSaved);
      window.removeEventListener("welgpt_daily_rollover", loadSaved);
      window.removeEventListener("focus", loadSaved);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("storage", loadSaved);
    };
  }, [hydrated, plan]);

  const saveBlocks = (updated: RoutineBlock[]) => {
    setBlocks(updated);
    localStorage.setItem("welbuddy_routine_schedule", JSON.stringify(updated));
    localStorage.setItem(WELBUDDY_SCHEDULE_DATE_KEY, getLocalDateString());
  };

  const handleToggleBlock = async (id: string) => {
    let nextCompleted = false;
    const updated = blocks.map((b) => {
      if (b.id === id) {
        nextCompleted = !b.completed;
        playTone(nextCompleted ? 640 : 360, nextCompleted ? 0.08 : 0.06);
        return { ...b, completed: nextCompleted };
      }
      return b;
    });
    saveBlocks(updated);
    await toggleTask(id, nextCompleted);
  };

  const handleResetSchedule = async () => {
    if (quizResult?.summary) {
      if (window.confirm("Reset your schedule to your personalized Quiz protocol?")) {
        const rebuilt = buildRoutineFromQuiz(quizResult.summary);
        await applyPlan(rebuilt.dailyPlan, {
          goals: rebuilt.goals,
          coachMessage: rebuilt.coachMessage,
          quizResult: rebuilt,
        });
        playTone(460, 0.1);
      }
      return;
    }

    if (window.confirm("Reset your routine schedule to the science-backed baseline?")) {
      saveBlocks(DEFAULT_ROUTINE.map((b) => ({ ...b, completed: false })));
      playTone(400, 0.1);
    }
  };

  // Generate .ics calendar download file
  const handleExportICS = () => {
    playTone(550, 0.1);
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    const dateStr = `${year}${month}${day}`;

    let icsContent =
      "BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//WelGPT//WelBuddy Schedule//EN\nCALSCALE:GREGORIAN\nMETHOD:PUBLISH\n";

    blocks.forEach((b) => {
      const startH = String(b.startHour).padStart(2, "0");
      const startM = String(b.startMinute).padStart(2, "0");
      const endTotalM = b.startHour * 60 + b.startMinute + b.durationMinutes;
      const endH = String(Math.floor(endTotalM / 60) % 24).padStart(2, "0");
      const endM = String(endTotalM % 60).padStart(2, "0");

      icsContent += `BEGIN:VEVENT\nSUMMARY:WelBuddy: ${b.title}\nDESCRIPTION:${b.description.replace(
        /\n/g,
        " "
      )}\nDTSTART:${dateStr}T${startH}${startM}00\nDTEND:${dateStr}T${endH}${endM}00\nSTATUS:CONFIRMED\nEND:VEVENT\n`;
    });

    icsContent += "END:VCALENDAR";

    const blob = new Blob([icsContent], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `WelBuddy_Schedule_${dateStr}.ics`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setCopiedCalendar(true);
    setTimeout(() => setCopiedCalendar(false), 2500);
  };

  const handleTriggerOptimize = () => {
    if (onOptimizeInChat) {
      const goalCtx = goals.length > 0 ? ` aligned with my goals: ${goals.join(", ")}` : "";
      onOptimizeInChat(
        `WelBuddy, review and optimize my daily circadian routine schedule${goalCtx}. Focus on maximizing my clarity and eliminating energy crashes.`
      );
    }
  };

  const completedCount = blocks.filter((b) => b.completed).length;
  const progressPercent = blocks.length > 0 ? Math.round((completedCount / blocks.length) * 100) : 0;
  const hasPersonalizedPlan = source !== "none" && Boolean(plan);

  return (
    <div className="h-full w-full max-w-4xl mx-auto px-1 sm:px-2 py-2 sm:py-3 overflow-y-auto overflow-x-hidden no-scrollbar pb-20 sm:pb-10">
      {/* Top Banner */}
      <div className="bg-[#111127] border border-white/10 rounded-2xl p-3.5 sm:p-5 mb-4 sm:mb-5 shadow-lg relative overflow-hidden">
        <div className="absolute top-0 right-0 w-48 h-48 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 relative z-10 min-w-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-full bg-teal-500/20 border border-teal-500/30 text-teal-300 font-mono text-[10px] font-bold uppercase tracking-wider">
                {hasPersonalizedPlan ? "Goal-Calibrated Routine" : "WelBuddy Circadian Scheduler"}
              </span>
              <span className="text-gray-400 text-xs">
                &bull; {completedCount}/{blocks.length} Completed
              </span>
            </div>
            <h2 className="text-lg sm:text-2xl font-black text-white tracking-tight leading-tight">
              {hasPersonalizedPlan
                ? quizResult?.personaTitle || focusThemeLabel
                : "Personalized Circadian Timeblocking"}
            </h2>
            <p className="text-gray-400 text-xs sm:text-sm mt-1 leading-relaxed">
              {hasPersonalizedPlan
                ? quizResult?.coachMessage ||
                  `Tailored to your goals${goals.length ? `: ${goals.join(" · ")}` : ""}.`
                : "Daily blocks synchronized to your energy rhythm, deep focus windows, and recovery."}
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

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-end gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => router.push("/quiz")}
              className="justify-center px-3 py-2 rounded-xl bg-white/5 hover:bg-violet-500/20 border border-white/10 hover:border-violet-400/40 text-violet-200 hover:text-white font-bold text-xs flex items-center gap-1.5 transition-all shadow-sm touch-manipulation min-h-[40px]"
              title="Retake Quiz to customize your routine and goals"
            >
              <Sparkles size={13} className="shrink-0" />
              <span className="truncate">{hasPersonalizedPlan ? "Retake Quiz" : "Personalize"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined") {
                  window.dispatchEvent(new CustomEvent("welbuddy_open_notifications_modal"));
                }
              }}
              className="justify-center px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 hover:text-white font-bold text-xs flex items-center gap-1.5 transition-all shadow-sm touch-manipulation min-h-[40px]"
              title="Configure Lock-Screen & Routine Reminders"
            >
              <Bell size={14} className="text-teal-400 shrink-0" />
              <span className="truncate">Lock Alarms</span>
            </button>

            <button
              type="button"
              onClick={handleExportICS}
              className="justify-center px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white font-bold text-xs flex items-center gap-1.5 transition-all shadow-sm touch-manipulation min-h-[40px]"
              title="Download standard .ics file for Apple Calendar, Google Calendar, or Outlook"
            >
              {copiedCalendar ? (
                <Check size={14} className="text-teal-400 shrink-0" />
              ) : (
                <Download size={14} className="shrink-0" />
              )}
              <span className="truncate">{copiedCalendar ? "Exported!" : "Export .ics"}</span>
            </button>

            <button
              type="button"
              onClick={handleResetSchedule}
              className="justify-center px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white font-bold text-xs flex items-center gap-1.5 transition-all shadow-sm touch-manipulation min-h-[40px]"
              title={
                quizResult?.summary
                  ? "Reset schedule to your personalized Quiz protocol"
                  : "Reset schedule to baseline"
              }
            >
              <RotateCcw size={13} className="shrink-0" />
              <span className="truncate">Reset</span>
            </button>

            {onOptimizeInChat && (
              <button
                type="button"
                onClick={handleTriggerOptimize}
                className="col-span-2 sm:col-span-1 justify-center px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs flex items-center gap-1.5 transition-all shadow-md shadow-violet-600/30 touch-manipulation min-h-[40px]"
              >
                <Sparkles size={14} className="text-teal-300 shrink-0" />
                <span>Optimize with AI</span>
              </button>
            )}
          </div>
        </div>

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

      {/* Routine Timeline */}
      <div className="space-y-3.5">
        {blocks.map((b, index) => {
          return (
            <motion.div
              key={b.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.04 }}
              className={`p-3.5 sm:p-5 rounded-2xl border transition-all min-w-0 overflow-hidden ${
                b.completed
                  ? "bg-[#111127]/40 border-white/5 opacity-65"
                  : "bg-[#111127] border-white/10 hover:border-violet-500/40 shadow-sm"
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                {/* Checkbox */}
                <button
                  type="button"
                  onClick={() => handleToggleBlock(b.id)}
                  aria-label={b.completed ? "Mark block incomplete" : "Mark block complete"}
                  className="mt-0.5 shrink-0 touch-manipulation"
                >
                  {b.completed ? (
                    <div className="w-5 h-5 rounded-md bg-teal-500/20 border border-teal-400/60 flex items-center justify-center text-teal-300">
                      <Check size={13} className="stroke-[3]" />
                    </div>
                  ) : (
                    <div className="w-5 h-5 rounded-md border border-white/20 hover:border-teal-400 transition-colors" />
                  )}
                </button>

                {/* Block Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mb-1.5">
                    <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-white font-mono font-bold text-xs">
                      {b.time}
                    </span>

                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase font-mono tracking-wider ${
                        b.category === "deep_work"
                          ? "bg-violet-500/20 text-violet-300 border border-violet-500/30"
                          : b.category === "circadian"
                          ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                          : b.category === "recovery"
                          ? "bg-teal-500/20 text-teal-300 border border-teal-500/30"
                          : b.category === "nutrition"
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                          : "bg-indigo-500/20 text-indigo-300 border border-indigo-500/30"
                      }`}
                    >
                      {b.category === "deep_work" && "⚡ Deep Flow Sprint"}
                      {b.category === "circadian" && "☀️ Circadian Anchor"}
                      {b.category === "recovery" && "🧘 Nervous Recovery"}
                      {b.category === "nutrition" && "🥗 Metabolic Nutrition"}
                      {b.category === "sleep" && "🌙 Sleep Chamber"}
                    </span>

                    {hasPersonalizedPlan && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1">
                        ✓ Synced to Tasks
                      </span>
                    )}

                    <span className="text-[10px] font-mono text-gray-400 ml-auto shrink-0">
                      {b.durationMinutes} mins
                    </span>
                  </div>

                  <h3
                    className={`text-sm sm:text-base font-bold leading-snug break-words ${
                      b.completed ? "line-through text-gray-500" : "text-white"
                    }`}
                  >
                    {b.title}
                  </h3>

                  <p className="text-gray-400 text-xs sm:text-sm mt-1 leading-relaxed break-words">
                    {b.description}
                  </p>

                  {!b.completed &&
                    (() => {
                      const hub = classifyPlanTask({
                        id: b.id,
                        time: b.time,
                        title: b.title,
                        desc: b.description,
                      });
                      if (hub.hub === "welbuddy") return null;
                      return (
                        <button
                          type="button"
                          onClick={() => router.push(hub.href)}
                          className="mt-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/5 hover:bg-teal-500/20 border border-white/10 hover:border-teal-400/40 text-[11px] font-semibold text-teal-200 transition-colors"
                        >
                          <span>{hub.label}</span>
                          <ArrowRight size={11} />
                        </button>
                      );
                    })()}
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
