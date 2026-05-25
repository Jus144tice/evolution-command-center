import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // organism status palette (spec section 4.2)
        status: {
          running: "#22c55e",
          viable: "#16a34a",
          paused: "#eab308",
          failed: "#ef4444",
          rejected: "#9ca3af",
          killed: "#1f2937",
          created: "#38bdf8",
          error: "#f97316",
        },
      },
      fontFamily: {
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
