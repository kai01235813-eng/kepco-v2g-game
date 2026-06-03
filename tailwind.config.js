/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        // 'orbitron' 클래스명은 유지하되, 둥글둥글 귀여운 라운드 폰트로 매핑
        orbitron: ['"Fredoka"', '"Baloo 2"', 'sans-serif'],
        inter: ['"Inter"', 'sans-serif']
      },
      colors: {
        kepco: {
          cyan: '#38bdf8',
          blue: '#60a5fa',
          navy: '#eef6ff'
        }
      },
      backgroundImage: {
        'grid-lines':
          'radial-gradient(rgba(125,180,230,0.12) 1.5px, transparent 1.5px)'
      },
      boxShadow: {
        // 부드러운 파스텔 그림자
        neon: '0 10px 24px rgba(120,160,210,0.25)',
        emerald: '0 10px 24px rgba(110,190,150,0.25)',
        rose: '0 10px 24px rgba(240,150,170,0.25)'
      }
    }
  },
  plugins: []
};
