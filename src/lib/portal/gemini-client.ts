/**
 * Small Gemini REST client for short portal answers (titles "Ask AI").
 * Server-only — never expose GEMINI_API_KEY to the browser.
 */

const DEFAULT_MODEL = "gemini-3.6-flash";
// Lite answers fast even when the main flash model is overloaded.
const LITE_MODEL = "gemini-flash-lite-latest";
const FALLBACK_MODELS = [LITE_MODEL, "gemini-flash-latest"];

export function geminiReady(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export type GeminiAnswer = { ok: true; text: string; model: string } | { ok: false; error: string };

/**
 * One answer within `deadlineMs` total. A busy, slow or missing model falls through to the next one
 * while time is left; a bad key or blocked prompt stops at once.
 */
export async function geminiGenerate(
  prompt: string,
  options: {
    json?: boolean;
    temperature?: number;
    maxOutputTokens?: number;
    deadlineMs?: number;
    /** Try the fast lite model first (big prompts, quick answers). */
    liteFirst?: boolean;
  } = {},
): Promise<GeminiAnswer> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return { ok: false, error: "AI is not set up." };
  const preferred = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
  const ordered = options.liteFirst ? [LITE_MODEL, preferred, ...FALLBACK_MODELS] : [preferred, ...FALLBACK_MODELS];
  const models = [...new Set(ordered)];
  const deadline = Date.now() + (options.deadlineMs ?? 45_000);
  let lastError = "AI did not answer.";

  for (const [index, model] of models.entries()) {
    const remaining = deadline - Date.now();
    if (remaining < 4_000) break;
    // First model gets 12s, then the fast lite model takes over; later ones split what is left.
    const budget = index === 0 ? Math.min(remaining, 12_000) : remaining / Math.max(1, models.length - index);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(4_000, budget));
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: options.temperature ?? 0.4,
              maxOutputTokens: options.maxOutputTokens ?? 2048,
              ...(options.json ? { responseMimeType: "application/json" } : {}),
            },
          }),
        },
      );
      const body = (await res.json().catch(() => null)) as {
        error?: { message?: string };
        candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
      } | null;
      if (!res.ok) {
        lastError = res.status === 429 || res.status >= 500 ? "AI is busy right now. Try again in a minute." : body?.error?.message || `HTTP ${res.status}`;
        // Missing model, busy or server error → next model. Key / permission problems won't improve.
        if (res.status === 404 || res.status === 400 || res.status === 429 || res.status >= 500) continue;
        return { ok: false, error: "AI help is not available right now." };
      }
      const text = (body?.candidates?.[0]?.content?.parts ?? [])
        .filter((p) => !p.thought)
        .map((p) => p.text ?? "")
        .join("")
        .trim();
      if (text) return { ok: true, text, model };
      lastError = "AI returned an empty answer. Try again.";
    } catch (err) {
      lastError =
        err instanceof Error && err.name === "AbortError" ? "AI is slow right now. Try again in a minute." : "AI could not be reached.";
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, error: lastError };
}
