'use client';

import { t } from '@/lib/i18n';
import type { ComponentType, ReactNode } from 'react';

type Icon = ComponentType<{ size?: number | string; strokeWidth?: number | string; className?: string }>;

const cx = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' ');

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd font-sans">{typeof children === 'string' ? t(children) : children}</kbd>;
}

interface IconButtonProps {
  icon: Icon;
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  shortcut?: string;
  size?: 'md' | 'lg';
}

export function IconButton({ icon: Glyph, label, onClick, active, disabled, shortcut, size = 'md' }: IconButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      title={shortcut ? `${label} (${t(shortcut)})` : label}
      className={cx(
        'relative flex shrink-0 items-center justify-center rounded-lg transition-colors disabled:opacity-35',
        size === 'lg' ? 'size-11' : 'size-8',
        active ? 'bg-accent text-accent-ink shadow-sm' : 'text-ink enabled:hover:bg-raised',
      )}
    >
      <Glyph size={size === 'lg' ? 20 : 17} strokeWidth={1.9} />
      {size === 'lg' && shortcut && (
        <span aria-hidden className={cx('absolute right-1 bottom-0.5 text-[9px] font-bold', active ? 'opacity-80' : 'text-muted')}>
          {t(shortcut)}
        </span>
      )}
    </button>
  );
}

interface SegmentedProps<T extends string | number> {
  label: string;
  value: T;
  options: readonly { value: T; label: ReactNode; title?: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}

export function Segmented<T extends string | number>({ label, value, options, onChange, disabled }: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg bg-raised p-0.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          disabled={disabled}
          onClick={() => onChange(o.value)}
          aria-pressed={o.value === value}
          title={o.title && t(o.title)}
          className={cx(
            'flex h-7 flex-1 items-center justify-center gap-1.5 rounded-md px-2 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-35',
            o.value === value ? 'bg-accent text-accent-ink shadow-sm' : 'text-muted enabled:hover:text-ink',
          )}
        >
          {typeof o.label === 'string' ? t(o.label) : o.label}
        </button>
      ))}
    </div>
  );
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      <div className="flex min-h-5 items-center justify-between">
        <h3 className="text-[11px] font-semibold text-muted">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-2 py-0.5 text-left text-xs font-medium"
    >
      {label}
      <span className={cx('flex h-4.5 w-8 rounded-full p-0.5 transition-colors', checked ? 'bg-accent' : 'bg-ink/20')}>
        <span className={cx('size-3.5 rounded-full bg-white shadow transition-transform', checked && 'translate-x-3.5')} />
      </span>
    </button>
  );
}

export function Stepper({
  label,
  value,
  onChange,
  min = 1,
}: {
  label: string;
  value: number | null;
  onChange: (v: number) => void;
  min?: number;
}) {
  const button = 'flex size-6 items-center justify-center rounded-md text-base leading-none hover:bg-raised disabled:opacity-30';
  return (
    <div role="group" aria-label={label} className="flex items-center gap-0.5">
      <button type="button" className={button} aria-label={t('{was} verringern', { was: label })} disabled={value !== null && value <= min} onClick={() => onChange((value ?? min + 1) - 1)}>
        −
      </button>
      <span className="min-w-6 text-center text-xs font-bold">{value ?? '–'}</span>
      <button type="button" className={button} aria-label={t('{was} erhöhen', { was: label })} onClick={() => onChange((value ?? 0) + 1)}>
        +
      </button>
    </div>
  );
}

export function ColorSwatches({
  colors,
  value,
  onChange,
  exhausted,
}: {
  colors: readonly { value: string; label: string }[];
  value: string | null;
  onChange: (color: string) => void;
  exhausted?: (color: string) => boolean;
}) {
  return (
    <div role="group" aria-label={t('Farbe')} className="grid grid-cols-6 gap-1.5">
      {colors.map((c) => {
        const empty = exhausted?.(c.value) ?? false;
        return (
          <button
            key={c.value}
            type="button"
            title={empty ? t('{farbe}, aufgebraucht', { farbe: t(c.label) }) : t(c.label)}
            aria-label={empty ? t('{farbe}, aufgebraucht', { farbe: t(c.label) }) : t(c.label)}
            aria-pressed={c.value === value}
            onClick={() => onChange(c.value)}
            style={{ backgroundColor: c.value }}
            className={cx(
              'relative aspect-square rounded-md border border-black/20 transition-transform hover:scale-108',
              c.value === value && 'ring-2 ring-accent ring-offset-2 ring-offset-transparent',
              empty && 'opacity-45',
            )}
          >
            {empty && <span aria-hidden className="absolute inset-x-1 top-1/2 h-0.5 -translate-y-1/2 rotate-[-28deg] bg-ink/80" />}
          </button>
        );
      })}
    </div>
  );
}
