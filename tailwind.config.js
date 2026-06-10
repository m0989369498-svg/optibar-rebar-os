/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // 工業科技深色基底 (PropTech industrial ink)
        ink: {
          950: '#070a0f',
          900: '#0b0f16',
          850: '#0f141d',
          800: '#141a24',
          750: '#1a212d',
          700: '#212a38',
          600: '#2c3747',
          500: '#3b4859',
          400: '#5a6878',
          300: '#7e8b9a',
          200: '#a7b2bf',
          100: '#cfd6de',
        },
        // 主色「Opti」科技青 (tech teal/cyan)
        opti: {
          50: '#e6fbff',
          100: '#c2f4fb',
          200: '#8ce9f5',
          300: '#4fd6e8',
          400: '#22bdd6',
          500: '#0aa3bf',
          600: '#0a82a0',
          700: '#0e6781',
          800: '#13526a',
          900: '#143f53',
        },
        // 鋼筋/鋼材 暖琥珀 (rebar / steel amber)
        steel: {
          300: '#ffd27a',
          400: '#ffb84d',
          500: '#ff9d1f',
          600: '#f47e0a',
          700: '#c75f06',
        },
        danger: {
          400: '#ff6b6b',
          500: '#f43f5e',
          600: '#e11d48',
        },
        good: {
          400: '#34d399',
          500: '#10b981',
          600: '#059669',
        },
      },
      fontFamily: {
        // 系統字型堆疊：不依賴外部 CDN，Windows/Mac 皆有漂亮的繁中與拉丁字
        sans: [
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'PingFang TC',
          'Microsoft JhengHei',
          'Noto Sans TC',
          'sans-serif',
        ],
        mono: ['ui-monospace', 'SFMono-Regular', 'JetBrains Mono', 'Consolas', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(34,189,214,0.25), 0 8px 30px -8px rgba(34,189,214,0.35)',
        panel: '0 1px 0 0 rgba(255,255,255,0.04) inset, 0 12px 40px -16px rgba(0,0,0,0.7)',
      },
      backgroundImage: {
        'grid-faint':
          'linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px)',
      },
    },
  },
  plugins: [],
}
