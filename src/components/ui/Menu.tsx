'use client';

import { t } from '@/lib/i18n';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Aufklappmenü der oberen Leiste. Schließt bei Klick daneben und mit Escape. */
export function Menu({
  icon: Glyph,
  label,
  text,
  align = 'left',
  wide = false,
  active = false,
  className = '',
  children,
}: {
  icon: LucideIcon;
  label: string;
  /** Sichtbare Beschriftung. Ohne sie bleibt nur das Symbol. */
  text?: string;
  align?: 'left' | 'right';
  wide?: boolean;
  active?: boolean;
  className?: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node && root.current?.contains(e.target)) return;
      setOpen(false);
      // Der Klick schließt nur das Menü und setzt nicht zugleich einen Stein.
      if (e.target instanceof HTMLCanvasElement) e.stopPropagation();
    };
    // Vor den Editor-Kürzeln, sonst hebt Escape zugleich die Auswahl auf.
    const onKeyDown = (e: KeyboardEvent) => {
      const inside = root.current?.contains(document.activeElement);
      if (inside && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key) && !(e.target instanceof HTMLInputElement)) {
        // Im Menü wandern die Pfeile durch die Einträge, der Stein bleibt liegen.
        e.preventDefault();
        const items = [...root.current!.querySelectorAll<HTMLElement>('[role=group] :is(button, a, input):not(:disabled)')].filter((item) => item.offsetParent !== null);
        const at = items.indexOf(document.activeElement as HTMLElement);
        const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[at < 0 && e.key === 'ArrowUp' ? items.length - 1 : next]?.focus();
        return;
      }
      if (e.key !== 'Escape') return;
      e.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    // Wer mit Tab hinausgeht, lässt kein offenes Menü zurück.
    const onFocus = (e: FocusEvent) => {
      if (e.target instanceof Node && !root.current?.contains(e.target)) setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('focusin', onFocus);
    return () => {
      document.removeEventListener('focusin', onFocus);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  return (
    <div ref={root} className={`relative shrink-0 ${className}`}>
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        aria-expanded={open}
        title={label}
        onClick={() => setOpen(!open)}
        className={`flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-lg px-1.5 text-xs font-semibold ${active ? 'bg-accent text-accent-ink' : open ? 'bg-raised' : 'hover:bg-raised'}`}
      >
        <Glyph size={17} strokeWidth={1.9} aria-hidden />
        {text && (
          <>
            <span className="max-[1023px]:hidden">{text}</span>
            <ChevronDown size={13} aria-hidden className="max-[1023px]:hidden" />
          </>
        )}
      </button>
      {open && (
        <div
          role="group"
          aria-label={label}
          className={`absolute top-full z-30 mt-2.5 flex max-h-[calc(100dvh-5rem)] flex-col gap-0.5 overflow-y-auto rounded-2xl border border-line bg-(--stage) p-1.5 shadow-2xl ${wide ? 'w-76' : 'w-60'} ${align === 'right' ? 'right-0' : 'left-0 max-[560px]:-left-24'}`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function MenuItem({
  icon: Glyph,
  label,
  shortcut,
  active,
  disabled,
  onClick,
}: {
  icon?: LucideIcon;
  label: string;
  shortcut?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={active}
      onClick={onClick}
      className={`flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs font-semibold disabled:opacity-35 ${active ? 'bg-accent-soft' : 'enabled:hover:bg-raised'}`}
    >
      {Glyph ? <Glyph size={16} strokeWidth={1.9} aria-hidden className="shrink-0" /> : <span aria-hidden className="size-4 shrink-0" />}
      <span className="flex-1">{label}</span>
      {shortcut && <span className="text-[11px] font-medium text-muted">{t(shortcut)}</span>}
    </button>
  );
}

export const MenuLine = () => <span aria-hidden className="mx-2 my-1 h-px shrink-0 bg-line" />;
