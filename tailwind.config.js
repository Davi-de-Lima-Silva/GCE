/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        gce: '#14121C',
        ink: '#E4E6EF',
        muted: '#A9AEC2',
        bluepanel: '#16204A',
        purple: '#5B0A9E',
        magenta: '#FF14D8',
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'sans-serif'],
      },
      borderRadius: {
        gce: '10px',
      },
    },
  },
  plugins: [],
}
