/** @type {import('tailwindcss').Config} */
// "Jade Pebble Morning" palette. Neutrals (slate/gray) are re-tinted sage so every
// existing slate-* class follows the theme; brand colours live under `brand`.
const sage = {
  50: '#F4F6F3',  // light canvas
  100: '#EAEEE7',
  200: '#D8E0D4', // light borders
  300: '#BFCAB9',
  400: '#9FB0A3', // dark-mode secondary text
  500: '#576D69', // faint text and placeholders (Slate Sage, darkened: 4.5:1 also on tinted panels)
  600: '#4F635E', // muted text
  700: '#3A4836',
  800: '#263329', // dark borders
  900: '#151D17', // dark cards / drawers / modals
  950: '#0D120E'  // dark canvas
};
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace']
      },
      colors: {
        slate: sage,
        gray: sage,
        night: '#0D120E',
        ink: '#1E261C',
        brand: { DEFAULT: '#404E3B', 600: '#333F2F', dark: '#7B9669' }, // Deep Forest Olive; Sage Moss in dark mode
        moss: '#7B9669',     // Sage Moss — progress, secondary series, hover borders
        pebble: '#BAC8B1',   // Soft Jade Pebble — pills, callouts, active tint
        sageslate: '#6C8480',// Slate Sage — neutral icons
        mist: '#E6E6E6'      // Light Pebble Neutral
      }
    }
  },
  plugins: []
};
