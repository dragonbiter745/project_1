// Shared design-system preset: class names map to CSS variables (RGB channels) that each
// app defines, so one component renders in the customer light theme or the kitchen dark one.
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  theme: {
    extend: {
      colors: {
        bg: token('bg'),
        surface: { DEFAULT: token('surface'), 2: token('surface-2') },
        line: { DEFAULT: token('line'), strong: token('line-strong') },
        ink: { DEFAULT: token('ink'), 2: token('ink-2'), 3: token('ink-3') },
        accent: {
          DEFAULT: token('accent'),
          ink: token('accent-ink'),
          tint: token('accent-tint'),
          line: token('accent-line'),
        },
        'on-accent': token('on-accent'),
        scrim: token('scrim'),
        veg: token('veg'),
        nonveg: token('nonveg'),
        ready: { DEFAULT: token('ready'), tint: token('ready-tint') },
        prep: { DEFAULT: token('prep'), tint: token('prep-tint') },
        danger: { DEFAULT: token('danger'), tint: token('danger-tint') },
      },
      fontFamily: {
        sans: ['"Geist Variable"', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['"Geist Mono Variable"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      // In rem, so text follows the size the person set on their phone or browser.
      fontSize: {
        '2xs': ['0.75rem', { lineHeight: '0.9375rem' }],
        xs: ['0.7812rem', { lineHeight: '1.0625rem' }],
        sm: ['0.8125rem', { lineHeight: '1.125rem' }],
        base: ['0.9375rem', { lineHeight: '1.3125rem' }],
        md: ['1rem', { lineHeight: '1.375rem' }],
        lg: ['1.0625rem', { lineHeight: '1.4375rem' }],
        xl: ['1.25rem', { lineHeight: '1.625rem' }],
        '2xl': ['1.5rem', { lineHeight: '1.875rem' }],
        '3xl': ['1.875rem', { lineHeight: '2.125rem' }],
      },
      borderRadius: {
        field: '12px',
        card: '16px',
        sheet: '24px',
      },
      boxShadow: {
        float: 'var(--shadow-float)',
        card: 'var(--shadow-card)',
        sheet: 'var(--shadow-sheet)',
        thumb: 'var(--shadow-thumb)',
      },
      transitionTimingFunction: {
        out: 'var(--ease-out)',
        'in-out': 'var(--ease-in-out)',
        drawer: 'var(--ease-drawer)',
      },
      zIndex: {
        header: '20',
        search: '25',
        float: '30',
        sheet: '40',
        spotlight: '50',
      },
    },
  },
  // `big:` applies once the reader has turned text up a lot (the app sets data-big on <html>), so tight rows can stack.
  plugins: [({ addVariant }) => addVariant('big', 'html[data-big] &')],
};
