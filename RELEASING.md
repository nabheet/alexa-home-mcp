# Releasing

Publishing runs from GitHub Actions with npm trusted publishing; no `NPM_TOKEN`
secret exists. A merge to `main` that changes any path outside the non-shipping
list (`package-lock.json`, `.github/**`, `test/**`) publishes the next patch to
`latest` with provenance, then pushes a `vX.Y.Z` tag and a GitHub release.

The next version is the higher of the newest stable tag and the registry
`latest`, plus a patch; an intentional minor or major bump in `package.json` is
published as-is. A `package.json` change ships unless it touches only `version`,
an inert dev dependency (`@biomejs/biome`, `@types/node`, `markdownlint-cli2`,
`vitest`), or an `overrides` block without runtime dependencies. The inert list
lives in `.github/workflows/ci.yml` (`INERT_DEVDEPS`).

After a publish, bump the pinned version in `README.md` in the next change.

The `beta` dist-tag moves on a push to a non-draft pull request from a branch
in this repository (forks and Dependabot excluded; `<version>-beta.<run_number>`),
a `vX.Y.Z-beta.N` tag push, or a manual run of **Actions → CI → Run workflow**
on `main`. `beta` tracks whichever build ran last, not `main`. The pull
request job runs that branch's build scripts with publish rights, so open
branches only from accounts you trust.
