/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: 'media',
  theme: {
    extend: {
      colors: {
        hn: '#ff6600',
        hnbg: '#f6f6ef',
        darkbg: '#121212',
        darksurface: '#1c1c1c'
      },
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'Helvetica', 'Arial', 'sans-serif'],
      }
    }
  }
}
