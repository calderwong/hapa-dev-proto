/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Hapa neon canon mapping (design audit 2026-06-09, dg26-devproto-tailwind-hues):
        // existing cyan-*/purple-* utilities resolve to ramps anchored on
        // hapa-neon-cyan #00f3ff and hapa-neon-violet #9d74ff.
        cyan: {
          100: '#ccfdff',
          200: '#99fbff',
          300: '#66f8ff',
          400: '#33f5ff',
          500: '#00f3ff',
          600: '#00c2cc',
          700: '#009299',
          800: '#006166',
          900: '#003133',
          950: '#00181a',
        },
        purple: {
          100: '#ebe3ff',
          200: '#d8c7ff',
          300: '#c4acff',
          400: '#b190ff',
          500: '#9d74ff',
          600: '#7e5dcc',
          700: '#5e4699',
          800: '#3f2e66',
          900: '#1f1733',
          950: '#100c1a',
        },
        astro: {
          dark: '#0B1221',
          surface: '#161E2E',
          border: '#2D3B55',
          primary: '#4FACFE',
          hover: '#3A8DDE',
          critical: '#FF3D3D',
          caution: '#FFC800',
          normal: '#00D68F',
          standby: '#2DCCFF',
          off: '#8B9BB4',
        }
      },
      fontFamily: {
        sans: ['Roboto', 'system-ui', 'sans-serif'],
      }
    },
  },
  plugins: [
    require('@tailwindcss/typography'),
  ],
}

