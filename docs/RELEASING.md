# Releasing Avrel to npm

The packages `@avrel/protocol`, `@avrel/adapters`, `@avrel/ui` and `avrel` are released
together at the same version. The first release is **0.1.0**. Changesets keeps them in lockstep.

The Python package `avrel-protocol` is released separately and remains unpublished at 0.0.0.

## First release

Only do these steps when you are ready to make the packages public.

1. Sign in to [npm](https://www.npmjs.com/) or create an account, verify your email and enable
   two-factor authentication. Create an organization named `avrel` (**profile picture → Add an
   Organization**) using the free plan for public packages.
2. Push the release to GitHub and merge it into `main`. Before any package exists, automatic
   runs of `.github/workflows/release.yml` verify the packages and skip publishing with a warning.
3. Optionally run **Actions → Release → Run workflow** on `main` with mode `dry-run`.
4. Publish the first version using one of the following options.

### Option A: GitHub Actions (includes provenance)

1. On npm, open **Access Tokens → Generate New Token → Granular Access Token**.
   Give it **Read and write (publish and stage)** permission, enable **Bypass two-factor
   authentication**, choose a short expiration such as one day, and select **All Packages**.
   The unscoped `avrel` package is not published yet, so a token limited to existing packages
   may not be able to create all four names.
2. In GitHub, open `sooreyaml/avrel` → **Settings → Secrets and variables → Actions** and add
   a repository secret named `NPM_BOOTSTRAP_TOKEN` containing the token.
3. Run **Actions → Release → Run workflow**, select `main` and mode `bootstrap`.
4. After it succeeds, delete the GitHub secret and revoke the npm token.

Bootstrap mode only creates packages that do not exist on npm. If it fails partway through,
rerunning it skips packages that were already published.

### Option B: Local publishing with two-factor authentication

Use a clean checkout of the released `main` commit with Node.js 22.14 or later and pnpm:

```sh
npm login
pnpm install --frozen-lockfile
pnpm exec turbo run build --filter="./packages/*"
pnpm registry:check
node scripts/release-npm.mjs --mode local --dry-run
node scripts/release-npm.mjs --mode local
```

Complete npm's two-factor authentication prompts. Local publishing disables provenance because
npm only generates it in supported CI environments. Do not run `npm publish` inside a package
directory without packing with pnpm first: npm does not rewrite `workspace:` dependency ranges.

## Configure trusted publishing

Shortly before the next release, open each package on npmjs.com and go to
**Settings → Trusted publishing → GitHub Actions**:

- https://www.npmjs.com/package/@avrel/protocol/access
- https://www.npmjs.com/package/@avrel/adapters/access
- https://www.npmjs.com/package/@avrel/ui/access
- https://www.npmjs.com/package/avrel/access

Enter:

| Field                | Value         |
| -------------------- | ------------- |
| Organization or user | `sooreyaml`   |
| Repository           | `avrel`       |
| Workflow filename    | `release.yml` |
| Environment name     | Leave empty   |

Allow direct publishing with `npm publish`, because this workflow publishes directly rather than
staging packages. A new trusted publisher configuration must complete its first successful publish
within two days or it expires.

## Later releases

1. Add a changeset with `pnpm changeset` describing the change and commit it.
2. When it reaches `main`, the Release workflow opens a version pull request, which also
   regenerates the component registry.
3. Merge that pull request. The workflow tests, builds, packs and publishes all four packages
   using trusted publishing with provenance, then creates Git tags and GitHub Releases.
4. After the first successful trusted release, each package can be set to
   **Settings → Publishing access → Require two-factor authentication and disallow tokens**.

If a release fails partway through, rerun the workflow; versions already on npm are skipped.
Running the workflow manually in `trusted` mode publishes the versions currently on `main`,
even if other changesets are pending.

If the workflow cannot create a version pull request, enable
**GitHub → Settings → Actions → General → Workflow permissions → Allow GitHub Actions to create
and approve pull requests**.

Verify packages locally with:

```sh
pnpm release:pack --out /tmp/avrel-release-packages
```
