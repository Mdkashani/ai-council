interface Env {
  OPENROUTER_API_KEY?: string
  GROQ_API_KEY?: string
  DEEPSEEK_API_KEY?: string
  OPENAI_API_KEY?: string
  ANTHROPIC_API_KEY?: string
  ASSETS: { fetch(request: Request): Promise<Response> }
}

type ProviderId = "openrouter" | "groq" | "deepseek" | "openai" | "anthropic"

type ModelRecord = {
  id: string
  name: string
  description?: string
  contextLength?: number | null
  pricing?: { prompt?: string; completion?: string } | null
  provider: ProviderId
  access: string
  free?: boolean
}

const MAX_QUESTION_LENGTH = 12000
const MAX_MODELS = 6
const PROVIDERS: Record<ProviderId, { name: string; base: string; envKey: keyof Env; access: string }> = {
  openrouter: { name: "OpenRouter", base: "https://openrouter.ai/api/v1", envKey: "OPENROUTER_API_KEY", access: "مدل‌های رایگان و پولی؛ بر اساس قیمت مدل" },
  groq: { name: "Groq", base: "https://api.groq.com/openai/v1", envKey: "GROQ_API_KEY", access: "سهمیه رایگان محدود؛ وابسته به مدل و حساب" },
  deepseek: { name: "DeepSeek", base: "https://api.deepseek.com", envKey: "DEEPSEEK_API_KEY", access: "API کم‌هزینه؛ رایگان دائمی نیست" },
  openai: { name: "OpenAI", base: "https://api.openai.com/v1", envKey: "OPENAI_API_KEY", access: "API پولی؛ نیازمند اعتبار" },
  anthropic: { name: "Anthropic", base: "https://api.anthropic.com/v1", envKey: "ANTHROPIC_API_KEY", access: "API پولی؛ نیازمند اعتبار" }
}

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

function configuredProviders(env: Env) {
  return (Object.entries(PROVIDERS) as [ProviderId, typeof PROVIDERS[ProviderId]][]).map(([id, provider]) => ({
    id,
    name: provider.name,
    configured: Boolean(env[provider.envKey]),
    access: provider.access
  }))
}

function authHeaders(apiKey: string): HeadersInit {
  return {
    "Authorization": `Bearer ${apiKey}`,
    "Content-Type": "application/json"
  }
}

// Upstream bodies may be HTML or truncated; never pass parser internals to the client.
function parseUpstreamJson<T extends object>(raw: string): T {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error("Malformed upstream response")
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("Malformed upstream response")
  return parsed as T
}

async function readProviderModels(providerId: ProviderId, apiKey: string): Promise<ModelRecord[]> {
  const provider = PROVIDERS[providerId]
  const headers: HeadersInit = providerId === "anthropic"
    ? { "x-api-key": apiKey, "anthropic-version": "2023-06-01" }
    : { "Authorization": `Bearer ${apiKey}` }
  const response = await fetch(`${provider.base}/models`, { headers, signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw new Error(`${provider.name} returned HTTP ${response.status}`)
  const payload = parseUpstreamJson<{ data?: Array<Record<string, unknown>> }>(await response.text())
  return (payload.data ?? []).map(model => {
    const modelId = String(model.id ?? "")
    const pricing = model.pricing as { prompt?: string; completion?: string } | undefined
    const isFree = providerId === "openrouter" && pricing
      ? Number(pricing.prompt) === 0 && Number(pricing.completion) === 0
      : false
    return {
      id: `${providerId}::${modelId}`,
      name: String(model.name ?? modelId),
      description: typeof model.description === "string" ? model.description : "",
      contextLength: typeof model.context_length === "number" ? model.context_length : null,
      pricing: pricing ?? null,
      provider: providerId,
      access: provider.access,
      free: isFree
    }
  }).filter(model => model.id.endsWith("::") === false)
}

async function getModels(env: Env): Promise<Response> {
  const available = (Object.keys(PROVIDERS) as ProviderId[]).filter(id => Boolean(env[PROVIDERS[id].envKey]))
  const results = await Promise.all(available.map(async id => {
    try {
      return { id, models: await readProviderModels(id, env[PROVIDERS[id].envKey] as string), error: null }
    } catch (error) {
      return { id, models: [] as ModelRecord[], error: error instanceof Error ? error.message : "Catalog request failed" }
    }
  }))
  const models = results.flatMap(result => result.models)
  const providers = configuredProviders(env).map(provider => ({
    ...provider,
    catalogOk: results.find(result => result.id === provider.id) ? !results.find(result => result.id === provider.id)?.error : false,
    catalogError: results.find(result => result.id === provider.id)?.error ?? null,
    modelCount: results.find(result => result.id === provider.id)?.models.length ?? 0
  }))
  return json({ ok: true, providers, models })
}

function splitModelRef(modelRef: string): { provider: ProviderId; model: string } | null {
  const separator = modelRef.indexOf("::")
  if (separator < 1) return null
  const provider = modelRef.slice(0, separator) as ProviderId
  const model = modelRef.slice(separator + 2)
  if (!(provider in PROVIDERS) || !model || model.length > 200) return null
  return { provider, model }
}

async function callProvider(providerId: ProviderId, apiKey: string, model: string, question: string) {
  const provider = PROVIDERS[providerId]
  const isAnthropic = providerId === "anthropic"
  const endpoint = isAnthropic ? `${provider.base}/messages` : `${provider.base}/chat/completions`
  const headers: HeadersInit = isAnthropic
    ? { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "Content-Type": "application/json" }
    : authHeaders(apiKey)
  const body = isAnthropic
    ? { model, max_tokens: 1600, messages: [{ role: "user", content: question }] }
    : { model, messages: [{ role: "user", content: question }], temperature: 0.3, max_tokens: 1600, stream: false }

  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(90000)
  })
  const raw = await response.text()
  if (!response.ok) {
    let providerError: string | undefined
    try {
      const failure = JSON.parse(raw) as { error?: { message?: string | { message?: string } }; message?: string }
      const errorField = failure.error?.message
      providerError = typeof errorField === "string" ? errorField : errorField?.message ?? failure.message
    } catch {
      providerError = undefined
    }
    throw new Error(providerError?.slice(0, 300) || `${provider.name} returned HTTP ${response.status}`)
  }
  const payload = parseUpstreamJson<{
    choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>
    content?: Array<{ type?: string; text?: string }>
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number; input_tokens?: number; output_tokens?: number }
  }>(raw)

  const rawContent = isAnthropic
    ? payload.content
    : payload.choices?.[0]?.message?.content
  const answer = typeof rawContent === "string"
    ? rawContent
    : Array.isArray(rawContent)
      ? rawContent.filter(part => part.type === "text").map(part => part.text ?? "").join("\n")
      : ""
  const usage = payload.usage ? {
    prompt_tokens: payload.usage.prompt_tokens ?? payload.usage.input_tokens,
    completion_tokens: payload.usage.completion_tokens ?? payload.usage.output_tokens,
    total_tokens: payload.usage.total_tokens ?? (
      (payload.usage.prompt_tokens ?? payload.usage.input_tokens ?? 0) +
      (payload.usage.completion_tokens ?? payload.usage.output_tokens ?? 0)
    )
  } : null
  if (!answer) throw new Error("The model returned an empty response")
  return { answer, usage }
}

async function runCouncil(request: Request, env: Env): Promise<Response> {
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return json({ ok: false, error: "Content-Type must be application/json" }, 415)
  }
  let parsed: unknown
  try {
    parsed = await request.json()
  } catch {
    return json({ ok: false, error: "Invalid JSON body" }, 400)
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return json({ ok: false, error: "Request body must be a JSON object" }, 400)
  }
  const body = parsed as { question?: unknown; models?: unknown }

  const question = typeof body.question === "string" ? body.question.trim() : ""
  const models = Array.isArray(body.models) ? body.models : []
  if (!question) return json({ ok: false, error: "Question is required" }, 400)
  if (question.length > MAX_QUESTION_LENGTH) return json({ ok: false, error: `Question exceeds ${MAX_QUESTION_LENGTH} characters` }, 413)
  if (models.length < 1 || models.length > MAX_MODELS) return json({ ok: false, error: `Select between 1 and ${MAX_MODELS} models` }, 400)
  if (!models.every(model => typeof model === "string" && model.length <= 260 && splitModelRef(model))) {
    return json({ ok: false, error: "One or more model references are invalid" }, 400)
  }
  // Duplicates would bill the same model more than once for one request.
  if (new Set(models).size !== models.length) {
    return json({ ok: false, error: "Each model may be selected only once" }, 400)
  }

  const answers = await Promise.all((models as string[]).map(async modelRef => {
    const parsed = splitModelRef(modelRef)!
    const rawKey = env[PROVIDERS[parsed.provider].envKey]
    const apiKey = typeof rawKey === "string" ? rawKey : undefined
    if (!apiKey) return { modelId: modelRef, ok: false, body: "", error: `${PROVIDERS[parsed.provider].name} API key is not configured` }
    try {
      const result = await callProvider(parsed.provider, apiKey, parsed.model, question)
      return { modelId: modelRef, ok: true, body: result.answer, usage: result.usage }
    } catch (error) {
      return { modelId: modelRef, ok: false, body: "", error: error instanceof Error ? error.message : "Provider request failed" }
    }
  }))
  return json({ ok: true, answers })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === "/api/health") {
      if (request.method !== "GET") return json({ ok: false, error: "Method not allowed" }, 405)
      return json({ ok: true, service: "ai-council", providers: configuredProviders(env) })
    }
    if (url.pathname === "/api/providers") {
      if (request.method !== "GET") return json({ ok: false, error: "Method not allowed" }, 405)
      return json({ ok: true, providers: configuredProviders(env) })
    }
    if (url.pathname === "/api/models") {
      if (request.method !== "GET") return json({ ok: false, error: "Method not allowed" }, 405)
      try {
        return await getModels(env)
      } catch {
        return json({ ok: false, error: "Could not load provider model catalogs" }, 502)
      }
    }
    if (url.pathname === "/api/council") {
      if (request.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405)
      return runCouncil(request, env)
    }
    if (url.pathname.startsWith("/api/")) return json({ ok: false, error: "Not found" }, 404)
    return env.ASSETS.fetch(request)
  }
}
