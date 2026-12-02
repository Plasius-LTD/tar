import { constants, createReadStream, closeSync, fstatSync, openSync, readSync } from "node:fs";
import { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { extract as engineExtract, extractSync as engineExtractSync, type EntryData, type WarnData } from "tar-engine";

/** Metadata passed to extraction filters. Entry bodies are owned by the engine. */
export type ArchiveEntry = EntryData;
export type WarningHandler = (code: string, message: string, data: WarnData) => unknown;
export type ExtractionCallback = (error?: Error | null) => void;

/** Supported Node extraction options. Limits may be lowered, never disabled. */
export interface ExtractOptions {
  cwd?: string;
  file?: string;
  strip?: number;
  filter?: (path: string, entry: ArchiveEntry) => boolean;
  onwarn?: WarningHandler;
  strict?: boolean;
  sync?: boolean;
  keep?: boolean;
  newer?: boolean;
  noMtime?: boolean;
  unlink?: boolean;
  preservePaths?: false;
  C?: string;
  f?: string;
  "strip-components"?: number;
  P?: false;
  signal?: AbortSignal;
  maxArchiveBytes?: number;
  maxEntryBytes?: number;
  maxTotalBytes?: number;
  maxEntries?: number;
  maxDepth?: number;
  maxDecompressionRatio?: number;
  jobs?: number;
  highWaterMark?: number;
  timeoutMs?: number;
}

const MiB = 1024 * 1024;
const ceilings = Object.freeze({ maxArchiveBytes: 256 * MiB, maxEntryBytes: 128 * MiB,
  maxTotalBytes: 512 * MiB, maxEntries: 100_000, maxDepth: 128,
  maxDecompressionRatio: 1000, jobs: 8, highWaterMark: 64 * 1024, timeoutMs: 120_000 });
const aliases = Object.freeze({ C: "cwd", f: "file", "strip-components": "strip", P: "preservePaths" });
const permitted = new Set(["cwd", "file", "strip", "filter", "onwarn", "strict", "sync", "keep", "newer",
  "noMtime", "unlink", "preservePaths", "signal", ...Object.keys(ceilings)]);
type Limits = typeof ceilings;
type Normalized = Omit<ExtractOptions, keyof typeof aliases> & Limits;
const asError = (error: unknown): Error => error instanceof Error ? error : new Error("Archive extraction failed.", { cause: error });
const limitError = () => new RangeError("Archive extraction resource limit exceeded.");

function normalize(options: ExtractOptions): Normalized {
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new TypeError("Invalid archive options.");
  const result: Record<string, unknown> = Object.create(null);
  for (const [raw, value] of Object.entries(options)) {
    const key = Object.hasOwn(aliases, raw) ? aliases[raw as keyof typeof aliases] : raw;
    if (!permitted.has(key) || (Object.hasOwn(result, key) && result[key] !== value)) throw new TypeError("Unsupported or conflicting archive options.");
    result[key] = value;
  }
  for (const key of ["cwd", "file"]) {
    const value = result[key];
    if (value !== undefined && (typeof value !== "string" || !value || value.includes("\0"))) throw new TypeError("Invalid archive path option.");
  }
  for (const key of ["strict", "sync", "keep", "newer", "noMtime", "unlink"]) {
    if (result[key] !== undefined && typeof result[key] !== "boolean") throw new TypeError("Invalid archive boolean option.");
  }
  for (const key of ["filter", "onwarn"]) {
    if (result[key] !== undefined && typeof result[key] !== "function") throw new TypeError("Invalid archive callback option.");
  }
  if (result.preservePaths !== undefined && result.preservePaths !== false) throw new TypeError("Unsafe path preservation is unsupported.");
  if (result.signal !== undefined && !(result.signal instanceof AbortSignal)) throw new TypeError("Invalid archive cancellation signal.");
  if (result.strip !== undefined && (!Number.isSafeInteger(result.strip) || (result.strip as number) < 0 || (result.strip as number) > 128)) throw new TypeError("Invalid archive strip count.");
  for (const [key, maximum] of Object.entries(ceilings)) {
    const ceiling = key === "maxArchiveBytes" && result.sync ? 64 * MiB : maximum;
    const value = result[key] ?? ceiling;
    if (!Number.isSafeInteger(value) || (value as number) <= 0 || (value as number) > ceiling) throw new RangeError("Invalid archive resource limit.");
    result[key] = value;
  }
  return result as Normalized;
}

function selection(files: string[]): string[] {
  if (!Array.isArray(files) || files.length > 10_000 || files.some(file => typeof file !== "string" || !file || file.length > 4096 || file.includes("\0"))) throw new TypeError("Invalid archive file selection.");
  return [...files];
}

function engineOptions(options: Normalized, warn: WarningHandler) {
  let count = 0;
  let total = 0;
  return {
    cwd: options.cwd, strip: options.strip, filter: options.filter, onwarn: warn,
    strict: options.strict, keep: options.keep, newer: options.newer,
    noMtime: options.noMtime, unlink: options.unlink, preservePaths: false,
    preserveOwner: false, maxDepth: options.maxDepth,
    maxDecompressionRatio: options.maxDecompressionRatio, jobs: options.jobs,
    onEntry(entry: ArchiveEntry) {
      const size = entry.size;
      count += 1;
      if (!Number.isSafeInteger(size) || size < 0 || size > options.maxEntryBytes || count > options.maxEntries) throw limitError();
      total += size;
      if (total > options.maxTotalBytes) throw limitError();
    },
  };
}

/** Node writable extraction stream; end/finish mean all filesystem work settled. */
export class Unpack extends Writable {
  readonly #options: Normalized;
  readonly #files: string[];
  readonly #chunks: Buffer[] = [];
  readonly #writer?: WritableStreamDefaultWriter<Uint8Array>;
  readonly #task?: Promise<void>;
  readonly #timer: ReturnType<typeof setTimeout>;
  #bytes = 0;
  #complete = false;
  #engineDone = false;
  #syncBlock?: Buffer;
  #syncUsed = 0;

  constructor(options: ExtractOptions = {}, files: string[] = []) {
    const settings = normalize(options);
    if (settings.file !== undefined) throw new TypeError("Use extract() for archive files.");
    const selected = selection(files);
    super({ highWaterMark: settings.highWaterMark, signal: settings.signal });
    this.#options = settings;
    this.#files = selected;
    this.#timer = setTimeout(() => this.destroy(new Error("Archive extraction deadline exceeded.")), settings.timeoutMs);
    this.#timer.unref();
    if (!settings.sync) {
      const bridge = new TransformStream<Uint8Array, Uint8Array>(undefined,
        new ByteLengthQueuingStrategy({ highWaterMark: settings.highWaterMark }),
        new ByteLengthQueuingStrategy({ highWaterMark: settings.highWaterMark }));
      this.#writer = bridge.writable.getWriter();
      this.#task = engineExtract({ ...engineOptions(settings, this.#warn), input: bridge.readable }, selected);
      void this.#task.then(() => { this.#engineDone = true; }, error => { this.destroy(asError(error)); });
    }
  }

  readonly #warn: WarningHandler = (code, message, data) => {
    this.#options.onwarn?.(code, message, data);
    this.emit("warn", code, message, data);
  };

  override _write(chunk: Buffer, _encoding: BufferEncoding, callback: ExtractionCallback): void {
    this.#bytes += chunk.length;
    if (this.#bytes > this.#options.maxArchiveBytes) { callback(limitError()); return; }
    if (this.#options.sync) {
      // Coalesce tiny writes: the archive-byte limit also bounds retained
      // allocation metadata, rather than keeping one object for every byte.
      for (let offset = 0; offset < chunk.length;) {
        this.#syncBlock ??= Buffer.alloc(64 * 1024);
        const copied = chunk.copy(this.#syncBlock, this.#syncUsed, offset);
        offset += copied;
        this.#syncUsed += copied;
        if (this.#syncUsed === this.#syncBlock.length) {
          this.#chunks.push(this.#syncBlock);
          this.#syncBlock = undefined;
          this.#syncUsed = 0;
        }
      }
      callback();
    } else {
      const write = async () => {
        for (let offset = 0; offset < chunk.length; offset += this.#options.highWaterMark) {
          if (this.#engineDone) break;
          try { await this.#writer!.write(Uint8Array.from(chunk.subarray(offset, offset + this.#options.highWaterMark))); }
          catch (error) {
            // The parser cancels its input at tar EOF. Only a successful engine
            // result permits ignoring that cancellation; parser errors still fail.
            await this.#task;
            if (!this.#engineDone) throw error;
            break;
          }
        }
      };
      void write().then(() => callback(), error => callback(asError(error)));
    }
  }

  override _final(callback: ExtractionCallback): void {
    const complete = () => {
      if (this.destroyed) { callback(new Error("Archive extraction cancelled.")); return; }
      this.#complete = true;
      clearTimeout(this.#timer);
      this.emit("end");
      callback();
    };
    if (this.#options.sync) {
      try {
        if (this.#syncBlock) this.#chunks.push(this.#syncBlock.subarray(0, this.#syncUsed));
        this.#syncBlock = undefined;
        engineExtractSync({ ...engineOptions(this.#options, this.#warn), input: Buffer.concat(this.#chunks, this.#bytes) }, this.#files);
        this.#chunks.length = 0;
        complete();
      } catch (error) { callback(asError(error)); }
    } else {
      const close = async () => {
        try { await this.#writer!.close(); }
        catch (error) { await this.#task; if (!this.#engineDone) throw error; }
        await this.#task;
      };
      void close().then(complete, error => callback(asError(error)));
    }
  }

  override _destroy(error: Error | null, callback: ExtractionCallback): void {
    clearTimeout(this.#timer);
    this.#chunks.length = 0;
    this.#syncBlock = undefined;
    if (!this.#writer || this.#complete) { callback(error); return; }
    const reason = error ?? new Error("Archive extraction cancelled.");
    void Promise.allSettled([this.#writer.abort(reason), this.#task]).then(() => callback(error));
  }
}

/** Synchronous stream form, limited to 64 MiB of encoded archive bytes. */
export class UnpackSync extends Unpack {
  constructor(options: ExtractOptions = {}, files: string[] = []) { super({ ...options, sync: true }, files); }
}

function readBoundedFile(file: string, maximum: number): Buffer {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) throw new TypeError("Archive input must be a regular file.");
    if (stat.size > maximum) throw limitError();
    const chunks: Buffer[] = [];
    let total = 0;
    while (true) {
      const chunk = Buffer.alloc(Math.min(64 * 1024, maximum - total + 1));
      const count = readSync(fd, chunk);
      if (count === 0) return Buffer.concat(chunks, total);
      total += count;
      if (total > maximum) throw limitError();
      chunks.push(chunk.subarray(0, count));
    }
  } finally { closeSync(fd); }
}

type FileOptions = ExtractOptions & ({ file: string } | { f: string });
export function extract(options: FileOptions & { sync: true }, files?: string[]): void;
export function extract(options: FileOptions, callback: ExtractionCallback): void;
export function extract(options: FileOptions, files: string[], callback: ExtractionCallback): void;
export function extract(options: FileOptions, files?: string[]): Promise<void>;
export function extract(options?: ExtractOptions & { file?: undefined; f?: undefined }, files?: string[]): Unpack;
export function extract(options: ExtractOptions, filesOrCallback?: string[] | ExtractionCallback, callback?: ExtractionCallback): Unpack | Promise<void> | void;
/** Extract a file or return the Node stream expected by pipeline and pipe. */
export function extract(options: ExtractOptions = {}, filesOrCallback: string[] | ExtractionCallback = [], callback?: ExtractionCallback): Unpack | Promise<void> | void {
  const settings = normalize(options);
  if (typeof filesOrCallback === "function" && callback !== undefined) throw new TypeError("Only one extraction callback is supported.");
  const files = selection(typeof filesOrCallback === "function" ? [] : filesOrCallback);
  const done = typeof filesOrCallback === "function" ? filesOrCallback : callback;
  if (done !== undefined && typeof done !== "function") throw new TypeError("Invalid extraction callback.");
  if (done && (!settings.file || settings.sync)) throw new TypeError("Callbacks require asynchronous file extraction.");
  if (!settings.file) return new Unpack(settings, files);
  if (settings.sync) {
    settings.signal?.throwIfAborted();
    engineExtractSync({ ...engineOptions(settings, settings.onwarn ?? (() => undefined)), input: readBoundedFile(settings.file, settings.maxArchiveBytes) }, files);
    return;
  }
  const { file, ...streamSettings } = settings;
  const stream = new Unpack(streamSettings, files);
  const result = pipeline(createReadStream(file, { highWaterMark: settings.highWaterMark }), stream);
  if (done) { void result.then(() => done(null), error => done(asError(error))); return; }
  return result;
}

export { extract as x };
