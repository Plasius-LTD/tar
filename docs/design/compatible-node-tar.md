# Compatible Node archive boundary

## Problem and ownership

The site release gate reports GHSA-25mm-r35j-6hgm in tar 7.5.22. Bounded probes also reproduce the failed-entry completion defect in 7.5.24. Upstream tar 8.0.0 fixes the engine but removes Node stream and subpath contracts used by TypeSpec and node-gyp. On 1 December the owner explicitly requested a compatible replacement through the normal package workflow.

Parent: site Epic #1596, Feature #1597, Story #2571. Inherit platform.public-artifact-integrity.enabled for rollout; archive safety and release integrity remain unconditional. No product entitlement or runtime flag lookup belongs in this package.

## Reuse and boundary

Existing @plasius/storage provides Azure and immutable asset/JSON storage, not a tar compatibility surface. No existing Plasius archive package was found. Reuse Schema's template, tests, legal/privacy and tokenless CD contract. Use the patched upstream tar 8 engine behind a distinct dependency alias to avoid override recursion. Do not rename or copy the vulnerable v7 implementation to evade scanning, recreate tar parsing, or weaken extraction path/link/resource protections.

The initial supported contract is derived from the installed consumer call graph, not an unqualified promise of every tar 7 API. Provide dual ESM/CJS root and extract subpath entries, extract/x stream and file APIs, callbacks where used, and filter/strip/cwd/warning propagation. Test fixture archives use the patched engine directly; legacy public create/list/parser APIs are outside this initial extraction contract. Explicitly reject unsupported options and APIs instead of silently changing their semantics. Preserve TypeSpec's end-after-extraction guarantee and node-gyp's pipeline completion/error semantics.

## Stream and safety requirements

Bridge Node writable input to the engine's web stream with bounded backpressure. Completion fires only after all extraction and writes settle. Forward input, filesystem and parser errors exactly once; cancellation must close the bridge and settle pending writers. Keep patched engine validation for traversal, links, entry limits and malformed input. Never provide an unsafe implicit preserve-paths mode. Synchronous compatibility, if included, must use a documented finite archive buffer limit and finish or error for every failing entry; do not revive the broken v7 pending counter.

## Tests before implementation

- Reproduce failed-entry completion against the old installed library; require completion or a surfaced error with the replacement.
- Exercise real TypeSpec download/extract and node-gyp header extraction against small local fixtures, preserving byte/hash outputs and no public network dependency.
- Verify cache consumer behaviour and inspect the complete installed tar call graph.
- Test ordinary files, strip/filter, nested entries, broken links, traversal/link containment, malformed/truncated input, backpressure, cancellation, error propagation and resource limits.
- Test dual ESM/CJS/subpath/type consumers and a clean npm alias install without dependency recursion.
- Keep >=80% coverage and every changed source file in combined LCOV, plus Schema privacy, exact package inventory, audit, lint, types, build and CI gates.

## Delivery and registration

Prepare reviewed source and immutable workflow-built archives through main cd.yml / production. Never create or consume NPM_TOKEN, NPM_BOOTSTRAP_TOKEN, aliases or stored publishing credentials. New-package registration is a separate provider constraint. On 2 December 2026, the owner approved the narrow Tar-specific staged-registration procedure in Task #1. The [exact-artifact record](tokenless-registration.md) documents its source, run, archive, reservation and cleanup gates; it grants no general local publication or registration permission. Public publication must remain OIDC through approved CD. The site can adopt only a verified published version, after all consuming and security gates pass.

## Rollback

Hold adoption or revert to a previously qualified release only when safe. Never suppress the advisory, restore a publishing token, lower tests/coverage, or ship an unverified compatibility override.
