import { useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { Activity, ArrowDown, Check, ChevronDown, CircleHelp, Copy, Crown, GitBranch, Menu, MessageSquare, Plus, Send, ShieldCheck, SlidersHorizontal, Sparkles, Users, X } from 'lucide-react'
import { initialModels, makeDemoAnswers } from './lib/mockCouncil'
import type { CouncilAnswer, CouncilMode, ModelId } from './lib/types'

const modeLabels: Record<CouncilMode, { title: string; sub: string }> = {
  quick: { title: 'پاسخ سریع', sub: 'پاسخ‌های مستقل و موازی' },
  live: { title: 'شورای زنده', sub: 'نقد و واکنش متقابل' },
  deep: { title: 'مناظره عمیق', sub: 'بررسی چندمرحله‌ای و ساختاریافته' }
}

export default function App() {
  const [models, setModels] = useState(initialModels)
  const [mode, setMode] = useState<CouncilMode>('live')
  const [question, setQuestion] = useState('')
  const [activeQuestion, setActiveQuestion] = useState('')
  const [answers, setAnswers] = useState<CouncilAnswer[]>([])
  const [round, setRound] = useState(0)
  const [scores, setScores] = useState<Record<string, number>>({})
  const [expanded, setExpanded] = useState<string[]>([])
  const [showSettings, setShowSettings] = useState(false)
  const [session, setSession] = useState(1)
  const enabled = useMemo(() => models.filter(m => m.enabled), [models])

  function startCouncil() {
    if (!question.trim() || enabled.length < 2) return
    setActiveQuestion(question.trim())
    setAnswers(makeDemoAnswers(question.trim(), enabled.map(m => m.id)))
    setRound(1)
    setScores({})
    setExpanded(enabled.map(m => m.id))
    setQuestion('')
  }
  function nextRound() {
    setRound(r => r + 1)
    setAnswers(prev => prev.map((a, i) => ({
      ...a,
      body: a.body + '\n\n' + (i % 2 === 0
        ? 'واکنش به دیدگاه دیگران: این استدلال مفید است، اما هنوز برای نتیجه‌گیری کافی نیست. باید شواهد مستقل و معیار ابطال مشخص شود.'
        : 'پاسخ به نقد شورا: نقد مطرح‌شده بخشی از مسئله را روشن می‌کند. با این حال، پیش از تغییر موضع به داده یا مثال نقض معتبر نیاز داریم.')
    })))
  }
  function newSession() {
    setSession(s => s + 1); setAnswers([]); setActiveQuestion(''); setRound(0); setScores({}); setExpanded([])
  }
  function toggleModel(id: ModelId) {
    setModels(prev => prev.map(m => m.id === id ? { ...m, enabled: !m.enabled } : m))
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
      <div className="top-actions"><span className="demo-pill"><span/> DEMO MODE</span><button className="icon-btn" onClick={() => setShowSettings(v => !v)} aria-label="تنظیمات"><SlidersHorizontal size={18}/></button><button className="icon-btn mobile-menu" aria-label="منو"><Menu size={19}/></button></div>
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
          <div className="section-top"><div><h2>اعضای شورا</h2><p>مدل‌های فعال در این جلسه</p></div><span className="count">{enabled.length} / 6 فعال</span></div>
          <div className="model-grid">
            {models.map(m => <button key={m.id} className={'model-chip ' + (m.enabled ? 'selected' : 'muted')} onClick={() => toggleModel(m.id)}>
              <span className="avatar" style={{ '--avatar': m.color } as CSSProperties}>{m.initials}</span><span className="model-meta"><b>{m.name}</b><small>{m.provider}</small></span>{m.enabled ? <Check size={14} className="check-icon"/> : <Plus size={14}/>}
            </button>)}
          </div>
        </section>

        <section className="mode-panel">
          <div className="section-top"><div><h2>حالت جلسه</h2><p>شدت تعامل میان اعضا را مشخص کنید</p></div><CircleHelp size={17} className="muted-icon"/></div>
          <div className="mode-tabs">
            {(Object.keys(modeLabels) as CouncilMode[]).map(key => <button key={key} onClick={() => setMode(key)} className={'mode-tab ' + (mode === key ? 'active' : '')}><b>{modeLabels[key].title}</b><small>{modeLabels[key].sub}</small></button>)}
          </div>
        </section>

        {showSettings && <section className="settings-panel"><div className="section-top"><div><h2>تنظیمات جلسه</h2><p>انتخاب اعضا از همین بخش نیز ممکن است</p></div><button className="icon-btn" onClick={() => setShowSettings(false)}><X size={17}/></button></div><div className="setting-note"><ShieldCheck size={17}/> نسخه فعلی نمایشی است. اتصال امن به APIها در مرحله بعد اضافه می‌شود.</div><div className="setting-row"><span>تعداد دورهای مناظره</span><b>{mode === 'deep' ? '۵ دور پیشنهادی' : mode === 'live' ? '۳ دور پیشنهادی' : '۱ دور'}</b></div></section>}

        <section className="composer-card">
          <div className="composer-label"><Sparkles size={16}/> موضوع مورد بررسی</div>
          <textarea value={question} onChange={e => setQuestion(e.target.value)} placeholder="پرسش یا مسئله‌ای را برای بررسی شورا وارد کنید..." rows={3}/>
          <div className="composer-bottom"><span>{enabled.length < 2 ? 'حداقل دو عضو را فعال کنید' : 'پاسخ‌ها در این نسخه شبیه‌سازی می‌شوند'}</span><button className="send-btn" onClick={startCouncil} disabled={!question.trim() || enabled.length < 2}>شروع جلسه <Send size={16}/></button></div>
        </section>

        {activeQuestion && <section className="results-section">
          <div className="results-heading"><div><div className="eyebrow">SESSION IN PROGRESS</div><h2>موضوع جلسه</h2><p className="active-question">{activeQuestion}</p></div><span className="round-badge">دور {round}</span></div>
          <div className="notice"><Activity size={16}/><span>خروجی‌های زیر <b>شبیه‌سازی‌شده (DEMO)</b> هستند؛ هنوز از API مدل‌های واقعی دریافت نشده‌اند.</span></div>
          <div className="answer-list">
            {answers.map((a, index) => {
              const model = models.find(m => m.id === a.modelId)!
              const isOpen = expanded.includes(a.modelId)
              return <article className="answer-card" key={a.modelId}>
                <div className="answer-head"><div className="answer-identity"><span className="avatar large" style={{ '--avatar': model.color } as CSSProperties}>{model.initials}</span><div><b>{model.name}</b><small>{a.stance}</small></div></div><div className="answer-tools"><span className="answer-number">۰{index + 1}</span><button className="icon-btn" onClick={() => copyText(a.body)} aria-label="کپی پاسخ"><Copy size={15}/></button><button className="icon-btn" onClick={() => toggleExpanded(a.modelId)} aria-label="باز و بسته کردن">{isOpen ? <ChevronDown size={16}/> : <ArrowDown size={16}/>}</button></div></div>
                {isOpen && <div className="answer-body">{a.body.split('\n').map((line, i) => line ? <p key={i}>{line}</p> : <div key={i} className="paragraph-gap"/>)}</div>}
                <div className="score-row"><span>ارزیابی انسانی</span><div className="score-controls">{['دقت','استدلال','وضوح','شواهد'].map((label, j) => <label key={label}><small>{label}</small><select value={scores[a.modelId + j] ?? 0} onChange={e => setScores(s => ({...s, [a.modelId + j]: Number(e.target.value)}))}><option value={0}>—</option>{[20,40,60,80,100].map(v => <option key={v} value={v}>{v}</option>)}</select></label>)}</div></div>
              </article>
            })}
          </div>
          {mode !== 'quick' && <div className="debate-actions"><div><b>مرحله بعدی مناظره</b><small>اعضا به استدلال‌های یکدیگر واکنش می‌دهند؛ نتیجه قطعی صادر نمی‌شود.</small></div><button className="secondary-btn" onClick={nextRound}>ادامه مناظره <ArrowDown size={15}/></button></div>}
          <div className="verdict-card"><div className="verdict-icon"><Crown size={19}/></div><div><b>حکم نهایی با شماست</b><p>هیچ مدلی برنده شورا را تعیین نمی‌کند. ارزیابی و نتیجه نهایی متعلق به داور انسانی است.</p></div></div>
        </section>}
        <footer className="footer"><span>AI COUNCIL · PRIVATE WORKSPACE</span><span>ساخته‌شده برای تصمیم‌گیری انسانی</span></footer>
      </main>
    </div>
  </div>
}