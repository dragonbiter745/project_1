import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { cx } from './utils';

type Variant = 'ink' | 'accent' | 'positive' | 'tint' | 'quiet' | 'outline' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

const variants: Record<Variant, string> = {
  ink: 'bg-ink text-surface disabled:bg-ink/35',
  accent: 'bg-accent-ink text-on-accent disabled:bg-accent-ink/40',
  positive: 'bg-ready text-on-accent disabled:bg-ready/40',
  tint: 'bg-accent-tint text-accent-ink ring-1 ring-inset ring-accent-line',
  quiet: 'bg-surface-2 text-ink',
  outline: 'bg-surface text-ink ring-1 ring-inset ring-line-strong',
  ghost: 'text-ink-2 hover-surface',
  danger: 'text-danger hover-surface',
};

const sizes: Record<Size, string> = {
  // Small for a mouse; a finger always gets 44 px.
  sm: 'min-h-9 px-3.5 py-1 text-sm gap-1.5 [@media(pointer:coarse)]:min-h-11',
  md: 'min-h-11 px-4 py-1.5 text-base gap-2',
  lg: 'min-h-[3.25rem] px-5 py-2 text-md gap-2',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  block?: boolean;
  icon?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  ref,
  variant = 'ink',
  size = 'md',
  loading = false,
  block = false,
  icon,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        'pressable relative inline-flex shrink-0 items-center justify-center rounded-full font-semibold transition-colors duration-150 disabled:cursor-not-allowed',
        variants[variant],
        sizes[size],
        block && 'w-full',
        className
      )}
      {...rest}
    >
      <span
        className={cx(
          'inline-flex items-center gap-[inherit] text-center leading-tight transition-[opacity,filter] duration-200',
          loading && 'opacity-0 blur-[2px]'
        )}
      >
        {icon}
        {children}
      </span>
      {loading && (
        <span className="absolute inset-0 grid place-items-center" aria-hidden>
          <span className="spinner block h-5 w-5 rounded-full border-2 border-current border-r-transparent" />
        </span>
      )}
    </button>
  );
}
