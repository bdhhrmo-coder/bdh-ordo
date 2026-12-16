// Shared Tailwind class strings — the design system in one file ("Jade Pebble Morning").
// Neutrals: slate-* is re-tinted sage in tailwind.config.js. Brand: brand / moss / pebble.
import type { Tone } from '../components/ui';

// Cards, drawers and modals are always 100% opaque.
export const SURF = 'bg-white dark:bg-gray-900 border border-slate-200 dark:border-slate-800';
export const INK = 'text-ink dark:text-slate-50';
export const MUTED = 'text-slate-600 dark:text-slate-400';
export const FAINT = 'text-slate-500 dark:text-slate-400';
export const LABEL = 'block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1';
export const ROW = 'hover:bg-slate-50 dark:hover:bg-slate-800/50';
export const DIVIDE = 'divide-y divide-slate-100 dark:divide-slate-800';

export const INPUT =
  'w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-ink dark:text-slate-50 ' +
  'placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-moss/40 focus:border-moss disabled:opacity-60';
export const INPUT_ERR = 'border-rose-500 dark:border-rose-500 focus:ring-rose-500/30';

const BTN = 'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-moss/60 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap';
// Primary: Deep Forest Olive (light) / Sage Moss with dark text (dark) for contrast.
export const BTN_P = `${BTN} text-sm px-3 py-2 bg-brand text-white hover:bg-brand-600 shadow-sm dark:bg-moss dark:text-night dark:hover:bg-pebble`;
export const BTN_S = `${BTN} text-sm px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-gray-900 text-ink dark:text-slate-100 hover:border-moss hover:bg-slate-50 dark:hover:bg-slate-800`;
export const BTN_D = `${BTN} text-sm px-3 py-2 bg-rose-700 text-white hover:bg-rose-800`;
export const BTN_G = `${BTN} p-2 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-ink dark:hover:text-slate-50`;
export const BTN_XS = `${BTN} text-xs px-2 py-1 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-moss hover:text-brand dark:hover:text-pebble`;

// Status pills. green = done/on track, blue = received/in progress (Slate Sage), amber = due soon/at risk, rose = overdue/blocked.
export const TONE: Record<Tone, string> = {
  green: 'bg-moss/20 text-[#3D5230] dark:bg-moss/25 dark:text-pebble',
  blue: 'bg-sageslate/15 text-[#3C524E] dark:bg-sageslate/30 dark:text-[#C3D6D2]',
  amber: 'bg-amber-500/15 text-amber-800 dark:text-amber-400',
  rose: 'bg-rose-500/15 text-rose-700 dark:text-rose-400',
  gray: 'bg-mist text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  brand: 'bg-pebble/50 text-brand dark:bg-moss/20 dark:text-pebble'
};

export const pill = (active: boolean) =>
  `rounded-full px-3 py-1 text-xs font-medium border transition-colors ${active
    ? 'bg-brand border-brand text-white dark:bg-moss dark:border-moss dark:text-night'
    : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-moss'}`;
