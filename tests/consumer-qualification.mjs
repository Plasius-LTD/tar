import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join, resolve, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { gzipSync } from "node:zlib";

const root = resolve(process.argv[2]);
const require = createRequire(join(root, "package.json"));
const manifest = require("tar/package.json");
assert.equal(manifest.name, "@plasius/tar");
const tar = require("tar");
const candidateDirectory = dirname(require.resolve("tar/package.json"));
const esm = await import(pathToFileURL(join(candidateDirectory, manifest.exports["."].import)).href);
assert.equal(typeof tar.extract, "function");
assert.equal(typeof esm.extract, "function");
assert.equal(typeof require("tar/extract").extract, "function");
assert.equal(tar.extract, require("tar/extract").extract);
assert.equal(tar.Unpack, require("tar/extract").Unpack);
const subpathEsm = await import(pathToFileURL(join(candidateDirectory, manifest.exports["./extract"].import)).href);
assert.equal(esm.extract, subpathEsm.extract);
assert.equal(esm.Unpack, subpathEsm.Unpack);
const candidateRequire = createRequire(require.resolve("tar/package.json"));
const engine = candidateRequire("tar-engine");
assert.equal(candidateRequire("tar-engine/package.json").name, "tar");
assert.equal(candidateRequire("tar-engine/package.json").version, "8.0.4");

for (const [name, expected] of [["@typespec/compiler", "1.16.0"], ["node-gyp", "11.5.0"], ["cacache", "19.0.1"]]) {
  const path = join(root, "node_modules", name, "package.json");
  assert.equal(JSON.parse(await readFile(path, "utf8")).version, expected);
  assert.equal(createRequire(path)("tar/package.json").name, "@plasius/tar");
}

const body = Buffer.from("verified archive header\n");
const header = Buffer.alloc(512);
new engine.Header({ path: "node-v24.18.0/include/node/node.h", type: "File", mode: 0o644, size: body.length }).encode(header);
const archive = gzipSync(Buffer.concat([header, body, Buffer.alloc(512 - body.length), Buffer.alloc(1024)]));
const sha256 = createHash("sha256").update(archive).digest("hex");

// Exercise the installed TypeSpec downloader and its real hash/completion code.
const downloader = await import(pathToFileURL(join(root, "node_modules/@typespec/compiler/dist/src/package-manger/npm-package-download.js")).href);
const destination = join(root, "typespec-output"); await mkdir(destination);
const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = async url => { assert.equal(url, "https://fixture.invalid/archive.tgz"); return new Response(archive); };
  const result = await downloader.downloadAndExtractPackage({ dist: { tarball: "https://fixture.invalid/archive.tgz" } }, destination);
  assert.equal(result.dest, destination);
  assert.deepEqual(result.hash, { algorithm: "sha512", value: createHash("sha512").update(archive).digest("hex") });
  assert.deepEqual(await readFile(join(destination, "include/node/node.h")), body);
  globalThis.fetch = async () => new Response(Buffer.alloc(512, 97));
  await assert.rejects(downloader.downloadAndExtractPackage({ dist: { tarball: "https://fixture.invalid/broken.tgz" } }, destination), /Failed to extract/u);
} finally { globalThis.fetch = originalFetch; }

// Run node-gyp itself for both the file and HTTP/checksum pipeline contracts.
const archivePath = join(root, "headers.tar.gz"); await writeFile(archivePath, archive);
const nodeGyp = join(root, "node_modules/node-gyp/bin/node-gyp.js");
const run = promisify(execFile);
await run(process.execPath, [nodeGyp, "install", "--target=24.18.0", "--devdir=" + join(root, "gyp-file"), "--tarball=" + archivePath], { cwd: root, timeout: 20_000, maxBuffer: 1024 * 1024 });
assert.deepEqual(await readFile(join(root, "gyp-file/24.18.0/include/node/node.h")), body);
const server = createServer((request, response) => {
  if (request.url === "/v24.18.0/node-v24.18.0-headers.tar.gz") response.end(archive);
  else if (request.url === "/v24.18.0/SHASUMS256.txt") response.end(`${sha256}  node-v24.18.0-headers.tar.gz\n`);
  else { response.statusCode = 404; response.end(); }
});
await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
try {
  const address = server.address();
  await run(process.execPath, [nodeGyp, "install", "--target=24.18.0", "--devdir=" + join(root, "gyp-http"), "--dist-url=http://127.0.0.1:" + address.port], { cwd: root, timeout: 20_000, maxBuffer: 1024 * 1024 });
  assert.deepEqual(await readFile(join(root, "gyp-http/24.18.0/include/node/node.h")), body);
} finally { await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }

const cache = require("cacache");
const cachePath = join(root, "cache");
const integrity = await cache.put(cachePath, "archive-fixture", archive);
const cached = await cache.get(cachePath, "archive-fixture");
assert.deepEqual(cached.data, archive);
assert.equal(cached.integrity, integrity.toString());
const chunks = [];
for await (const chunk of cache.get.stream(cachePath, "archive-fixture")) chunks.push(chunk);
assert.deepEqual(Buffer.concat(chunks), archive);
const verification = await cache.verify(cachePath);
assert.equal(verification.badContentCount, 0);
await cache.rm.entry(cachePath, "archive-fixture");
await assert.rejects(cache.get(cachePath, "archive-fixture"));

// Consumers must resolve the patched engine under its own real package identity.
const engineManifest = JSON.parse(await readFile(join(dirname(require.resolve("tar/package.json")), "package.json"), "utf8"));
assert.deepEqual(engineManifest.dependencies, { "tar-engine": "npm:tar@8.0.4" });
console.log("Actual TypeSpec download/hash, node-gyp file/HTTP-checksum and cache consumers passed.");
