'use client';

import { t } from '@/lib/i18n';
import { Html } from '@react-three/drei';
import { Copy, RotateCw, Trash2 } from 'lucide-react';
import { boundsOf, cachedBox } from '@/lib/geometry';
import { deleteSelection, duplicateSelection, mirrorSelection, rotate } from '@/store/editorActions';
import { useKaplaStore } from '@/store/useKaplaStore';

const ACTIONS = [
  { id: 'mirror-x', label: 'Links spiegeln', hint: 'Links und rechts tauschen', run: () => mirrorSelection('x') },
  { id: 'mirror-z', label: 'Vorn spiegeln', hint: 'Vorn und hinten tauschen', run: () => mirrorSelection('z') },
  { id: 'rotate', label: 'Drehen', hint: 'Um 90° drehen', run: () => rotate(90), icon: RotateCw },
  { id: 'copy', label: 'Kopieren', hint: 'Duplizieren', run: duplicateSelection, icon: Copy },
  { id: 'delete', label: 'Löschen', hint: 'Auswahl löschen', run: deleteSelection, icon: Trash2 },
] as const;

/** Ring um die Auswahl: spiegeln, drehen, kopieren, löschen. */
export function SelectionWheel() {
  const tool = useKaplaStore((s) => s.tool);
  const carry = useKaplaStore((s) => s.carry);
  const selection = useKaplaStore((s) => s.selection);
  const planks = useKaplaStore((s) => s.planks);
  if (tool !== 'select' || carry || selection.length === 0) return null;

  const ids = new Set(selection);
  const selected = planks.filter((plank) => ids.has(plank.id));
  const bounds = boundsOf(selected.map(cachedBox));
  if (!bounds) return null;
  const center: [number, number, number] = [
    (bounds.min[0] + bounds.max[0]) / 2,
    bounds.max[1] + 1.4,
    (bounds.min[2] + bounds.max[2]) / 2,
  ];

  return (
    <Html position={center} center style={{ pointerEvents: 'none' }} zIndexRange={[20, 0]}>
      <div className="relative size-52" data-testid="auswahlrad">
        <span aria-hidden className="absolute inset-8 rounded-full border border-line/80" />
        {ACTIONS.map((action, index) => {
          const angle = -90 + index * (360 / ACTIONS.length);
          const rad = (angle * Math.PI) / 180;
          const x = 104 + Math.cos(rad) * 78;
          const y = 104 + Math.sin(rad) * 78;
          const Icon = 'icon' in action ? action.icon : null;
          return (
            <button
              key={action.id}
              type="button"
              title={t(action.hint)}
              aria-label={`${t(action.label)}: ${t(action.hint)}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                action.run();
              }}
              className="pointer-events-auto absolute flex h-12 w-14 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-0.5 rounded-2xl border border-line bg-(--panel) px-1 text-[10px] font-bold text-ink shadow-md hover:bg-accent hover:text-accent-ink"
              style={{ left: x, top: y }}
            >
              {Icon ? <Icon size={14} aria-hidden /> : <span aria-hidden>{action.id === 'mirror-x' ? '↔' : '↕'}</span>}
              <span>{action.id === 'mirror-x' ? t('Links') : action.id === 'mirror-z' ? t('Vorn') : t(action.label)}</span>
            </button>
          );
        })}
      </div>
    </Html>
  );
}
