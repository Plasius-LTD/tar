# @plasius/tar

Node archive extraction compatibility over the patched upstream tar engine.

This package is qualified under [Task #1](https://github.com/Plasius-LTD/tar/issues/1). Adopt only a verified public release. The one-time staged 0.1.0 registration and npm-managed 0.0.0-stage marker are not usable releases; 0.1.0 remains reserved permanently. See the [registration and release record](docs/design/tokenless-registration.md).

The intended contract preserves the Node stream, file, filter, strip and completion interfaces used by TypeSpec and node-gyp. It is not a blanket implementation of every tar 7 API. The [design](docs/design/compatible-node-tar.md) and [decision](docs/adrs/0001-patched-engine-compatibility.md) define the supported boundary and qualification requirements.

Use Node 24 from `.nvmrc` and npm. Package creation starts from immutable Schema 1.5.6 (`c7eee2d8a7de20bed61f09b1968450e1fdf056a1`). Runtime code, regression tests and publishing workflows enter through a reviewed pull request.

Public releases must use `main/cd.yml/production`: the `main` branch, `.github/workflows/cd.yml`, the protected `production` environment and npm Trusted Publishing. Publishing tokens and local public publication are prohibited. Initial registry registration requires a separately reviewed, explicitly authorized route; no exception from another package is inherited.

## Extraction contract

```ts
import { extract } from "@plasius/tar/extract";
import { pipeline } from "node:stream/promises";

await extract({ file: "headers.tar.gz", cwd: "./headers", strip: 1 });
// Given a Node readable named archiveInput:
// await pipeline(archiveInput, extract({ cwd: "./headers", strip: 1 }));
```

The root and `extract` subpath export `extract`/`x`, `Unpack` and `UnpackSync` plus declarations. Without `file`, extraction returns a Node writable. `end` and `finish` occur after filesystem work completes. `file` returns a promise, or accepts an error-first callback. `sync: true` uses the synchronous engine; with `file` it returns `undefined`, otherwise it buffers a bounded archive until `end()`.

The build shares implementation chunks between the root and subpath within each module format, preserving function and class identity. Clean ESM, CommonJS and strict declaration consumers are part of qualification.

Supported options are `cwd`/`C`, `file`/`f`, `strip`/`strip-components`, `filter`, `onwarn`, `strict`, `sync`, `keep`, `newer`, `noMtime`, `unlink` and `signal`. Optional file selection follows the engine's path/prefix matching. Filters receive metadata, not body streams. Warnings also emit `warn`; `strict: true` converts warnings to errors. Existing files already written can remain after a later error; extraction is not a transaction.

Unsafe path preservation (`preservePaths`/`P: true`), custom filesystems/transforms, legacy entry-stream callbacks and unsupported options fail explicitly. This release does not expose legacy create/list/replace/update/parser APIs. Callers needing those APIs must be qualified separately before alias adoption. The engine remains a scanner-visible `tar@8.0.4` dependency under the distinct `tar-engine` alias.

## Resource bounds

| Option | Default and maximum |
| --- | --- |
| `maxArchiveBytes` | 256 MiB asynchronous; 64 MiB synchronous |
| `maxEntryBytes` | 128 MiB |
| `maxTotalBytes` | 512 MiB of accepted entry data |
| `maxEntries` | 100,000 accepted entries |
| `maxDepth` | 128 path components |
| `maxDecompressionRatio` | 1,000 |
| `jobs` | 8 |
| `highWaterMark` | 64 KiB |
| `timeoutMs` | 120,000 ms |

Limits may be lowered with positive integers; `Infinity`, zero and larger values are rejected. Synchronous extraction blocks JavaScript during its bounded operation; abort and timer callbacks cannot interrupt that call. Asynchronous streams honor cancellation, write backpressure and the overall deadline. Archive EOF may precede the end of the incoming stream; completion still waits for the Node input to end and the engine to settle. Paths and links remain confined by the engine's safety rules.

## Development and delivery

Run `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:coverage`, `npm run build` and `npm run pack:check`. Tests cover failed-entry completion, safe extraction, malformed input, cancellation, bounds, consumer contracts and the inherited privacy/release policies. Every changed source file must be represented in combined LCOV, with at least 80% source coverage.

Normal releases use `phase=prepare` and an explicit bump in the owning CD workflow; it creates a metadata PR and waits for exact-main CI. The separate `pack` phase creates a source-bound review artifact and grants no publication or registration authority. Release notes are promoted only by the pipeline.

Licensed under Apache-2.0. See [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md) and the unsigned public agreement templates in `legal/`. Signed agreements and contributor acceptance records must stay outside source control.
