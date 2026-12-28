/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Pretendard", "-apple-system", "BlinkMacSystemFont", "system-ui", "sans-serif"]
      },
      // 파스텔 톤 (시안과 같은 값)
      colors: {
        ground: "#F6F4EF",
        ink: "#2B2A33",
        sub: "#6B675F",
        line: "#E4E0D7",
        lav: "#E9E3F7",
        lavLine: "#D8D0EE",
        lavStrong: "#8E7CC3",
        lavInk: "#5E5870",
        accent: "#A9502F",
        peach: "#F4B39A",
        peachInk: "#3A2A22",
        cream: "#FFF1E6",
        danger: "#C8403A"
      }
    }
  },
  plugins: []
};
