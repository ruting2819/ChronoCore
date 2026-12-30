import { useState } from 'react';
import { Hash, X } from 'lucide-react';
import { IS_GLOBAL, L } from '../lib/edition';
import { catShortLabel } from '../lib/date';
import type { Category } from '../lib/types';

interface QuickAddDockProps {
  categories: Category[];
  ewSubcategories: string[];
  isDark: boolean;
  onQuickAdd: (text: string) => Promise<void>;
}

export default function QuickAddDock({ categories, ewSubcategories, isDark, onQuickAdd }: QuickAddDockProps) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [showEwSub, setShowEwSub] = useState(false);

  const pickCategory = (code: string) => {
    const cleaned = text.replace(/\s+#[A-Za-z]+/g, '').trim();
    setText(`${cleaned} #${code}`.trim() + ' ');
    if (code === 'EW') {
      setShowEwSub(true);
    } else {
      setShowEwSub(false);
      setOpen(false);
    }
  };

  const pickEwSub = (sub: string) => {
    setText(`${text.trim()} #${sub}`.trim() + ' ');
    setShowEwSub(false);
    setOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = text.trim();
    if (!val) return;
    await onQuickAdd(val);
    setText('');
    setShowEwSub(false);
    setOpen(false);
  };

  return (
    <div className="relative p-2 border-t border-[var(--border)] bg-[var(--sidebar)] shrink-0">
      {open && (
        <div
          id="quickCatPopup"
          className="absolute left-2 right-2 bottom-[calc(100%+6px)] z-40 bg-[var(--card)] border border-[var(--border)] rounded-xl p-2 shadow-[var(--shadow)]"
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[0.68rem] text-[var(--fg-muted)]">{L('点选分类（#EW 可选二级标签）', 'Pick a category tag')}</span>
            <button type="button" onClick={() => setOpen(false)} className="text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer p-0.5">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {categories.slice(0, 9).map((c) => (
              <button
                key={c.code}
                type="button"
                onClick={() => pickCategory(c.code)}
                style={{
                  backgroundColor: isDark ? c.color_dark : c.color_light,
                  borderColor: c.accent,
                  color: isDark ? '#f8fafc' : '#1e293b',
                }}
                className="border rounded-lg py-1.5 px-1 flex flex-col items-center justify-center cursor-pointer transition hover:brightness-110"
              >
                <span className="text-[0.72rem] font-bold">#{c.code}</span>
                <span className="text-[0.62rem] opacity-90">{catShortLabel(c.code, c.name)}</span>
              </button>
            ))}
          </div>
          {showEwSub && (
            <div className="flex flex-wrap gap-1 mt-1.5 pt-1.5 border-t border-[var(--border-subtle)]">
              {ewSubcategories.map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => pickEwSub(sub)}
                  className="text-[0.66rem] px-2 py-0.5 rounded-full border border-[var(--border)] bg-[var(--bg)] text-[var(--fg)] cursor-pointer hover:border-[var(--primary)]"
                >
                  #{sub}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="cc-btn !px-2 shrink-0"
          title={L('弹出 3×3 分类色块', 'Open category tag picker')}
        >
          <Hash className="w-3.5 h-3.5" />
        </button>
        <input
          type="text"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (e.target.value.endsWith('#')) setOpen(true);
          }}
          placeholder={IS_GLOBAL ? '9am-10:30am Deep work #WORK' : '14:00-15:30 整理项目文档 #WORK'}
          className="cc-input flex-1 min-w-0"
        />
        <button type="submit" className="cc-btn cc-btn-primary shrink-0">{L('添加', 'Add')}</button>
      </form>
    </div>
  );
}
