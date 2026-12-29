# Changesets

Avrel uses [Changesets](https://github.com/changesets/changesets) for coordinated releases of
`@avrel/protocol`, `@avrel/adapters`, `@avrel/ui` and `avrel`. All four packages use the same
version.

Add a changeset with `pnpm changeset`. Merging the version pull request opened by
`.github/workflows/release.yml` publishes to npm with provenance using trusted publishing.
See [the release guide](../docs/RELEASING.md) for the first release and trusted publisher setup.

`avrel-protocol` is published separately to PyPI via OIDC when its Python package version changes.
