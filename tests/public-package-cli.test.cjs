const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const verifier = path.join(root, "scripts/verify-public-package.cjs");
const privacy = path.join(root, "scripts/verify-private-artifacts.cjs");
const { EXPECTED_PACKED_PATHS, codeReferenceText } = require(verifier);
const run = (file, args = [], input) => spawnSync(process.execPath, [file, ...args], { cwd: root, input, encoding: "utf8" });

test("the actual built package passes the full executable inventory and code-reference policy", () => {
  const result = run(verifier);
  assert.equal(result.status, 0, result.stderr + result.stdout);
  assert.match(result.stdout, /Public package check passed/u);
  assert.equal(fs.existsSync(path.join(root, ".npm-cache-packcheck")), false);
});

test("sealed inventory and invalid-argument boundaries remain executable without dependencies", () => {
  assert.equal(run(verifier, ["--inventory-stdin"], EXPECTED_PACKED_PATHS.join("\n")).status, 0);
  assert.notEqual(run(verifier, ["unsupported"]).status, 0);
  const oversized = run(verifier, ["--inventory-stdin"], Buffer.alloc(16 * 1024 * 1024 + 1, 97));
  assert.notEqual(oversized.status, 0);
  assert.match(oversized.stderr, /16 MiB/u);
  assert.equal(run(privacy, [root]).status, 0);
  assert.equal(run(privacy, [root, "unexpected"]).status, 2);
});

test("funding metadata recognition cannot hide private references in other fields", () => {
  const url = "https://github.com/sponsors/" + "Plasius" + "-LTD";
  for (const funding of [{ type: "github", url }, [{ type: "github", url }]]) {
    const input = JSON.stringify({ lockfileVersion: 3, packages: { example: { funding, description: url } } });
    const result = JSON.parse(codeReferenceText("package-lock.json", input));
    assert.equal(result.packages.example.description, url);
    assert.match(JSON.stringify(result.packages.example.funding), /public-github-sponsor/u);
  }
  for (const input of ["{}", '{"lockfileVersion":3,"packages":[]}', '{"lockfileVersion":3,"packages":"bad"}']) {
    assert.equal(codeReferenceText("package-lock.json", input), input);
  }
  const input = '{"lockfileVersion":3,"packages":{"empty":null,"data":{"funding":"value"}}}';
  assert.deepEqual(JSON.parse(codeReferenceText("package-lock.json", input)), JSON.parse(input));
  assert.throws(() => codeReferenceText("package-lock.json", "invalid"));
});
