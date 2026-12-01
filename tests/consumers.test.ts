import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { bindArchiveLock, consumerEnvironment, qualifyConsumers } from "../scripts/qualify-consumers.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixture = JSON.parse(readFileSync(new URL("./consumers/package-lock.json", import.meta.url), "utf8"));
const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

describe("real packed consumer boundary", () => {
  it("removes inherited npm credentials and uses distinct empty configurations", () => {
    const env = consumerEnvironment({ PATH: "/tools", NPM_TOKEN: "synthetic", NPM_BOOTSTRAP_TOKEN: "synthetic", NODE_AUTH_TOKEN: "synthetic", npm_config_userconfig: "/untrusted", NPM_CONFIG_REGISTRY: "https://invalid.example", NODE_OPTIONS: "--require=untrusted" }, "/test");
    expect(env).toEqual({ PATH: "/tools", NPM_CONFIG_USERCONFIG: "/test/empty-user.npmrc", NPM_CONFIG_GLOBALCONFIG: "/test/empty-global.npmrc", NPM_CONFIG_CACHE: "/test/npm-cache", NPM_CONFIG_REGISTRY: "https://registry.npmjs.org/" });
  });

  it("binds candidate bytes while preserving every external dependency lock entry", () => {
    const archive = Buffer.from("synthetic candidate");
    const bound = bindArchiveLock(fixture, { ...manifest, version: "0.1.9" }, archive);
    expect(bound.packages["node_modules/tar"]?.version).toBe("0.1.9");
    expect(bound.packages["node_modules/tar"]?.integrity).toBe("sha512-" + createHash("sha512").update(archive).digest("base64"));
    const expected = structuredClone(fixture); expected.packages["node_modules/tar"] = bound.packages["node_modules/tar"];
    expect(bound).toEqual(expected);
    expect(fixture.packages["node_modules/tar"].version).toBe("0.1.0");
  });

  it.each([
    [{ ...fixture, lockfileVersion: 2 }, manifest],
    [{ ...fixture, packages: {} }, manifest],
    [fixture, { ...manifest, name: "@example/other" }],
    [fixture, { ...manifest, dependencies: {} }],
  ])("rejects a stale or mismatched consumer fixture", (lock, candidate) => {
    expect(() => bindArchiveLock(lock, candidate, Buffer.from("archive"))).toThrow(/reviewed/u);
  });

  it("requires the normal npm execution context", async () => {
    await expect(qualifyConsumers(root, {})).rejects.toThrow(/through npm/u);
  });

  it("preserves actual TypeSpec, node-gyp and cache behavior from the sealed archive", async () => {
    expect(await qualifyConsumers(root)).toEqual({ consumers: ["TypeSpec", "node-gyp file", "node-gyp HTTP/checksum", "cacache"], auditVulnerabilities: 0 });
  }, 90_000);
});
