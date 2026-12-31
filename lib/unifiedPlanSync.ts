"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useAuth, type RoutineTask, type UserProfile } from "./AuthContext";
import {
  QUIZ_COMPLETED_KEY,
  QUIZ_RESULT_KEY,
  type QuizRoutineResult,
} from "./quizRoutineBuilder";
import {
  syncPlanToWelBuddyTasks,
  syncRoutineCompletionToWelBuddy,
  resetRoutineSyncedTasksCompletion,
} from "./welbuddyTaskSync";

export const ACTIVE_PLAN_KEY = "welgpt_active_plan";
export const ACTIVE_GOALS_KEY = "welgpt_active_goals";
export const ACTIVE_COACH_MSG_KEY = "welgpt_active_coach_msg";
export const PLAN_UPDATED_EVENT = "welgpt_plan_updated";
export const DAILY_ROLLOVER_EVENT = "welgpt_daily_rollover";
export const MISSED_TASKS_NOTICE_KEY = "welgpt_missed_tasks_notice";
export const DAILY_HISTORY_KEY = "welgpt_daily_history";
export const WELBUDDY_SCHEDULE_KEY = "welbuddy_routine_schedule";
export const WELBUDDY_SCHEDULE_DATE_KEY = "welbuddy_schedule_date";
export const WELBUDDY_TASKS_DATE_KEY = "welbuddy_tasks_date";
export const WELBUDDY_ROUTINE_EVENT = "welbuddy_routine_updated";

export interface DailyProgressEntry {
  date: string;
  completed: number;
  total: number;
  percent: number;
  focusPct: number;
  calmPct: number;
  energyPct: number;
  morningDone: number;
  morningTotal: number;
  afternoonDone: number;
  afternoonTotal: number;
  eveningDone: number;
  eveningTotal: number;
}

export interface MissedTasksNotice {
  date: string;
  previousDate: string;
  missedTitles: string[];
  completedYesterday: number;
  totalYesterday: number;
  dismissed?: boolean;
}

/**
 * Persists a cross-day missed-tasks notice so the Homescreen displays it on login/visit
 * even if rollover already triggered on another route (/routine, /coach, etc.).
 */
export function saveMissedTasksNotice(notice: MissedTasksNotice): void {
  if (typeof window === "undefined" || !notice.missedTitles || notice.missedTitles.length === 0) {
    return;
  }
  try {
    localStorage.setItem(MISSED_TASKS_NOTICE_KEY, JSON.stringify(notice));
    window.dispatchEvent(new CustomEvent(PLAN_UPDATED_EVENT));
  } catch {}
}

/**
 * Reads today's active (undismissed) missed-tasks notice from yesterday's plan.
 */
export function readMissedTasksNotice(
  today: string = getLocalDateString()
): MissedTasksNotice | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(MISSED_TASKS_NOTICE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MissedTasksNotice;
    if (
      !parsed ||
      parsed.dismissed ||
      parsed.date !== today ||
      !Array.isArray(parsed.missedTitles) ||
      parsed.missedTitles.length === 0
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Marks today's yesterday-missed notice as dismissed.
 */
export function dismissMissedTasksNotice(): void {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(MISSED_TASKS_NOTICE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as MissedTasksNotice;
    localStorage.setItem(
      MISSED_TASKS_NOTICE_KEY,
      JSON.stringify({ ...parsed, dismissed: true })
    );
    window.dispatchEvent(new CustomEvent(PLAN_UPDATED_EVENT));
  } catch {}
}

/**
 * Returns uncompleted tasks from today's plan whose scheduled window has already passed
 * (by at least graceMinutes in local time), so returning users see a helpful catch-up check-in.
 */
export function getMissedScheduledTasksToday(
  plan: DailyPlanData | null,
  now: Date = new Date(),
  graceMinutes = 45
): TaggedPlanTask[] {
  if (!plan || plan.date !== getLocalDateString(now)) return [];
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const periodEndMinutes: Record<PlanPeriod, number> = {
    morning: 12 * 60 + 30,
    afternoon: 18 * 60 + 30,
    evening: 23 * 60 + 30,
  };
  const timePattern = /^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i;

  const missed: TaggedPlanTask[] = [];
  (["morning", "afternoon", "evening"] as const).forEach((period) => {
    const list = Array.isArray(plan[period]) ? plan[period] : [];
    list.forEach((task) => {
      if (task.completed) return;
      const trimmedTime = (task.time || "").trim();
      let isOverdue = false;

      if (timePattern.test(trimmedTime)) {
        const { startHour, startMinute } = parseTimeLabel(trimmedTime, 8);
        if (startHour * 60 + startMinute + graceMinutes <= nowMinutes) {
          isOverdue = true;
        }
      } else if (nowMinutes >= periodEndMinutes[period]) {
        isOverdue = true;
      }

      if (isOverdue) {
        missed.push({
          ...task,
          period,
          hubLink: classifyPlanTask(task),
        });
      }
    });
  });

  return missed;
}

/**
 * Returns YYYY-MM-DD in the user's LOCAL calendar timezone (never UTC).
 */
export function getLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Creates a fresh copy of a DailyPlanData stamped for today with all task checkmarks reset.
 */
export function resetPlanForNewDay(
  plan: DailyPlanData,
  today: string = getLocalDateString()
): {
  plan: DailyPlanData;
  completedYesterday: number;
  totalYesterday: number;
  missedTitles: string[];
} {
  let completedYesterday = 0;
  let totalYesterday = 0;
  const missedTitles: string[] = [];
  const resetList = (list: unknown): RoutineTask[] =>
    (Array.isArray(list) ? list : []).map((t) => {
      const task = t as RoutineTask;
      totalYesterday++;
      if (task.completed) {
        completedYesterday++;
      } else if (task.title) {
        missedTitles.push(task.title);
      }
      return { ...task, completed: false };
    });

  return {
    plan: {
      date: today,
      morning: resetList(plan.morning),
      afternoon: resetList(plan.afternoon),
      evening: resetList(plan.evening),
    },
    completedYesterday,
    totalYesterday,
    missedTitles,
  };
}

export type PlanPeriod = "morning" | "afternoon" | "evening";

export interface DailyPlanData {
  date: string;
  morning: RoutineTask[];
  afternoon: RoutineTask[];
  evening: RoutineTask[];
}

export type TaskHubTarget = "sensei" | "meditation" | "welbuddy" | "nutrition";

export interface TaskHubLink {
  hub: TaskHubTarget;
  label: string;
  href: string;
  badge: string;
  senseiPart?: "chest" | "core" | "arms" | "legs" | "shoulders";
  senseiCardio?: boolean;
  meditationFreqId?: string;
  meditationFreqLabel?: string;
  meditationChunkTitle?: string;
}

export type FocusTheme = "focus" | "detox" | "habits" | "sleep" | "energy";

export const FOCUS_THEME_LABELS: Record<FocusTheme, string> = {
  focus: "Deep Focus & Flow",
  detox: "Dopamine Detox & Clarity",
  habits: "Unbreakable Daily Habits",
  sleep: "Calm, Recovery & Sleep",
  energy: "Mind-Body Energy",
};

export interface TaggedPlanTask extends RoutineTask {
  period: PlanPeriod;
  hubLink: TaskHubLink;
}

export interface UnifiedPlanSnapshot {
  plan: DailyPlanData | null;
  quizResult: QuizRoutineResult | null;
  goals: string[];
  coachMessage: string;
  focusTheme: FocusTheme;
  focusThemeLabel: string;
  allTasks: TaggedPlanTask[];
  nextPendingTask: TaggedPlanTask | null;
  progressPercent: number;
  completedCount: number;
  totalCount: number;
  source: "profile" | "quiz" | "local" | "none";
}

interface WelBuddyScheduleBlock {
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

const DEFAULT_WELBUDDY_IDS = new Set(["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8"]);

const SENSEI_RE =
  /walk|walking|micro-walk|mobility|stretch|stretching|cardio|cardiovascular|workout|exercise|calisthenics|push-?up|squat|lunge|chin-?up|pull-?up|dead\s*hang|running|jogging|sprint|jump\s*rope|resistance|burpee|hiit|plank|yoga|kinetic\s*activation|anaerobic|zone\s*2|strength|aerobic|hollow\s*body|l-sit|spinal|decompression|posture|movement|fitness/i;

const NUTRITION_RE =
  /lunch|breakfast|dinner|meal|protein|glycemic|nutrition|diet|food|carb|refuel|macro|fuel\s*prep|eating/i;

const MEDITATION_SLEEP_RE =
  /digital\s*sunset|blue-?light|melatonin|glymphatic|wind-?down|sleep\s*stack|sleep\s*chamber|lux\s*reduction|bedtime|restorative\s*deep\s*sleep|yoga\s*nidra/i;

const MEDITATION_RESET_RE =
  /nsdr|non-sleep\s*deep\s*rest|vagus|sigh|breath|breathing|meditat|dopamine\s*reset|autonomic|stress|calm|sunlight|circadian\s*light|photon|hydration\s*lock/i;

const MEDITATION_FOCUS_RE =
  /deep\s*work|ultradian|focus\s*sprint|dopamine\s*detox|phone-?free|single-?tab|flow\s*state/i;

/**
 * Classifies any routine task to the most intentional WelGPT feature hub.
 */
export function classifyPlanTask(task: RoutineTask): TaskHubLink {
  const combined = `${task.title || ""} ${task.desc || ""}`.toLowerCase();

  // Check explicit physical/movement training -> Sensei (prioritize over yoga nidra)
  if (SENSEI_RE.test(combined) && !/yoga\s*nidra/i.test(combined)) {
    const isCardio = /walk|cardio|zone\s*2|aerobic|running|jogging|sprint|hiit|jump\s*rope|burpee|anaerobic/i.test(
      combined
    );
    let senseiPart: "chest" | "core" | "arms" | "legs" | "shoulders" = "core";
    if (/running|jogging|leg|squat|lunge/i.test(combined)) {
      senseiPart = "legs";
    } else if (/push-?up|dip|upper|chest/i.test(combined)) {
      senseiPart = "chest";
    } else if (isCardio && !/hiit|core|mountain/i.test(combined)) {
      senseiPart = "chest";
    } else if (/pull-?up|chin-?up|arm|dead\s*hang|rope/i.test(combined)) {
      senseiPart = "arms";
    } else if (/shoulder|pike|sprint/i.test(combined)) {
      senseiPart = "shoulders";
    }

    return {
      hub: "sensei",
      label: "Train in Sensei",
      badge: isCardio ? "Sensei Cardio" : "Sensei Mobility",
      href: `/sensei?planTaskId=${encodeURIComponent(task.id)}&part=${senseiPart}&mode=${
        isCardio ? "cardio" : "calisthenics"
      }&taskTitle=${encodeURIComponent(task.title)}`,
      senseiPart,
      senseiCardio: isCardio,
    };
  }

  // Nutrition -> Nutrition Planner
  if (NUTRITION_RE.test(combined)) {
    return {
      hub: "nutrition",
      label: "Nutrition Plan",
      badge: "Fuel Protocol",
      href: `/nutrition?planTaskId=${encodeURIComponent(task.id)}`,
    };
  }

  // Sleep / Digital Sunset / Evening recovery -> Meditation Hub (528Hz Deep Sleep)
  if (MEDITATION_SLEEP_RE.test(combined)) {
    return {
      hub: "meditation",
      label: "Meditation Hub",
      badge: "528Hz Sleep",
      href: `/meditation?planTaskId=${encodeURIComponent(task.id)}&freq=osc-528&taskTitle=${encodeURIComponent(task.title)}`,
      meditationFreqId: "osc-528",
      meditationFreqLabel: "528Hz Deep Sleep",
      meditationChunkTitle: "Melatonin Boost",
    };
  }

  // NSDR / Vagus / Breathing / Reset -> Meditation Hub (432Hz Healing)
  if (MEDITATION_RESET_RE.test(combined)) {
    return {
      hub: "meditation",
      label: "Meditation Hub",
      badge: "432Hz Reset",
      href: `/meditation?planTaskId=${encodeURIComponent(task.id)}&freq=osc-432&taskTitle=${encodeURIComponent(task.title)}`,
      meditationFreqId: "osc-432",
      meditationFreqLabel: "432Hz Healing",
      meditationChunkTitle: "Vagus Nerve Reset",
    };
  }

  // Focus Sprint / Ultradian / Dopamine Detox -> Meditation Hub (40Hz Gamma Focus)
  if (MEDITATION_FOCUS_RE.test(combined)) {
    return {
      hub: "meditation",
      label: "40Hz Focus Audio",
      badge: "40Hz Focus",
      href: `/meditation?planTaskId=${encodeURIComponent(task.id)}&freq=bin-40&taskTitle=${encodeURIComponent(task.title)}`,
      meditationFreqId: "bin-40",
      meditationFreqLabel: "40Hz Gamma Focus",
      meditationChunkTitle: "Brain Freshness",
    };
  }

  // Default: habit stacking, reflection, planning, deliverables -> WelBuddy Co-Pilot
  const prompt = `Help me execute my plan task right now: "${task.title}"${
    task.desc ? ` (${task.desc})` : ""
  }`;
  return {
    hub: "welbuddy",
    label: "Coach in WelBuddy",
    badge: "WelBuddy AI",
    href: `/coach?prompt=${encodeURIComponent(prompt)}`,
  };
}

/**
 * Parses labels like "07:15 AM" or "01:30 PM" into 24-hour clock coordinates.
 */
export function parseTimeLabel(
  timeStr: string | undefined,
  fallbackHour: number
): { startHour: number; startMinute: number } {
  if (!timeStr) return { startHour: fallbackHour, startMinute: 0 };
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!match) return { startHour: fallbackHour, startMinute: 0 };

  let hour = parseInt(match[1], 10);
  const minute = Math.min(59, Math.max(0, parseInt(match[2], 10)));
  const ampm = match[3]?.toUpperCase();

  if (ampm === "PM" && hour < 12) hour += 12;
  if (ampm === "AM" && hour === 12) hour = 0;

  return {
    startHour: Math.min(23, Math.max(0, hour)),
    startMinute: minute,
  };
}

function extractDurationMinutes(text: string, defaultMins: number): number {
  const m = text.match(/(\d{1,3})\s*-?\s*(?:min|mins|minute|minutes|m)\b/i);
  if (m) {
    const val = parseInt(m[1], 10);
    if (val >= 2 && val <= 240) return val;
  }
  const h = text.match(/(\d(?:\.\d)?)\s*(?:hr|hrs|hour|hours)\b/i);
  if (h) {
    const val = Math.round(parseFloat(h[1]) * 60);
    if (val >= 15 && val <= 480) return val;
  }
  return defaultMins;
}

function mapCategory(
  task: RoutineTask,
  period: PlanPeriod
): WelBuddyScheduleBlock["category"] {
  const combined = `${task.title} ${task.desc || ""}`.toLowerCase();
  if (NUTRITION_RE.test(combined)) return "nutrition";
  if (MEDITATION_SLEEP_RE.test(combined)) {
    return /sleep\s*stack|sleep\s*chamber|glymphatic/i.test(combined)
      ? "sleep"
      : "circadian";
  }
  if (MEDITATION_FOCUS_RE.test(combined)) return "deep_work";
  if (SENSEI_RE.test(combined) || MEDITATION_RESET_RE.test(combined)) {
    return /sunlight|photon|circadian\s*light/i.test(combined)
      ? "circadian"
      : "recovery";
  }
  return period === "morning" ? "circadian" : period === "afternoon" ? "deep_work" : "recovery";
}

/**
 * Converts a DailyPlanData (morning/afternoon/evening) into WelBuddyScheduler blocks.
 */
export function planToWelBuddyBlocks(plan: DailyPlanData): WelBuddyScheduleBlock[] {
  const blocks: WelBuddyScheduleBlock[] = [];
  const periodFallback: Record<PlanPeriod, number> = {
    morning: 7,
    afternoon: 13,
    evening: 20,
  };

  (["morning", "afternoon", "evening"] as const).forEach((period) => {
    const list = Array.isArray(plan[period]) ? plan[period] : [];
    list.forEach((task, idx) => {
      const parsed = parseTimeLabel(task.time, periodFallback[period] + idx);
      const combined = `${task.title || ""} ${task.desc || ""}`;
      const category = mapCategory(task, period);
      const defaultDur =
        category === "deep_work"
          ? 60
          : category === "sleep"
          ? 30
          : category === "nutrition"
          ? 30
          : 20;

      blocks.push({
        id: task.id,
        time: task.time || `${String(parsed.startHour).padStart(2, "0")}:${String(parsed.startMinute).padStart(2, "0")}`,
        startHour: parsed.startHour,
        startMinute: parsed.startMinute,
        durationMinutes: extractDurationMinutes(combined, defaultDur),
        title: task.title,
        category,
        description: task.desc || "",
        completed: Boolean(task.completed),
      });
    });
  });

  return blocks.sort(
    (a, b) => a.startHour * 60 + a.startMinute - (b.startHour * 60 + b.startMinute)
  );
}

/**
 * Safely reads cached unified plan & quiz result from localStorage.
 */
export function readLocalUnifiedPlan(): {
  plan: DailyPlanData | null;
  quizResult: QuizRoutineResult | null;
  goals: string[];
  coachMessage: string;
} {
  if (typeof window === "undefined") {
    return { plan: null, quizResult: null, goals: [], coachMessage: "" };
  }

  let plan: DailyPlanData | null = null;
  let quizResult: QuizRoutineResult | null = null;
  let goals: string[] = [];
  let coachMessage = "";

  try {
    const rawQuiz = localStorage.getItem(QUIZ_RESULT_KEY);
    if (rawQuiz) {
      const parsed = JSON.parse(rawQuiz) as QuizRoutineResult;
      if (parsed?.dailyPlan?.date) {
        quizResult = parsed;
      }
    }
  } catch {}

  try {
    const rawPlan = localStorage.getItem(ACTIVE_PLAN_KEY);
    if (rawPlan) {
      const parsed = JSON.parse(rawPlan) as DailyPlanData;
      if (parsed?.date) {
        plan = parsed;
      }
    }
  } catch {}

  try {
    const rawGoals = localStorage.getItem(ACTIVE_GOALS_KEY);
    if (rawGoals) {
      const parsed = JSON.parse(rawGoals);
      if (Array.isArray(parsed)) goals = parsed;
    }
  } catch {}

  try {
    coachMessage = localStorage.getItem(ACTIVE_COACH_MSG_KEY) || "";
  } catch {}

  if (!plan && quizResult?.dailyPlan) plan = quizResult.dailyPlan;
  if (goals.length === 0 && quizResult?.goals) goals = quizResult.goals;
  if (!coachMessage && quizResult?.coachMessage) coachMessage = quizResult.coachMessage;

  return { plan, quizResult, goals, coachMessage };
}

/**
 * Checks whether an existing welbuddy_routine_schedule is still just the unmodified DEFAULT_ROUTINE.
 */
export function isDefaultWelBuddySchedule(rawBlocks: unknown): boolean {
  if (!Array.isArray(rawBlocks) || rawBlocks.length === 0) return true;
  return rawBlocks.every(
    (b) => typeof b === "object" && b !== null && DEFAULT_WELBUDDY_IDS.has((b as { id?: string }).id || "")
  );
}

/**
 * Computes exact completion & pillar metrics (Focus, Calm, Energy) from a DailyPlanData.
 */
export function computePlanMetrics(plan: DailyPlanData | null, dateOverride?: string): DailyProgressEntry {
  const date = dateOverride || plan?.date || getLocalDateString();
  if (!plan) {
    return {
      date,
      completed: 0,
      total: 0,
      percent: 0,
      focusPct: 0,
      calmPct: 0,
      energyPct: 0,
      morningDone: 0,
      morningTotal: 0,
      afternoonDone: 0,
      afternoonTotal: 0,
      eveningDone: 0,
      eveningTotal: 0,
    };
  }

  let morningDone = 0;
  let morningTotal = 0;
  let afternoonDone = 0;
  let afternoonTotal = 0;
  let eveningDone = 0;
  let eveningTotal = 0;

  let focusDone = 0;
  let focusTotal = 0;
  let calmDone = 0;
  let calmTotal = 0;
  let energyDone = 0;
  let energyTotal = 0;

  (["morning", "afternoon", "evening"] as const).forEach((period) => {
    const list = Array.isArray(plan[period]) ? plan[period] : [];
    list.forEach((task) => {
      const done = Boolean(task.completed);
      if (period === "morning") {
        morningTotal++;
        if (done) morningDone++;
      } else if (period === "afternoon") {
        afternoonTotal++;
        if (done) afternoonDone++;
      } else {
        eveningTotal++;
        if (done) eveningDone++;
      }

      const hub = classifyPlanTask(task);
      const lower = `${task.title || ""} ${task.desc || ""}`.toLowerCase();
      if (
        hub.hub === "welbuddy" ||
        (hub.hub === "meditation" && (hub.badge === "40Hz Focus" || /deep\s*work|focus|ultradian|detox/.test(lower)))
      ) {
        focusTotal++;
        if (done) focusDone++;
      }
      if (hub.hub === "meditation") {
        calmTotal++;
        if (done) calmDone++;
      }
      if (
        hub.hub === "sensei" ||
        hub.hub === "nutrition" ||
        /hydration|sunlight|photon|circadian\s*light/.test(lower)
      ) {
        energyTotal++;
        if (done) energyDone++;
      }
    });
  });

  const completed = morningDone + afternoonDone + eveningDone;
  const total = morningTotal + afternoonTotal + eveningTotal;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

  return {
    date,
    completed,
    total,
    percent,
    focusPct: focusTotal > 0 ? Math.round((focusDone / focusTotal) * 100) : percent,
    calmPct: calmTotal > 0 ? Math.round((calmDone / calmTotal) * 100) : percent,
    energyPct: energyTotal > 0 ? Math.round((energyDone / energyTotal) * 100) : percent,
    morningDone,
    morningTotal,
    afternoonDone,
    afternoonTotal,
    eveningDone,
    eveningTotal,
  };
}

/**
 * Persists a day's final/live completion metrics into local history (last 30 days).
 */
export function recordDailyProgressSnapshot(plan: DailyPlanData | null): void {
  if (typeof window === "undefined" || !plan?.date) return;
  try {
    const raw = localStorage.getItem(DAILY_HISTORY_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, DailyProgressEntry>) : {};
    const map: Record<string, DailyProgressEntry> =
      parsed && typeof parsed === "object" && !Array.isArray(parsed) ? { ...parsed } : {};

    map[plan.date] = computePlanMetrics(plan, plan.date);

    // Keep last 30 calendar entries sorted ascending
    const keys = Object.keys(map).sort().slice(-30);
    const trimmed: Record<string, DailyProgressEntry> = {};
    keys.forEach((k) => {
      trimmed[k] = map[k];
    });
    localStorage.setItem(DAILY_HISTORY_KEY, JSON.stringify(trimmed));
  } catch {}
}

/**
 * Reads the last N local calendar days of progress history, overlaying liveTodayPlan for today.
 */
export function readDailyProgressHistory(
  days = 7,
  liveTodayPlan?: DailyPlanData | null
): DailyProgressEntry[] {
  const safeDays = Math.max(1, Math.min(30, days));
  let map: Record<string, DailyProgressEntry> = {};
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(DAILY_HISTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          map = parsed as Record<string, DailyProgressEntry>;
        }
      }
    } catch {}
  }

  const todayDate = new Date();
  const todayStr = getLocalDateString(todayDate);
  const result: DailyProgressEntry[] = [];

  for (let i = safeDays - 1; i >= 0; i--) {
    const d = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate() - i);
    const key = getLocalDateString(d);
    if (key === todayStr && liveTodayPlan && liveTodayPlan.date === todayStr) {
      result.push(computePlanMetrics(liveTodayPlan, todayStr));
    } else if (map[key]) {
      result.push(map[key]);
    } else {
      result.push(computePlanMetrics(null, key));
    }
  }

  return result;
}

/**
 * Authoritatively saves the active plan across localStorage, Quiz cache,
 * WelBuddy Scheduler, WelBuddy Tasks, and notifies every mounted hub.
 */
export function saveUnifiedPlan(
  plan: DailyPlanData,
  opts?: {
    goals?: string[];
    coachMessage?: string;
    quizResult?: QuizRoutineResult | null;
    syncToWelBuddy?: boolean;
    isNewDayRollover?: boolean;
  }
): void {
  if (typeof window === "undefined" || !plan) return;

  const normalizedPlan: DailyPlanData = {
    date: plan.date || getLocalDateString(),
    morning: Array.isArray(plan.morning) ? plan.morning : [],
    afternoon: Array.isArray(plan.afternoon) ? plan.afternoon : [],
    evening: Array.isArray(plan.evening) ? plan.evening : [],
  };

  try {
    localStorage.setItem(ACTIVE_PLAN_KEY, JSON.stringify(normalizedPlan));
    recordDailyProgressSnapshot(normalizedPlan);

    if (opts?.goals) {
      localStorage.setItem(ACTIVE_GOALS_KEY, JSON.stringify(opts.goals));
    }
    if (opts?.coachMessage !== undefined) {
      localStorage.setItem(ACTIVE_COACH_MSG_KEY, opts.coachMessage);
    }

    if (opts?.quizResult) {
      localStorage.setItem(QUIZ_COMPLETED_KEY, "1");
      localStorage.setItem(
        QUIZ_RESULT_KEY,
        JSON.stringify({ ...opts.quizResult, dailyPlan: normalizedPlan })
      );
    } else {
      const existingQuizRaw = localStorage.getItem(QUIZ_RESULT_KEY);
      if (existingQuizRaw) {
        try {
          const parsed = JSON.parse(existingQuizRaw) as QuizRoutineResult;
          localStorage.setItem(
            QUIZ_RESULT_KEY,
            JSON.stringify({ ...parsed, dailyPlan: normalizedPlan })
          );
        } catch {}
      }
    }

    if (opts?.syncToWelBuddy !== false) {
      const planBlocks = planToWelBuddyBlocks(normalizedPlan);
      const planIds = new Set(planBlocks.map((b) => b.id));

      // Keep any extra custom/extracted blocks ONLY during same-day updates (not across midnight rollover)
      let preservedCustom: WelBuddyScheduleBlock[] = [];
      if (!opts?.isNewDayRollover) {
        try {
          const prevRaw = localStorage.getItem(WELBUDDY_SCHEDULE_KEY);
          if (prevRaw) {
            const prevParsed = JSON.parse(prevRaw);
            if (Array.isArray(prevParsed) && !isDefaultWelBuddySchedule(prevParsed)) {
              preservedCustom = prevParsed.filter(
                (b: WelBuddyScheduleBlock) =>
                  !planIds.has(b.id) &&
                  !DEFAULT_WELBUDDY_IDS.has(b.id) &&
                  !b.id.startsWith("quiz-") &&
                  !/^[mae]\d+$/.test(b.id)
              );
            }
          }
        } catch {}
      }

      const mergedBlocks = [...planBlocks, ...preservedCustom].sort(
        (a, b) => a.startHour * 60 + a.startMinute - (b.startHour * 60 + b.startMinute)
      );
      localStorage.setItem(WELBUDDY_SCHEDULE_KEY, JSON.stringify(mergedBlocks));
      localStorage.setItem(WELBUDDY_SCHEDULE_DATE_KEY, normalizedPlan.date);

      // Sync ALL tasks from the user's personalized active plan into WelBuddy Tasks
      // (sweeping legacy generic defaults and stale quiz tasks while keeping custom user tasks)
      syncPlanToWelBuddyTasks(normalizedPlan, {
        goals: opts?.goals || readLocalUnifiedPlan().goals,
        replaceStalePlanTasks: true,
      });
      localStorage.setItem(WELBUDDY_TASKS_DATE_KEY, normalizedPlan.date);
    }
  } catch (err) {
    console.warn("[unifiedPlanSync] saveUnifiedPlan warning:", err);
  }

  window.dispatchEvent(new CustomEvent(PLAN_UPDATED_EVENT, { detail: normalizedPlan }));
  window.dispatchEvent(new CustomEvent(WELBUDDY_ROUTINE_EVENT));
}

function updateTaskInPlan(
  plan: DailyPlanData,
  taskId: string,
  completed: boolean
): { updated: DailyPlanData; changed: boolean } {
  let changed = false;
  const mapList = (list: RoutineTask[]) =>
    (Array.isArray(list) ? list : []).map((t) => {
      if (t.id === taskId) {
        if (Boolean(t.completed) !== completed) changed = true;
        return { ...t, completed };
      }
      return t;
    });

  const updated: DailyPlanData = {
    ...plan,
    morning: mapList(plan.morning),
    afternoon: mapList(plan.afternoon),
    evening: mapList(plan.evening),
  };
  return { updated, changed };
}

/**
 * Toggles a task's completion across local active plan, quiz cache, WelBuddy Scheduler,
 * WelBuddy Tasks, and Firestore (when signed in with a profile plan).
 */
export async function toggleUnifiedTaskCompletion(
  taskId: string,
  completed: boolean,
  ctx?: {
    profile?: UserProfile | null;
    updateUserData?: (data: Partial<UserProfile>) => Promise<void>;
  }
): Promise<void> {
  if (typeof window !== "undefined") {
    try {
      const local = readLocalUnifiedPlan();
      if (local.plan) {
        const { updated } = updateTaskInPlan(local.plan, taskId, completed);
        localStorage.setItem(ACTIVE_PLAN_KEY, JSON.stringify(updated));
        recordDailyProgressSnapshot(updated);
        if (local.quizResult) {
          localStorage.setItem(
            QUIZ_RESULT_KEY,
            JSON.stringify({ ...local.quizResult, dailyPlan: updated })
          );
        }
      }

      const schedRaw = localStorage.getItem(WELBUDDY_SCHEDULE_KEY);
      if (schedRaw) {
        const sched = JSON.parse(schedRaw);
        if (Array.isArray(sched)) {
          let schedChanged = false;
          const nextSched = sched.map((b: WelBuddyScheduleBlock) => {
            if (b.id === taskId) {
              schedChanged = true;
              return { ...b, completed };
            }
            return b;
          });
          if (schedChanged) {
            localStorage.setItem(WELBUDDY_SCHEDULE_KEY, JSON.stringify(nextSched));
            window.dispatchEvent(new CustomEvent(WELBUDDY_ROUTINE_EVENT));
          }
        }
      }

      syncRoutineCompletionToWelBuddy(taskId, completed);
      window.dispatchEvent(new CustomEvent(PLAN_UPDATED_EVENT));
    } catch (err) {
      console.warn("[unifiedPlanSync] local toggle warning:", err);
    }
  }

  if (ctx?.profile?.dailyPlan && ctx?.updateUserData) {
    const { updated, changed } = updateTaskInPlan(
      ctx.profile.dailyPlan,
      taskId,
      completed
    );
    if (changed) {
      await ctx.updateUserData({ dailyPlan: updated });
    }
  }
}

/**
 * Derives the user's primary psychological focus theme from Quiz, goals, and plan.
 */
export function deriveFocusTheme(
  goals: string[],
  quizResult: QuizRoutineResult | null,
  plan: DailyPlanData | null
): FocusTheme {
  if (quizResult?.summary) {
    const { goalIdx, q } = quizResult.summary;
    if (goalIdx === 1) return "detox";
    if (goalIdx === 2) return "habits";
    if (goalIdx === 3) return "energy";
    if ((q?.[5] ?? 2) >= 3 && goalIdx !== 0) return "sleep";
    return "focus";
  }

  const g = goals.map((x) => x.toLowerCase()).join(" ");
  if (/dopamine\s*detox|detox|screen|scroll/.test(g)) return "detox";
  if (/sleep|stress|calm|recover/.test(g)) return "sleep";
  if (/fitness|posture|nutrition|energy|health/.test(g)) return "energy";
  if (/habit|consistency|routine/.test(g)) return "habits";

  if (plan) {
    const allText = [...plan.morning, ...plan.afternoon, ...plan.evening]
      .map((t) => `${t.title} ${t.desc}`)
      .join(" ")
      .toLowerCase();
    if (/detox|screen|phone-free/.test(allText)) return "detox";
    if (/sleep|melatonin|digital sunset/.test(allText)) return "sleep";
  }

  return "focus";
}

const THEME_KEYWORDS: Record<FocusTheme, RegExp> = {
  focus: /focus|attention|mind|clarity|present|work|concentrat|deep|thought|discipline|purpose|effort/i,
  detox: /silence|still|calm|peace|free|less|simple|control|let go|pause|quiet|restraint|aware/i,
  habits: /habit|daily|small|step|persist|consist|begin|action|repeat|routine|practice|discipline|today/i,
  sleep: /rest|peace|sleep|calm|night|breathe|gentle|heal|quiet|ease|slow|still|balance|renew/i,
  energy: /energy|strength|body|vital|power|move|health|strong|alive|growth|potential|resilien|endure/i,
};

export function scoreQuoteForTheme(quoteText: string, theme: FocusTheme): number {
  const re = THEME_KEYWORDS[theme];
  const matches = quoteText.match(new RegExp(re.source, "gi"));
  return matches ? matches.length : 0;
}

/**
 * Reactive hook providing a single source of truth for the user's active WelGPT Plan
 * across Home, Routine, WelBuddy, Sensei, Meditation Hub, and Inspirational Quotes.
 */
export function useUnifiedPlan(): UnifiedPlanSnapshot & {
  toggleTask: (taskId: string, completed: boolean) => Promise<void>;
  applyPlan: (
    plan: DailyPlanData,
    opts?: { goals?: string[]; coachMessage?: string; quizResult?: QuizRoutineResult | null }
  ) => Promise<void>;
  hydrated: boolean;
} {
  const { user, profile, updateUserData } = useAuth();
  const [localVersion, setLocalVersion] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const [dayKey, setDayKey] = useState(() => (typeof window !== "undefined" ? getLocalDateString() : ""));

  useEffect(() => {
    queueMicrotask(() => {
      setHydrated(true);
      setDayKey(getLocalDateString());
    });
    const bump = () => setLocalVersion((v) => v + 1);
    const checkDay = () => {
      const current = getLocalDateString();
      setDayKey((prev) => (prev !== current ? current : prev));
    };
    const onVis = () => {
      if (document.visibilityState === "visible") checkDay();
    };
    window.addEventListener(PLAN_UPDATED_EVENT, bump);
    window.addEventListener(WELBUDDY_ROUTINE_EVENT, bump);
    window.addEventListener("storage", bump);
    window.addEventListener("focus", checkDay);
    document.addEventListener("visibilitychange", onVis);
    const midnightTimer = setInterval(checkDay, 60_000);
    return () => {
      clearInterval(midnightTimer);
      window.removeEventListener(PLAN_UPDATED_EVENT, bump);
      window.removeEventListener(WELBUDDY_ROUTINE_EVENT, bump);
      window.removeEventListener("storage", bump);
      window.removeEventListener("focus", checkDay);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const snapshot = useMemo<UnifiedPlanSnapshot>(() => {
    const local = hydrated
      ? readLocalUnifiedPlan()
      : { plan: null, quizResult: null, goals: [], coachMessage: "" };

    // Use localVersion as explicit refresh marker when localStorage changes
    void localVersion;

    const today = dayKey || (hydrated ? getLocalDateString() : "");
    let plan: DailyPlanData | null = null;
    let source: UnifiedPlanSnapshot["source"] = "none";

    if (profile?.dailyPlan?.date) {
      // Never let a stale Firestore snapshot override a freshly rolled-over local plan for today
      if (profile.dailyPlan.date === today) {
        plan = profile.dailyPlan;
        source = "profile";
      } else if (local.plan?.date === today) {
        plan = local.plan;
        source = "profile";
      } else {
        plan = profile.dailyPlan;
        source = "profile";
      }
    } else if (local.plan?.date) {
      plan = local.plan;
      source = local.quizResult?.dailyPlan?.date ? "quiz" : "local";
    } else if (local.quizResult?.dailyPlan?.date) {
      plan = local.quizResult.dailyPlan;
      source = "quiz";
    }

    const goals =
      profile?.goals && profile.goals.length > 0
        ? profile.goals
        : local.goals.length > 0
        ? local.goals
        : local.quizResult?.goals || [];

    const coachMessage =
      profile?.coachMessage ||
      local.coachMessage ||
      local.quizResult?.coachMessage ||
      "";

    const allTasks: TaggedPlanTask[] = [];
    if (plan) {
      (["morning", "afternoon", "evening"] as const).forEach((period) => {
        const list = Array.isArray(plan[period]) ? plan[period] : [];
        list.forEach((task) => {
          allTasks.push({
            ...task,
            period,
            hubLink: classifyPlanTask(task),
          });
        });
      });
    }

    const completedCount = allTasks.filter((t) => Boolean(t.completed)).length;
    const totalCount = allTasks.length;
    const progressPercent =
      totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
    const nextPendingTask = allTasks.find((t) => !t.completed) || null;
    const focusTheme = deriveFocusTheme(goals, local.quizResult, plan);

    return {
      plan,
      quizResult: local.quizResult,
      goals,
      coachMessage,
      focusTheme,
      focusThemeLabel: FOCUS_THEME_LABELS[focusTheme],
      allTasks,
      nextPendingTask,
      progressPercent,
      completedCount,
      totalCount,
      source,
    };
  }, [hydrated, localVersion, dayKey, profile?.dailyPlan, profile?.goals, profile?.coachMessage]);

  const toggleTask = useCallback(
    async (taskId: string, completed: boolean) => {
      await toggleUnifiedTaskCompletion(taskId, completed, {
        profile,
        updateUserData,
      });
    },
    [profile, updateUserData]
  );

  const applyPlan = useCallback(
    async (
      plan: DailyPlanData,
      opts?: {
        goals?: string[];
        coachMessage?: string;
        quizResult?: QuizRoutineResult | null;
      }
    ) => {
      saveUnifiedPlan(plan, opts);
      if (user) {
        await updateUserData({
          dailyPlan: plan,
          ...(opts?.goals ? { goals: opts.goals } : {}),
          ...(opts?.coachMessage !== undefined ? { coachMessage: opts.coachMessage } : {}),
        });
      }
    },
    [user, updateUserData]
  );

  // Automatic local-date daily rollover across EVERY page (Home, Routine, WelBuddy, Sensei, Meditation)
  // Works for signed-in Firestore users AND guest/quiz/localStorage users!
  useEffect(() => {
    if (!hydrated || !snapshot.plan || !dayKey) return;

    // If local plan is already today, push it to Firestore if Firestore still lags behind
    if (snapshot.plan.date === dayKey) {
      if (user && profile?.dailyPlan?.date && profile.dailyPlan.date !== dayKey) {
        updateUserData({ dailyPlan: snapshot.plan }).catch(() => {});
      }
      return;
    }

    // Archive yesterday's final completion before resetting checkmarks
    recordDailyProgressSnapshot(snapshot.plan);

    const {
      plan: refreshed,
      completedYesterday,
      totalYesterday,
      missedTitles,
    } = resetPlanForNewDay(snapshot.plan, dayKey);
    const prevDate = snapshot.plan.date;
    const rolloverNote =
      missedTitles.length > 0
        ? `Welcome back — you missed ${missedTitles.length} task${missedTitles.length === 1 ? "" : "s"} yesterday (${completedYesterday}/${totalYesterday} done). Your routine is refreshed for today!`
        : completedYesterday > 0
        ? `New day ready (${completedYesterday}/${totalYesterday} completed yesterday) — your routine has been refreshed for today!`
        : `New day ready — your routine has been refreshed for today!`;

    saveUnifiedPlan(refreshed, {
      goals: snapshot.goals,
      coachMessage: rolloverNote,
      syncToWelBuddy: true,
      isNewDayRollover: true,
    });
    if (missedTitles.length > 0) {
      saveMissedTasksNotice({
        date: dayKey,
        previousDate: prevDate,
        missedTitles,
        completedYesterday,
        totalYesterday,
        dismissed: false,
      });
    }
    resetRoutineSyncedTasksCompletion();
    try {
      localStorage.setItem(WELBUDDY_TASKS_DATE_KEY, dayKey);
    } catch {}

    if (user && snapshot.source === "profile") {
      updateUserData({
        dailyPlan: refreshed,
        coachMessage: rolloverNote,
      }).catch(() => {});
    }

    try {
      window.dispatchEvent(
        new CustomEvent(DAILY_ROLLOVER_EVENT, {
          detail: {
            previousDate: prevDate,
            today: dayKey,
            completedYesterday,
            totalYesterday,
            message: rolloverNote,
          },
        })
      );
    } catch {}
  }, [hydrated, dayKey, snapshot.plan, snapshot.goals, snapshot.source, profile?.dailyPlan?.date, user, updateUserData]);

  return { ...snapshot, toggleTask, applyPlan, hydrated };
}
