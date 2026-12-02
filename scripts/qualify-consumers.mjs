import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import { tmpdir } from "node:os";
import { promisify } from "node:util";

/** Anonymous npm configuration; inherited credentials/configuration are excluded. */
export function consumerEnvironment(parent, directory) {
  const env = Object.fromEntries(Object.entries(parent).filter(([key]) =>
    !/^(?:npm_config_|NPM_TOKEN$|NPM_BOOTSTRAP_TOKEN$|NODE_AUTH_TOKEN$|NODE_OPTIONS$)/iu.test(key)));
  return { ...env, NPM_CONFIG_USERCONFIG: join(directory, "empty-user.npmrc"),
    NPM_CONFIG_GLOBALCONFIG: join(directory, "empty-global.npmrc"),
    NPM_CONFIG_CACHE: join(directory, "npm-cache"),
    NPM_CONFIG_REGISTRY: "https://registry.npmjs.org/" };
}

/** Rebind only the local candidate; the real consumers' transitive lock stays fixed. */
export function bindArchiveLock(input, manifest, archive) {
  const lock = structuredClone(input);
  const entry = lock.packages?.["node_modules/tar"];
  if (lock.lockfileVersion !== 3 || manifest.name !== "@plasius/tar"
    || !entry || entry.name !== manifest.name || entry.resolved !== "file:package-under-test.tgz"
    || JSON.stringify(entry.dependencies) !== JSON.stringify(manifest.dependencies)) {
    throw new Error("Consumer fixture must match the reviewed candidate dependency contract.");
  }
  entry.version = manifest.version;
  entry.integrity = "sha512-" + createHash("sha512").update(archive).digest("base64");
  return lock;
}

/** Qualify the packed candidate against the actual locked build-tool consumers. */
export async function qualifyConsumers(root, parent = process.env) {
  const npm = parent.npm_execpath;
  if (!npm || !isAbsolute(npm)) throw new Error("Run consumer qualification through npm.");
  const directory = await mkdtemp(join(tmpdir(), "plasius-archive-consumers-"));
  const env = consumerEnvironment(parent, directory);
  const exec = promisify(execFile);
  const runNpm = (args, cwd = directory) => exec(process.execPath, [npm, ...args], {
    cwd, env, timeout: 30_000, maxBuffer: 4 * 1024 * 1024,
  });
  try {
    await writeFile(env.NPM_CONFIG_USERCONFIG, "");
    await writeFile(env.NPM_CONFIG_GLOBALCONFIG, "");
    // Build and check the current source, never a stale distribution directory.
    await runNpm(["run", "build"], root);
    await runNpm(["run", "pack:check"], root);
    const packed = await runNpm(["pack", "--ignore-scripts", "--json", "--pack-destination", directory], root);
    const records = JSON.parse(packed.stdout);
    if (records.length !== 1 || !/^[a-z0-9.-]+\.tgz$/u.test(records[0].filename)) throw new Error("Unexpected candidate archive metadata.");
    const archive = await readFile(join(directory, records[0].filename));
    await writeFile(join(directory, "package-under-test.tgz"), archive);
    const fixture = join(root, "tests/consumers");
    const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
    const lock = bindArchiveLock(JSON.parse(await readFile(join(fixture, "package-lock.json"), "utf8")), manifest, archive);
    await copyFile(join(fixture, "package.json"), join(directory, "package.json"));
    await writeFile(join(directory, "package-lock.json"), JSON.stringify(lock));
    await runNpm(["ci", "--ignore-scripts", "--no-fund"]);
    const audit = JSON.parse((await runNpm(["audit", "--json"])).stdout);
    if (audit.metadata.vulnerabilities.total !== 0) throw new Error("The complete consumer graph must pass audit.");
    await writeFile(join(directory, "consumer.mts"), `import { extract, Unpack } from "tar";\nimport { extract as subpath } from "tar/extract";\nconst stream: Unpack = subpath({ strip: 1 });\nconst file: Promise<void> = extract({ file: "archive.tar" });\nconst alias: Promise<void> = extract({ f: "archive.tar" });\nconst synchronous: void = extract({ file: "archive.tar", sync: true });\nvoid [stream, file, alias, synchronous];\n`);
    await writeFile(join(directory, "consumer.cts"), `import tar = require("tar");\nconst stream: tar.Unpack = tar.extract({});\nconst file: Promise<void> = tar.extract({ file: "archive.tar" });\nvoid [stream, file];\n`);
    await writeFile(join(directory, "tsconfig.json"), JSON.stringify({ compilerOptions: {
      module: "NodeNext", moduleResolution: "NodeNext", target: "ES2022", strict: true,
      noEmit: true, types: ["node"], typeRoots: [join(root, "node_modules/@types")],
    }, files: ["consumer.mts", "consumer.cts"] }));
    await exec(process.execPath, [join(root, "node_modules/typescript/bin/tsc"), "-p", join(directory, "tsconfig.json")], { cwd: directory, env, timeout: 30_000, maxBuffer: 1024 * 1024 });
    const result = await exec(process.execPath, [join(root, "tests/consumer-qualification.mjs"), directory], {
      cwd: directory, env: { ...env, PATH: dirname(process.execPath) + ":" + env.PATH }, timeout: 30_000, maxBuffer: 1024 * 1024,
    });
    if (!result.stdout.includes("Actual TypeSpec download/hash, node-gyp file/HTTP-checksum and cache consumers passed.")) throw new Error("Consumer verification did not report completion.");
    return { consumers: ["TypeSpec", "node-gyp file", "node-gyp HTTP/checksum", "cacache"], auditVulnerabilities: 0 };
  } finally { await rm(directory, { recursive: true, force: true }); }
}
