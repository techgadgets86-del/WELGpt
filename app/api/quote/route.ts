import { generateWithFallbacks } from '@/lib/aiFallbackEngine';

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
  let body: QuoteRequestBody = {};
  try {
    body = (await req.json()) as QuoteRequestBody;
  } catch {
    // Allow empty POST body for backwards compatibility
  }

  const theme = (body.focusTheme || "focus").toLowerCase();
  const themeLabel = body.focusThemeLabel || "Deep Focus & Flow";
  const goalsText = Array.isArray(body.goals) && body.goals.length > 0 ? body.goals.join(", ") : "focus and daily consistency";
  const taskLine = body.nextTaskTitle ? `Their next pending task today is: "${body.nextTaskTitle}".` : "";
  const quizLine = body.attentionAge
    ? `Diagnostic context: Attention Age ${body.attentionAge}y, Fragmentation ${body.fragmentationScore ?? 50}/100.`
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
