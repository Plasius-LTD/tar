# ADR 0001: Preserve Node extraction contracts over a patched engine

Status: Accepted for implementation; publication and consumer adoption remain gated.

## Context

GHSA-25mm-r35j-6hgm causes tar 7 synchronous extraction streams to remain open after an entry fails. The bounded reproduction fails on both 7.5.22 and 7.5.24. The fixed tar 8 API removes Node streams and the `tar/extract` export used by existing build consumers. The owner requested a compatible replacement through the package workflow.

## Decision

Reuse the maintained patched tar engine through a separately named dependency alias. Keep its scanner-visible upstream identity and integrity. Build a narrow Node compatibility layer for the interfaces observed in the consumer call graph. Do not fork the vulnerable parser or represent a different implementation as an upstream fix.

Preserve extraction completion, backpressure, error forwarding, warnings and supported filters. Validate options at the boundary; reject unsupported semantics explicitly. Keep finite byte and concurrency limits and inherited traversal/link protections. Unsafe path preservation is not supported. Synchronous stream compatibility, when provided, has a documented finite buffer bound and cannot inherit the old pending-entry counter.

The test contract includes the original failing entry, alternate malformed input, ordinary extraction, TypeSpec download/hash behavior and node-gyp file/pipeline behavior. Every changed source file must appear in combined coverage. Full audit, privacy, package inventory, types, lint, build and protected CI apply.

## Governance and consequences

Parent Epic #1596, Feature #1597 and Story #2571 live in the site repository; implementation Task #1 lives here. Rollout inherits `platform.public-artifact-integrity.enabled`; archive and release safety are unconditional. The package has no entitlement control or remote flag client.

Use Schema's tokenless pipeline. Public publication is only through main/cd.yml/production OIDC. No npm secrets may be created or consumed. Initial registration is a separate approval boundary, and no other package's exception applies. The owner approved Tar's exact-artifact staged registration on 2 December 2026; [ADR 0002](0002-tokenless-registration.md) records that narrow exception. The site must wait for a verified public package before adopting the replacement.

The compatibility surface is intentionally documented and tested, rather than claiming all tar 7 internals. Upstream security fixes require review and fresh consumer qualification. Extraction is not transactional: entries already safely written may remain when later input fails, as in the consuming libraries' existing contract.
