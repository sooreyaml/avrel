# @avrel/registry-builder

Generates the shadcn-compatible registry in `apps/showcase/public/r/` from `packages/ui/src`.

```sh
pnpm registry:build
pnpm registry:check
pnpm registry:validate
pnpm test:consumers --react 19
```

The builder uses ts-morph to rewrite internal `@avrel/ui` imports to consumer aliases while preserving `@avrel/protocol` and `@avrel/adapters`. Output is deterministic and validated against the official shadcn registry schema. `registry:check` fails if the committed registry differs from the generated output.

Published items embed their transitive files so that shadcn can install a single item URL. Logical dependencies are recorded in `meta.avrel.registryDependencies`. Pass `--registry-url <base>` to the registry builder to emit modular items whose dependencies are absolute URLs.
