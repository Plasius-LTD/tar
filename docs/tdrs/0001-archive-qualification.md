# TDR 0001: Archive compatibility qualification

## Required evidence

1. Confirm the installed TypeSpec, node-gyp and cache call graph and keep the exact supported options in the public documentation.
2. Write behavior tests before implementation, including a failed-entry completion regression and an ordinary extraction control.
3. Run bounded byte-stream, file, synchronous, cancellation, malformed-header, truncated-input, link-containment, strip and filter cases.
4. Exercise the actual isolated consumers, not rewritten substitutes. Verify expected content and hash results.
5. Verify ESM, CommonJS, the extract subpath and strict declarations in clean package consumers. An npm alias must not recurse into itself through overrides.
6. Require at least 80% source coverage and every changed source file in LCOV. Run all inherited privacy and release boundary tests, lint, types, build, exact archive inventory and full audit.
7. Review and merge through protected source/main checks. Bind any workflow-built archive to its exact source, run and attempt. Public release and registration remain separate gates.

## Bounds and failure semantics

Choose documented finite defaults that accommodate the observed header/template archives. A caller may lower supported limits, but cannot select unbounded input or bypass path validation. The asynchronous bridge must honor write backpressure and settle destruction and extraction without unhandled rejections. Completion means filesystem work has settled. Error paths are not successful completion.

Tests must distinguish simulated platform parsing from native execution. No native Windows support claim may be based only on a simulated platform option. No advisory may be suppressed or closed based solely on a renamed package.
