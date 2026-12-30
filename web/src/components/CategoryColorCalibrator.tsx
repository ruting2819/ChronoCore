import { Palette } from 'lucide-react';
import { L } from '../lib/edition';
import { AUTO_ACCENT_PALETTE, type CalibratedCategoryRow } from '../lib/import_bundle';
import type { Category } from '../lib/types';

interface CategoryColorCalibratorProps {
  rows: CalibratedCategoryRow[];
  existingCategories: Category[];
  onChange: (next: CalibratedCategoryRow[]) => void;
  title?: string;
  subtitle?: string;
}

export default function CategoryColorCalibrator({
  rows,
  existingCategories,
  onChange,
  title = L('导入分类与配色校准', 'Category & Color Mapping'),
  subtitle = L('导入前可统一改名、定色，或直接映射到已有分类以避免重复标签。', 'Rename, recolor, or map imported categories to existing ones before import.'),
}: CategoryColorCalibratorProps) {
  if (rows.length === 0) return null;

  const existingMap = new Map(existingCategories.map((c) => [c.code.toUpperCase(), c]));

  const updateRow = (sourceCode: string, patch: Partial<CalibratedCategoryRow>) => {
    onChange(
      rows.map((r) => (r.sourceCode === sourceCode ? { ...r, ...patch } : r))
    );
  };

  const handleAutoPalette = () => {
    let idx = 0;
    onChange(
      rows.map((r) => {
        if (r.targetCode !== r.sourceCode) return r;
        const nextAccent = AUTO_ACCENT_PALETTE[idx % AUTO_ACCENT_PALETTE.length];
        idx += 1;
        return { ...r, accent: nextAccent };
      })
    );
  };

  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="flex flex-col gap-0.5 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[0.76rem] font-semibold text-[var(--fg)]">
            <Palette className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" />
            <span>{L(`${title}（${rows.length} 项）`, `${title} (${rows.length})`)}</span>
          </div>
          {subtitle && <span className="cc-t-meta">{subtitle}</span>}
        </div>
        <button
          type="button"
          onClick={handleAutoPalette}
          className="cc-btn !py-0.5 !px-2 !text-[0.64rem] shrink-0"
          title={L('为各分类一键分配高区分度配色', 'Auto-assign distinct colors')}
        >
          {L('自动配色', 'Auto Color')}
        </button>
      </div>

      <div className="flex flex-col gap-1.5 max-h-60 overflow-y-auto pr-0.5">
        {rows.map((row) => {
          const isRemapped = row.targetCode !== row.sourceCode;
          const mappedExisting = isRemapped ? existingMap.get(row.targetCode.toUpperCase()) : undefined;
          const displayAccent = mappedExisting?.accent || row.accent;
          const displayName = mappedExisting?.name || row.name;

          return (
            <div
              key={row.sourceCode}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--card)] px-2 py-1.5 flex flex-col gap-1.5"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <input
                  type="color"
                  disabled={isRemapped}
                  value={displayAccent}
                  onChange={(e) => updateRow(row.sourceCode, { accent: e.target.value })}
                  title={isRemapped ? L('已映射到已有分类', 'Mapped to existing category') : L('点击选择分类颜色', 'Pick category color')}
                  className="w-6 h-6 rounded border border-[var(--border)] bg-transparent cursor-pointer shrink-0 p-0 disabled:opacity-60 disabled:cursor-not-allowed"
                />
                <input
                  type="text"
                  disabled={isRemapped}
                  value={displayName}
                  onChange={(e) => updateRow(row.sourceCode, { name: e.target.value })}
                  placeholder={L('分类名称', 'Category name')}
                  className="cc-input !py-0.5 !px-1.5 !text-[0.72rem] flex-1 min-w-0 disabled:opacity-65"
                />
                <span className="cc-t-meta font-mono shrink-0">#{row.sourceCode}</span>
                <span
                  className={`text-[0.58rem] px-1.5 py-0.5 rounded font-semibold shrink-0 ${
                    isRemapped
                      ? 'bg-[var(--primary-soft)] text-[var(--primary)]'
                      : row.status === 'existing'
                        ? 'bg-[var(--success-soft)] text-[var(--success)]'
                        : 'bg-[var(--amber-soft)] text-[var(--amber-fg)]'
                  }`}
                >
                  {isRemapped ? L('合并', 'Merge') : row.status === 'existing' ? L('已有', 'Exists') : L('新增', 'New')}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap pl-7">
                <span className="cc-t-meta tabular-nums">{L(`关联 ${row.itemCount} 条记录`, `${row.itemCount} items`)}</span>
                {existingCategories.length > 0 && (
                  <label className="inline-flex items-center gap-1 text-[0.64rem] text-[var(--fg-muted)]">
                    <span className="shrink-0">{L('归属', 'Map to')}</span>
                    <select
                      value={row.targetCode}
                      onChange={(e) => {
                        const nextTarget = e.target.value;
                        const targetCat = existingMap.get(nextTarget.toUpperCase());
                        updateRow(row.sourceCode, {
                          targetCode: nextTarget,
                          ...(targetCat
                            ? {
                                name: targetCat.name,
                                accent: targetCat.accent || row.accent,
                              }
                            : {}),
                        });
                      }}
                      className="cc-input !py-0.5 !px-1.5 !text-[0.64rem] max-w-[10.5rem]"
                    >
                      <option value={row.sourceCode}>
                        {row.status === 'existing' ? L(`更新 #${row.sourceCode}`, `Update #${row.sourceCode}`) : L(`新建 #${row.sourceCode}`, `Create #${row.sourceCode}`)}
                      </option>
                      {existingCategories
                        .filter((c) => c.code.toUpperCase() !== row.sourceCode)
                        .map((c) => (
                          <option key={c.code} value={c.code}>
                            {L(`映射到 #${c.code} ${c.name}`, `Map to #${c.code} ${c.name}`)}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
