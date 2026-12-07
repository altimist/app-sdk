// F-001: the library runs on Workers as well as Node. Its entry points import nothing Node-only and use no
// Node globals; only the CLI (served by Node) may. The build compiles them with no Node types at all.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LIBRARY_VERSION } from "../src/version.js";

const src = join(import.meta.dirname, "..", "src");
const pkg = JSON.parse(readFileSync(join(import.meta.dirname, "..", "package.json"), "utf8"));

describe("runtime", () => {
  const files = readdirSync(src).filter((f) => f.endsWith(".ts") && f !== "cli.ts");
  it.each(files)("%s imports only jose and its own files, and uses no Node globals", (f) => {
    const text = readFileSync(join(src, f), "utf8");
    const imports = [...text.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
    for (const i of imports) expect(i === "jose" || i!.startsWith("./"), `${f} imports ${i}`).toBe(true);
    expect(text).not.toMatch(/\b(Buffer\.|process\.|require\(|__dirname)/);
  });
  it("jose is the one runtime dependency, pinned exactly", () => {
    expect(Object.keys(pkg.dependencies)).toEqual(["jose"]);
    expect(pkg.dependencies.jose).toMatch(/^\d+\.\d+\.\d+$/);
  });
  it("LIBRARY_VERSION matches package.json", () => {
    expect(LIBRARY_VERSION).toBe(pkg.version);
  });
  it("stays private until publishing is unblocked and F-055 is approved", () => {
    expect(pkg.private).toBe(true);
  });
  it("ships a LICENSE identical to the repo's (npm takes it from the package folder only)", () => {
    const own = readFileSync(join(import.meta.dirname, "..", "LICENSE"), "utf8");
    expect(own).toBe(readFileSync(join(import.meta.dirname, "..", "..", "..", "LICENSE"), "utf8"));
  });
  it("is never public while UNLICENSED", () => {
    expect(pkg.private === true || (typeof pkg.license === "string" && pkg.license !== "UNLICENSED")).toBe(true);
  });
  it.each(readdirSync(src))("%s names no specific App, and the library never logs", (f) => {
    const text = readFileSync(join(src, f), "utf8");
    expect(text).not.toMatch(/checkers|chess|starsmith/i);
    if (f !== "cli.ts") expect(text).not.toMatch(/console\./);
  });
});
