import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/max-plus-scenario-planner/",
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          charts: ["recharts"],
          "d3-vendor": [
            "d3-array",
            "d3-color",
            "d3-ease",
            "d3-format",
            "d3-interpolate",
            "d3-path",
            "d3-scale",
            "d3-shape",
            "d3-time",
            "d3-time-format",
            "d3-timer",
          ],
          "react-vendor": ["react", "react-dom", "lucide-react"],
        },
      },
    },
  },
});
