# Releasing and deploying (#313, #314)

Production only ever runs a tagged, released version, so we always know what is live and can roll back to a known
one. A release is a `vMAJOR.MINOR.PATCH` tag on `main` with a GitHub release; `site/package.json`'s `version` and
`site/server/version.ts` follow the tag.

## The first release

Production before #313 ran untagged builds of `main`, and `site/package.json` said `0.1.0`. The first real release is
**v1.0.0**:

```bash
git switch main && git pull
./scripts/release.sh major --dry-run   # checks, then prints v1.0.0, the commands and the notes
./scripts/release.sh major             # 0.1.0 -> v1.0.0
git checkout v1.0.0
./scripts/deploy.sh
node tests/smoke-api.mjs <site-url> ~/.incidentlab-admin-key <today's case> --expect-version v1.0.0
git switch main
```

After that, `patch` for fixes, `minor` for features, `major` for breaking changes (a data migration, a contract
change older clients can't read).

## Cut a release: `scripts/release.sh <patch|minor|major> [--dry-run]`

It refuses unless:
- you are on `main`, the tree is clean, and `main` equals `origin/main` after a fetch;
- CI (`ci.yml`) passed on HEAD. CI skips docs-only pushes, so if HEAD has no run it accepts the newest commit that
  has one when that run passed and every change since is `*.md` or `docs/`;
- `site/package.json` equals the previous release tag (no drift), and the new tag does not exist yet.

Then it bumps the version in `site/package.json`, `site/package-lock.json` and `site/server/version.ts`, commits
`chore(release): vX.Y.Z`, makes the annotated tag, pushes `main` and the tag atomically, and creates the GitHub
release. The notes list the case packages in `build/packages` (newest version of each id) and, from the second release
on, GitHub's generated list of the PRs merged since the previous tag (the first release skips that list: it would be
every PR ever merged). Run `./scripts/build-all.sh` first so the case list is current.

The release commit itself triggers a CI run on `main`; it changes only the version, which
`server/test/version.test.ts` checks.

`--dry-run` runs every check and prints the plan; it changes nothing. `bash tests/release-test.sh` tests the script
and deploy.sh's gate against a throwaway repo with a local bare remote and a fake `gh` (no GitHub, no Netlify).

## Deploy a release: `scripts/deploy.sh`

```bash
git checkout vX.Y.Z
./scripts/deploy.sh --dry-run   # the tag gate only: what it would deploy
./scripts/deploy.sh             # build, answer-key check, backup, deploy, migrations check (docs/DATA.md)
```

- It refuses unless HEAD is exactly a `vX.Y.Z` tag, the tree is clean and `site/package.json` matches the tag.
- `--allow-untagged` is for emergencies only. It prints a loud warning and records the deploy as
  `UNTAGGED-<sha>[-dirty]` in the backup's name and the deploy log. Release and deploy a tag as soon as you can.
- The build gets `BUILD_TAG`, so `<meta name="build">` reads `vX.Y.Z (sha)`. The footer and the About page show
  it, and the admin Overview shows it with the deploy time and the published case versions.
- Before the deploy it sets the site's `INCIDENTLAB_BUILD` (the stamp) and `INCIDENTLAB_DEPLOYED_AT`. A function's
  environment is fixed at deploy time, so each deploy and each rollback reports its own. `GET /api/version` returns
  `{version, build}`, is public and CDN-cached, and a deploy clears the cache.
- The pre-deploy backup is named `pre-deploy-vX.Y.Z`. After the deploy it appends `vX.Y.Z <iso time>` to
  `~/.incidentlab-deploys.log`.
- Then run the smoke test with `--expect-version vX.Y.Z` (deploy.sh prints the command). It checks that
  `/api/version`, the recorded build and the page's build stamp all name the tag.

## Roll back

```bash
tail -n 3 ~/.incidentlab-deploys.log            # the line before the last is the previous release
git checkout v1.2.2 && ./scripts/deploy.sh     # the previous tag, deployed like any release
```

That rolls back the code. For data, see "Recovering from a bad deploy" in [DATA.md](DATA.md).

## Deploy from CI/CD (the normal way)

Two workflows run production changes. Both run in the GitHub environment `production`, so neither starts until the
owner approves it in the Actions tab:

- **Deploy** (`.github/workflows/deploy.yml`). Pushing a `vX.Y.Z` tag starts it, and `scripts/release.sh` pushes that
  tag. It checks the tag is on `main`, then runs `scripts/deploy.sh` on a clean checkout of the tag: the build, the
  pre-deploy backup, the `ADMIN_KEY` check, the build stamp and the migrations check. Then it smoke-tests the live
  site against today's case with `--expect-version`.
  - **Rollback:** Actions > Deploy > Run workflow, with an earlier tag.
  - **Migrations:** tick "migrate" in the same form.
- **Publish cases** (`.github/workflows/publish-cases.yml`). A deploy changes no case. This one builds the packages
  from a tag and uploads and publishes the ids you name, or `all`. The server refuses a changed answer key unless you
  tick "accept answer changes".

The pre-deploy backup holds player data and this repo is public, so the workflow uploads it only encrypted: artifact
`pre-deploy-backup-<tag>-<attempt>`, kept for 90 days. The site also keeps its own daily backups (`scripts/data.ts
list-backups`). To decrypt a downloaded backup:

```bash
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass pass:'<BACKUP_PASSPHRASE>' \
  -in pre-deploy-vX.Y.Z.tar.gz.enc | tar -xzf - -C ./restored
```

In CI, `deploy.sh` refuses to create a missing `ADMIN_KEY`, because a key minted on a runner would be lost with it.
The answer-key drift check reads `~/.incidentlab-deployed-fingerprints.json`, which a runner never has. On CI the
guard is the server instead: publishing a package whose answer key changed needs "accept answer changes".

### Secret-seeded cases

A case marked secret in `generator/seeds.json` takes its answers from the `CASE_SEED` secret, not from the code
(`docs/CASE_CONTRACT.md`, "Secret-seeded versions"). **Publish cases** passes `CASE_SEED` to its build from the
`production` environment, and CI passes the repo-level copy to its full build. Fork PRs have no secrets, so they
build with the dev seed. Nothing prints the seed.

- **Local copy:** `~/.incidentlab-case-seed` holds the seed. Export it before a build whose packages or answer keys
  must match production: `export CASE_SEED=$(cat ~/.incidentlab-case-seed)`. Without it you get the dev seed, other
  answers, and a "dev seed" note. That includes `scripts/deploy.sh`, whose answer-key drift check would then
  see a change.
- **Making a case secret:**
  1. Make its answer-bearing values come from the seeded RNG, and put `{{answer.qN}}` slots in its debriefs.
  2. Set its entry to `{"mode": "secret", "version": N}`, where `N` is the package version you will publish.
  3. Run `./scripts/build-all.sh`, once with `CASE_SEED` exported and once without. Both must pass, including the
     solver and `scripts/check-no-literals.py`.
  4. Release, then publish the case with **Publish cases**, ticking "accept answer changes", because the answers
     are new.
- **Never** flip a case that is already published back to legacy or to another version by accident: the answers
  would change for players mid-case.

### One-time setup

1. **Netlify personal access token:** <https://app.netlify.com/user/applications#personal-access-tokens>, then
   **New access token**.
2. **Site id:** Netlify > the site > Site configuration > General > **Site ID**.
3. **Admin key:** the site's existing `ADMIN_KEY`, from `~/.incidentlab-admin-key` on the machine that deployed
   before, or with `npx netlify-cli@27 env:get ADMIN_KEY --context production` in a linked checkout.
4. In the repo root, set them as secrets of the environment, plus the site URL and a new backup passphrase:

   ```bash
   gh api -X PUT repos/YehudaBriskman/incidentlab/environments/production   # creates the environment
   gh secret set NETLIFY_AUTH_TOKEN --env production    # paste the token
   gh secret set NETLIFY_SITE_ID    --env production    # paste the site id
   gh secret set ADMIN_KEY          --env production    # paste the admin key
   openssl rand -base64 32 | tee /dev/stderr | gh secret set BACKUP_PASSPHRASE --env production   # store it in your password manager too
   gh variable set SITE_URL --env production --body "https://<your-site>.netlify.app"
   ```

5. **Approval gate:** Settings > Environments > production > **Required reviewers**, add yourself. Under
   **Deployment branches and tags**, choose "Selected" and add the tag rule `v*` and the branch rule `main` (a
   rollback or a case publish is started from `main` with "Run workflow").
