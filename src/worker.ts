interface Env {
  OPENROUTER_API_KEY?: string
  ASSETS: { fetch(request: Request): Promise<Response> }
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

    if (url.pathname.startsWith("/api/")) {
      return json({ ok: false, error: "Not found" }, 404)
    }

    return env.ASSETS.fetch(request)
  }
}
