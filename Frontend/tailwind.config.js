/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter"', "system-ui", "sans-serif"],
        heading: ['"Plus Jakarta Sans"', '"Inter"', "system-ui", "sans-serif"],
      },
      fontSize: {
        xs: ["0.8125rem", { lineHeight: "1.2rem" }], // 13px
        sm: ["0.90625rem", { lineHeight: "1.45rem" }], // ~14.5px
        base: ["1rem", { lineHeight: "1.6rem" }], // 16px
        lg: ["1.1875rem", { lineHeight: "1.75rem" }], // 19px
        xl: ["1.375rem", { lineHeight: "1.9rem" }], // 22px
        "2xl": ["1.625rem", { lineHeight: "2.1rem" }], // 26px
        "3xl": ["2rem", { lineHeight: "2.4rem" }], // 32px
      },
      boxShadow: {
        xs: "0 1px 3px 0 rgb(15 23 42 / 0.04), 0 8px 20px -8px rgb(15 23 42 / 0.06)",
      },
      colors: {
        canvas: "#F3F6F5",
      },
    },
  },
  plugins: [],
};
