# Publishing Masadora to npm

Masadora publishes **7 public packages** from this monorepo to `https://registry.npmjs.org/`:

- `@masadora/core`
- `@masadora/engine`
- `@masadora/storage`
- `@masadora/react`
- `@masadora/server`
- `@masadora/server-adapters`
- `masadora` (CLI, bundling `skills/` and `templates/`)

Every package defines `"publishConfig": { "access": "public", "registry": "https://registry.npmjs.org/" }` so publishing always targets the official npm registry even when your machine uses a mirror (such as `registry.npmmirror.com`) for installs.

---

## 1. One-Time npm Account & `@masadora` Organization Setup

> Never commit passwords, 2FA recovery codes, or npm tokens into git. Store them in your password manager (or an untracked local file with `chmod 600`).

1. **Register / Sign in on npm**:
   - Visit https://www.npmjs.com/signup (or https://www.npmjs.com/login if you already have an account).
   - Enable **Two-Factor Authentication (2FA)** (Authenticator app or Passkey — required by npm for publishing). Save your 2FA recovery codes safely in a password manager.
2. **Create the `@masadora` free public organization**:
   - Visit https://www.npmjs.com/org/create
   - Organization name: `masadora` (Free / Unlimited public packages)
   - This unlocks the `@masadora/*` scope for all 6 scoped packages.
3. **Authenticate locally to the official npm registry**:
   ```bash
   npm login --registry=https://registry.npmjs.org/
   npm whoami --registry=https://registry.npmjs.org/
   ```

---

## 2. Initial `0.1.0` Publish

Run a dry-run first (builds, typechecks, tests, SSR checks, `publint`, and packs all 7 packages without uploading):

```bash
pnpm publish:dry-run
```

When everything passes, publish all 7 packages in topological dependency order:

```bash
pnpm publish:npm
```

Verify installation from npm:

```bash
npm view masadora --registry=https://registry.npmjs.org/
npm view @masadora/react --registry=https://registry.npmjs.org/
```

---

## 3. Automated CI Releases via GitHub Actions (Trusted Publishing / Token)

`.github/workflows/release.yml` is pre-configured with `changesets/action@v1` and `id-token: write` (`NPM_CONFIG_PROVENANCE: true`).

### Option A — npm Trusted Publishing (OIDC, Recommended — No Long-Lived Secret!)

After the initial `0.1.0` publish creates each package page on npmjs.com:
1. Open each package's **Settings → Publishing access → Trusted Publisher** on npmjs.com.
2. Select **GitHub Actions** and enter:
   - **Organization / User**: `Ender-Wiggin2019`
   - **Repository**: `masadora`
   - **Workflow filename**: `release.yml`
3. Enable the repository variable once so `release.yml` runs on `main` pushes:
   ```bash
   gh variable set NPM_TRUSTED_PUBLISHING --body "true" --repo Ender-Wiggin2019/masadora
   ```
4. Future merges of Changesets Release PRs automatically publish with cryptographic provenance and zero stored secrets.

### Option B — Granular Access Token (`NPM_TOKEN`)

1. On npmjs.com → **Access Tokens → Generate New Token (Granular)**.
2. Grant **Read and write** on the `@masadora` org packages + `masadora` CLI (set expiration + enable "Bypass 2FA for automation").
3. Save it in GitHub repository secrets:
   ```bash
   gh secret set NPM_TOKEN --repo Ender-Wiggin2019/masadora
   ```

---

## 4. Day-to-Day Release Workflow (Changesets)

```bash
pnpm changeset          # describe your change (patch / minor / major)
git add .changeset && git commit -m "chore: add changeset"
git push origin main    # GitHub Actions opens a Release PR; merging publishes to npm!
```
