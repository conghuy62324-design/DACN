/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          navy: '#0B1F3A',
          navyLight: '#132B4F',
          navyDark: '#071527',
          primary: '#0284C7',
          primaryDark: '#0369A1',
          accent: '#F97316',
          accentHover: '#EA580C',
          teal: '#0D9488',
          gold: '#EAB308',
          surface: '#F8FAFC',
          card: '#FFFFFF',
          border: '#E2E8F0',
          muted: '#64748B',
          dark: '#0F172A',
        }
      },
      fontFamily: {
        // Cùng font với phần giao diện chung để mọi trang đồng bộ.
        sans: ['"Be Vietnam Pro"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      // Bo góc mềm hơn và bóng nhiều lớp, nhẹ: các trang viết bằng Tailwind tự đổi theo, không phải sửa từng trang.
      borderRadius: {
        lg: '0.75rem',
        xl: '1rem',
        '2xl': '1.35rem',
        '3xl': '1.75rem',
      },
      boxShadow: {
        sm: '0 1px 2px rgba(15,35,60,.05), 0 2px 8px -4px rgba(15,35,60,.08)',
        DEFAULT: '0 1px 3px rgba(15,35,60,.06), 0 6px 16px -8px rgba(15,35,60,.12)',
        md: '0 2px 6px -2px rgba(15,35,60,.07), 0 12px 28px -12px rgba(15,35,60,.18)',
        lg: '0 4px 10px -4px rgba(15,35,60,.08), 0 20px 44px -16px rgba(15,35,60,.22)',
        xl: '0 6px 14px -6px rgba(15,35,60,.10), 0 30px 60px -20px rgba(15,35,60,.28)',
        'card': '0 4px 20px -2px rgba(11, 31, 58, 0.08), 0 2px 6px -1px rgba(11, 31, 58, 0.04)',
        'card-hover': '0 12px 30px -4px rgba(11, 31, 58, 0.15), 0 4px 10px -2px rgba(11, 31, 58, 0.06)',
        'glow': '0 0 25px rgba(249, 115, 22, 0.35)',
      }
    },
  },
  plugins: [],
}
