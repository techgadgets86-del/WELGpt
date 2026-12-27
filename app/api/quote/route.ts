import { generateWithFallbacks } from '@/lib/aiFallbackEngine';
import {
  enforceAllowedOrigin,
  enforceRateLimit,
  readJsonBodyWithLimit,
  truncateString,
} from '@/lib/apiSecurity';

export const maxDuration = 10;

interface QuoteRequestBody {
  focusTheme?: string;
  focusThemeLabel?: string;
  goals?: string[];
  nextTaskTitle?: string;
  attentionAge?: number;
  fragmentationScore?: number;
}

const THEME_FALLBACKS: Record<string, { quote: string; author: string }> = {
  focus: {
    quote: "Deep attention is built one distraction-free block at a time; guard your next sprint like your highest asset.",
    author: "WelGPT Focus Protocol",
  },
  detox: {
    quote: "Silence is not the absence of stimulation—it is where your dopamine baseline and clarity come back online.",
    author: "WelGPT Neuro-Lab",
  },
  habits: {
    quote: "Consistency beats intensity: completing today's smallest anchor wires tomorrow's discipline on autopilot.",
    author: "WelGPT Behavioral Systems",
  },
  sleep: {
    quote: "Recovery is not a pause from performance—it is the biological foundation that powers tomorrow's sharp mind.",
    author: "WelGPT Circadian Engine",
  },
  energy: {
    quote: "Train the body to steady the mind; calm breath and deliberate movement turn fatigue into clean momentum.",
    author: "WelGPT Somatic Protocol",
  },
};

export async function POST(req: Request) {
  const originError = enforceAllowedOrigin(req);
  if (originError) return originError;

  const rateError = enforceRateLimit(req, 'ai_quote', 30, 60 * 1000);
  if (rateError) return rateError;

  const parsedBody = await readJsonBodyWithLimit<QuoteRequestBody>(req, 8 * 1024, {
    allowEmpty: true,
  });
  if (!parsedBody.ok) return parsedBody.response;

  const body = parsedBody.data;
  const theme = truncateString(body.focusTheme, 40).toLowerCase() || "focus";
  const themeLabel = truncateString(body.focusThemeLabel, 80) || "Deep Focus & Flow";
  const safeGoals = Array.isArray(body.goals)
    ? body.goals.slice(0, 10).map((g) => truncateString(g, 60)).filter(Boolean)
    : [];
  const goalsText = safeGoals.length > 0 ? safeGoals.join(", ") : "focus and daily consistency";
  const safeTaskTitle = truncateString(body.nextTaskTitle, 120);
  const taskLine = safeTaskTitle ? `Their next pending task today is: "${safeTaskTitle}".` : "";
  const safeAge = typeof body.attentionAge === 'number' && Number.isFinite(body.attentionAge)
    ? Math.max(10, Math.min(120, Math.round(body.attentionAge)))
    : undefined;
  const safeFrag = typeof body.fragmentationScore === 'number' && Number.isFinite(body.fragmentationScore)
    ? Math.max(0, Math.min(100, Math.round(body.fragmentationScore)))
    : 50;
  const quizLine = safeAge
    ? `Diagnostic context: Attention Age ${safeAge}y, Fragmentation ${safeFrag}/100.`
    : "";

  try {
    const prompt = `Generate a highly profound, grounded, original 1-sentence motivational quote tailored to a WelGPT user currently focused on "${themeLabel}" (goals: ${goalsText}). ${taskLine} ${quizLine}
    Keep it crisp (under 28 words), modern, practical, and inspiring—no clichés.
    Respond ONLY with a valid JSON object matching this exact schema (no markdown fences):
    {
      "quote": "The quote text here",
      "author": "Short inspiring attribution (e.g. WelGPT Focus Coach or a fictional philosopher name)"
    }`;

    const text = await Promise.race([
      generateWithFallbacks(prompt),
      new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error("Quote AI deadline exceeded (4500ms)")), 4500)
      ),
    ]);
    const parsed = JSON.parse(text);
    if (parsed?.quote && parsed?.author) {
      return new Response(JSON.stringify(parsed), {
        headers: { "Content-Type": "application/json" },
      });
    }
    throw new Error("Invalid quote JSON");
  } catch (error) {
    console.error("AI Quote generation fallback triggered:", error instanceof Error ? error.message : error);
    const fallback = THEME_FALLBACKS[theme] || THEME_FALLBACKS.focus;
    return new Response(JSON.stringify(fallback), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }
}
