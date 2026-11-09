import type { CouncilAnswer, CouncilModel } from './types'

export const initialModels: CouncilModel[] = [
  { id: 'chatgpt', name: 'ChatGPT', provider: 'OpenAI', color: '#48a9a6', initials: 'C', enabled: true },
  { id: 'claude', name: 'Claude', provider: 'Anthropic', color: '#d69b70', initials: 'A', enabled: true },
  { id: 'gemini', name: 'Gemini', provider: 'Google', color: '#7898f7', initials: 'G', enabled: true },
  { id: 'grok', name: 'Grok', provider: 'xAI', color: '#a4aab7', initials: 'X', enabled: true },
  { id: 'deepseek', name: 'DeepSeek', provider: 'DeepSeek', color: '#5b9be8', initials: 'D', enabled: true },
  { id: 'grokbot', name: 'Grok Bot', provider: 'Council persona', color: '#b18be8', initials: 'B', enabled: true }
]

const perspectives: Record<string, string> = {
  chatgpt: 'مسئله را به اجزای قابل بررسی تقسیم می‌کنم. ابتدا باید فرض‌ها، معیار موفقیت و محدودیت‌های اجرایی روشن شوند؛ سپس گزینه‌ها را با شواهد قابل سنجش مقایسه کنیم.',
  claude: 'پیش از نتیجه‌گیری باید ابهام‌های مسئله را جدی گرفت. ممکن است صورت‌بندی اولیه، بخشی از واقعیت را حذف کرده باشد. بهتر است قوی‌ترین استدلال مخالف را هم منصفانه بررسی کنیم.',
  gemini: 'برای تحلیل کامل، داده‌ها را از چند زاویه کنار هم می‌گذارم: زمینه، روندها، پیامدهای کوتاه‌مدت و بلندمدت. کیفیت نتیجه به اعتبار داده‌های ورودی وابسته است.',
  grok: 'فرضیه را به چالش می‌کشم: کدام بخش واقعاً اثبات شده و کدام بخش صرفاً برداشت است؟ یک آزمون کوچک و قابل ابطال می‌تواند سریع‌تر از بحث طولانی خطاها را آشکار کند.',
  deepseek: 'مسئله را می‌توان به یک چارچوب تصمیم تبدیل کرد: متغیرها، قیود، گزینه‌ها و تابع هدف. سپس حساسیت نتیجه نسبت به تغییر فرض‌های اصلی بررسی شود.',
  grokbot: 'نقش من در این شورا فشارآوردن به کیفیت استدلال است، نه تولید مخالفت نمایشی. فعلاً مهم‌ترین نقطه بررسی، تعریف معیار تصمیم و تعیین شواهد لازم است.'
}

export function makeDemoAnswers(question: string, modelIds: string[]): CouncilAnswer[] {
  return modelIds.map((id) => ({
    modelId: id as CouncilAnswer['modelId'],
    body: perspectives[id] + '\n\nدر ارتباط با پرسش شما: «' + question.slice(0, 260) + '» پیشنهاد می‌کنم ابتدا ادعاهای اصلی را به گزاره‌های قابل آزمون تبدیل کنیم. این پاسخ صرفاً نمونه نمایشی است و از مدل واقعی دریافت نشده است.',
    stance: id === 'grok' ? 'نقد و آزمون فرضیه' : id === 'claude' ? 'احتیاط و بررسی ابهام' : 'تحلیل ساختاریافته',
    score: 0
  }))
}