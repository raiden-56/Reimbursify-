import { env } from '../../config/env.js';

/**
 * Minimal Gemini REST client. Keys stay on the server; the browser never sees them.
 * Model and availability are configurable (GEMINI_MODEL) because names, quotas and pricing change —
 * verify them in Google AI Studio before enabling in production.
 */

export interface GeminiResult {
  text: string;
  inputTokens?: number;
  outputTokens?: number;
}

export function geminiEnabled(): boolean {
  return env.AI_PROVIDER === 'gemini' && env.GEMINI_API_KEY.length > 0;
}

export async function geminiGenerate(opts: {
  prompt: string;
  image?: { data: Buffer; mime: string };
  json?: boolean;
  timeoutMs?: number;
}): Promise<GeminiResult> {
  if (!geminiEnabled()) throw new Error('Gemini is not configured');
  const parts: unknown[] = [{ text: opts.prompt }];
  if (opts.image) parts.push({ inline_data: { mime_type: opts.image.mime, data: opts.image.data.toString('base64') } });

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 45_000);
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature: 0, ...(opts.json ? { responseMimeType: 'application/json' } : {}) },
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Gemini HTTP ${res.status}: ${body.slice(0, 300)}`);
    }
    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    if (!text) throw new Error('Gemini returned an empty response');
    return { text, inputTokens: data.usageMetadata?.promptTokenCount, outputTokens: data.usageMetadata?.candidatesTokenCount };
  } finally {
    clearTimeout(timer);
  }
}
