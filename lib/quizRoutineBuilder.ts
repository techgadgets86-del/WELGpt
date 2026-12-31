import type { RoutineTask } from "./AuthContext";

export const QUIZ_COMPLETED_KEY = "welgpt_quiz_completed";
export const QUIZ_RESULT_KEY = "welgpt_quiz_result";
export const QUIZ_URL = "/quiz";

export type ScheduleStyle = "early" | "standard" | "late";

export const QUIZ_GOAL_OPTIONS = [
  { id: "Focus", label: "Deep Focus", icon: "🎯", desc: "Sustain 45–90m uninterrupted flow blocks" },
  { id: "Dopamine Detox", label: "Dopamine Detox", icon: "🛑", desc: "Break scrolling & reset brain clarity" },
  { id: "Better Sleep", label: "Better Sleep", icon: "🌙", desc: "Fall asleep faster & wake restored" },
  { id: "Less Stress", label: "Less Stress", icon: "🧘", desc: "Calm racing thoughts & lower cortisol" },
  { id: "Better Fitness", label: "Fitness & Energy", icon: "💪", desc: "Build strength, cardio & stamina" },
  { id: "Posture", label: "Posture & Spine", icon: "🦴", desc: "Undo desk hunch & relieve tension" },
  { id: "Nutrition", label: "Clean Nutrition", icon: "🥗", desc: "Eliminate brain fog & energy crashes" },
  { id: "Better Habits", label: "Daily Habits", icon: "🔥", desc: "Lock in streaks without burnout" },
] as const;

const ALLOWED_GOAL_IDS = new Set<string>(QUIZ_GOAL_OPTIONS.map((g) => g.id));

export const SCHEDULE_STYLE_OPTIONS: Array<{
  id: ScheduleStyle;
  label: string;
  wakeTime: string;
  desc: string;
}> = [
  { id: "early", label: "Early Bird", wakeTime: "6:30 AM", desc: "Front-load deep work early" },
  { id: "standard", label: "Standard", wakeTime: "7:15 AM", desc: "Balanced circadian rhythm" },
  { id: "late", label: "Late Start", wakeTime: "8:00 AM", desc: "Gentle ramp & later peak" },
];

const SCHEDULE_SLOTS: Record<
  ScheduleStyle,
  {
    m1: string;
    m2: string;
    m3: string;
    a1: string;
    a2: string;
    a3: string;
    e1: string;
    e2: string;
  }
> = {
  early: {
    m1: "06:30 AM",
    m2: "07:45 AM",
    m3: "09:30 AM",
    a1: "12:30 PM",
    a2: "01:45 PM",
    a3: "04:00 PM",
    e1: "08:00 PM",
    e2: "09:00 PM",
  },
  standard: {
    m1: "07:15 AM",
    m2: "08:30 AM",
    m3: "10:15 AM",
    a1: "01:15 PM",
    a2: "02:30 PM",
    a3: "04:30 PM",
    e1: "08:30 PM",
    e2: "09:30 PM",
  },
  late: {
    m1: "08:00 AM",
    m2: "09:15 AM",
    m3: "11:00 AM",
    a1: "01:45 PM",
    a2: "03:00 PM",
    a3: "05:00 PM",
    e1: "09:00 PM",
    e2: "10:00 PM",
  },
};

export interface QuizPayload {
  age: number;
  frag: number;
  reclaim: string;
  q: number[];
  goalIdx: number;
  auditId?: string;
  selectedGoals?: string[];
  opts?: number[]; // exact selected option index (0-3) for Q1..Q10
  scheduleStyle?: ScheduleStyle;
}

export interface QuizRoutineResult {
  dailyPlan: {
    date: string;
    morning: RoutineTask[];
    afternoon: RoutineTask[];
    evening: RoutineTask[];
  };
  goals: string[];
  coachMessage: string;
  summary: QuizPayload;
  personaTitle?: string;
  planSignature?: string;
  scheduleStyle?: ScheduleStyle;
}

function sanitizeGoalsList(raw: string[] | undefined): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    const cleaned = String(item || "").trim();
    if (!cleaned) continue;
    // Match canonical casing when possible
    const canonical = Array.from(ALLOWED_GOAL_IDS).find(
      (id) => id.toLowerCase() === cleaned.toLowerCase()
    );
    const finalVal = canonical || cleaned.slice(0, 40);
    if (!seen.has(finalVal)) {
      seen.add(finalVal);
      result.push(finalVal);
    }
    if (result.length >= 8) break;
  }
  return result;
}

/**
 * Parse ?quiz=done query params returned from https://welgpt.space/quiz/ or /quiz.
 * 100% backward-compatible with legacy URLs that only send age, frag, reclaim, q, goal.
 */
export function parseQuizParamsFromSearch(search: string): QuizPayload | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  if (params.get("quiz") !== "done") return null;

  const rawAge = Number(params.get("age"));
  const rawFrag = Number(params.get("frag"));
  const rawGoal = Number(params.get("goal"));
  const reclaim = params.get("reclaim") || "2.4";
  const auditId = params.get("auditId") || undefined;

  const parsedWeights = (params.get("q") || "")
    .split(",")
    .map((n) => Number(n.trim()))
    .map((n) => (Number.isFinite(n) && n >= 1 && n <= 4 ? n : 2));

  const q = Array.from({ length: 10 }, (_, idx) => parsedWeights[idx] ?? 2);

  const rawGoals = params.get("goals");
  const selectedGoals = rawGoals
    ? sanitizeGoalsList(rawGoals.split(",").map((g) => decodeURIComponent(g.trim())))
    : undefined;

  const rawOpts = params.get("opts");
  let opts: number[] | undefined;
  if (rawOpts) {
    const parsedOpts = rawOpts
      .split(",")
      .map((n) => Number(n.trim()))
      .map((n) => (Number.isFinite(n) && n >= 0 && n <= 3 ? Math.round(n) : -1));
    if (parsedOpts.some((v) => v >= 0)) {
      opts = Array.from({ length: 10 }, (_, idx) =>
        parsedOpts[idx] !== undefined && parsedOpts[idx] >= 0 ? parsedOpts[idx] : 0
      );
    }
  }

  const rawSched = params.get("sched");
  const scheduleStyle: ScheduleStyle | undefined =
    rawSched === "early" || rawSched === "standard" || rawSched === "late"
      ? rawSched
      : undefined;

  return {
    age: Number.isFinite(rawAge) && rawAge > 0 ? Math.min(80, Math.max(18, rawAge)) : 34,
    frag: Number.isFinite(rawFrag) && rawFrag > 0 ? Math.min(100, Math.max(10, rawFrag)) : 68,
    reclaim,
    q,
    goalIdx: Number.isFinite(rawGoal) && rawGoal >= 0 && rawGoal <= 3 ? rawGoal : 0,
    auditId,
    ...(selectedGoals && selectedGoals.length > 0 ? { selectedGoals } : {}),
    ...(opts ? { opts } : {}),
    ...(scheduleStyle ? { scheduleStyle } : {}),
  };
}

function getLocalTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function inferScheduleStyle(payload: QuizPayload): ScheduleStyle {
  if (payload.scheduleStyle) return payload.scheduleStyle;
  const q2Morning = payload.q[1] ?? 2;
  const q6Sleep = payload.q[5] ?? 2;
  const q2Opt = payload.opts?.[1];

  if ((q2Opt === 1 || q2Morning >= 3) && q6Sleep >= 4) {
    return "late";
  }
  if (q2Morning === 1 && q6Sleep <= 2) {
    return "early";
  }
  return "standard";
}

function derivePersonaTitle(goalIdx: number, goals: string[], q: number[]): string {
  const has = (g: string) => goals.includes(g);
  if (goalIdx === 1 || (has("Dopamine Detox") && !has("Focus"))) {
    return has("Better Sleep") ? "Dopamine & Sleep Reset" : "Dopamine Detox Reset";
  }
  if (goalIdx === 2) {
    return (q[4] ?? 2) >= 3 ? "Keystone Habit Architect" : "Unbreakable Routine Builder";
  }
  if (goalIdx === 3) {
    if (has("Posture") && has("Better Fitness")) return "Mind-Body & Posture Peak";
    if (has("Nutrition")) return "Metabolic Clarity & Fuel";
    return "Mind-Body Peak Protocol";
  }
  if (has("Better Sleep") && has("Less Stress") && (q[5] ?? 2) >= 3) {
    return "Sleep & Nervous System Reset";
  }
  if (has("Less Stress")) return "Calm Deep Focus Protocol";
  return "Deep Focus Rebuilder";
}

function buildGoalTaskTemplate(
  goal: string,
  id: string,
  time: string
): RoutineTask {
  switch (goal) {
    case "Posture":
      return {
        id,
        time,
        title: "10-Min Dead-Hang & Thoracic Spine Decompression",
        desc: "Undo desk hunch with shoulder wall slides, chin tucks, and slow spinal decompression mobility.",
        goalTag: "Posture",
        completed: false,
      };
    case "Better Fitness":
      return {
        id,
        time,
        title: "25-Min Sensei Strength & Zone 2 Conditioning",
        desc: "Bodyweight calisthenics or brisk Zone 2 cardio to elevate BDNF, stamina, and baseline energy.",
        goalTag: "Better Fitness",
        completed: false,
      };
    case "Nutrition":
      return {
        id,
        time,
        title: "Low-Glycemic Protein & Hydration Fog-Blocker",
        desc: "Pair 30g protein, fiber, and 400ml water to eliminate post-meal brain fog and glucose crashes.",
        goalTag: "Nutrition",
        completed: false,
      };
    case "Less Stress":
      return {
        id,
        time,
        title: "5-Min Physiological Sigh & Cortisol Calm Check",
        desc: "Double-inhale nasal sighs with long exhales to shift quickly back into parasympathetic calm.",
        goalTag: "Less Stress",
        completed: false,
      };
    case "Dopamine Detox":
      return {
        id,
        time,
        title: "40-Min Mid-Day Feed Fast & Single-Task Block",
        desc: "Step away from short-form feeds and notifications to protect tonic dopamine receptors.",
        goalTag: "Dopamine Detox",
        completed: false,
      };
    case "Better Sleep":
      return {
        id,
        time,
        title: "10-Min Mid-Day Caffeine Cutoff & Sunlight Cue",
        desc: "Stop caffeine 8 hours before bed and grab brief outdoor daylight to anchor nighttime melatonin.",
        goalTag: "Better Sleep",
        completed: false,
      };
    case "Better Habits":
      return {
        id,
        time,
        title: "5-Min Mid-Day WelBuddy Accountability Check-In",
        desc: "Review today's active priorities and lock in one frictionless 2-minute cue win.",
        goalTag: "Better Habits",
        completed: false,
      };
    default:
      return {
        id,
        time,
        title: "45-Min Single-Tab Deep Focus Sprint",
        desc: "Pick one high-leverage priority, close background tabs, and work uninterrupted.",
        goalTag: "Focus",
        completed: false,
      };
  }
}

/**
 * Deterministically generate a genuinely unique 3-block daily routine from the user's quiz scores,
 * exact option choices, wake-up rhythm, and selected goals.
 */
export function buildRoutineFromQuiz(payload: QuizPayload): QuizRoutineResult {
  const { age, frag, reclaim, q, goalIdx, opts } = payload;
  const today = getLocalTodayStr();

  const q1Screen = q[0] ?? 2;
  const q2Morning = q[1] ?? 2;
  const q3DeepWork = q[2] ?? 2;
  const q4Crash = q[3] ?? 2;
  const q5Streaks = q[4] ?? 2;
  const q6Sleep = q[5] ?? 2;
  const q7Nutrition = q[6] ?? 2;
  const q8Accountability = q[7] ?? 2;
  const q10Commitment = q[9] ?? 2;

  const scheduleStyle = inferScheduleStyle(payload);
  const slots = SCHEDULE_SLOTS[scheduleStyle];

  // 1. Resolve User Goals
  const explicitGoals = sanitizeGoalsList(payload.selectedGoals);
  const goalsSet = new Set<string>(explicitGoals);

  // Ensure primary breakthrough goal from Q9 (goalIdx) is represented
  if (goalIdx === 1) goalsSet.add("Dopamine Detox");
  else if (goalIdx === 2) goalsSet.add("Better Habits");
  else if (goalIdx === 3) {
    if (!goalsSet.has("Posture") && !goalsSet.has("Nutrition")) {
      goalsSet.add("Better Fitness");
    }
    if (q7Nutrition >= 3) goalsSet.add("Nutrition");
  } else {
    goalsSet.add("Focus");
  }

  // When no explicit multi-goals came from the URL (legacy external quiz), derive rich goals from severity
  if (explicitGoals.length === 0) {
    if (q1Screen >= 3) goalsSet.add("Dopamine Detox");
    if (q6Sleep >= 3) goalsSet.add("Better Sleep");
    if (q4Crash >= 3 || q2Morning >= 3) goalsSet.add("Less Stress");
    if (q7Nutrition >= 3 || goalIdx === 3) goalsSet.add("Nutrition");
    if (q5Streaks >= 3 || q8Accountability >= 3) goalsSet.add("Better Habits");
    if (q3DeepWork >= 3) goalsSet.add("Focus");
    if (goalsSet.size === 1) goalsSet.add("Better Habits");
  }

  const goals = Array.from(goalsSet);
  const hasGoal = (g: string) => goalsSet.has(g);
  const coveredGoals = new Set<string>();
  const trackGoal = (task: RoutineTask): RoutineTask => {
    if (task.goalTag) coveredGoals.add(task.goalTag);
    return task;
  };

  // 2. Morning Block (2–3 distinct tasks)
  let morningTask1: RoutineTask;
  const q2Opt = opts?.[1];
  if (q2Opt === 0 || (q2Opt === undefined && q2Morning === 4)) {
    morningTask1 = {
      id: "quiz-m1",
      time: slots.m1,
      title: "Zero-Phone 15-Min Morning Sunlight Anchor",
      desc: "Hydrate and step outside before touching feeds to stabilize morning cortisol and tonic dopamine.",
      goalTag: "Dopamine Detox",
      completed: false,
    };
  } else if (q2Opt === 1 || (q2Opt === undefined && q2Morning === 3)) {
    morningTask1 = {
      id: "quiz-m1",
      time: slots.m1,
      title: "Cold Water Face Splash & 15-Min Cortisol Sunlight Reset",
      desc: "Clear sleep inertia fast with cool water, electrolytes, and outdoor light to lock tonight's melatonin timer.",
      goalTag: "Better Sleep",
      completed: false,
    };
  } else if (q2Opt === 2 || (q2Opt === undefined && q2Morning === 1)) {
    morningTask1 = {
      id: "quiz-m1",
      time: slots.m1,
      title: "500ml Electrolyte & Optic-Flow Priming (10m)",
      desc: "Reinforce your strong morning baseline with hydration and brisk outdoor optic flow.",
      goalTag: "Better Habits",
      completed: false,
    };
  } else {
    morningTask1 = {
      id: "quiz-m1",
      time: slots.m1,
      title: "Zero-Decision 10-Min Wake-Up Anchor (Water + Light)",
      desc: "Follow the exact same first step every morning—water + natural light—to remove morning friction.",
      goalTag: "Better Habits",
      completed: false,
    };
  }
  trackGoal(morningTask1);

  let morningTask2: RoutineTask;
  if (goalIdx === 1) {
    morningTask2 =
      q1Screen >= 3
        ? {
            id: "quiz-m2",
            time: slots.m2,
            title: "60-Min Grayscale Phone-Lock Detox Block",
            desc: "Keep your phone in another room in grayscale during your first block to resensitize D2 focus receptors.",
            goalTag: "Dopamine Detox",
            completed: false,
          }
        : {
            id: "quiz-m2",
            time: slots.m2,
            title: "45-Min Low-Stimulation Analog Focus Block",
            desc: "Start with paper, single-window work, and zero notifications to lock in calm cognitive clarity.",
            goalTag: "Dopamine Detox",
            completed: false,
          };
  } else if (goalIdx === 2) {
    morningTask2 =
      q5Streaks >= 3
        ? {
            id: "quiz-m2",
            time: slots.m2,
            title: "15-Min Tiny Keystone Habit Stack (Zero-Guilt Win)",
            desc: "Pair one effortless starter habit directly after morning water to eliminate the all-or-nothing trap.",
            goalTag: "Better Habits",
            completed: false,
          }
        : {
            id: "quiz-m2",
            time: slots.m2,
            title: "25-Min Core Habit Anchor Stack",
            desc: "Stack your top daily priority immediately after your morning anchor so discipline runs on autopilot.",
            goalTag: "Better Habits",
            completed: false,
          };
  } else if (goalIdx === 3) {
    morningTask2 = hasGoal("Posture")
      ? {
          id: "quiz-m2",
          time: slots.m2,
          title: "20-Min Kinetic Mobility & Spine Decompression Flow",
          desc: "Open thoracic spine, hips, and shoulders before sitting down to restore posture and energy.",
          goalTag: "Posture",
          completed: false,
        }
      : {
          id: "quiz-m2",
          time: slots.m2,
          title: "25-Min Zone 2 Cardio & High-Protein Fuel Stack",
          desc: "Elevate blood flow and cerebral oxygenation, followed by slow-release protein to prevent brain fog.",
          goalTag: "Better Fitness",
          completed: false,
        };
  } else {
    if (q3DeepWork === 4) {
      morningTask2 = {
        id: "quiz-m2",
        time: slots.m2,
        title: "25-Min Frictionless Focus Ramp (Zero Tab-Switching)",
        desc: "Rebuild your prefrontal attention span cleanly with one short, single-tab sprint—no overwhelm.",
        goalTag: "Focus",
        completed: false,
      };
    } else if (q3DeepWork === 3) {
      morningTask2 = {
        id: "quiz-m2",
        time: slots.m2,
        title: "45-Min Single-Tab Deep Work Sprint",
        desc: "Push past the 20-minute drift wall with notifications off and one clearly defined outcome.",
        goalTag: "Focus",
        completed: false,
      };
    } else {
      morningTask2 = {
        id: "quiz-m2",
        time: slots.m2,
        title: "90-Min Ultradian Deep Work Sprint",
        desc: "Harness peak morning neurochemistry for deep, uninterrupted execution with zero distractions.",
        goalTag: "Focus",
        completed: false,
      };
    }
  }
  trackGoal(morningTask2);

  const morning: RoutineTask[] = [morningTask1, morningTask2];

  // Optional 3rd morning task for an additional morning-friendly explicit goal not yet covered
  const morningCandidates: Array<{ goal: string; task: RoutineTask }> = [
    {
      goal: "Posture",
      task: {
        id: "quiz-m3",
        time: slots.m3,
        title: "10-Min Desk Posture & Thoracic Mobility Reset",
        desc: "Chin tucks, scapular squeezes, and chest openers to lock upright spinal alignment.",
        goalTag: "Posture",
        completed: false,
      },
    },
    {
      goal: "Nutrition",
      task: {
        id: "quiz-m3",
        time: slots.m3,
        title: "High-Protein Anti-Fog Breakfast Protocol",
        desc: "30g protein + healthy fats and hydration to stabilize dopamine and prevent mid-morning slump.",
        goalTag: "Nutrition",
        completed: false,
      },
    },
    {
      goal: "Better Fitness",
      task: {
        id: "quiz-m3",
        time: slots.m3,
        title: "20-Min Morning Strength & Calisthenics Activation",
        desc: "Quick compound bodyweight circuit to trigger alertness, posture drive, and metabolic momentum.",
        goalTag: "Better Fitness",
        completed: false,
      },
    },
    {
      goal: "Less Stress",
      task: {
        id: "quiz-m3",
        time: slots.m3,
        title: "5-Min Physiological Sigh & Cortisol Calm Check",
        desc: "Release morning tension with 3 sets of double-inhale sighs before stepping into busy tasks.",
        goalTag: "Less Stress",
        completed: false,
      },
    },
  ];
  for (const cand of morningCandidates) {
    if (explicitGoals.includes(cand.goal) && !coveredGoals.has(cand.goal)) {
      morning.push(trackGoal(cand.task));
      break;
    }
  }

  // 3. Afternoon Block (2–3 distinct tasks)
  let afternoonTask1: RoutineTask;
  if (q4Crash === 4) {
    afternoonTask1 = {
      id: "quiz-a1",
      time: slots.a1,
      title: "15-Min Guided NSDR Dopamine Reboot (Zero Caffeine)",
      desc: "Non-Sleep Deep Rest restores striatal dopamine and wipes out severe afternoon crashes naturally.",
      goalTag: "Less Stress",
      completed: false,
    };
  } else if (q4Crash === 3) {
    afternoonTask1 = {
      id: "quiz-a1",
      time: slots.a1,
      title: "10-Min NSDR & Vagus Breathwork Energy Reset",
      desc: "Quick nervous system recovery audio to clear adenosine fog and restore calm afternoon drive.",
      goalTag: "Less Stress",
      completed: false,
    };
  } else if (hasGoal("Better Fitness") && !coveredGoals.has("Better Fitness")) {
    afternoonTask1 = {
      id: "quiz-a1",
      time: slots.a1,
      title: "25-Min Sensei Strength or Zone 2 Conditioning",
      desc: "Mid-day training block to spike BDNF, sharpen afternoon cognition, and build lasting stamina.",
      goalTag: "Better Fitness",
      completed: false,
    };
  } else {
    afternoonTask1 = {
      id: "quiz-a1",
      time: slots.a1,
      title: "20-Min Screen-Free Sunlight Recovery Walk",
      desc: "Outdoor movement away from screens clears adenosine and resets visual and cognitive alertness.",
      goalTag: "Focus",
      completed: false,
    };
  }
  trackGoal(afternoonTask1);

  let afternoonTask2: RoutineTask;
  if ((hasGoal("Nutrition") || q7Nutrition >= 3) && !coveredGoals.has("Nutrition")) {
    afternoonTask2 = {
      id: "quiz-a2",
      time: slots.a2,
      title: "Low-Glycemic Protein & Hydration Fog-Blocker",
      desc: "Prioritize slow-release protein, fiber, and water to eliminate post-meal sluggishness and cravings.",
      goalTag: "Nutrition",
      completed: false,
    };
  } else if (hasGoal("Posture") && !coveredGoals.has("Posture")) {
    afternoonTask2 = {
      id: "quiz-a2",
      time: slots.a2,
      title: "10-Min Dead-Hang & Thoracic Spine Decompression",
      desc: "Decompress lumbar and cervical tension mid-day to undo screen slouching and restore breathing depth.",
      goalTag: "Posture",
      completed: false,
    };
  } else if (hasGoal("Better Fitness") && !coveredGoals.has("Better Fitness")) {
    afternoonTask2 = {
      id: "quiz-a2",
      time: slots.a2,
      title: "25-Min Calisthenics / Anaerobic Threshold Session",
      desc: "High-return bodyweight strength or cardio intervals calibrated to elevate energy and resilience.",
      goalTag: "Better Fitness",
      completed: false,
    };
  } else if (hasGoal("Dopamine Detox") || q1Screen >= 3) {
    afternoonTask2 = {
      id: "quiz-a2",
      time: slots.a2,
      title: "40-Min Mid-Day Feed Fast & Single-Task Block",
      desc: "Stay off endless-scroll apps during the afternoon dip and complete one concrete priority.",
      goalTag: "Dopamine Detox",
      completed: false,
    };
  } else if (goalIdx === 2) {
    afternoonTask2 = {
      id: "quiz-a2",
      time: slots.a2,
      title: "15-Min Afternoon Habit Friction Audit & Reset",
      desc: "Remove one friction point blocking tomorrow's streak and knock out your smallest pending win.",
      goalTag: "Better Habits",
      completed: false,
    };
  } else {
    afternoonTask2 = {
      id: "quiz-a2",
      time: slots.a2,
      title: "45-Min Deep Execution Block #2",
      desc: "Lock in your second high-leverage sprint before transitioning out of peak daytime hours.",
      goalTag: "Focus",
      completed: false,
    };
  }
  trackGoal(afternoonTask2);

  const afternoon: RoutineTask[] = [afternoonTask1, afternoonTask2];

  // Optional 3rd afternoon task: guarantee every explicitly selected non-evening goal appears,
  // or add WelBuddy accountability check-in when Q8 shows high willpower-reliance or Q10 max commitment.
  const remainingGoal = explicitGoals.find(
    (g) => g !== "Better Sleep" && !coveredGoals.has(g)
  );
  if (remainingGoal) {
    afternoon.push(trackGoal(buildGoalTaskTemplate(remainingGoal, "quiz-a3", slots.a3)));
  } else if (q8Accountability >= 3 || q10Commitment === 1) {
    afternoon.push(
      trackGoal({
        id: "quiz-a3",
        time: slots.a3,
        title: "5-Min Mid-Day WelBuddy Accountability Check-In",
        desc: "Willpower fades by afternoon—check off completed wins and lock in your next effortless cue.",
        goalTag: "Better Habits",
        completed: false,
      })
    );
  }

  // 4. Evening Block (2 distinct tasks)
  let eveningTask1: RoutineTask;
  const q6Opt = opts?.[5];
  if (q6Opt === 0 || (hasGoal("Less Stress") && q6Sleep >= 3)) {
    eveningTask1 = {
      id: "quiz-e1",
      time: slots.e1,
      title: "10-Min Racing-Thought Brain Dump & Vagus Sighs",
      desc: "Offload tomorrow's open loops onto paper and run 5 slow sighs so your mind shuts down cleanly.",
      goalTag: "Less Stress",
      completed: false,
    };
  } else if (q6Opt === 1 || (hasGoal("Dopamine Detox") && q1Screen >= 3)) {
    eveningTask1 = {
      id: "quiz-e1",
      time: slots.e1,
      title: "Digital Sunset: Charge Phone Outside Bedroom",
      desc: "End late-night dopamine scrolling by docking your phone away from bed 60 mins before sleep.",
      goalTag: "Dopamine Detox",
      completed: false,
    };
  } else if (q6Sleep >= 3 || hasGoal("Better Sleep")) {
    eveningTask1 = {
      id: "quiz-e1",
      time: slots.e1,
      title: "60-Min Blue-Light Cutoff & Melatonin Dimming",
      desc: "Switch overhead lights low and screens warm/off 60 minutes before bed to unlock deep melatonin.",
      goalTag: "Better Sleep",
      completed: false,
    };
  } else {
    eveningTask1 = {
      id: "quiz-e1",
      time: slots.e1,
      title: "10-Min Evening Decompression & Tomorrow's Top 3",
      desc: "Write down tomorrow's top 3 priorities so your nervous system exits work mode cleanly.",
      goalTag: "Focus",
      completed: false,
    };
  }
  trackGoal(eveningTask1);

  let eveningTask2: RoutineTask;
  if (q5Streaks >= 3) {
    eveningTask2 = {
      id: "quiz-e2",
      time: slots.e2,
      title: "2-Min Never-Miss-Twice Win Log (Anti-Guilt Reset)",
      desc: "Log one win you completed today to wire basal ganglia consistency with zero perfectionism.",
      goalTag: "Better Habits",
      completed: false,
    };
  } else if (hasGoal("Better Sleep") || q6Sleep >= 3) {
    eveningTask2 = {
      id: "quiz-e2",
      time: slots.e2,
      title: "15-Min 528Hz Deep Sleep Wind-Down & Cool Room Stack",
      desc: "Drop room temperature, breathe slowly, and listen to 528Hz wind-down for restorative sleep architecture.",
      goalTag: "Better Sleep",
      completed: false,
    };
  } else if (goalIdx === 2) {
    eveningTask2 = {
      id: "quiz-e2",
      time: slots.e2,
      title: "5-Min Tomorrow Morning Cue & Environment Setup",
      desc: "Stage water, workspace, or workout gear tonight so tomorrow's routine starts on autopilot.",
      goalTag: "Better Habits",
      completed: false,
    };
  } else {
    eveningTask2 = {
      id: "quiz-e2",
      time: slots.e2,
      title: "10-Min Glymphatic Wind-Down & Slow Nasal Breathing",
      desc: "Long exhalations and a dark, cool room prime deep memory consolidation and morning clarity.",
      goalTag: "Better Sleep",
      completed: false,
    };
  }
  trackGoal(eveningTask2);

  const evening: RoutineTask[] = [eveningTask1, eveningTask2];

  // If user explicitly picked "Better Sleep" and neither e1 nor e2 got tagged Better Sleep,
  // append a lightweight 3rd cue? No—replace only if e1 wasn't a Detox/Stress sleep blocker.
  // Actually both e1/e2 already cover sleep/stress/detox directly, and if Better Sleep is selected
  // and uncovered (e.g. q5Streaks >= 3 AND q6Opt === 1), surface a sleep note in e2 description? Better:
  if (explicitGoals.includes("Better Sleep") && !coveredGoals.has("Better Sleep")) {
    eveningTask2.goalTag = "Better Sleep";
    eveningTask2.desc = `${eveningTask2.desc} Finish with 5 slow breaths in a dim, cool room for deeper sleep.`;
    coveredGoals.add("Better Sleep");
  }

  const personaTitle = derivePersonaTitle(goalIdx, goals, q);
  const planSignature = [
    `g${goalIdx}`,
    `s:${scheduleStyle}`,
    `goals:${[...goals].sort().join("|")}`,
    `q:${q.join("")}`,
    opts ? `o:${opts.join("")}` : "",
  ]
    .filter(Boolean)
    .join("::");

  const goalSummary = goals.slice(0, 3).join(", ");
  const coachMessage = `${personaTitle} (${age}y Attention Age · ${frag}/100 Fragmentation): Tailored for ${goalSummary} to reclaim +${reclaim} hrs/day.`;

  return {
    dailyPlan: {
      date: today,
      morning,
      afternoon,
      evening,
    },
    goals,
    coachMessage,
    summary: { ...payload, selectedGoals: goals, scheduleStyle },
    personaTitle,
    planSignature,
    scheduleStyle,
  };
}
