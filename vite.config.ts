import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "node",
    // Os testes do emulador rodam à parte: npm run test:emulator.
    exclude: ["**/node_modules/**", "**/dist/**", "tests/emulator/**"],
    coverage: {
      reporter: ["text", "json-summary"],
    },
  },
});
