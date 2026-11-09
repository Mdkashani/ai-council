import { useState } from 'react'
import { ClipboardCopy, ExternalLink, Import, ShieldCheck } from 'lucide-react'

type Props = {
  question: string
  onImport: (modelName: string, answer: string) => void
}

export default function ArenaBridge({ question, onImport }: Props) {
  const [modelName, setModelName] = useState('')
  const [answer, setAnswer] = useState('')
  const [copied, setCopied] = useState(false)
  const canImport = Boolean(modelName.trim() && answer.trim())

  async function copyQuestion() {
    if (!question.trim()) return
    try {
      await navigator.clipboard.writeText(question.trim())
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  function importAnswer() {
    if (!canImport) return
    onImport(modelName.trim(), answer.trim())
    setAnswer('')
    setModelName('')
  }

  return <section className="arena-bridge">
    <div className="arena-bridge-head">
      <div>
        <div className="arena-kicker"><span /> EXTERNAL MODEL SOURCE</div>
        <h2>LMArena · اتصال از طریق وب‌سایت</h2>
        <p>پرسش را در Arena اجرا کن و پاسخ هر مدل را به جلسه شورا منتقل کن.</p>
      </div>
      <span className="arena-mode-tag">مرورگر / دستی</span>
    </div>
    <div className="arena-steps">
      <div className="arena-step"><b>01</b><span>ورود به سایت</span><a href="https://arena.ai/?mode=direct" target="_blank" rel="noreferrer">بازکردن LMArena <ExternalLink size={13}/></a></div>
      <div className="arena-step"><b>02</b><span>انتقال پرسش</span><button type="button" onClick={copyQuestion} disabled={!question.trim()}><ClipboardCopy size={13}/>{copied ? 'کپی شد' : 'کپی پرسش شورا'}</button></div>
      <div className="arena-step"><b>03</b><span>بازگرداندن پاسخ</span><small>نام مدل و متن پاسخ را وارد کن</small></div>
    </div>
    <div className="arena-import-grid">
      <label className="arena-field"><span>نام مدل در Arena</span><input value={modelName} onChange={e => setModelName(e.target.value)} placeholder="مثلاً مدل نمایش‌داده‌شده در Arena"/></label>
      <label className="arena-field"><span>پاسخ مدل</span><textarea value={answer} onChange={e => setAnswer(e.target.value)} rows={4} placeholder="پاسخ را از سایت کپی و اینجا وارد کن…"/></label>
    </div>
    <div className="arena-bridge-foot">
      <span><ShieldCheck size={14}/> نشست و اطلاعات ورود در AI Council ذخیره نمی‌شود.</span>
      <button type="button" className="arena-import-btn" onClick={importAnswer} disabled={!canImport}><Import size={15}/> افزودن پاسخ به شورا</button>
    </div>
    <p className="arena-disclaimer">در این نسخه انتقال پاسخ با کپی/پیست انجام می‌شود؛ اتصال خودکار به نشست Arena هنوز فعال نیست.</p>
  </section>
}
