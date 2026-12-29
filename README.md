# deploykit

A browser-only tool that maps invented customers' messy exports onto one target schema. Pick one of three invented customers, each with 120 messy source records (a CSV export, a JSON API dump, and a CSV export with free-text account notes), and read them beside the one target schema of 10 fields they all map onto. The page suggests a mapping for each target field, with the header or value evidence behind it, and leaves a field unmapped when it finds none. A dry run then applies the mapping and counts every record as mapped, mapped with warnings or rejected, and lists each record that needs attention with the field, the reason and the row it clashes with. The default mapping is the suggester's own output, from header names and value patterns fixed before the sample data was generated; its accuracy is not measured yet. For the customer with free-text account notes, company and storage are read from the notes by explicit patterns (no language model), and the matched text is shown beside each value. After a dry run, a simulated sync sends the records in batches to an in-memory mock API that fails on one fixed schedule of timeouts, rate limits and a partial batch; the page shows the log of every call, the records that failed after their retries, and a check that no record is in the target twice and none was lost without being listed. The records come from a seeded generator in the repository, so they are the same on every machine. It was not checked with a screen reader or in browsers other than Chromium. All data is invented; it describes no customer deployment.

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
