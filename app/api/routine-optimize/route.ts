import { generateWithFallbacks } from '@/lib/aiFallbackEngine';
import { enforceAllowedOrigin, enforceRateLimit } from '@/lib/apiSecurity';

export const maxDuration = 20;

export async function POST(req: Request) {
  const originError = enforceAllowedOrigin(req);
  if (originError) return originError;

  const rateError = enforceRateLimit(req, 'ai_routine_optimize', 15, 60 * 1000);
  if (rateError) return rateError;

  try {
    const prompt = `You are WelBuddy, the premier AI assistant for the wellness of your user's mental and business life. Generate a completely fresh, highly optimized daily routine balancing deep business execution and nervous system recovery.

You must respond ONLY with a valid JSON object. Do not include any markdown formatting like \`\`\`json or comments.
Use exactly this schema for the JSON object:
{
  "morning": [
    { "id": "m1", "time": "06:00 AM", "title": "Name of Habit", "desc": "Scientific description" },
    { "id": "m2", "time": "07:00 AM", "title": "Name of Habit", "desc": "Scientific description" },
    { "id": "m3", "time": "08:30 AM", "title": "Name of Habit", "desc": "Scientific description" },
    { "id": "m4", "time": "09:00 AM", "title": "Name of Habit", "desc": "Scientific description" }
  ],
  "evening": [
    { "id": "e1", "time": "07:00 PM", "title": "Name of Habit", "desc": "Scientific description" },
    { "id": "e2", "time": "08:00 PM", "title": "Name of Habit", "desc": "Scientific description" },
    { "id": "e3", "time": "09:00 PM", "title": "Name of Habit", "desc": "Scientific description" },
    { "id": "e4", "time": "09:30 PM", "title": "Name of Habit", "desc": "Scientific description" }
  ]
}`;

    const text = await generateWithFallbacks(prompt);
    
    return new Response(text, { headers: { "Content-Type": "application/json" } });
    
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } catch (error: any) {
    console.error("AI Generation failed across all APIs:", error);
    return new Response(JSON.stringify({ 
      morning: [{id:"m1", time:"08:00 AM", title:"Hydrate", desc:"16oz of water"}], 
      evening: [{id:"e1", time:"09:00 PM", title:"Digital Sunset", desc:"No screens"}] 
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
}
