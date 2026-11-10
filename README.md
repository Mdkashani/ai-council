# AI Council

Private, mobile-first AI council for multi-model conversations, live debate, critical analysis, and human-led evaluation.

## API architecture

The browser calls the same-origin Cloudflare Worker endpoints. Provider API keys are stored as Cloudflare Worker secrets and are never sent to the frontend.

### Supported providers

| Provider | Worker secret | API access |
| --- | --- | --- |
| OpenRouter | `OPENROUTER_API_KEY` | Includes free and paid models; free status is derived from zero input/output pricing in the provider catalog |
| Groq | `GROQ_API_KEY` | Free-tier quotas may apply; model availability and limits depend on the account |
| DeepSeek | `DEEPSEEK_API_KEY` | Low-cost API; not a permanently free API |
| OpenAI | `OPENAI_API_KEY` | Paid API account/credits required |
| Anthropic (Claude) | `ANTHROPIC_API_KEY` | Paid API account/credits required |

Only configure the providers you intend to use. Missing provider secrets do not prevent other providers from working.

### Configure a provider secret

From the Cloudflare dashboard, open **Workers & Pages → ai-council → Settings → Variables and Secrets**, add the exact secret name from the table above, and paste the corresponding API key as a **Secret** (not a plain-text variable). Save the changes and redeploy/restart the Worker if Cloudflare requests it.

Never put provider keys in HTML, React source, browser storage, GitHub files, or screenshots.

### Deployments

- `main` is the production branch. Its build runs `npx wrangler deploy`.
- Other branches are previews. Their build runs `npx wrangler versions upload`, which does not change production.
- Preview builds are configured in Cloudflare under Builds ➜ Previews. Keep the Preview command set to `npx wrangler versions upload`.

### API endpoints

- `GET /api/health` — reports which provider keys are configured; never returns key values.
- `GET /api/providers` — provider connection status.
- `GET /api/models` — merges available model catalogs from configured providers.
- `POST /api/council` — sends one question to up to six selected models in parallel; one provider failure does not stop the others.

Model references use the format `provider::model-id`. Anthropic's Messages API is adapted to the same response shape used by the frontend.

### Important access and pricing notes

- Free website access to ChatGPT or Claude does not grant free API access. OpenAI and Anthropic API usage requires API credentials and available billing/credits.
- Groq free-tier availability is quota-limited and can change.
- DeepSeek API is low-cost, not a permanent free tier.
- OpenRouter free models are identified from the current catalog pricing; availability and rate limits can change.
- The Worker URL is publicly reachable unless separately protected. Keeping API keys server-side protects the keys, but does not by itself prevent another person from calling a public API endpoint and consuming the account quota. Add Cloudflare Access or an application-level authentication layer before treating the endpoint as private.

## LMArena website handoff

The council UI includes a mobile-friendly LMArena panel. It opens the official Arena website, copies the current council question, and imports a response pasted by the user into the active session under the model name entered by the user.

This first integration is deliberately user-operated:
- It does not collect Arena cookies, authentication tokens, or reCAPTCHA tokens.
- It does not impersonate the browser session or call undocumented Arena endpoints.
- The user signs in and interacts with Arena directly in their own browser.
- Responses are imported into the same council answer list and can be reviewed alongside API responses.

Automatic session relay is not enabled. The current panel is a functional browser handoff, not an automated Arena API connection.
