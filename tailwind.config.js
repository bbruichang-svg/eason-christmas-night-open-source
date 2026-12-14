/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        script: ['"Great Vibes"', 'cursive'],
        serif: ['"Cormorant Garamond"', 'Georgia', 'serif'],
        sans: ['"Inter"', '"Noto Sans SC"', 'system-ui', 'sans-serif'],
      },
      colors: {
        midnight: '#0B1020',
        evergreen: '#102038',
        emerald: '#2BA8B8',
        mint: '#56D0DC',
        champagne: '#C6A96B',
        paper: '#E6EEF5',
        nebula: '#8B84C8',
        starlight: '#7FA3D8',
      },
      keyframes: {
        'spin-slow': { from: { transform: 'rotate(0deg)' }, to: { transform: 'rotate(360deg)' } },
        marquee: {
          '0%': { transform: 'translateX(0%)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        breathe: {
          '0%, 100%': { boxShadow: '0 0 12px rgba(255, 200, 120, 0.25)' },
          '50%': { boxShadow: '0 0 26px rgba(255, 200, 120, 0.6)' },
        },
        'fade-in': { from: { opacity: 0 }, to: { opacity: 1 } },
      },
      animation: {
        'spin-slow': 'spin-slow 6s linear infinite',
        marquee: 'marquee 12s linear infinite',
        breathe: 'breathe 3.2s ease-in-out infinite',
        'fade-in': 'fade-in 1.2s ease-out both',
      },
    },
  },
  plugins: [],
}
