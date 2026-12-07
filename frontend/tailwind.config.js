module.exports = {
  content: ['./app/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ["'Geist'", "'Helvetica Neue'", 'Arial', 'sans-serif'],
        serif: ["'Instrument Serif'", "'Times New Roman'", 'serif'],
      },
      // warm, muted palette so every existing utility class (text-red-700, bg-yellow-200, ...) matches the new look
      colors: {
        gray: { 50: '#F6F5F2', 100: '#EFEDE9', 200: '#E4E1DB', 300: '#D2CEC6', 400: '#A9A59C', 500: '#7D7A72', 600: '#5E5C56', 700: '#45443F', 800: '#2C2B28', 900: '#151514' },
        red: { 50: '#FBEFED', 100: '#F6DDD9', 200: '#EFC4BE', 300: '#E5A39A', 600: '#B23A2E', 700: '#9C3026', 800: '#7D251D' },
        green: { 100: '#E3EEE7', 200: '#CDE2D4', 700: '#2F6F4E' },
        yellow: { 50: '#FBF6E6', 100: '#F6EDCB', 200: '#F0E1A8', 500: '#C9A13A' },
        orange: { 200: '#F2D3B2' },
        blue: { 100: '#E3E9EF', 600: '#3F5C75', 700: '#2B3A47', 800: '#1F2B35', 900: '#151514' },
      },
    },
  },
  plugins: [],
}
