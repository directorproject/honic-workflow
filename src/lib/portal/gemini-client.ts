/**
 * Small Gemini REST client for short portal answers (titles "Ask AI").
 * Server-only — never expose GEMINI_API_KEY to the browser.
 */

const DEFAULT_MODEL = "gemini-3.6-flash";
const FALLBACK_MODELS = ["gemini-3.8-flash", "gemini-3.5-flash", "gemini-flash-latest"];

export function geminiReady(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export type GeminiAnswer = { ok: true; text: string; model: string } | { ok: false; error: string };

export async function geminiGenerate(
  prompt: string,
  options: { json?: boolean; temperature?: number; maxOutputTokens?: number; timeoutMs?: number } = {},
): Promise<GeminiAnswer> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return { ok: false, error: "AI is not set up." };
  const preferred = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
  const models = [preferred, ...FALLBACK_MODELS.filter((m) => m !== preferred)];
  let lastError = "AI did not answer.";

  for (const model of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 25_000);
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
      console.log("[ai-timing] gemini", model, res.status);
      if (!res.ok) {
        lastError = body?.error?.message || `HTTP ${res.status}`;
        // Unknown / retired model → try the next one. Other errors (quota, key) won't improve.
        if (res.status === 404 || res.status === 400) continue;
        return { ok: false, error: lastError };
      }
      const text = (body?.candidates?.[0]?.content?.parts ?? [])
        .filter((p) => !p.thought)
        .map((p) => p.text ?? "")
        .join("")
        .trim();
      if (text) return { ok: true, text, model };
      lastError = "AI returned an empty answer.";
    } catch (err) {
      console.log("[ai-timing] gemini error", model, String(err));
      lastError = err instanceof Error && err.name === "AbortError" ? "AI took too long." : "AI could not be reached.";
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, error: lastError };
}
