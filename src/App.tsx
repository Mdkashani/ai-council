import { useEffect, useMemo, useState } from 'react'
import { Activity, ArrowDown, Check, ChevronDown, CircleHelp, Copy, Crown, GitBranch, Menu, MessageSquare, Plus, Send, ShieldCheck, SlidersHorizontal, Sparkles, Users, X } from 'lucide-react'
import type { CouncilMode } from './lib/types'
import ArenaBridge from './components/ArenaBridge'

type ProviderInfo = {
  id: string
  name: string
  configured: boolean
  access: string
  catalogOk?: boolean
  catalogError?: string | null
  modelCount?: number
}
type ModelInfo = {
  id: string
  name: string
  description?: string
  contextLength?: number | null
  provider: string
  access: string
  free?: boolean
  pricing?: { prompt?: string; completion?: string } | null
}
type CouncilAnswer = {
  modelId: string
  ok: boolean
  body: string
  error?: string
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | null
}

const modeLabels: Record<CouncilMode, { title: string; sub: string }> = {
  quick: { title: 'پاسخ سریع', sub: 'پاسخ‌های مستقل و موازی' },
  live: { title: 'شورای زنده', sub: 'نقد و واکنش متقابل' },
  deep: { title: 'مناظره عمیق', sub: 'بررسی چندمرحله‌ای و ساختاریافته' }
}

const MAX_QUESTION_CHARS = 12000
const MAX_OUTPUT_TOKENS = 1600
const REQUEST_TIMEOUT_MS = 150000

// Label derived only from catalog pricing. Unknown pricing is never shown as free.
function costLabel(model: ModelInfo): string {
  if (model.free === true) return 'رایگان (طبق قیمت کاتالوگ)'
  if (model.pricing?.prompt != null && model.pricing?.completion != null) return 'پولی'
  return 'هزینه نامشخص'
}

// Conservative upper bound: about 1 token per 2 characters of input, plus the output cap.
// Returns null when any paid model lacks reliable pricing, so no estimate is shown.
function estimateMaxCost(models: ModelInfo[], questionLength: number): number | null {
  let total = 0
  for (const m of models) {
    const prompt = Number(m.pricing?.prompt)
    const completion = Number(m.pricing?.completion)
    if (!Number.isFinite(prompt) || !Number.isFinite(completion)) return null
    total += Math.ceil(questionLength / 2) * prompt + MAX_OUTPUT_TOKENS * completion
  }
  return total
}

// Non-JSON responses (e.g. a gateway HTML error page) must not leak parser messages to the UI.
async function readJson<T>(response: Response): Promise<T> {
  try {
    return await response.json() as T
  } catch {
    throw new Error('پاسخ نامعتبر از سرور دریافت شد')
  }
}

export default function App() {
  const [catalog, setCatalog] = useState<ModelInfo[]>([])
  const [catalogReload, setCatalogReload] = useState(0)
  const [providers, setProviders] = useState<ProviderInfo[]>([])
  const [selectedModels, setSelectedModels] = useState<string[]>([])
  const [modelSearch, setModelSearch] = useState('')
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogError, setCatalogError] = useState('')
  const [mode, setMode] = useState<CouncilMode>('quick')
  const [question, setQuestion] = useState('')
  const [activeQuestion, setActiveQuestion] = useState('')
  const [answers, setAnswers] = useState<CouncilAnswer[]>([])
  const [round, setRound] = useState(0)
  const [scores, setScores] = useState<Record<string, number>>({})
  const [expanded, setExpanded] = useState<string[]>([])
  const [showSettings, setShowSettings] = useState(false)
  const [session, setSession] = useState(1)
  const [submitting, setSubmitting] = useState(false)
  const [requestError, setRequestError] = useState('')
  const [confirmPaid, setConfirmPaid] = useState(false)

  function importArenaAnswer(modelName: string, body: string) {
    const slug = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const modelId = `lmarena::${slug}`
    const model: ModelInfo = { id: modelId, name: modelName, provider: 'lmarena', access: 'واردشده از وب‌سایت LMArena' }
    setCatalog(prev => [...prev, model])
    setAnswers(prev => [...prev, { modelId, ok: true, body }])
    setActiveQuestion(current => current || question.trim() || 'پاسخ واردشده از LMArena')
    setRound(current => current || 1)
    setExpanded(prev => [...prev, modelId])
    setRequestError('')
  }
  const enabled = useMemo(() => selectedModels.map(id => catalog.find(m => m.id === id)).filter((m): m is ModelInfo => Boolean(m)), [selectedModels, catalog])
  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase()
    // Imported LMArena entries are display-only and must never be sent to the API.
    return catalog.filter(m => m.provider !== 'lmarena' && !selectedModels.includes(m.id) && (!q || m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q))).slice(0, 15)
  }, [catalog, modelSearch, selectedModels])

  useEffect(() => {
    let active = true
    setCatalogLoading(true)
    setCatalogError('')
    fetch('/api/models')
      .then(async response => {
        const data = await readJson<{ ok?: boolean; error?: string; providers?: ProviderInfo[]; models?: ModelInfo[] }>(response)
        if (!response.ok || !data.ok || !data.models) throw new Error(data.error || 'دریافت فهرست مدل‌ها ناموفق بود')
        setProviders(data.providers ?? [])
        return data.models
      })
      .then(models => {
        if (active) {
          setCatalog(models)
          setCatalogError('')
        }
      })
      .catch(error => {
        if (active) setCatalogError(error instanceof Error ? error.message : 'خطا در ارتباط با سرور')
      })
      .finally(() => {
        if (active) setCatalogLoading(false)
      })
    return () => { active = false }
  }, [catalogReload])

  function toggleModel(id: string) {
    setConfirmPaid(false)
    setSelectedModels(prev => prev.includes(id)
      ? prev.filter(item => item !== id)
      : prev.length < 6 ? [...prev, id] : prev)
  }

  // Models that may incur charges: anything not confirmed free by catalog pricing.
  const paidSelected = enabled.filter(m => m.free !== true)
  const maxCost = estimateMaxCost(paidSelected, question.trim().length)

  // Paid sessions need two explicit clicks: first shows the estimate, second sends.
  function handleSend() {
    if (paidSelected.length > 0 && !confirmPaid) {
      setConfirmPaid(true)
      return
    }
    void startCouncil()
  }

  async function startCouncil() {
    if (!question.trim() || selectedModels.length < 1 || submitting) return
    const submittedQuestion = question.trim()
    setSubmitting(true)
    setRequestError('')
    setActiveQuestion(submittedQuestion)
    setAnswers([])
    setRound(1)
    setScores({})
    setExpanded(selectedModels)
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    try {
      const response = await fetch('/api/council', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: submittedQuestion, models: selectedModels }),
        signal: controller.signal
      })
      const data = await readJson<{ ok?: boolean; error?: string; answers?: CouncilAnswer[] }>(response)
      if (!response.ok || !data.ok || !Array.isArray(data.answers)) throw new Error(data.error || 'درخواست شورا ناموفق بود')
      setAnswers(data.answers)
      setQuestion('')
    } catch (error) {
      const timedOut = error instanceof DOMException && error.name === 'AbortError'
      setRequestError(timedOut
        ? 'زمان دریافت پاسخ تمام شد. متن سؤال حفظ شده است؛ می‌توانید دوباره تلاش کنید.'
        : error instanceof Error ? error.message : 'خطای نامشخص در دریافت پاسخ‌ها')
    } finally {
      window.clearTimeout(timer)
      setSubmitting(false)
      setConfirmPaid(false)
    }
  }

  function newSession() {
    setSession(s => s + 1)
    setAnswers([])
    setActiveQuestion('')
    setRound(0)
    setScores({})
    setExpanded([])
    setRequestError('')
  }
  function toggleExpanded(id: string) {
    setExpanded(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }
  function copyText(text: string) {
    void navigator.clipboard?.writeText(text)
  }

  return <div className="app-shell">
    <header className="topbar">
      <div className="brand"><div className="brand-mark"><GitBranch size={20}/></div><div><strong>AI COUNCIL</strong><small>HUMAN-LED INTELLIGENCE</small></div></div>
      <div className="top-actions"><span className="demo-pill live-pill"><span/> LIVE SOURCES</span><button className="icon-btn" onClick={() => setShowSettings(v => !v)} aria-label="تنظیمات"><SlidersHorizontal size={18}/></button><button className="icon-btn mobile-menu" aria-label="منو"><Menu size={19}/></button></div>
    </header>

    <div className="workspace">
      <aside className="sidebar">
        <button className="new-session" onClick={newSession}><Plus size={17}/> جلسه جدید</button>
        <div className="side-label">فضای کاری</div>
        <button className="side-link active"><MessageSquare size={16}/> شورای فعال</button>
        <button className="side-link" onClick={() => setShowSettings(v => !v)}><Users size={16}/> اعضای شورا</button>
        <div className="side-label history-label">تاریخچه جلسات</div>
        {activeQuestion ? <div className="history-item"><span className="history-dot"/><span>{activeQuestion.slice(0, 38)}{activeQuestion.length > 38 ? '…' : ''}</span></div> : <p className="empty-history">جلسه‌ای ثبت نشده است</p>}
        <div className="sidebar-foot"><ShieldCheck size={15}/><span>داوری نهایی با انسان است</span></div>
      </aside>

      <main className="main-content">
        <div className="page-heading">
          <div><div className="eyebrow"><span className="live-dot"/> WORKSPACE / SESSION {String(session).padStart(2, '0')}</div><h1>اتاق شورای هوش مصنوعی</h1><p>شش دیدگاه مستقل؛ یک داور انسانی.</p></div>
          <button className="secondary-btn" onClick={() => setShowSettings(v => !v)}><SlidersHorizontal size={16}/> تنظیم شورا</button>
        </div>

        <section className="council-strip">
          <div className="section-top"><div><h2>اعضای شورا</h2><p>مدل‌های API را انتخاب کنید؛ پاسخ‌های LMArena نیز در همین جلسه ثبت می‌شوند</p></div><span className="count">{selectedModels.length} / 6 انتخاب‌شده</span></div>
          <div className="provider-status-list">
            {providers.map(provider => <span key={provider.id} className={'provider-status ' + (provider.configured && provider.catalogOk ? 'provider-ready' : provider.configured ? 'provider-warning' : 'provider-off')}>
              <i/>{provider.name}: {provider.configured ? provider.catalogOk ? provider.modelCount + ' مدل' : 'خطای فهرست' : 'کلید تنظیم نشده'}
            </span>)}
          </div>
          {catalogLoading && <p className="catalog-status">در حال دریافت فهرست مدل‌ها از ارائه‌دهندگان فعال…</p>}
          {catalogError && <div className="error-note">{catalogError} <button className="secondary-btn" onClick={() => setCatalogReload(n => n + 1)}>تلاش مجدد</button></div>}
          {!catalogLoading && !catalogError && <div className="catalog-picker">
            <input value={modelSearch} onChange={e => setModelSearch(e.target.value)} placeholder="جست‌وجوی مدل؛ مثلاً GPT، Claude، Gemini…" aria-label="جست‌وجوی مدل"/>
            <div className="catalog-results">
              {filteredModels.map(model => <button key={model.id} className="catalog-item" onClick={() => toggleModel(model.id)}>
                <span><b>{model.name}</b><small>{model.provider.toUpperCase()} · {model.id.split('::').slice(1).join('::')}</small><em>{costLabel(model)}</em></span><Plus size={15}/>
              </button>)}
              {filteredModels.length === 0 && <p className="catalog-status">{catalog.length === 0 ? 'هیچ ارائه‌دهنده‌ای هنوز API Key فعال ندارد یا دریافت فهرست مدل‌ها ناموفق بوده است.' : 'مدلی با این عبارت پیدا نشد.'}</p>}
            </div>
          </div>}
          {enabled.length > 0 && <div className="model-grid selected-grid">
            {enabled.map((model, index) => <button key={model.id} className="model-chip selected" onClick={() => toggleModel(model.id)} title="برای حذف کلیک کنید">
              <span className="avatar">{model.name.slice(0, 1).toUpperCase()}</span><span className="model-meta"><b>{model.name}</b><small>{model.provider.toUpperCase()} · {model.id.split('::').slice(1).join('::')} · {costLabel(model)}</small></span><X size={14}/>
            </button>)}
          </div>}
          {selectedModels.length >= 6 && <p className="catalog-status">حداکثر شش مدل انتخاب شده است. برای افزودن مدل دیگر، ابتدا یکی را حذف کنید.</p>}
        </section>

        <section className="mode-panel">
          <div className="section-top"><div><h2>حالت جلسه</h2><p>نوع بررسی را مشخص کنید</p></div><CircleHelp size={17} className="muted-icon"/></div>
          <div className="mode-tabs">
            {(Object.keys(modeLabels) as CouncilMode[]).map(key => <button key={key} onClick={() => setMode(key)} className={'mode-tab ' + (mode === key ? 'active' : '')}><b>{modeLabels[key].title}</b><small>{modeLabels[key].sub}</small></button>)}
          </div>
        </section>

        {showSettings && <section className="settings-panel"><div className="section-top"><div><h2>تنظیمات اتصال‌دهنده‌ها</h2><p>وضعیت اتصال ارائه‌دهندگان API</p></div><button className="icon-btn" onClick={() => setShowSettings(false)}><X size={17}/></button></div><div className="setting-note"><ShieldCheck size={17}/> کلیدهای API فقط در Cloudflare Worker نگهداری می‌شوند و به مرورگر ارسال نمی‌شوند.</div>{providers.map(provider => <div className="provider-setting" key={provider.id}><div><b>{provider.name}</b><small>{provider.access}</small></div><span className={provider.configured ? 'configured-label' : 'missing-label'}>{provider.configured ? provider.catalogOk ? 'متصل' : 'کلید ثبت شده؛ خطای دریافت مدل' : 'نیازمند API Key'}</span></div>)}<div className="setting-row"><span>تعداد مدل‌های انتخاب‌شده</span><b>{selectedModels.length} از ۶</b></div></section>}

        <section className="composer-card">
          <div className="composer-label"><Sparkles size={16}/> موضوع مورد بررسی</div>
          <textarea value={question} onChange={e => { setQuestion(e.target.value); setConfirmPaid(false) }} maxLength={MAX_QUESTION_CHARS} placeholder="پرسش یا مسئله‌ای را برای بررسی شورا وارد کنید..." rows={3}/>
          {confirmPaid && <div className="notice"><ShieldCheck size={16}/><span><b>این جلسه ممکن است هزینه داشته باشد.</b> مدل‌های پولی یا با قیمت نامشخص: {paidSelected.map(m => m.name).join('، ')}. {maxCost == null ? 'برای این مدل‌ها تخمین قابل‌اطمینان وجود ندارد.' : `حداکثر تخمینی: حدود $${maxCost.toFixed(4)} (بر اساس قیمت کاتالوگ و سقف ${MAX_OUTPUT_TOKENS} توکن خروجی).`} برای ارسال، دکمه «تأیید و ارسال» را بزنید.</span><button className="secondary-btn" onClick={() => setConfirmPaid(false)}>انصراف</button></div>}
          <div className="composer-bottom"><span>{selectedModels.length === 0 ? 'ابتدا حداقل یک مدل انتخاب کنید' : 'پاسخ مستقیم از مدل‌های انتخاب‌شده دریافت می‌شود'}</span><button className="send-btn" onClick={handleSend} disabled={!question.trim() || selectedModels.length === 0 || submitting || catalogLoading}>{submitting ? 'در حال دریافت پاسخ‌ها…' : confirmPaid ? 'تأیید و ارسال' : 'شروع جلسه'} <Send size={16}/></button></div>
        </section>

        <ArenaBridge question={activeQuestion || question} onImport={importArenaAnswer} />

        {requestError && <div className="error-note request-error">{requestError}{question.trim() && <button className="secondary-btn" onClick={handleSend} disabled={submitting}>تلاش مجدد</button>}</div>}
        {activeQuestion && <section className="results-section">
          <div className="results-heading"><div><div className="eyebrow">SESSION IN PROGRESS</div><h2>موضوع جلسه</h2><p className="active-question">{activeQuestion}</p></div><span className="round-badge">دور {round}</span></div>
          {submitting && <div className="catalog-status">درخواست به مدل‌ها ارسال شده؛ منتظر پاسخ هستیم…</div>}
          <div className="notice"><Activity size={16}/><span>پاسخ‌های این بخش مستقیماً از API مدل‌های انتخاب‌شده دریافت می‌شوند. شکست یک مدل، پاسخ مدل‌های دیگر را متوقف نمی‌کند.</span></div>
          <div className="answer-list">
            {answers.map((answer, index) => {
              const model = catalog.find(m => m.id === answer.modelId)
              const isOpen = expanded.includes(answer.modelId)
              return <article className="answer-card" key={answer.modelId}>
                <div className="answer-head"><div className="answer-identity"><span className="avatar large">{model?.name.slice(0, 1).toUpperCase() ?? '?'}</span><div><b>{model?.name ?? answer.modelId}</b><small>{!answer.ok ? 'خطای دریافت پاسخ' : model?.provider === 'lmarena' ? 'واردشده از LMArena (دستی)' : 'پاسخ واقعی مدل از API'}</small></div></div><div className="answer-tools"><span className="answer-number">۰{index + 1}</span><button className="icon-btn" onClick={() => copyText(answer.body || answer.error || '')} aria-label="کپی پاسخ"><Copy size={15}/></button><button className="icon-btn" onClick={() => toggleExpanded(answer.modelId)} aria-label="باز و بسته کردن">{isOpen ? <ChevronDown size={16}/> : <ArrowDown size={16}/>}</button></div></div>
                {isOpen && <div className="answer-body">{answer.ok ? answer.body.split('\n').map((line, i) => line ? <p key={i}>{line}</p> : <div key={i} className="paragraph-gap"/>) : <p className="model-error">{answer.error || 'پاسخی دریافت نشد'}</p>}</div>}
                {answer.usage?.total_tokens != null && <div className="token-meta">توکن مصرف‌شده: {answer.usage.total_tokens}</div>}
                <div className="score-row"><span>ارزیابی انسانی</span><div className="score-controls">{['دقت','استدلال','وضوح','شواهد'].map((label, j) => <label key={label}><small>{label}</small><select value={scores[`${answer.modelId}|${j}`] ?? 0} onChange={e => setScores(s => ({...s, [`${answer.modelId}|${j}`]: Number(e.target.value)}))}><option value={0}>—</option>{[20,40,60,80,100].map(v => <option key={v} value={v}>{v}</option>)}</select></label>)}</div></div>
              </article>
            })}
          </div>
          {answers.length > 0 && mode !== 'quick' && <div className="debate-actions"><div><b>مرحله مناظره متقابل</b><small>ارسال پاسخ‌های اولیه فعال است؛ موتور مناظره چندمرحله‌ای در مرحله بعد پیاده‌سازی می‌شود.</small></div><span className="round-badge">در دست توسعه</span></div>}
          <div className="verdict-card"><div className="verdict-icon"><Crown size={19}/></div><div><b>حکم نهایی با شماست</b><p>هیچ مدلی برنده شورا را تعیین نمی‌کند. ارزیابی و نتیجه نهایی متعلق به داور انسانی است.</p></div></div>
        </section>}
        <footer className="footer"><span>AI COUNCIL · PRIVATE WORKSPACE</span><span>ساخته‌شده برای تصمیم‌گیری انسانی</span></footer>
      </main>
    </div>
  </div>
}
