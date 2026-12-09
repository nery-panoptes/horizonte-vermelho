import { defineConfig } from "vitest/config";

/**
 * Testes contra o Emulador do Realtime Database (Checkpoint A4). Rode com `npm run test:emulator`,
 * que sobe o emulador do projeto fictício `demo-horizonte-vermelho` e o derruba no fim.
 * Nenhuma variável do Firebase real é lida.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/emulator/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
