/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: { brand: { 50: '#fff4ed', 500: '#f0661e', 600: '#d4520f' }, ink: '#1c1917' },
      borderRadius: { pill: '999px' },
      fontFamily: { display: ['"Fraunces Variable"', 'Georgia', 'serif'] },
      spacing: { 18: '4.5rem' },
    },
  },
  plugins: [require('@tailwindcss/forms')],
};
