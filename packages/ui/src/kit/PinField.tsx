import { useId } from 'react';

/** Staff PIN: digits only, never remembered by the browser, never shown. */
export function PinField({ value, onChange, label = 'Your staff PIN', hint, autoFocus }: { value: string; onChange: (v: string) => void; label?: string; hint?: string; autoFocus?: boolean }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-[0.9375rem] font-bold text-ink">
        {label}
      </label>
      <input
        id={id}
        type="password"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="mt-2 h-14 w-44 rounded-[14px] bg-surface px-4 text-center font-mono text-[1.5rem] tracking-[0.3em] text-ink outline-none ring-1 ring-inset ring-line-strong focus:ring-2 focus:ring-accent"
      />
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-[0.8125rem] text-ink-3">
          {hint}
        </p>
      )}
    </div>
  );
}
