#!/usr/bin/env node
// app-auth-conformance: run the F-055 AC-25 suite against an App server over HTTP. Node only (it serves the
// fake issuer's key set on this machine); the library entry points never import this file.
//
//   app-auth-conformance --target http://127.0.0.1:8787 --client-id urn:altimist:app:example:staging \
//     --protected-path /api/me [--issuer-port 4455] [--account-probe 'http://127.0.0.1:8787/test/account/{sub}'] [--skip-ceiling] [--json]
//
// The account probe is a test-only route (200 when the account exists, 404 when not). Never ship it in a
// production build: it tells anyone whether an account exists.
//
// Start the App first, configured with issuer http://127.0.0.1:<issuer-port> and allowLoopbackIssuer: true (its key set is then
// http://127.0.0.1:<issuer-port>/oauth/jwks.json). The key set is fetched lazily, so the App can start before this.
import { createServer } from "node:http";
import { parseArgs } from "node:util";
import { runConformance } from "./conformance.js";
import { createFakeIssuer } from "./testing.js";

const { values } = parseArgs({
  options: {
    target: { type: "string" },
    "client-id": { type: "string" },
    "protected-path": { type: "string" },
    "issuer-port": { type: "string", default: "4455" },
    "account-probe": { type: "string" },
    "skip-ceiling": { type: "boolean", default: false },
    json: { type: "boolean", default: false },
  },
});
if (!values.target || !values["client-id"] || !values["protected-path"]) {
  console.error("usage: app-auth-conformance --target <url> --client-id <urn:altimist:app:…> --protected-path <path> [--issuer-port 4455] [--account-probe <url with {sub}>] [--skip-ceiling] [--json]");
  process.exit(2);
}
const port = Number(values["issuer-port"]);
const issuer = await createFakeIssuer({ issuer: `http://127.0.0.1:${port}` });
const server = createServer((req, res) => {
  if (req.method === "GET" && req.url === "/oauth/jwks.json") {
    issuer.jwksFetches++;
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(issuer.jwks()));
  } else res.writeHead(404).end();
});
await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));

const probe = values["account-probe"];
const report = await runConformance({
  target: values.target,
  issuer,
  clientId: values["client-id"],
  protectedPath: values["protected-path"],
  ceiling: values["skip-ceiling"] ? "skip" : "wait",
  ...(probe && {
    accountExists: async (sub: string) => {
      const status = (await fetch(probe.replace("{sub}", encodeURIComponent(sub)), { redirect: "manual" })).status;
      if (status === 200) return true;
      if (status === 404) return false;
      throw new Error(`the account probe answered ${status}; it must answer 200 (exists) or 404 (does not)`);
    },
  }),
});
server.close();

if (values.json) console.log(JSON.stringify(report, null, 2));
else {
  for (const c of report.checks) console.log(`${c.status.toUpperCase().padEnd(7)} ${c.id} (${c.ref}): ${c.title}${c.detail ? ` — ${c.detail}` : ""}`);
  console.log(`\n@altimist/app-auth ${report.library}, ${report.clientId}: ${report.passed ? "PASSED" : "NOT PASSED"}`);
}
process.exit(report.passed ? 0 : 1);
