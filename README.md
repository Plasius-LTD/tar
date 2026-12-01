# @plasius/tar

Node archive extraction compatibility over the patched upstream tar engine.

This package is in preparation under [Task #1](https://github.com/Plasius-LTD/tar/issues/1). It has not been registered or released. Do not adopt an unpublished candidate in production.

The intended contract preserves the Node stream, file, filter, strip and completion interfaces used by TypeSpec and node-gyp. It is not a blanket implementation of every tar 7 API. The [design](docs/design/compatible-node-tar.md) and [decision](docs/adrs/0001-patched-engine-compatibility.md) define the supported boundary and qualification requirements.

Use Node 24 from `.nvmrc` and npm. Package creation starts from immutable Schema 1.5.6 (`c7eee2d8a7de20bed61f09b1968450e1fdf056a1`). Runtime code, regression tests and publishing workflows will enter through a reviewed pull request. This initial repository baseline contains only documentation and governance.

Public releases must use `main`, `.github/workflows/cd.yml`, the protected `production` environment and npm Trusted Publishing. Publishing tokens and local public publication are prohibited. Initial registry registration requires a separately reviewed, explicitly authorized route; no exception from another package is inherited.

Licensed under Apache-2.0. See [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md) and the unsigned public agreement templates in `legal/`. Signed agreements and contributor acceptance records must stay outside source control.
