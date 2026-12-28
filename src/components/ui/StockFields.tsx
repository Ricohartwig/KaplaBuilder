'use client';

import { t } from '@/lib/i18n';
import { PLANK_COLORS } from '@/lib/kaplaConstants';
import { colorLabel, countByColor, readStockInput, withStock } from '@/lib/stock';
import { useKaplaStore } from '@/store/useKaplaStore';

/** Vorrat je Farbe. Leer heißt: genug da. Zeigt, wie viele noch frei sind. */
export function StockFields({ compact = false }: { compact?: boolean }) {
  const stock = useKaplaStore((s) => s.stock);
  const planks = useKaplaStore((s) => s.planks);
  const used = countByColor(planks);
  const field = compact ? 'h-7 w-14' : 'h-8 w-16';

  return (
    <div className="space-y-1.5">
      <p className="text-[11px] leading-snug text-muted">{t('Leer heißt: genug da. Die Zahl ist der ganze Vorrat.')}</p>
      <div className={compact ? 'grid grid-cols-2 gap-1.5' : 'space-y-1'}>
        {PLANK_COLORS.map((c) => {
          const have = stock[c.value];
          const left = have === undefined ? null : have - (used.get(c.value) ?? 0);
          return (
            <label key={c.value} className="flex items-center gap-1.5 text-xs">
              <span className="size-4 shrink-0 rounded border border-black/20" style={{ backgroundColor: c.value }} title={t(c.label)} />
              {!compact && <span className="min-w-0 flex-1">{colorLabel(c.value)}</span>}
              <input
                type="number"
                min={0}
                inputMode="numeric"
                aria-label={t('Vorrat {farbe}', { farbe: t(c.label) })}
                title={t(c.label)}
                className={`${field} rounded-lg border border-line bg-raised px-1.5 text-xs font-semibold`}
                value={have ?? ''}
                onChange={(e) => useKaplaStore.getState().set({ stock: withStock(stock, c.value, readStockInput(e.target.value)) })}
              />
              {!compact && (
                <span className={`w-16 text-right text-[11px] font-semibold ${left !== null && left < 0 ? 'text-[#c2271c] dark:text-[#ff9b8f]' : 'text-muted'}`}>
                  {left === null ? '' : left < 0 ? t('{n} fehlen', { n: -left }) : t('noch {n}', { n: left })}
                </span>
              )}
            </label>
          );
        })}
      </div>
    </div>
  );
}
