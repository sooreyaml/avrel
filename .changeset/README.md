# Changesets

Avrel uses [Changesets](https://github.com/changesets/changesets) for coordinated releases of
`@avrel/protocol`, `@avrel/adapters`, `@avrel/ui` and `avrel`.

Add a changeset with `pnpm changeset`. Merging the "Version Packages" PR opened by
`.github/workflows/release.yml` publishes to npm (with provenance) and publishes
`avrel-protocol` to PyPI via OIDC trusted publishing.
