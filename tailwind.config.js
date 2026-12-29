/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{vue,js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"PingFang SC"',
          '"Microsoft YaHei UI"',
          '"Microsoft YaHei"',
          'Inter',
          '-apple-system',
          'BlinkMacSystemFont',
          'sans-serif'
        ],
        mono: [
          '"JetBrains Mono"',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Consolas',
          'monospace'
        ]
      },
      colors: {
        brand: {
          50: '#f0f7f4',
          100: '#d9ece3',
          200: '#b6dac9',
          300: '#85c0a6',
          400: '#509e7e',
          500: '#2d7d5f',
          600: '#1f634a',
          700: '#194f3c',
          800: '#163f31',
          900: '#143429',
          950: '#0b1e18'
        },
        ivory: {
          50: '#fdfcf9',
          100: '#f7f5f0',
          200: '#efeCE4',
          300: '#e5e0d5'
        }
      },
      boxShadow: {
        card: '0 1px 2px rgba(28, 25, 23, 0.04), 0 6px 20px -6px rgba(28, 25, 23, 0.06)',
        'card-dark': '0 1px 2px rgba(0, 0, 0, 0.35), 0 10px 28px -8px rgba(0, 0, 0, 0.45)',
        soft: '0 2px 10px -2px rgba(28, 25, 23, 0.07)'
      }
    }
  },
  plugins: []
}
