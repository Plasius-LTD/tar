import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { codeReferenceText, EXPECTED_PACKED_PATHS, verifyPackagePathInventory } = require("../scripts/verify-public-package.cjs");
const publicSponsor = "https://github.com/sponsors/" + "Plasius" + "-LTD";
const lock = (metadata: unknown) => JSON.stringify({ lockfileVersion: 3, packages: { "node_modules/example": metadata } });

describe("exact package and public metadata boundaries", () => {
  it("accepts the exact reviewed inventory and rejects missing, extra, duplicate and private members", () => {
    expect(() => verifyPackagePathInventory(EXPECTED_PACKED_PATHS)).not.toThrow();
    for (const paths of [EXPECTED_PACKED_PATHS.slice(1), [...EXPECTED_PACKED_PATHS, "extra"], [...EXPECTED_PACKED_PATHS, EXPECTED_PACKED_PATHS[0]], [...EXPECTED_PACKED_PATHS, "legal/CLA-REGISTRY.csv"]]) {
      expect(() => verifyPackagePathInventory(paths)).toThrow();
    }
  });

  it("recognises only the exact public sponsor in the typed npm funding field", () => {
    for (const funding of [{ type: "github", url: publicSponsor }, [{ type: "github", url: publicSponsor }]]) {
      const normalized = codeReferenceText("fixture/package-lock.json", lock({ funding, description: publicSponsor }));
      expect(normalized).toContain("public-github-sponsor");
      expect(JSON.parse(normalized).packages["node_modules/example"].description).toBe(publicSponsor);
    }
    for (const funding of [publicSponsor, { url: publicSponsor }, { type: "github", url: publicSponsor + "/private" }, { type: "github", url: "https://invalid.example/" + publicSponsor }]) {
      expect(codeReferenceText("package-lock.json", lock({ funding }))).toContain(publicSponsor);
    }
  });

  it("does not exempt code, arbitrary JSON, malformed locks or other metadata", () => {
    const text = lock({ funding: { type: "github", url: publicSponsor } });
    expect(codeReferenceText("source.ts", text)).toBe(text);
    expect(codeReferenceText("config.json", text)).toBe(text);
    expect(() => codeReferenceText("package-lock.json", "not JSON")).toThrow();
    for (const document of [{ lockfileVersion: 2 }, { lockfileVersion: 3, packages: [] }, { lockfileVersion: 3, packages: "invalid" }]) {
      const input = JSON.stringify(document); expect(codeReferenceText("package-lock.json", input)).toBe(input);
    }
    expect(codeReferenceText("package-lock.json", lock(null))).toBe(JSON.stringify(JSON.parse(lock(null)), null, 2));
  });
});
