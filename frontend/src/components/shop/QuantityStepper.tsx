import { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Props {
  value: number;
  onChange: (qty: number) => void;
  min?: number;
  max?: number;
  className?: string;
  label?: string;
}

/** +/- stepper whose number field can be cleared and retyped (the old one snapped back to 1 on every keystroke) */
const QuantityStepper = ({ value, onChange, min = 1, max = 99, className, label = 'Quantity' }: Props) => {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);

  const commit = (raw: string) => {
    const n = parseInt(raw, 10);
    const next = Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : value;
    setText(String(next));
    if (next !== value) onChange(next);
  };

  const btn = 'flex h-9 w-9 items-center justify-center text-foreground transition-colors hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent';
  return (
    <div className={cn('inline-flex items-center overflow-hidden rounded-lg border border-border bg-background', className)}>
      <button type="button" className={btn} aria-label={`Decrease ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)}><Minus className="h-4 w-4" /></button>
      <input
        aria-label={label}
        inputMode="numeric"
        value={text}
        onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 2))}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') commit((e.target as HTMLInputElement).value); }}
        className="h-9 w-12 border-x border-border bg-transparent text-center text-sm tabular-nums focus:outline-none"
      />
      <button type="button" className={btn} aria-label={`Increase ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)}><Plus className="h-4 w-4" /></button>
    </div>
  );
};

export default QuantityStepper;
