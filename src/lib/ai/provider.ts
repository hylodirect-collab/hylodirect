import 'server-only';

export type AiProviderId = 'gemini' | 'openai' | 'openrouter';

export type AiFailureReason =
  | 'aiUnavailable'
  | 'timeout'
  | 'upstreamError'
  | 'invalidOutput';

export type AiResult<T> =
  | { ok: true; data: T; provider: AiProviderId; model: string }
  | { ok: false; reason: AiFailureReason; message: string; provider: AiProviderId };

export interface ResolvedAiProviderConfig {
  provider: AiProviderId;
  apiKey: string;
  baseUrl: string;
  textModel: string;
  imageModel: string;
  textConfigured: boolean;
  imageConfigured: boolean;
}

function normalizeProvider(raw: string | undefined): AiProviderId {
  const clean = (raw || '').trim().toLowerCase();
  if (clean === 'openai') return 'openai';
  if (clean === 'openrouter') return 'openrouter';
  return 'gemini';
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  const clean = (raw || '').trim().replace(/\/+$/, '');
  if (!clean) return fallback;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return fallback;
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return fallback;
  }
}

export function resolveAiProviderConfig(): ResolvedAiProviderConfig {
  const provider = normalizeProvider(process.env.AI_PROVIDER);

  if (provider === 'openai') {
    const apiKey = (process.env.OPENAI_API_KEY || '').trim();
    const baseUrl = normalizeBaseUrl(process.env.OPENAI_BASE_URL, 'https://api.openai.com/v1');
    const textModel = (process.env.OPENAI_TEXT_MODEL || 'gpt-4o-mini').trim();
    const imageModel = (process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1').trim();
    return {
      provider,
      apiKey,
      baseUrl,
      textModel,
      imageModel,
      textConfigured: Boolean(apiKey),
      imageConfigured: Boolean(apiKey),
    };
  }

  if (provider === 'openrouter') {
    const apiKey = (process.env.OPENROUTER_API_KEY || '').trim();
    const baseUrl = normalizeBaseUrl(
      process.env.OPENROUTER_BASE_URL,
      'https://openrouter.ai/api/v1'
    );
    const textModel = (
      process.env.OPENROUTER_TEXT_MODEL || 'google/gemini-2.0-flash-001'
    ).trim();
    const imageModel = (process.env.OPENROUTER_IMAGE_MODEL || '').trim();
    return {
      provider,
      apiKey,
      baseUrl,
      textModel,
      imageModel,
      textConfigured: Boolean(apiKey),
      imageConfigured: false, // OpenRouter text endpoint only; image polish falls back cleanly to local sharp
    };
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const baseUrl = 'https://generativelanguage.googleapis.com';
  const textModel = (process.env.GEMINI_TEXT_MODEL || 'gemini-2.0-flash').trim();
  const imageModel = (process.env.GEMINI_IMAGE_MODEL || 'gemini-nano-banana-2.1').trim();
  return {
    provider: 'gemini',
    apiKey,
    baseUrl,
    textModel,
    imageModel,
    textConfigured: Boolean(apiKey),
    imageConfigured: Boolean(apiKey),
  };
}

export function getPublicAiProviderStatus(): {
  provider: AiProviderId;
  textConfigured: boolean;
  imageConfigured: boolean;
} {
  const cfg = resolveAiProviderConfig();
  return {
    provider: cfg.provider,
    textConfigured: cfg.textConfigured,
    imageConfigured: cfg.imageConfigured,
  };
}

function isTimeoutError(err: unknown): boolean {
  return err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
}

function extractJsonObject(rawText: string): unknown | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : trimmed).trim();
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) return null;
    try {
      return JSON.parse(candidate.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}

export async function generateStructuredJson<T>(options: {
  systemPrompt: string;
  userPrompt: string;
  timeoutMs?: number;
  maxOutputTokens?: number;
}): Promise<AiResult<T>> {
  const cfg = resolveAiProviderConfig();
  if (!cfg.textConfigured) {
    return {
      ok: false,
      reason: 'aiUnavailable',
      provider: cfg.provider,
      message: 'No AI provider API key is configured on the server.',
    };
  }

  const timeoutMs = options.timeoutMs ?? 12000;
  const maxOutputTokens = options.maxOutputTokens ?? 400;

  try {
    let rawText = '';

    if (cfg.provider === 'gemini') {
      const endpoint = `${cfg.baseUrl}/v1beta/models/${encodeURIComponent(cfg.textModel)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: options.systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: options.userPrompt }] }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens,
            responseMimeType: 'application/json',
          },
        }),
      });
      if (!res.ok) {
        return {
          ok: false,
          reason: 'upstreamError',
          provider: cfg.provider,
          message: `AI provider returned HTTP ${res.status}.`,
        };
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
    } else {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      };
      if (cfg.provider === 'openrouter') {
        headers['HTTP-Referer'] = (
          process.env.NEXT_PUBLIC_SITE_URL || 'https://hylodirect.vercel.app'
        ).trim();
        headers['X-Title'] = 'HyloDirect';
      }
      const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          model: cfg.textModel,
          temperature: 0.1,
          max_tokens: maxOutputTokens,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: options.systemPrompt },
            { role: 'user', content: options.userPrompt },
          ],
        }),
      });
      if (!res.ok) {
        return {
          ok: false,
          reason: 'upstreamError',
          provider: cfg.provider,
          message: `AI provider returned HTTP ${res.status}.`,
        };
      }
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawText = json.choices?.[0]?.message?.content || '';
    }

    const parsed = extractJsonObject(rawText);
    if (!parsed || typeof parsed !== 'object') {
      return {
        ok: false,
        reason: 'invalidOutput',
        provider: cfg.provider,
        message: 'AI provider did not return valid JSON.',
      };
    }

    return {
      ok: true,
      data: parsed as T,
      provider: cfg.provider,
      model: cfg.textModel,
    };
  } catch (err) {
    if (isTimeoutError(err)) {
      return {
        ok: false,
        reason: 'timeout',
        provider: cfg.provider,
        message: 'AI request timed out.',
      };
    }
    return {
      ok: false,
      reason: 'upstreamError',
      provider: cfg.provider,
      message: err instanceof Error ? err.message : 'AI request failed.',
    };
  }
}

export async function generateVisionJson<T>(options: {
  systemPrompt: string;
  userPrompt: string;
  sourceBuffer: Buffer;
  sourceMime: string;
  timeoutMs?: number;
  maxOutputTokens?: number;
}): Promise<AiResult<T>> {
  const cfg = resolveAiProviderConfig();
  if (!cfg.textConfigured) {
    return {
      ok: false,
      reason: 'aiUnavailable',
      provider: cfg.provider,
      message: 'No AI provider API key is configured on the server.',
    };
  }

  const timeoutMs = options.timeoutMs ?? 25000;
  const maxOutputTokens = options.maxOutputTokens ?? 800;
  const base64Data = options.sourceBuffer.toString('base64');

  try {
    let rawText = '';

    if (cfg.provider === 'gemini') {
      const endpoint = `${cfg.baseUrl}/v1beta/models/${encodeURIComponent(cfg.textModel)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: options.systemPrompt }] },
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inline_data: {
                    mime_type: options.sourceMime,
                    data: base64Data,
                  },
                },
                { text: options.userPrompt },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens,
            responseMimeType: 'application/json',
          },
        }),
      });
      if (!res.ok) {
        return {
          ok: false,
          reason: 'upstreamError',
          provider: cfg.provider,
          message: `AI provider returned HTTP ${res.status}.`,
        };
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
    } else {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      };
      if (cfg.provider === 'openrouter') {
        headers['HTTP-Referer'] = (
          process.env.NEXT_PUBLIC_SITE_URL || 'https://hylodirect.vercel.app'
        ).trim();
        headers['X-Title'] = 'HyloDirect';
      }
      const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          model: cfg.textModel,
          temperature: 0.1,
          max_tokens: maxOutputTokens,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: options.systemPrompt },
            {
              role: 'user',
              content: [
                { type: 'text', text: options.userPrompt },
                {
                  type: 'image_url',
                  image_url: { url: `data:${options.sourceMime};base64,${base64Data}` },
                },
              ],
            },
          ],
        }),
      });
      if (!res.ok) {
        return {
          ok: false,
          reason: 'upstreamError',
          provider: cfg.provider,
          message: `AI provider returned HTTP ${res.status}.`,
        };
      }
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawText = json.choices?.[0]?.message?.content || '';
    }

    const parsed = extractJsonObject(rawText);
    if (!parsed || typeof parsed !== 'object') {
      return {
        ok: false,
        reason: 'invalidOutput',
        provider: cfg.provider,
        message: 'AI provider did not return valid JSON.',
      };
    }

    return {
      ok: true,
      data: parsed as T,
      provider: cfg.provider,
      model: cfg.textModel,
    };
  } catch (err) {
    if (isTimeoutError(err)) {
      return {
        ok: false,
        reason: 'timeout',
        provider: cfg.provider,
        message: 'AI vision request timed out.',
      };
    }
    return {
      ok: false,
      reason: 'upstreamError',
      provider: cfg.provider,
      message: err instanceof Error ? err.message : 'AI vision request failed.',
    };
  }
}

function extractGeminiImage(payload: unknown): { data: string; mimeType: string } | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;

  const direct = obj.output_image as { data?: unknown; mime_type?: unknown } | undefined;
  if (direct && typeof direct.data === 'string' && direct.data.length > 0) {
    return {
      data: direct.data,
      mimeType: typeof direct.mime_type === 'string' ? direct.mime_type : 'image/png',
    };
  }

  const steps = Array.isArray(obj.steps) ? obj.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i] as Record<string, unknown> | undefined;
    const collections = [step?.outputs, step?.content];
    for (const col of collections) {
      if (!Array.isArray(col)) continue;
      for (let j = col.length - 1; j >= 0; j--) {
        const part = col[j] as Record<string, unknown> | undefined;
        if (part?.type === 'image' && typeof part.data === 'string' && part.data.length > 0) {
          return {
            data: part.data,
            mimeType: typeof part.mime_type === 'string' ? part.mime_type : 'image/png',
          };
        }
      }
    }
  }
  return null;
}

export async function transcribeAudioBuffer(options: {
  audioBuffer: Buffer;
  audioMime: string;
  timeoutMs?: number;
}): Promise<AiResult<string>> {
  const cfg = resolveAiProviderConfig();
  if (!cfg.textConfigured) {
    return {
      ok: false,
      reason: 'aiUnavailable',
      provider: cfg.provider,
      message: 'No AI provider API key is configured for audio transcription.',
    };
  }

  const timeoutMs = options.timeoutMs ?? 25000;

  try {
    if (cfg.provider === 'gemini') {
      const endpoint = `${cfg.baseUrl}/v1beta/models/${encodeURIComponent(cfg.textModel)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inline_data: {
                    mime_type: options.audioMime,
                    data: options.audioBuffer.toString('base64'),
                  },
                },
                {
                  text: 'Transcribe this Indian grocery order voice note (Kannada, English, Hindi, or Dakhni). Exclude phone numbers, addresses, and personal names. Reply strictly with the transcribed grocery items, one per line.',
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 400,
          },
        }),
      });
      if (!res.ok) {
        return {
          ok: false,
          reason: 'upstreamError',
          provider: cfg.provider,
          message: `Audio transcription failed (HTTP ${res.status}).`,
        };
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
      if (!text) {
        return {
          ok: false,
          reason: 'invalidOutput',
          provider: cfg.provider,
          message: 'No speech detected in audio note.',
        };
      }
      return { ok: true, data: text, provider: cfg.provider, model: cfg.textModel };
    }

    if (cfg.provider === 'openai') {
      const form = new FormData();
      form.append('model', (process.env.OPENAI_AUDIO_MODEL || 'whisper-1').trim());
      const ext = options.audioMime.includes('m4a')
        ? 'm4a'
        : options.audioMime.includes('mp3') || options.audioMime.includes('mpeg')
          ? 'mp3'
          : 'ogg';
      form.append(
        'file',
        new Blob([new Uint8Array(options.audioBuffer)], { type: options.audioMime }),
        `note.${ext}`
      );
      const res = await fetch(`${cfg.baseUrl}/audio/transcriptions`, {
        method: 'POST',
        signal: AbortSignal.timeout(timeoutMs),
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
        body: form,
      });
      if (!res.ok) {
        return {
          ok: false,
          reason: 'upstreamError',
          provider: cfg.provider,
          message: `Audio transcription failed (HTTP ${res.status}).`,
        };
      }
      const json = (await res.json()) as { text?: string };
      const text = (json.text || '').trim();
      if (!text) {
        return {
          ok: false,
          reason: 'invalidOutput',
          provider: cfg.provider,
          message: 'No speech detected in audio note.',
        };
      }
      return {
        ok: true,
        data: text,
        provider: cfg.provider,
        model: (process.env.OPENAI_AUDIO_MODEL || 'whisper-1').trim(),
      };
    }

    return {
      ok: false,
      reason: 'aiUnavailable',
      provider: cfg.provider,
      message: 'Audio transcription is not available for the active AI provider.',
    };
  } catch (err) {
    if (isTimeoutError(err)) {
      return {
        ok: false,
        reason: 'timeout',
        provider: cfg.provider,
        message: 'Audio transcription timed out.',
      };
    }
    return {
      ok: false,
      reason: 'upstreamError',
      provider: cfg.provider,
      message: err instanceof Error ? err.message : 'Audio transcription failed.',
    };
  }
}

export async function generateStudioImageEdit(options: {
  sourceBuffer: Buffer;
  sourceMime: string;
  prompt: string;
  timeoutMs?: number;
}): Promise<AiResult<Buffer>> {
  const cfg = resolveAiProviderConfig();
  if (!cfg.imageConfigured) {
    return {
      ok: false,
      reason: 'aiUnavailable',
      provider: cfg.provider,
      message: 'AI studio image editing is not configured for the active provider.',
    };
  }

  const timeoutMs = options.timeoutMs ?? 30000;

  try {
    if (cfg.provider === 'gemini') {
      const res = await fetch(`${cfg.baseUrl}/v1/interactions`, {
        method: 'POST',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': cfg.apiKey,
        },
        body: JSON.stringify({
          model: cfg.imageModel,
          input: [
            {
              type: 'image',
              mime_type: options.sourceMime,
              data: options.sourceBuffer.toString('base64'),
            },
            { type: 'text', text: options.prompt },
          ],
          response_modalities: ['image'],
          response_format: {
            type: 'image',
            aspect_ratio: '1:1',
            image_size: '1K',
          },
        }),
      });
      if (!res.ok) {
        return {
          ok: false,
          reason: 'upstreamError',
          provider: cfg.provider,
          message: `AI image provider returned HTTP ${res.status}.`,
        };
      }
      const payload = (await res.json()) as unknown;
      const extracted = extractGeminiImage(payload);
      if (!extracted) {
        return {
          ok: false,
          reason: 'invalidOutput',
          provider: cfg.provider,
          message: 'AI model did not return an edited image.',
        };
      }
      return {
        ok: true,
        data: Buffer.from(extracted.data, 'base64'),
        provider: cfg.provider,
        model: cfg.imageModel,
      };
    }

    if (cfg.provider === 'openai') {
      const form = new FormData();
      form.append('model', cfg.imageModel);
      form.append('prompt', options.prompt);
      form.append('size', '1024x1024');
      form.append('response_format', 'b64_json');
      const ext = options.sourceMime.includes('png')
        ? 'png'
        : options.sourceMime.includes('webp')
          ? 'webp'
          : 'jpg';
      form.append(
        'image',
        new Blob([new Uint8Array(options.sourceBuffer)], { type: options.sourceMime }),
        `product.${ext}`
      );
      const res = await fetch(`${cfg.baseUrl}/images/edits`, {
        method: 'POST',
        signal: AbortSignal.timeout(timeoutMs),
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
        body: form,
      });
      if (!res.ok) {
        return {
          ok: false,
          reason: 'upstreamError',
          provider: cfg.provider,
          message: `AI image provider returned HTTP ${res.status}.`,
        };
      }
      const payload = (await res.json()) as {
        data?: Array<{ b64_json?: string; url?: string }>;
      };
      const first = payload.data?.[0];
      if (first?.b64_json) {
        return {
          ok: true,
          data: Buffer.from(first.b64_json, 'base64'),
          provider: cfg.provider,
          model: cfg.imageModel,
        };
      }
      if (first?.url && first.url.startsWith('https://')) {
        const imgRes = await fetch(first.url, { signal: AbortSignal.timeout(10000) });
        if (imgRes.ok) {
          return {
            ok: true,
            data: Buffer.from(await imgRes.arrayBuffer()),
            provider: cfg.provider,
            model: cfg.imageModel,
          };
        }
      }
      return {
        ok: false,
        reason: 'invalidOutput',
        provider: cfg.provider,
        message: 'AI image provider did not return image bytes.',
      };
    }

    return {
      ok: false,
      reason: 'aiUnavailable',
      provider: cfg.provider,
      message: 'AI studio image editing is not available for the active provider.',
    };
  } catch (err) {
    if (isTimeoutError(err)) {
      return {
        ok: false,
        reason: 'timeout',
        provider: cfg.provider,
        message: 'AI image enhancement timed out.',
      };
    }
    return {
      ok: false,
      reason: 'upstreamError',
      provider: cfg.provider,
      message: err instanceof Error ? err.message : 'AI image request failed.',
    };
  }
}
