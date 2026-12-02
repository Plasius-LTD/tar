import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Readable } from "node:stream";
import { finished, pipeline } from "node:stream/promises";
import { gzipSync } from "node:zlib";
import { Header, type HeaderData } from "tar-engine";
import { extract, x, Unpack, UnpackSync } from "../src/index.js";
import { extract as subpathExtract } from "../src/extract.js";

const roots: string[] = [];
const directory = () => {
  const root = mkdtempSync(join(tmpdir(), "archive-compat-"));
  roots.push(root);
  return root;
};
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

function archive(entries: Array<HeaderData & { body?: string }>): Buffer {
  const blocks: Buffer[] = [];
  for (const { body = "", ...data } of entries) {
    const bytes = Buffer.from(body);
    const header = Buffer.alloc(512);
    new Header({ type: "File", mode: 0o644, size: bytes.length, ...data }).encode(header);
    blocks.push(header, bytes, Buffer.alloc((512 - bytes.length % 512) % 512));
  }
  return Buffer.concat([...blocks, Buffer.alloc(1024)]);
}
const ordinary = () => archive([
  { path: "package/include/node.h", body: "header bytes\n" },
  { path: "package/include/config.gypi", body: "{}\n" },
  { path: "package/skip.txt", body: "skip" },
]);

describe("Node extraction compatibility", () => {
  it("settles end and finish only after ordinary filtered files exist", async () => {
    const cwd = directory();
    const extractor = extract({ cwd, strip: 1, filter: path => path.endsWith(".h") });
    const end = vi.fn(() => expect(readFileSync(join(cwd, "include/node.h"), "utf8")).toBe("header bytes\n"));
    const finish = vi.fn();
    extractor.on("end", end).on("finish", finish);
    await pipeline(Readable.from([ordinary()]), extractor);
    expect(end).toHaveBeenCalledTimes(1);
    expect(finish).toHaveBeenCalledTimes(1);
    expect(existsSync(join(cwd, "skip.txt"))).toBe(false);
    expect(x).toBe(extract);
    expect(subpathExtract).toBe(extract);
  });

  it("preserves file promise and callback contracts", async () => {
    const root = directory();
    const file = join(root, "archive.tgz");
    writeFileSync(file, gzipSync(ordinary()));
    const cwd = join(root, "output"); mkdirSync(cwd);
    await extract({ cwd, f: file, strip: 1 });
    expect(readFileSync(join(cwd, "include/config.gypi"), "utf8")).toBe("{}\n");
    await new Promise<void>((resolve, reject) => {
      expect(extract({ cwd, file, strip: 1 }, error => error ? reject(error) : resolve())).toBeUndefined();
    });
  });

  it("propagates file failures through promise and callback exactly once", async () => {
    const cwd = directory(); const file = join(cwd, "missing.tar");
    await expect(extract({ cwd, file })).rejects.toThrow();
    const callback = vi.fn();
    await new Promise<void>(resolve => extract({ cwd, file }, error => { callback(error); resolve(); }));
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback.mock.calls[0]?.[0]).toBeInstanceOf(Error);
  });

  for (const sync of [false, true]) {
    it(`completes a failing hardlink entry without the old pending-counter hang (sync=${sync})`, async () => {
      const onwarn = vi.fn(); const stream = extract({ cwd: directory(), sync, onwarn });
      const events = vi.fn(); stream.on("end", events);
      const settled = finished(stream);
      stream.end(archive([{ path: "broken", type: "Link", linkpath: "absent", size: 0 }]));
      await settled;
      expect(onwarn).toHaveBeenCalled();
      expect(events).toHaveBeenCalledTimes(1);
    });

    it(`surfaces strict failed-entry errors (sync=${sync})`, async () => {
      const stream = extract({ cwd: directory(), sync, strict: true });
      const settled = finished(stream);
      stream.end(archive([{ path: "broken", type: "Link", linkpath: "absent" }]));
      await expect(settled).rejects.toThrow();
    });

    it(`rejects traversal, escaping links and extraction through existing symlinks (sync=${sync})`, async () => {
      const parent = directory(); const cwd = join(parent, "out"); mkdirSync(cwd);
      const outside = join(parent, "outside"); mkdirSync(outside);
      symlinkSync(outside, join(cwd, "redirect"));
      const stream = extract({ cwd, sync });
      await pipeline(Readable.from([archive([
        { path: "../escaped", body: "bad" },
        { path: "redirect/escaped", body: "bad" },
        { path: "hard", type: "Link", linkpath: "../outside/escaped" },
        { path: "archive-link", type: "SymbolicLink", linkpath: "../outside" },
        { path: "archive-link/escaped", body: "bad" },
        { path: "safe", body: "safe" },
      ])]), stream);
      expect(existsSync(join(parent, "escaped"))).toBe(false);
      expect(existsSync(join(outside, "escaped"))).toBe(false);
      expect(existsSync(join(cwd, "hard"))).toBe(false);
      expect(readFileSync(join(cwd, "safe"), "utf8")).toBe("safe");
    });

    it(`bounds raw input and expanded entry bytes (sync=${sync})`, async () => {
      const stream = extract({ cwd: directory(), sync, maxArchiveBytes: 512 });
      await expect(pipeline(Readable.from([ordinary()]), stream)).rejects.toThrow(/limit/u);
      const expanded = extract({ cwd: directory(), sync, maxEntryBytes: 4 });
      await expect(pipeline(Readable.from([gzipSync(ordinary())]), expanded)).rejects.toThrow(/limit/u);
      for (const limits of [{ maxEntries: 1 }, { maxTotalBytes: 14 }]) {
        await expect(pipeline(Readable.from([ordinary()]), extract({ cwd: directory(), sync, ...limits }))).rejects.toThrow(/limit/u);
      }
    });

    it(`rejects malformed and truncated archives (sync=${sync})`, async () => {
      for (const bytes of [Buffer.alloc(512, 97), ordinary().subarray(0, 515)]) {
        await expect(pipeline(Readable.from([bytes]), extract({ cwd: directory(), sync, strict: true }))).rejects.toThrow();
      }
    });
  }

  it("keeps synchronous file and stream forms synchronous at end", () => {
    const cwd = directory(); const file = join(cwd, "input.tar"); writeFileSync(file, ordinary());
    expect(extract({ cwd, file, sync: true, strip: 1 })).toBeUndefined();
    expect(readFileSync(join(cwd, "include/node.h"), "utf8")).toBe("header bytes\n");
    const stream = new UnpackSync({ cwd, strip: 1 });
    stream.end(archive([{ path: "package/sync", body: "done" }]));
    expect(readFileSync(join(cwd, "sync"), "utf8")).toBe("done");
  });

  it("honors file selection, option aliases, warnings and gzip streams", async () => {
    const cwd = directory(); const stream = new Unpack({ C: cwd, "strip-components": 1 });
    await pipeline(Readable.from([gzipSync(ordinary())]), stream);
    expect(existsSync(join(cwd, "include/node.h"))).toBe(true);
    const selected = directory();
    await pipeline(Readable.from([ordinary()]), extract({ cwd: selected, strip: 1 }, ["package/include"]));
    expect(existsSync(join(selected, "include/config.gypi"))).toBe(true);
    expect(existsSync(join(selected, "skip.txt"))).toBe(false);
  });

  it("honors keep/newer and forwards custom warning notifications", async () => {
    const cwd = directory(); writeFileSync(join(cwd, "keep"), "existing");
    await pipeline(Readable.from([archive([{ path: "keep", body: "replacement" }])]), extract({ cwd, keep: true }));
    expect(readFileSync(join(cwd, "keep"), "utf8")).toBe("existing");
    const stream = extract({ cwd }); const warn = vi.fn(); stream.on("warn", warn);
    await pipeline(Readable.from([archive([{ path: "broken", type: "Link", linkpath: "absent" }])]), stream);
    expect(warn).toHaveBeenCalled();
  });

  it("settles cancellation and an idle deadline without unhandled work", async () => {
    const controller = new AbortController();
    const stream = extract({ cwd: directory(), signal: controller.signal });
    const settled = finished(stream); controller.abort();
    await expect(settled).rejects.toThrow(/abort/iu);
    const idle = extract({ cwd: directory(), timeoutMs: 20 });
    await expect(finished(idle)).rejects.toThrow(/deadline/iu);
  });

  it("honors write backpressure with bounded chunks", async () => {
    const stream = extract({ cwd: directory(), highWaterMark: 512 });
    const settled = finished(stream);
    expect(stream.write(ordinary())).toBe(false);
    stream.end(); await settled;
  });

  it("handles one-byte synchronous chunks without changing archive bytes", async () => {
    const cwd = directory();
    const stream = new UnpackSync({ cwd, strip: 1 });
    const settled = finished(stream);
    for (const byte of ordinary()) stream.write(Buffer.from([byte]));
    stream.end(); await settled;
    expect(readFileSync(join(cwd, "include/node.h"), "utf8")).toBe("header bytes\n");
  });

  it("coalesces synchronous blocks and drains bounded padding after archive EOF", async () => {
    for (const sync of [false, true]) {
      const cwd = directory();
      const stream = extract({ cwd, sync, highWaterMark: 512 });
      await pipeline(Readable.from([archive([{ path: "large", body: "x".repeat(80_000) }]), Buffer.alloc(80_000)]), stream);
      expect(readFileSync(join(cwd, "large")).length).toBe(80_000);
    }
  });

  it("forwards input and filter errors and rejects callback misuse", async () => {
    const source = new Readable({ read() { this.destroy(new Error("input failure")); } });
    await expect(pipeline(source, extract({ cwd: directory() }))).rejects.toThrow(/input failure/u);
    await expect(pipeline(Readable.from([ordinary()]), extract({ cwd: directory(), filter() { throw "synthetic filter failure"; } }))).rejects.toThrow(/extraction failed/u);
    expect(() => extract({}, (() => undefined) as never)).toThrow(/Callbacks/u);
    expect(() => extract({ file: "input.tar", sync: true }, (() => undefined) as never)).toThrow(/Callbacks/u);
    expect(() => new Unpack({ file: "input.tar" })).toThrow(/extract/u);
    expect(() => extract({}, [""])).toThrow(/selection/u);
    expect(() => extract({ file: "input.tar" }, () => undefined, () => undefined)).toThrow(/one extraction callback/u);
  });

  it.each([
    { preservePaths: true }, { P: true }, { maxArchiveBytes: Infinity }, { maxEntryBytes: 0 },
    { maxTotalBytes: -1 }, { maxEntries: NaN }, { timeoutMs: 0 }, { jobs: 1000 },
    { strip: -1 }, { transform: () => undefined }, { input: new Uint8Array() },
    { cwd: directory(), C: "/different" }, { noResume: true }, { filter: "bad" },
  ])("rejects unsupported or unbounded semantics %j", options => {
    expect(() => extract(options as never)).toThrow();
  });
});
