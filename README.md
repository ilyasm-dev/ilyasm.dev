# ilyasm.dev

Next.js site built as a static export, for GitHub Pages.

```
npm install
npm run dev     # local preview at http://localhost:3000
npm run build   # static site in out/
```

`public/CNAME` and `public/.nojekyll` are copied into `out/`.

## Writing

Drafts live in the private hub, never in this repo. A published post is `content/writing/<slug>.md` with its images in
`public/writing/media/`. It may start with front matter (`date: 2026-10-08`, `summary: ...` between two `---` lines).
`/writing/` lists the posts and the sample report. The footer links to it and the sitemap lists it once a post exists.

To check a draft locally, copy it into `content/drafts/` and its images into `public/draft-media/` (both ignored by
git), then run `PREVIEW_DRAFTS=1 npm run build`. Drafts get a draft label and `noindex`, and a normal build leaves
them out. Delete the copies afterwards.

## CV

`/cv/` is the page for hiring readers, and the CV PDF links to it. `public/Ilyas-Mallah-CV.pdf` is a copy of the
hub's `assets/Ilyas-Mallah-CV.pdf`. Refresh it when the CV changes.

## Languages

English pages live in `app/(en)/`, Dutch ones in `app/(nl)/nl/`. Each group has its own root layout, so every page gets the right `html lang`, and `app/global-not-found.tsx` is the one 404. The home and privacy pages are shared components (`components/HomePage.tsx`, `components/PrivacyPage.tsx`) that take their text from `content/copy/en.tsx` or `content/copy/nl.tsx`. `lib/i18n.ts` lists the pages that exist in both languages, which drives the language switch, the hreflang links and the sitemap. Every other page is English only.

`components/LangOffer.tsx` offers the Dutch page on its English twin when the browser lists Dutch before English, or the visitor picked Dutch before. It renders only in the browser and floats at the bottom, so crawlers and the layout never see it. A click on the switch or the offer, or closing the offer, is saved as `lang` in local storage. `OFFERS_FROM` in `lib/i18n.ts` turns on the English offer on Dutch pages, with its text already in `content/copy/en.tsx`.

## Deploy

`npm run build` first runs `scripts/fetch-prs.mjs`, which writes `data/prs.json`: open and merged pull requests by `ilyas-mallah` and `green-real` from the GitHub search API, merge requests by `ilyas-mallah` from the GitLab API (gitlab.com, anonymous unless `GITLAB_TOKEN` is set). A project that limits merge requests to its members (libtiff) is left out of the author list with no error, so each GitLab entry of the committed snapshot is re-read on its own, and when GitLab refuses that, from the project's public merge commits. Such an entry links the merged commit, because strangers get a 404 on the merge request. A new MR in such a project needs `GITLAB_TOKEN` (read_api) or an edit of `data/prs.json`, changes by his account from the anonymous Gerrit API (chromium-review.googlesource.com), and the pull requests by `ilyas-mallah` on the Forgejo hosts of `scripts/forges.json` (code.ffmpeg.org, anonymous, the repos to look in are listed there because the pull list filters by poster, another Forgejo or Gitea host such as codeberg.org is one more entry with its `api`, `logins` and `repos`), and the patch series he sent to a mailing list (the `public-inbox` hosts of the same file, lore.kernel.org and inbox.sourceware.org, one `series` entry each with `repo`, `list`, `msgid` and `state`: a list archive shows no merge state, so a series is `open` until the entry says `merged` with a `mergedAt` date, and a dropped series loses its entry; the title and the sent date come from the archive's thread feed, and an unreachable archive keeps the snapshot entry), all in other people's projects only. If one host fails, its entries come from the committed snapshot and the build continues. `.github/workflows/deploy.yml` builds on every push to `main` and daily, then deploys `out/` to GitHub Pages (Settings, Pages, "Source: GitHub Actions").
