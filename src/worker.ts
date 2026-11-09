interface Env {
  OPENROUTER_API_KEY?: string
  ASSETS: { fetch(request: Request): Promise<Response> }
}

const OPENROUTER_BASE = "https://openrouter.ai/api/v1"
const MAX_QUESTION_LENGTH = 12000
const MAX_MODELS = 6

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  })
}

function openRouterHeaders(apiKey: string): HeadersInit {
  return {
    "Authorization": `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer": "https://ai-council.mostafa-d-kashani.workers.dev",
    "X-Title": "AI Council"
  }
}

async function getModels(apiKey: string): Promise<Response> {
  const upstream = await fetch(`${OPENROUTER_BASE}/models`, {
    headers: { "Authorization": `Bearer ${apiKey}` }
  })

  if (!upstream.ok) {
    return json({ ok: false, error: "OpenRouter model catalog request failed", upstreamStatus: upstream.status }, 502)
  }

  const payload = await upstream.json() as {
    data?: Array<{
      id: string
      name?: string
      description?: string
      context_length?: number
      pricing?: { prompt?: string; completion?: string }
    }>
  }

  const models = (payload.data ?? []).map(model => ({
    id: model.id,
    name: model.name ?? model.id,
    description: model.description ?? "",
    contextLength: model.context_length ?? null,
    pricing: model.pricing ?? null
  }))

  return json({ ok: true, models })
}

async function runCouncil(request: Request, apiKey: string): Promise<Response> {
  let body: { question?: unknown; models?: unknown }

  try {
    body = await request.json() as typeof body
  } catch {
    return json({ ok: false, error: "Invalid JSON body" }, 400)
  }

  const question = typeof body.question === "string" ? body.question.trim() : ""
  const models = Array.isArray(body.models) ? body.models : []

  if (!question) return json({ ok: false, error: "Question is required" }, 400)
  if (question.length > MAX_QUESTION_LENGTH) {
    return json({ ok: false, error: `Question exceeds ${MAX_QUESTION_LENGTH} characters` }, 413)
  }
  if (models.length < 1 || models.length > MAX_MODELS) {
    return json({ ok: false, error: `Select between 1 and ${MAX_MODELS} models` }, 400)
  }
  if (!models.every(model => typeof model === "string" && /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._:-]+$/.test(model))) {
    return json({ ok: false, error: "One or more model IDs are invalid" }, 400)
  }

  const answers = await Promise.all(models.map(async modelId => {
    try {
      const upstream = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
        method: "POST",
        headers: openRouterHeaders(apiKey),
        body: JSON.stringify({
          model: modelId,
          messages: [{ role: "user", content: question }],
          temperature: 0.3,
          max_tokens: 1600
        })
      })

      const payload = await upstream.json() as {
        choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>
        error?: { message?: string }
        usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }
      }

      if (!upstream.ok) {
        return {
          modelId,
          ok: false,
          body: "",
          error: payload.error?.message ?? `Provider returned HTTP ${upstream.status}`
        }
      }

      const content = payload.choices?.[0]?.message?.content
      const answer = typeof content === "string"
        ? content
        : Array.isArray(content)
          ? content.filter(part => part.type === "text").map(part => part.text ?? "").join("\n")
          : ""

      return {
        modelId,
        ok: Boolean(answer),
        body: answer,
        error: answer ? undefined : "The model returned an empty response",
        usage: payload.usage ?? null
      }
    } catch {
      return { modelId, ok: false, body: "", error: "Network error while contacting the model provider" }
    }
  }))

  return json({ ok: true, answers })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === "/api/health") {
      if (request.method !== "GET") {
        return json({ ok: false, error: "Method not allowed" }, 405)
      }

      return json({
        ok: true,
        service: "ai-council",
        openRouterConfigured: Boolean(env.OPENROUTER_API_KEY)
      })
    }

    if (url.pathname === "/api/models") {
      if (request.method !== "GET") return json({ ok: false, error: "Method not allowed" }, 405)
      if (!env.OPENROUTER_API_KEY) return json({ ok: false, error: "OpenRouter API key is not configured" }, 503)

      try {
        return await getModels(env.OPENROUTER_API_KEY)
      } catch {
        return json({ ok: false, error: "Could not reach OpenRouter model catalog" }, 502)
      }
    }

    if (url.pathname === "/api/council") {
      if (request.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405)
      if (!env.OPENROUTER_API_KEY) return json({ ok: false, error: "OpenRouter API key is not configured" }, 503)
      return runCouncil(request, env.OPENROUTER_API_KEY)
    }

    if (url.pathname.startsWith("/api/")) {
      return json({ ok: false, error: "Not found" }, 404)
    }

    return env.ASSETS.fetch(request)
  }
}
