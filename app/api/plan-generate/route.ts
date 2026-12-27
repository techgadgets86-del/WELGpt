import { generateWithFallbacks } from '@/lib/aiFallbackEngine';
import {
  enforceAllowedOrigin,
  enforceRateLimit,
  readJsonBodyWithLimit,
  truncateString,
} from '@/lib/apiSecurity';

export const maxDuration = 30;

interface PlanTask {
  id: string;
  time: string;
  title: string;
  desc: string;
  completed?: boolean;
}

interface PlanShape {
  date?: string;
  morning?: PlanTask[];
  afternoon?: PlanTask[];
  evening?: PlanTask[];
}

function buildDeterministicAdjustFallback(
  previousPlan: PlanShape | undefined,
  goals: string[],
  localDate: string
) {
  const safeReset = (list: unknown, fallback: PlanTask[]): PlanTask[] => {
    if (!Array.isArray(list) || list.length === 0) return fallback;
    return list.map((item, idx) => {
      const t = item as Partial<PlanTask>;
      return {
        id: typeof t.id === 'string' && t.id ? t.id : `task-${idx + 1}`,
        time: typeof t.time === 'string' && t.time ? t.time : 'Flexible',
        title: typeof t.title === 'string' && t.title ? t.title : 'Focus Habit',
        desc: typeof t.desc === 'string' ? t.desc : '',
        completed: false,
      };
    });
  };

  const countCompleted = (list: unknown): { done: number; total: number } => {
    if (!Array.isArray(list)) return { done: 0, total: 0 };
    return {
      done: list.filter((x) => Boolean((x as { completed?: boolean })?.completed)).length,
      total: list.length,
    };
  };

  const m = countCompleted(previousPlan?.morning);
  const a = countCompleted(previousPlan?.afternoon);
  const e = countCompleted(previousPlan?.evening);
  const doneTotal = m.done + a.done + e.done;
  const allTotal = m.total + a.total + e.total;

  const focusGoal = goals[0] || 'deep focus';
  let coachMessage: string;
  if (allTotal > 0 && doneTotal === allTotal) {
    coachMessage = `New day calibrated: You finished all ${doneTotal}/${allTotal} blocks yesterday! Your full protocol is refreshed — keep the streak rolling.`;
  } else if (doneTotal > 0) {
    coachMessage = `New day calibrated: You completed ${doneTotal} of ${allTotal} blocks yesterday. Today's routine is reset and ready — start with one easy morning win for ${focusGoal.toLowerCase()}.`;
  } else {
    coachMessage = `Fresh start unlocked: Your routine has been reset for today. Anchor just your first morning block to build momentum toward ${focusGoal.toLowerCase()}.`;
  }

  return {
    coachMessage,
    source: 'deterministic_fallback',
    plan: {
      date: localDate,
      morning: safeReset(previousPlan?.morning, [
        {
          id: 'm1',
          time: '07:15 AM',
          title: 'Circadian Light & Hydration Anchor',
          desc: 'Drink 500ml water with electrolytes and get 10 minutes of natural morning light.',
          completed: false,
        },
        {
          id: 'm2',
          time: '08:30 AM',
          title: '90-Min Ultradian Deep Work Sprint',
          desc: 'Single-tab execution with phone notifications muted to protect peak morning focus.',
          completed: false,
        },
      ]),
      afternoon: safeReset(previousPlan?.afternoon, [
        {
          id: 'a1',
          time: '01:30 PM',
          title: '10-Min NSDR Dopamine Reset',
          desc: 'Reset alertness and nervous system calm without afternoon caffeine.',
          completed: false,
        },
      ]),
      evening: safeReset(previousPlan?.evening, [
        {
          id: 'e1',
          time: '08:30 PM',
          title: 'Digital Sunset & Blue-Light Cutoff',
          desc: 'Dim overhead lighting and step away from feeds 60 minutes before sleep.',
          completed: false,
        },
      ]),
    },
  };
}

function buildDeterministicNewFallback(goals: string[], localDate: string) {
  const goalLabel = goals.length > 0 ? goals.slice(0, 2).join(' & ') : 'Focus & Energy';
  return {
    coachMessage: `WelBuddy calibrated a science-backed starter protocol for ${goalLabel}. Check off your first morning anchor to build momentum today.`,
    source: 'deterministic_fallback',
    plan: {
      date: localDate,
      morning: [
        {
          id: 'm1',
          time: '07:15 AM',
          title: 'Circadian Light & Hydration Lock-In',
          desc: '500ml water and 10 minutes of outdoor light to stabilize cortisol and alertness.',
          completed: false,
        },
        {
          id: 'm2',
          time: '08:30 AM',
          title: '90-Min Ultradian Focus Sprint',
          desc: 'One high-leverage deliverable with notifications off and single-tab focus.',
          completed: false,
        },
      ],
      afternoon: [
        {
          id: 'a1',
          time: '01:30 PM',
          title: '10-Min NSDR Reset & Short Walk',
          desc: 'Clear afternoon fatigue and restore striatal dopamine naturally.',
          completed: false,
        },
      ],
      evening: [
        {
          id: 'e1',
          time: '08:30 PM',
          title: 'Digital Sunset & Wind-Down',
          desc: 'Dim screens below 10 lux and note tomorrow’s top 3 priorities.',
          completed: false,
        },
      ],
    },
  };
}

export async function POST(req: Request) {
  const originError = enforceAllowedOrigin(req);
  if (originError) return originError;

  const rateError = enforceRateLimit(req, 'ai_plan_generate', 15, 60 * 1000);
  if (rateError) return rateError;

  const parsedBody = await readJsonBodyWithLimit<Record<string, unknown>>(req, 32 * 1024, {
    allowEmpty: true,
  });
  if (!parsedBody.ok) return parsedBody.response;

  let action = 'adjust_daily';
  let goals: string[] = [];
  let previousPlan: PlanShape | undefined;
  let localDate = new Date().toISOString().split('T')[0];

  try {
    const body = parsedBody.data;
    action = body.action === 'create_new' ? 'create_new' : 'adjust_daily';
    goals = Array.isArray(body.goals)
      ? body.goals.slice(0, 10).map((g) => truncateString(g, 60)).filter(Boolean)
      : [];
    previousPlan = body.previousPlan && typeof body.previousPlan === 'object'
      ? (body.previousPlan as PlanShape)
      : undefined;
    if (typeof body.localDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.localDate)) {
      localDate = body.localDate;
    }

    const feeling = truncateString(body.feeling, 60);
    const dayType = truncateString(body.dayType, 60);
    const obstacle = truncateString(body.obstacle, 80) || 'Time';
    const timeCommitment = truncateString(body.timeCommitment, 40) || '15-30 mins';
    const fitnessLevel = truncateString(body.fitnessLevel, 40) || 'Beginner';
    const postureInjection = goals.includes('Posture')
      ? "\nCRITICAL PROTOCOL: Because the user selected 'Posture', include spinal decompression & posture mobility exercises (like dead hangs, cobra stretch, or pelvic shifts)."
      : '';

    let prompt = '';
    if (action === 'create_new') {
      prompt = `You are WelBuddy, the AI assistant for the wellness of your user's mental and business life. Generate a completely fresh, optimized daily routine.
User Context:
Goals: ${goals.join(', ')}
Current Feeling: ${feeling || 'Okay'}
Biggest Obstacle: ${obstacle}
Time Commitment: ${timeCommitment}
Day Type: ${dayType || 'Flexible'}
Fitness Level: ${fitnessLevel}
${postureInjection}

Respond ONLY with valid JSON (no markdown). Schema:
{
  "coachMessage": "1 short compelling welcome sentence from WelBuddy.",
  "plan": {
    "morning": [ { "id": "m1", "time": "07:15 AM", "title": "Name", "desc": "Short 1-sentence science note", "completed": false }, { "id": "m2", "time": "08:30 AM", "title": "Name", "desc": "Short 1-sentence note", "completed": false } ],
    "afternoon": [ { "id": "a1", "time": "01:30 PM", "title": "Name", "desc": "Short 1-sentence note", "completed": false } ],
    "evening": [ { "id": "e1", "time": "08:30 PM", "title": "Name", "desc": "Short 1-sentence note", "completed": false } ]
  }
}`;
    } else {
      const previousStr = JSON.stringify(previousPlan || {});
      prompt = `You are WelBuddy, the AI assistant for the wellness of your user's mental and business life. The user is starting a new day (${localDate}).
Review their previous day's plan and completion status:
${previousStr}

Goals: ${goals.join(', ')}
${postureInjection}

Generate an adapted plan for TODAY. Preserve the SAME number of tasks per block as yesterday (do NOT shrink a 6-task plan down to 3). Reset every task's "completed" to false. If they missed evening tasks, nudge them slightly earlier or simplify them; if they crushed yesterday, slightly sharpen the challenge.

Respond ONLY with valid JSON (no markdown). Schema:
{
  "coachMessage": "1-2 short personalized sentences citing yesterday's progress.",
  "plan": {
    "morning": [ { "id": "m1", "time": "07:15 AM", "title": "Name", "desc": "Short 1-sentence science note", "completed": false } ],
    "afternoon": [ { "id": "a1", "time": "01:30 PM", "title": "Name", "desc": "Short 1-sentence science note", "completed": false } ],
    "evening": [ { "id": "e1", "time": "08:30 PM", "title": "Name", "desc": "Short 1-sentence science note", "completed": false } ]
  }
}`;
    }

    const text = await generateWithFallbacks(prompt);
    const parsed = JSON.parse(text);
    if (parsed?.plan && Array.isArray(parsed.plan.morning) && Array.isArray(parsed.plan.evening)) {
      parsed.plan.date = localDate;
      // Ensure every task starts unchecked for the new day
      (['morning', 'afternoon', 'evening'] as const).forEach((p) => {
        if (Array.isArray(parsed.plan[p])) {
          parsed.plan[p] = parsed.plan[p].map((t: PlanTask, idx: number) => ({
            ...t,
            id: t.id || `${p[0]}${idx + 1}`,
            completed: false,
          }));
        } else {
          parsed.plan[p] = [];
        }
      });
      return new Response(JSON.stringify({ ...parsed, source: 'ai' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    throw new Error('Malformed AI JSON response');
  } catch (error: unknown) {
    console.warn('[plan-generate] Falling back deterministically:', error instanceof Error ? error.message : String(error));
    const fallback =
      action === 'create_new'
        ? buildDeterministicNewFallback(goals, localDate)
        : buildDeterministicAdjustFallback(previousPlan, goals, localDate);
    return new Response(JSON.stringify(fallback), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
