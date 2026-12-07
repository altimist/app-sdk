import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// The tests run inside the Workers runtime (workerd), against a fixture Worker (test/worker.ts, test/wrangler.jsonc) that mounts the game room the way a game's Worker does.
// Nothing is reached over the network.
export default defineConfig({
	test: { testTimeout: 30_000, hookTimeout: 30_000 },
	plugins: [cloudflareTest({ remoteBindings: false, wrangler: { configPath: "./test/wrangler.jsonc" } })],
});
