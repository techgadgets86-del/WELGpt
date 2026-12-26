import type { RoutineTask } from "./AuthContext";

export const QUIZ_COMPLETED_KEY = "welgpt_quiz_completed";
export const QUIZ_RESULT_KEY = "welgpt_quiz_result";
export const QUIZ_URL = "/quiz";

export interface QuizPayload {
  age: number;
  frag: number;
  reclaim: string;
  q: number[];
  goalIdx: number;
  auditId?: string;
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
}

/**
 * Parse ?quiz=done query params returned from https://welgpt.space/quiz/.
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

  return {
    age: Number.isFinite(rawAge) && rawAge > 0 ? Math.min(80, Math.max(18, rawAge)) : 34,
    frag: Number.isFinite(rawFrag) && rawFrag > 0 ? Math.min(100, Math.max(10, rawFrag)) : 68,
    reclaim,
    q,
    goalIdx: Number.isFinite(rawGoal) && rawGoal >= 0 && rawGoal <= 3 ? rawGoal : 0,
    auditId,
  };
}

/**
 * Deterministically generate a tailored 3-block daily routine from the user's quiz scores.
 */
function getLocalTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function buildRoutineFromQuiz(payload: QuizPayload): QuizRoutineResult {
  const { age, frag, reclaim, q, goalIdx } = payload;
  const today = getLocalTodayStr();

  const q1Screen = q[0] ?? 2;
  const q2Morning = q[1] ?? 2;
  const q3DeepWork = q[2] ?? 2;
  const q4Crash = q[3] ?? 2;
  const q5Streaks = q[4] ?? 2;
  const q6Sleep = q[5] ?? 2;
  const q7Nutrition = q[6] ?? 2;

  const morningTask1: RoutineTask =
    q2Morning >= 3
      ? {
          id: "quiz-m1",
          time: "07:15 AM",
          title: "Zero-Phone 15-Min Sunlight Anchor",
          desc: "Hydrate and view outdoor morning light before opening feeds to stabilize cortisol and dopamine.",
          completed: false,
        }
      : {
          id: "quiz-m1",
          time: "07:15 AM",
          title: "Circadian Light & Hydration Lock-In",
          desc: "500ml water with electrolytes and 10 mins natural sunlight to set your 16h wake-sleep timer.",
          completed: false,
        };

  let morningTask2: RoutineTask;
  if (goalIdx === 1) {
    morningTask2 = {
      id: "quiz-m2",
      time: "08:30 AM",
      title: "Phone-Free Dopamine Detox Block (60m)",
      desc: "Keep your phone in another room for your first work block to resensitize tonic D2 focus.",
      completed: false,
    };
  } else if (goalIdx === 2) {
    morningTask2 = {
      id: "quiz-m2",
      time: "08:30 AM",
      title: "Core Habit Anchor Stack (20m)",
      desc: "Pair your top priority habit directly after morning hydration so execution runs on autopilot.",
      completed: false,
    };
  } else if (goalIdx === 3) {
    morningTask2 = {
      id: "quiz-m2",
      time: "08:30 AM",
      title: "Mobility, Breathwork & Clean Fuel Prep",
      desc: "10 mins spinal mobility + high-protein breakfast to prevent mid-morning cognitive fog.",
      completed: false,
    };
  } else {
    morningTask2 = {
      id: "quiz-m2",
      time: "08:30 AM",
      title: "90-Min Ultradian Deep Work Sprint",
      desc: "Single-tab deep execution with zero notifications to reclaim peak morning focus velocity.",
      completed: false,
    };
  }

  const afternoonTask1: RoutineTask =
    q4Crash >= 3
      ? {
          id: "quiz-a1",
          time: "01:30 PM",
          title: "10-Min NSDR Dopamine Reset",
          desc: "Non-Sleep Deep Rest audio session to erase the afternoon energy crash without extra caffeine.",
          completed: false,
        }
      : {
          id: "quiz-a1",
          time: "01:30 PM",
          title: "20-Min Ultradian Recovery Walk",
          desc: "Brief outdoor movement away from screens to clear adenosine and restore alertness.",
          completed: false,
        };

  let afternoonTask2: RoutineTask;
  if (q7Nutrition >= 3) {
    afternoonTask2 = {
      id: "quiz-a2",
      time: "02:30 PM",
      title: "Low-Glycemic Protein & Hydration Check",
      desc: "Prioritize slow-release protein and fiber to eliminate post-meal brain fog and sugar cravings.",
      completed: false,
    };
  } else if (q3DeepWork >= 3) {
    afternoonTask2 = {
      id: "quiz-a2",
      time: "02:30 PM",
      title: "Single-Tab 45-Min Focus Sprint",
      desc: "Close background tabs and run one timed focus sprint to rebuild sustained attention span.",
      completed: false,
    };
  } else {
    afternoonTask2 = {
      id: "quiz-a2",
      time: "02:30 PM",
      title: "Deep Work Execution Block #2",
      desc: "Lock in your second high-leverage deliverable before afternoon transition.",
      completed: false,
    };
  }

  const eveningTask1: RoutineTask =
    q6Sleep >= 3 || q1Screen >= 3
      ? {
          id: "quiz-e1",
          time: "08:30 PM",
          title: "Digital Sunset & Blue-Light Cutoff",
          desc: "Switch screens off or dim under 10 lux 60 mins before bed to protect natural melatonin release.",
          completed: false,
        }
      : {
          id: "quiz-e1",
          time: "08:30 PM",
          title: "Evening Decompression & Tomorrow Prep",
          desc: "Write down tomorrow's top 3 deliverables so your nervous system exits work mode cleanly.",
          completed: false,
        };

  const eveningTask2: RoutineTask =
    q5Streaks >= 3
      ? {
          id: "quiz-e2",
          time: "09:30 PM",
          title: "2-Min Never-Miss-Twice Reflection",
          desc: "Check off one completed win today to reinforce basal ganglia consistency without perfectionism.",
          completed: false,
        }
      : {
          id: "quiz-e2",
          time: "09:30 PM",
          title: "Glymphatic Wind-Down & Sleep Stack",
          desc: "Slow physiological sighs and dark cool room setup for deep restorative sleep architecture.",
          completed: false,
        };

  const goalsSet = new Set<string>(["Focus", "Better Habits"]);
  if (q6Sleep >= 3 || q1Screen >= 3) goalsSet.add("Better Sleep");
  if (q4Crash >= 3 || q2Morning >= 3) goalsSet.add("Less Stress");
  if (q7Nutrition >= 3 || goalIdx === 3) goalsSet.add("Nutrition");
  if (goalIdx === 3) goalsSet.add("Better Fitness");

  const coachMessage = `Quiz Calibrated (${age}y Attention Age · ${frag}/100 Fragmentation): Execute this custom 3-block protocol today to reclaim +${reclaim} hrs/day of deep focus.`;

  return {
    dailyPlan: {
      date: today,
      morning: [morningTask1, morningTask2],
      afternoon: [afternoonTask1, afternoonTask2],
      evening: [eveningTask1, eveningTask2],
    },
    goals: Array.from(goalsSet),
    coachMessage,
    summary: payload,
  };
}
