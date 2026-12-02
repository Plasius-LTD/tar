# Tokenless registration and release record

Parent: site Epic #1596, Feature #1597, Story #2571; Tar Task #1. Inherit `platform.public-artifact-integrity.enabled` for consumer rollout. Archive safety, source checks and release integrity are unconditional.

## Approved exception

On 2 December 2026 the owner approved one-time registration of the real, verified pipeline-built 0.1.0 archive using the interactive npm owner login and 2FA. This grants no granular or persistent publishing token, stored publishing secret, local direct publication, stage approval, fabricated placeholder archive or general registration exception. The public usable release remains hosted `main/.github/workflows/cd.yml`, protected `production`, npm OIDC.

npm creates its own public `0.0.0-stage` marker when a new package is staged. That marker and the staged 0.1.0 content must never be consumed as a usable release. A staged version reserves its semver identity, so OIDC cannot publish that same version or approve the stage. The normal release workflow must allocate a different unused version, initially 0.1.1.

## Verified registration artifact

| Property | Verified value |
| --- | --- |
| Source | `10ef52f7ce216d9a149b4e2f1c52cc8ac88b21a7` |
| Main CI | `46844843404`, successful |
| Main CD pack | `46845260755`, attempt 1, successful |
| Package artifact | `15585799467`, `plasius-tar-0.1.0.tgz`, 21,822 bytes |
| SHA-256 | `29df6da17fded51b78ba68ee39d9de79b6b0b260393e6f5e3018b8cbe334bc8e` |
| Stage | `59b176a9-3e97-4c44-8abb-8b90b8f29ba7`, 0.1.0, tag `registration` |

Immediately before staging, the current main, successful exact CI/pack run and attempt, artifact identity and digest, and anonymous registry 404 were rechecked. Staging used that downloaded workflow artifact with scripts disabled. The independently downloaded staged archive equals the workflow artifact byte for byte. Stage metadata matches the package/version/tag; anonymous readback exposes only npm's marker, with real 0.1.0 unavailable.

All 20 archive paths were inspected. Seventeen files equal source or fresh distribution bytes; three CJS source maps differ only in CI-versus-local checkout-root metadata, with identical mappings and source contents. The exact workflow archive passed the locked TypeSpec downloader/hash, node-gyp file and HTTP/checksum, cacache, dual ESM/CJS root/subpath identity and strict declaration consumers. The complete consumer dependency audit found no vulnerabilities. No local build substituted for the staged artifact.

## Required public release and cleanup

1. Configure and freshly read back the exact publisher: `@plasius/tar`, GitHub `Plasius-LTD/tar`, workflow `cd.yml`, environment `production`, permission to publish. Record the actual provider permissions in Task #1. npm owner 2FA is required; do not assume a prior session confirmed this operation.
2. Keep `.github/npm-version-reservations.json` reviewed and tested. Both preparation and publication use the inherited reservation helper. It rejects 0.1.0 and equivalent build-metadata aliases; unknown or malformed reservation data fails closed. Retain this historical reservation after stage deletion.
3. Merge the reservation and documentation through protected source/main CI. Use ordinary `phase=prepare`, patch bump, then verify the pipeline-generated metadata PR, exact main CI and unused 0.1.1. The pipeline owns versions and dated release sections.
4. Publish only through the normal hosted OIDC job. Verify successful CD, exact public bytes versus the immutable pipeline artifact, source/run provenance, registry signatures, supported consumers, full audit and latest tag before site adoption.
5. Only after that verification, reject the recorded obsolete 0.1.0 stage using owner 2FA. Verify the stage list is empty and usable 0.1.1/latest/integrity are unchanged. Record whether npm's marker remains; do not unpublish it or assume deletion.
6. Verify npm publishing-secret metadata remains absent, full branch protection and runner memberships remain intact, and backend sensitive configuration still uses secret references. Keep Task #1 open until all applicable gates pass.

No public release or cleanup success is inferred from this record. Task #1 carries the verified outcomes. Package tests preserve the exact reservation identity, canonical alias rejection, ordinary retry/version selection and privileged-publisher rejection. Anonymous npm checks use separate empty user and global config files; using `/dev/null` for both causes npm's double-loading error.

References: [npm staged publishing](https://docs.npmjs.com/staged-publishing/), [stage commands and version semantics](https://docs.npmjs.com/cli/v12/commands/npm-stage/), [Trusted Publishing prerequisites](https://docs.npmjs.com/cli/v12/commands/npm-trust/#prerequisites).
