import type { Config } from "tailwindcss";

/**
 * Tokens alineados a docs/UI_UX_SPEC.md — identidad original "Andinex".
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: "#0B3B5C",
          600: "#12517D",
          700: "#0A3050",
          soft: "#EAF1F7",
        },
        accent: {
          DEFAULT: "#E8A33D",
          soft: "#FBF3E4",
        },
        surface: "#FFFFFF",
        line: "#DCE3EA",
        ink: "#1B2733",
        muted: "#5A6B7B",
        ok: { DEFAULT: "#2E7D5B", soft: "#E6F2EC" },
        danger: { DEFAULT: "#C0392B", soft: "#FBEAE7" },
        warn: { DEFAULT: "#B9770E", soft: "#FCF3E3" },
        info: { DEFAULT: "#2563EB", soft: "#E8EFFD" },
      },
      borderRadius: {
        DEFAULT: "8px",
        sm: "6px",
      },
      boxShadow: {
        card: "0 1px 3px rgba(16,35,53,.08), 0 4px 14px rgba(16,35,53,.06)",
      },
    },
  },
  plugins: [],
};

export default config;
