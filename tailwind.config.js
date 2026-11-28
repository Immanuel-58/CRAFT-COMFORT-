/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        craft: {
          blue: '#1b365d',
          navy: '#0f294a',
          lightBlue: '#e8f0fe',
          banner: '#2f5597',
          header: '#1f4e78',
          border: '#333333',
          tableHeader: '#f2f2f2',
          yellowHeader: '#ffe699',
        }
      },
      fontFamily: {
        serif: ['Georgia', 'Cambria', '"Times New Roman"', 'Times', 'serif'],
        sans: ['Segoe UI', 'Roboto', 'Helvetica', 'Arial', 'sans-serif'],
        mono: ['Consolas', '"Courier New"', 'monospace'],
      }
    },
  },
  plugins: [],
}
