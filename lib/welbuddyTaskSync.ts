/**
 * WelBuddy Task Synchronization Engine
 * Synchronizes personalized Daily Plans (from Quiz / Home / AI) and physical exercise protocols
 * directly into WelBuddy Tasks with goal-accurate tags and actionable sub-steps.
 */

export interface WelBuddyTask {
  id: string;
  title: string;
  category: "business" | "wellness" | "sprint";
  priority: "high" | "medium" | "quick";
  estimatedMinutes: number;
  completed: boolean;
  createdAt: number;
  subTasks?: Array<{ id: string; title: string; completed: boolean }>;
  fromRoutine?: boolean;
  routineSourceId?: string;
  routineTime?: string;
  routineCategory?: string;
  goalTag?: string;
  period?: "morning" | "afternoon" | "evening";
  planDescription?: string;
}

export interface RoutineTaskInput {
  id?: string;
  time?: string;
  title: string;
  desc?: string;
  durationMinutes?: number;
  completed?: boolean;
  category?: string;
  goalTag?: string;
}

export interface DailyPlanSyncInput {
  date?: string;
  morning?: RoutineTaskInput[];
  afternoon?: RoutineTaskInput[];
  evening?: RoutineTaskInput[];
}

export const LEGACY_DEFAULT_TASK_IDS = new Set([
  "task_1",
  "task_2",
  "task_3",
  "task_4",
  "routine_ex_m3",
  "routine_ex_a4",
  "routine_ex_r6",
]);

// Regex patterns to identify physical movements, calisthenics, mobility, and exercise protocols
export const EXERCISE_PATTERNS = [
  /kinetic\s*activation/i,
  /anaerobic\s*threshold/i,
  /anaerobic/i,
  /zone\s*2/i,
  /mobility/i,
  /stretching|stretch/i,
  /cardio|cardiovascular/i,
  /movement/i,
  /exercise/i,
  /workout/i,
  /calisthenics/i,
  /push-?up/i,
  /squat/i,
  /lunge/i,
  /chin-?up|pull-?up/i,
  /dead\s*hang/i,
  /running|jogging|sprint/i,
  /jump\s*rope/i,
  /resistance\s*training/i,
  /burpee/i,
  /hiit/i,
  /plank/i,
  /yoga/i,
  /walk|walking|micro-walk/i,
  /decompression/i,
  /somatic.*physical/i,
  /strength/i,
  /aerobic/i,
  /hollow\s*body/i,
  /l-sit/i,
  /core\s*matrix/i,
  /dips/i,
  /pistol\s*squat/i,
  /spinal/i,
];

/**
 * Checks if a routine task represents a physical exercise, workout, or kinetic movement.
 */
export function isExerciseTask(title: string, desc = ""): boolean {
  if (!title) return false;
  const combined = `${title} ${desc}`.toLowerCase();
  // Exclude "focus sprint" from physical exercise detection
  if (/focus\s*sprint|deep\s*work\s*sprint|ultradian.*sprint/i.test(combined) && !/cardio|run|workout|strength|mobility/i.test(combined)) {
    return false;
  }
  return EXERCISE_PATTERNS.some((pattern) => pattern.test(combined));
}

function parseEstimatedMinutes(title: string, desc = "", fallback = 20): number {
  const combined = `${title} ${desc}`;
  const minMatch = combined.match(/(\d{1,3})\s*-?\s*(?:min|mins|minute|minutes|m)\b/i);
  if (minMatch) {
    const val = parseInt(minMatch[1], 10);
    if (val >= 2 && val <= 240) return val;
  }
  const hrMatch = combined.match(/(\d(?:\.\d)?)\s*(?:hr|hrs|hour|hours)\b/i);
  if (hrMatch) {
    const val = Math.round(parseFloat(hrMatch[1]) * 60);
    if (val >= 15 && val <= 240) return val;
  }
  return fallback;
}

/**
 * Infers the clearest user goal label for a routine task.
 */
export function inferGoalTagForTask(
  title: string,
  desc = "",
  userGoals?: string[]
): string {
  const combined = `${title} ${desc}`.toLowerCase();

  if (/detox|grayscale|phone-?free|feed\s*fast|scroll|charge\s*phone\s*outside|zero-?phone/i.test(combined)) {
    return "Dopamine Detox";
  }
  if (/sleep|melatonin|blue-?light|digital\s*sunset|528hz|glymphatic|wind-?down|cool\s*room|bedtime|caffeine\s*cutoff|sleep\s*inertia/i.test(combined)) {
    return "Better Sleep";
  }
  if (/posture|spine|spinal|thoracic|dead-?hang|desk\s*hunch|chin\s*tuck|lumbar|cervical/i.test(combined)) {
    return "Posture";
  }
  if (/protein|glycemic|nutrition|breakfast|lunch|dinner|meal|fog-?blocker|diet|glucose/i.test(combined)) {
    return "Nutrition";
  }
  if (/fitness|calisthenics|strength|cardio|zone\s*2|anaerobic|workout|resistance|hiit|stamina|conditioning/i.test(combined)) {
    return "Better Fitness";
  }
  if (/nsdr|vagus|sigh|breath|stress|cortisol|calm|racing-?thought|brain\s*dump|decompression/i.test(combined) && !/spine|spinal|lumbar/i.test(combined)) {
    return "Less Stress";
  }
  if (/habit|anchor|streak|never-?miss|accountability|check-?in|win\s*log|friction|cue|keystone|electrolyte.*priming|wake-?up/i.test(combined)) {
    return "Better Habits";
  }
  if (/deep\s*work|focus|ultradian|single-?tab|flow|execution|sprint|walk/i.test(combined)) {
    return "Focus";
  }

  return userGoals && userGoals.length > 0 ? userGoals[0] : "Focus";
}

/**
 * Generates 3 concise, goal-accurate actionable sub-steps tailored to the task type.
 */
export function buildSubTasksForPlanTask(
  task: RoutineTaskInput,
  goalTag: string
): Array<{ id: string; title: string; completed: boolean }> {
  const done = Boolean(task.completed);
  const baseId = `sub_${task.id || Date.now()}`;
  const combined = `${task.title} ${task.desc || ""}`.toLowerCase();

  let steps: [string, string, string];

  if (goalTag === "Dopamine Detox" || /detox|grayscale|phone-?free|feed\s*fast|zero-?phone/i.test(combined)) {
    steps = [
      "Place phone in another room or turn on Grayscale & DND",
      "Stay single-task with zero feed, news, or message checks",
      "Rate urge intensity (1–5) & claim your clarity win",
    ];
  } else if (
    goalTag === "Better Sleep" ||
    /sleep|blue-?light|digital\s*sunset|528hz|melatonin|glymphatic|wind-?down/i.test(combined)
  ) {
    steps = [
      "Dim overhead lights & switch devices to warm/night shift",
      "Dock phone away from bed to protect melatonin",
      "Complete 5 slow nasal sighs or 528Hz wind-down",
    ];
  } else if (
    goalTag === "Nutrition" ||
    /protein|glycemic|breakfast|lunch|meal|fog-?blocker/i.test(combined)
  ) {
    steps = [
      "Prioritize protein & fiber before fast carbs",
      "Drink 400ml water before or alongside your meal",
      "Notice your mental clarity 45 mins post-meal",
    ];
  } else if (
    goalTag === "Posture" ||
    goalTag === "Better Fitness" ||
    isExerciseTask(task.title, task.desc)
  ) {
    steps = [
      "2-min joint warm-up & tall spinal alignment check",
      "Execute your movement/training block with clean form",
      "Hydrate with water + electrolytes & log completion",
    ];
  } else if (
    goalTag === "Less Stress" ||
    /nsdr|vagus|sigh|breath|cortisol|racing-?thought|brain\s*dump/i.test(combined)
  ) {
    steps = [
      "Step away from notifications & relax jaw and shoulders",
      "Run the guided breathwork, NSDR, or brain-dump reset",
      "Check your calm level before moving into the next block",
    ];
  } else if (
    goalTag === "Better Habits" ||
    /habit|anchor|never-?miss|accountability|check-?in|win\s*log|friction|cue|keystone/i.test(combined)
  ) {
    steps = [
      "Anchor to your existing cue (after water, lunch, or dinner)",
      "Complete the minimum viable version—zero perfectionism",
      "Check off in WelBuddy to lock today's streak",
    ];
  } else {
    steps = [
      "Close extra tabs & choose 1 concrete deliverable",
      "Run an uninterrupted timer block (40Hz audio optional)",
      "Log your outcome & take a 3-min screen-free eye break",
    ];
  }

  return steps.map((title, idx) => ({
    id: `${baseId}_${idx + 1}`,
    title,
    completed: done,
  }));
}

/**
 * Safe retrieval of WelBuddy tasks from localStorage.
 */
export function getSavedWelBuddyTasks(): WelBuddyTask[] {
  if (typeof window === "undefined") return [];
  const raw = localStorage.getItem("welbuddy_tasks");
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.warn("Failed to parse welbuddy_tasks:", e);
    return [];
  }
}

/**
 * Safe persistence of WelBuddy tasks to localStorage + notification dispatch.
 */
export function saveWelBuddyTasks(tasks: WelBuddyTask[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem("welbuddy_tasks", JSON.stringify(tasks));
  window.dispatchEvent(new Event("storage"));
  window.dispatchEvent(new CustomEvent("welbuddy_tasks_updated", { detail: tasks }));
}

function resolveCategoryForPlanTask(
  task: RoutineTaskInput,
  goalTag: string,
  estimatedMinutes: number
): WelBuddyTask["category"] {
  const combined = `${task.title} ${task.desc || ""}`.toLowerCase();
  if (/\b(client|pipeline|sales|proposal|investor|revenue|crm|payroll|business)\b/i.test(combined)) {
    return "business";
  }
  if (
    (goalTag === "Focus" || goalTag === "Dopamine Detox") &&
    /deep\s*work|focus|ultradian|sprint|detox|single-?tab|feed\s*fast|execution|analog/i.test(combined) &&
    estimatedMinutes >= 20
  ) {
    return "sprint";
  }
  return "wellness";
}

function resolvePriorityForPlanTask(
  task: RoutineTaskInput,
  period: "morning" | "afternoon" | "evening",
  category: WelBuddyTask["category"],
  estimatedMinutes: number
): WelBuddyTask["priority"] {
  if (estimatedMinutes <= 15) return "quick";
  if (
    category === "sprint" ||
    period === "morning" ||
    /fitness|strength|cardio|zone\s*2|detox|deep\s*work|ultradian/i.test(task.title)
  ) {
    return "high";
  }
  return "medium";
}

/**
 * Synchronizes EVERY task in the user's personalized Daily Plan into WelBuddy Tasks,
 * preserving same-day completion/sub-task progress and manual custom tasks while sweeping
 * away legacy hardcoded business defaults and stale quiz tasks.
 * Returns the number of synced plan tasks.
 */
export function syncPlanToWelBuddyTasks(
  dailyPlan: DailyPlanSyncInput | null | undefined,
  options?: {
    goals?: string[];
    replaceStalePlanTasks?: boolean;
  }
): number {
  if (typeof window === "undefined" || !dailyPlan) return 0;

  const currentTasks = getSavedWelBuddyTasks();
  const replaceStale = options?.replaceStalePlanTasks !== false;

  // Lookup existing routine tasks by routineSourceId (and id) so same-day sub-tasks stay intact
  const existingBySource = new Map<string, WelBuddyTask>();
  for (const t of currentTasks) {
    if (t.routineSourceId) {
      existingBySource.set(t.routineSourceId, t);
    }
  }

  const now = Date.now();
  const planTasks: WelBuddyTask[] = [];
  const planSourceIds = new Set<string>();
  const periods: Array<"morning" | "afternoon" | "evening"> = ["morning", "afternoon", "evening"];

  let orderOffset = 0;
  for (const period of periods) {
    const list = Array.isArray(dailyPlan[period]) ? dailyPlan[period]! : [];
    for (let idx = 0; idx < list.length; idx++) {
      const raw = list[idx];
      if (!raw?.title) continue;
      const sourceId = raw.id || `${period[0]}${idx + 1}`;
      planSourceIds.add(sourceId);

      const cleanTitle = raw.title.trim();
      const goalTag = raw.goalTag || inferGoalTagForTask(cleanTitle, raw.desc, options?.goals);
      const defaultMins =
        goalTag === "Focus" || goalTag === "Dopamine Detox"
          ? 45
          : goalTag === "Better Fitness"
          ? 25
          : goalTag === "Better Habits"
          ? 10
          : 15;
      const estimatedMinutes = raw.durationMinutes || parseEstimatedMinutes(cleanTitle, raw.desc, defaultMins);
      const category = resolveCategoryForPlanTask(raw, goalTag, estimatedMinutes);
      const priority = resolvePriorityForPlanTask(raw, period, category, estimatedMinutes);
      const isCompleted = Boolean(raw.completed);

      const existing = existingBySource.get(sourceId);
      const sameIdentity =
        existing && existing.title.trim().toLowerCase() === cleanTitle.toLowerCase();

      let subTasks = sameIdentity && Array.isArray(existing.subTasks) && existing.subTasks.length > 0
        ? existing.subTasks
        : buildSubTasksForPlanTask({ ...raw, id: sourceId, completed: isCompleted }, goalTag);

      // If parent completion changed from plan, reflect it on sub-tasks
      if (sameIdentity && existing.completed !== isCompleted) {
        subTasks = subTasks.map((st) => ({ ...st, completed: isCompleted }));
      }

      planTasks.push({
        id: `plan_task_${sourceId}`,
        title: cleanTitle,
        category,
        priority,
        estimatedMinutes,
        completed: isCompleted,
        createdAt: sameIdentity ? existing.createdAt : now - (100 - orderOffset) * 1000,
        subTasks,
        fromRoutine: true,
        routineSourceId: sourceId,
        routineTime: raw.time,
        routineCategory: goalTag,
        goalTag,
        period,
        planDescription: raw.desc || "",
      });
      orderOffset++;
    }
  }

  if (planTasks.length === 0) return 0;

  // Preserve genuinely user-created custom tasks while removing legacy defaults & stale plan tasks
  const preservedCustom = currentTasks.filter((t) => {
    if (LEGACY_DEFAULT_TASK_IDS.has(t.id)) return false;
    if (t.id.startsWith("plan_task_") || t.id.startsWith("routine_ex_")) {
      return !replaceStale && t.routineSourceId ? !planSourceIds.has(t.routineSourceId) : false;
    }
    if (t.fromRoutine) {
      return !replaceStale && t.routineSourceId ? !planSourceIds.has(t.routineSourceId) : false;
    }
    return true;
  });

  // Put user's custom tasks after the chronological Daily Plan tasks so their personalized flow leads
  const nextTasks = [...planTasks, ...preservedCustom];

  // Compare before saving to prevent redundant storage events / re-render loops
  const prevSerialized = JSON.stringify(currentTasks);
  const nextSerialized = JSON.stringify(nextTasks);
  if (prevSerialized !== nextSerialized) {
    saveWelBuddyTasks(nextTasks);
  }

  return planTasks.length;
}

/**
 * Automatically sync a single routine exercise into WelBuddy Tasks.
 * Prevents duplicates by matching routineSourceId, plan_task_ id, or normalized title.
 */
export function syncExerciseToWelBuddyTasks(exercise: RoutineTaskInput): boolean {
  if (typeof window === "undefined" || !exercise.title) return false;

  const currentTasks = getSavedWelBuddyTasks();
  const normalizedTitle = exercise.title.trim().toLowerCase();

  const existingIndex = currentTasks.findIndex((t) => {
    if (exercise.id && (t.routineSourceId === exercise.id || t.id === `plan_task_${exercise.id}` || t.id === `routine_ex_${exercise.id}`)) {
      return true;
    }
    const tTitle = t.title.trim().toLowerCase();
    return tTitle === normalizedTitle || tTitle.includes(normalizedTitle) || normalizedTitle.includes(tTitle);
  });

  if (existingIndex >= 0) {
    if (exercise.completed !== undefined && currentTasks[existingIndex].completed !== exercise.completed) {
      currentTasks[existingIndex].completed = exercise.completed;
      saveWelBuddyTasks(currentTasks);
      return true;
    }
    return false;
  }

  const goalTag = exercise.goalTag || inferGoalTagForTask(exercise.title, exercise.desc);
  const isHighIntensity = /sprint|hiit|anaerobic|threshold|resistance|push-up|squat/i.test(
    `${exercise.title} ${exercise.desc || ""}`
  );
  const estimatedMinutes =
    exercise.durationMinutes || parseEstimatedMinutes(exercise.title, exercise.desc, isHighIntensity ? 30 : 20);

  const newTask: WelBuddyTask = {
    id: `routine_ex_${exercise.id || Date.now()}`,
    title: exercise.title.trim(),
    category: isHighIntensity ? "sprint" : "wellness",
    priority: isHighIntensity ? "high" : "medium",
    estimatedMinutes,
    completed: Boolean(exercise.completed),
    createdAt: Date.now(),
    fromRoutine: true,
    routineSourceId: exercise.id,
    routineTime: exercise.time,
    routineCategory: exercise.category || goalTag,
    goalTag,
    planDescription: exercise.desc || "",
    subTasks: buildSubTasksForPlanTask(exercise, goalTag),
  };

  saveWelBuddyTasks([newTask, ...currentTasks]);
  return true;
}

/**
 * Syncs all exercise tasks from active routine sources into WelBuddy Tasks.
 * Returns the count of newly added tasks.
 */
export function syncAllRoutineExercises(options?: {
  routineTasks?: RoutineTaskInput[];
  customTasks?: RoutineTaskInput[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dailyPlan?: any;
  skipDefaults?: boolean;
}): number {
  if (typeof window === "undefined") return 0;

  const candidates: RoutineTaskInput[] = [];

  if (options?.routineTasks && options.routineTasks.length > 0) {
    candidates.push(...options.routineTasks);
  }

  if (options?.customTasks && options.customTasks.length > 0) {
    candidates.push(...options.customTasks);
  }

  if (options?.dailyPlan) {
    if (Array.isArray(options.dailyPlan.morning)) candidates.push(...options.dailyPlan.morning);
    if (Array.isArray(options.dailyPlan.afternoon)) candidates.push(...options.dailyPlan.afternoon);
    if (Array.isArray(options.dailyPlan.evening)) candidates.push(...options.dailyPlan.evening);
  }

  if (!options?.skipDefaults) {
    candidates.push(
      {
        id: "m3",
        time: "07:45 AM",
        title: "Kinetic Activation",
        desc: "20 minutes of Zone 2 movement or mobility stretching to spike core body temperature.",
        durationMinutes: 20,
      },
      {
        id: "a4",
        time: "05:00 PM",
        title: "Anaerobic Threshold",
        desc: "High-intensity resistance training or cardiovascular interval work.",
        durationMinutes: 35,
      },
      {
        id: "r6",
        time: "06:30 PM",
        title: "Somatic Vagus Reset & Physical Decompression",
        desc: "Spinal decompression, dead hangs, slow diaphragmatic nasal breathing, and physical boundary shift.",
        durationMinutes: 20,
      }
    );
  }

  let newlyAdded = 0;
  for (const candidate of candidates) {
    if (isExerciseTask(candidate.title, candidate.desc)) {
      const added = syncExerciseToWelBuddyTasks(candidate);
      if (added) newlyAdded++;
    }
  }

  return newlyAdded;
}

/**
 * Updates task completion in WelBuddy Tasks when checked off in Home, Routine Tracker, or Scheduler.
 */
export function syncRoutineCompletionToWelBuddy(sourceId: string, completed: boolean) {
  if (typeof window === "undefined") return;
  const current = getSavedWelBuddyTasks();
  let changed = false;

  const updated = current.map((t) => {
    if (
      t.routineSourceId === sourceId ||
      t.id === sourceId ||
      t.id === `plan_task_${sourceId}` ||
      t.id === `routine_ex_${sourceId}`
    ) {
      if (t.completed !== completed || t.subTasks?.some((s) => s.completed !== completed)) {
        changed = true;
        const subUpdated = t.subTasks?.map((s) => ({ ...s, completed })) || t.subTasks;
        return { ...t, completed, subTasks: subUpdated };
      }
    }
    return t;
  });

  if (changed) {
    saveWelBuddyTasks(updated);
  }
}

/**
 * Resets completion flags on routine-synced WelBuddy tasks when rolling over to a new local day.
 * Leaves the user's custom tasks untouched.
 */
export function resetRoutineSyncedTasksCompletion(): number {
  if (typeof window === "undefined") return 0;
  const current = getSavedWelBuddyTasks();
  let resetCount = 0;

  const updated = current.map((t) => {
    if (t.fromRoutine && (t.completed || t.subTasks?.some((s) => s.completed))) {
      resetCount++;
      const subUpdated = t.subTasks?.map((s) => ({ ...s, completed: false })) || t.subTasks;
      return { ...t, completed: false, subTasks: subUpdated };
    }
    return t;
  });

  if (resetCount > 0) {
    saveWelBuddyTasks(updated);
  }
  return resetCount;
}
