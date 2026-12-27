import { ChevronDown } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { createContext, useContext, useId, useState } from 'react';
import type { ReactNode } from 'react';

interface IconButtonProps {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  shortcut?: string;
  /** Explains why the button is off. Its presence turns the button off. */
  disabledReason?: string | false;
  pressed?: boolean;
  small?: boolean;
}

/** Stays focusable when unavailable, so the tooltip can say why. */
export function IconButton({ icon: Icon, label, onClick, shortcut, disabledReason, pressed, small }: IconButtonProps) {
  const off = Boolean(disabledReason);
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      aria-disabled={off || undefined}
      data-tip={disabledReason || (shortcut ? `${label} (${shortcut})` : label)}
      onClick={() => !off && onClick()}
      className={`grid shrink-0 place-items-center rounded-md transition-colors ${small ? 'size-7 pointer-coarse:size-9' : 'size-9 pointer-coarse:size-10'} ${
        off ? 'text-dim/40' : pressed ? 'bg-raised text-gold' : 'text-dim hover:bg-hover hover:text-ink'
      }`}
    >
      <Icon size={small ? 15 : 18} aria-hidden />
    </button>
  );
}

export function Button({ children, onClick, primary, danger, disabled }: {
  children: ReactNode; onClick: () => void; primary?: boolean; danger?: boolean; disabled?: boolean;
}) {
  const tone = primary ? 'bg-gold text-stage hover:bg-glow' : danger ? 'bg-raised text-danger hover:bg-hover' : 'bg-raised hover:bg-hover';
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={`flex min-h-9 items-center justify-center gap-2 rounded-md px-3.5 text-sm font-medium transition-colors disabled:opacity-50 pointer-coarse:min-h-11 ${tone}`}>
      {children}
    </button>
  );
}

/** When set, only sections with these headings are shown. */
export const ShownSections = createContext<string[] | null>(null);

export function Section({ title, children }: { title: string; children: ReactNode }) {
  const shown = useContext(ShownSections);
  if (shown && !shown.includes(title)) return null;
  return (
    <section className="space-y-3 border-b border-line px-4 py-4 last:border-0">
      {/* On its own it would repeat the name of the tool. */}
      <h3 className={shown?.length === 1 ? 'sr-only' : 'text-sm font-medium'}>{title}</h3>
      {children}
    </section>
  );
}

/** Folds left open stay open when another clip is selected. */
const openFolds = new Set(['Sound']);

export function Fold({ title, children }: { title: string; children: ReactNode }) {
  const shown = useContext(ShownSections);
  // Chosen on purpose, so there is nothing to unfold.
  if (shown) return <Section title={title}>{children}</Section>;
  return (
    <details open={openFolds.has(title)} onToggle={(event) => { if (event.currentTarget.open) openFolds.add(title); else openFolds.delete(title); }} className="group border-b border-line last:border-0">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 text-sm font-medium outline-offset-[-2px] hover:bg-raised/50 [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown size={16} aria-hidden className="text-dim transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-3 px-4 pb-4">{children}</div>
    </details>
  );
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-3 text-sm">
      <span className="text-dim">{label}</span>
      {children}
    </div>
  );
}

interface NumberFieldProps {
  label: string;
  value: number;
  onCommit: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  decimals?: number;
  unit?: string;
  disabled?: boolean;
}

/** Commits on Enter, arrow keys or leaving the field, so half-typed numbers never reach the project. */
export function NumberField({ label, value, onCommit, min, max, step = 1, decimals = 0, unit = '', disabled }: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const commit = () => {
    if (draft === null) return;
    const parsed = Number.parseFloat(draft.replace(',', '.'));
    setDraft(null);
    if (Number.isFinite(parsed)) onCommit(clamp(parsed));
  };
  return (
    <input
      aria-label={label}
      inputMode={min < 0 ? 'text' : 'decimal'}
      disabled={disabled}
      value={draft ?? `${value.toFixed(decimals)}${unit}`}
      onFocus={(event) => { setDraft(value.toFixed(decimals)); const input = event.currentTarget; requestAnimationFrame(() => input.select()); }}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') setDraft(value.toFixed(decimals));
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault();
          const next = clamp(value + (event.key === 'ArrowUp' ? step : -step));
          onCommit(next);
          setDraft(next.toFixed(decimals));
        }
      }}
      className="h-8 w-18 rounded-md bg-raised px-2 text-right text-sm tabular-nums pointer-coarse:h-10"
    />
  );
}

export function Slider(props: NumberFieldProps) {
  const { label, value, onCommit, min, max, step = 1, disabled } = props;
  return (
    <div>
      <Row label={label}><NumberField {...props} /></Row>
      <input type="range" aria-label={`${label} slider`} min={min} max={max} step={step} value={value} disabled={disabled} onChange={(event) => onCommit(event.target.valueAsNumber)} className="block w-full" />
    </div>
  );
}

export function Segmented<T extends string | number>({ label, value, options, onChange, disabled }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; disabled?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-md bg-raised p-0.5">
      {options.map((option) => (
        <button key={option.value} type="button" disabled={disabled} aria-pressed={option.value === value} onClick={() => onChange(option.value)} className={`min-h-7 flex-1 rounded-[5px] px-2.5 text-sm transition-colors disabled:opacity-50 pointer-coarse:min-h-9 ${option.value === value ? 'bg-hover text-gold' : 'text-dim hover:text-ink'}`}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Select<T extends string>({ label, value, options, onChange, disabled }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; disabled?: boolean;
}) {
  return (
    <select aria-label={label} value={value} disabled={disabled} onChange={(event) => { onChange(event.target.value as T); event.target.blur(); }} className="h-8 min-w-32 rounded-md bg-raised px-2 text-sm disabled:opacity-50 pointer-coarse:h-10">
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  );
}

/** A colour that can be switched off. */
export function OptionalColor({ label, value, fallback, onChange, disabled }: {
  label: string; value: string | null; fallback: string; onChange: (value: string | null) => void; disabled?: boolean;
}) {
  return (
    <div>
      <Toggle label={label} checked={value !== null} disabled={disabled} onChange={(on) => onChange(on ? fallback : null)} />
      {value !== null && <ColorField label={`${label} colour`} value={value} disabled={disabled} onChange={onChange} />}
    </div>
  );
}

export function ColorField({ label, value, onChange, disabled }: { label: string; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  return (
    <Row label={label}>
      <label className="flex items-center gap-2 tabular-nums">
        <span className="text-dim uppercase">{value}</span>
        <input type="color" aria-label={label} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} className="h-8 w-10 rounded-md border border-line bg-raised p-1" />
      </label>
    </Row>
  );
}

export function Toggle({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex min-h-9 items-center justify-between gap-3 text-sm">
      <label htmlFor={id} className="text-dim">{label}</label>
      <input id={id} type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} className="relative h-5 w-9 cursor-pointer appearance-none rounded-full bg-line transition-colors before:absolute before:top-0.5 before:left-0.5 before:size-4 before:rounded-full before:bg-ink before:transition-transform checked:bg-gold checked:before:translate-x-4 checked:before:bg-stage" />
    </div>
  );
}
