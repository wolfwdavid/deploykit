# deploykit

A browser-only tool that maps invented customers' messy exports onto one target schema and dry-runs the result. Today it is an empty shell: one prerendered page, with the build, lint, unit test and browser test pipeline that every later change ships through. It was not checked with a screen reader or in browsers other than Chromium. All data is invented; it describes no customer deployment.

Live: https://wolfwdavid.github.io/deploykit/

## Run it

Needs Node 24 and pnpm.

```bash
pnpm install
pnpm dev
pnpm lint
pnpm check
pnpm test
pnpm test:e2e   # set E2E_PORT if port 4173 is taken
```

`pnpm test` runs the unit tests. `pnpm test:e2e` builds the site with the production base path and runs the browser test against a preview of that build, in Chromium. The first time, install the browser with `pnpm exec playwright install chromium`.

## Build

A hand-run base-path build in Git Bash on Windows: `MSYS_NO_PATHCONV=1 BASE_PATH=/deploykit pnpm build`

## License

MIT. See `LICENSE`.
