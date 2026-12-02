# ADR 0002: Reserve the owner-approved staged registration version

Status: Accepted for the exact Task #1 procedure approved on 2 December 2026.

## Context

npm requires an existing package before configuring a Trusted Publisher. The owner prohibits publishing tokens and public local publication, and explicitly approved one-time staging of the reviewed real pipeline archive using the interactive owner session. npm creates a registration marker and reserves the staged version, so the later OIDC release cannot reuse or promote 0.1.0.

## Decision

Use only the exact artifact and operation recorded in [the registration procedure](../design/tokenless-registration.md). Configure the publisher for `Plasius-LTD/tar`, `cd.yml`, `production`. Commit the source/run/artifact/stage-bound 0.1.0 reservation in the inherited Schema format and exercise the actual default-file CLI in regression tests. Keep the existing canonical-version, malformed-metadata, shell selection and publisher boundary checks unchanged.

The normal protected main/CD path allocates and publishes 0.1.1 with OIDC. Verify the usable public release before rejecting the obsolete stage through owner 2FA. Retain the reservation permanently and report npm's marker separately. No local stage approval, direct public publish, token or alternate release workflow is authorized.

## Consequences

The package remains publishable through its repository without npm secrets. A failed registration or release stops at its actual gate rather than restoring a token. The narrow exception is not reusable for another package. Rollback means holding consumer adoption or using a separately qualified safe public version; it never means lowering checks or consuming the marker/staged copy.
