# Publishing Parlour Bot on GitHub Pages

The workflow in `.github/workflows/deploy.yml` builds, tests and publishes the app every time `main` changes.

## One-time setup (Will)

1. Create a repository on GitHub (public, so others can play) and push this code to its `main` branch:

   ```sh
   git remote add origin https://github.com/<user>/<repo>.git
   git push -u origin main
   ```

2. In the repository, open **Settings → Pages**. Under **Build and deployment**, set **Source** to
   **GitHub Actions**. (Not "Deploy from a branch".)
3. Open the **Actions** tab. If the first run happened before step 2 it will have failed at the deploy step: open
   it and press **Re-run all jobs**, or use **Deploy to GitHub Pages → Run workflow**.
4. When it goes green, the site is at **https://&lt;user&gt;.github.io/&lt;repo&gt;/**. Put that link in the
   README's "Play it" line and in the repository's About box.

No secrets or tokens are needed. The app uses relative paths (`base: './'` in `vite.config.ts`), so it works on the
`/<repo>/` subpath, and on a custom domain, without changes.

## What the workflow does

On every push to `main` (and when run by hand):

1. installs exactly what `package-lock.json` says (`npm ci`, Node 22);
2. type-checks (`tsc --noEmit`);
3. runs the full test suite (`vitest run`, about a minute);
4. builds (`vite build` into `dist/`);
5. uploads `dist/` and deploys it to Pages.

If the type check or any test fails, nothing is published and the live site stays as it was. Only one deployment
runs at a time; a newer push waits for the one before it.

## How updates go live

- Merge or push to `main`. The site updates a few minutes later (watch the Actions tab).
- Players who already have the app get the new version in the background. It takes over the next time they open
  it (or reload the page). Their records are untouched.
- Add a line under **Unreleased** in `CHANGELOG.md` for anything players will notice; it appears on the in-app
  **What's new** page, and a dot invites them to read it. When you cut a release, rename **Unreleased** to
  `## <version> — <date>`, bump `version` in `package.json` to match (a test checks this), and start a new
  **Unreleased** section.
- After changing dependencies, run `npm run notices` and commit the updated `THIRD-PARTY-NOTICES.md`.

## Optional

- **Custom domain:** Settings → Pages → Custom domain. Nothing in the app needs changing.
- **Pull requests** are not built or deployed by this workflow; it runs only for `main`. Run `npm test` and
  `npm run typecheck` locally before merging. (A separate test-only workflow for pull requests can be added later.)
