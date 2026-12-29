# avrel

Copy Avrel agentic UI components into a Next.js or Vite React application.

```sh
npx avrel init --yes
npx avrel list
npx avrel add approval-card streaming-message --yes
npx avrel add approval-card --connected --yes
npx avrel diff
```

`avrel init` detects the framework, package manager and Tailwind version, writes `avrel.json`, and adds the `--avrel-*` theme tokens to the global stylesheet. Choose a theme with `--theme minimal|studio|terminal`.

`avrel add` installs components and their transitive dependencies. Use `--all` to add every component and `--connected` to add wrappers that use `@avrel/adapters`. Existing files with different content are protected: non-interactive runs fail and print a diff. Use `--overwrite` to replace those files or `--skip-conflicts` to keep them. `--dry-run` previews changes, and `--skip-install` writes files without installing npm dependencies.

`avrel list --json` reports components by layer and their installation status. `avrel diff [components...]` prints a unified diff; add `--exit-code` to fail in CI when files differ.

The CLI bundles a copy of the registry. To use another registry, pass `--registry-url` with an HTTP(S) URL, a local directory, a `file://` URL, or a registry JSON file. The selected registry is saved in `avrel.json`. `AVREL_REGISTRY_URL` overrides the saved registry, and an explicit flag overrides both.

## shadcn

Each generated item is self-contained and can be installed with the shadcn CLI:

```sh
npx shadcn add https://avrelkit.com/r/approval-card.json --yes
```

The consuming project must already be initialized for shadcn, including the `@` alias in Vite projects.

## Documentation

- [Documentation](https://avrelkit.com)
- [Storybook](https://storybook.avrelkit.com)
- [Source code](https://github.com/sooreyaml/avrel)

## License

MIT © 2026 Sooreoluwa Okeyode
