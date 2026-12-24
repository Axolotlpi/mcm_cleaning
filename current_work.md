# Current Work

Running list of active work on this project. Update and check off as we go;
don't delete finished items, just check them so there's a record.

## Contact form review fixes (branch: hermes/contact-debug)

- [x] Confirmed phone validation already works in production (Claude Desktop's
      test report was wrong on this point).
- [x] Persisted success message (stays visible, scrolls into view) instead of
      disappearing after 5s.
- [x] Fixed scroll-margin on required fields so native validation scroll
      doesn't leave inputs hidden under the fixed TopNav.
- [x] Kept the `/structure` Site CMS footer link (Caleb: it's auth-gated and
      discreet, leave it). `de7fe4b` had removed it; restored afterwards.
- [x] Build + tests pass (`npm run build`, `npm test` 9/9).
- [x] Pushed to `origin/hermes/contact-debug` (commit `de7fe4b`).
- [ ] Merge `hermes/contact-debug` into `main` (waiting on Caleb's review).
- [ ] Netlify rebuild/publish after merge.

## Blocked-dates calendar sync

Plan: a scheduled Netlify Function reads a Google Calendar's public `.ics`
feed and upserts events into Sanity's existing `contactPage.blockedDates`
array. No Sanity token or calendar OAuth ever goes through Hermes — only
Netlify env vars (client-controlled) and the client's calendar.

- [x] Confirmed Netlify Scheduled Functions are free-tier compatible (all
      plans, 30s execution limit, cron via `netlify.toml` or inline config).
- [x] Created a disposable test calendar ("MCM Cleaning - Blocked Dates
      (TEST)") under the agent's Google account, made public-readable, added
      two sample events (Dec 25 holiday, Jan 2-5 vacation). Swap for the
      client's real calendar later.
- [x] Verified the public `.ics` feed serves correctly:
      `https://calendar.google.com/calendar/ical/dfa9beaa1f82bb9628316766ddb3f0bd38b69419c027c98142c7f7b5b7c3adcb%40group.calendar.google.com/public/basic.ics`
- [ ] Caleb adds `BLOCKED_DATES_ICS_URL` to Netlify env (Functions/Runtime
      scope) with the URL above.
- [x] Added read-only `source` and `googleEventId` fields to `blockedDates` in
      `src/schemas/contactPage.js`.
- [x] Wrote `netlify/functions/sync-blocked-dates.mjs` (parsing in
      `netlify/lib/blockedDates.mjs`), scheduled `@daily` (midnight UTC) in
      `netlify.toml`. All-day events only; recurring events expand one year
      ahead; feed errors never change existing dates. Event titles are never
      copied to Sanity, and the site shows only blocked / not blocked.
- [x] Fixed the calendar showing blocked dates one day early in US time zones.
- [x] Dry run: live test feed + live Sanity read, write captured in memory.
      Dec 25 rendered on Dec 25 in America/Chicago. No CMS write was made.
- [ ] Confirm `SANITY_AUTH_TOKEN` in Netlify has write access and is available
      to Functions (not verified).
- [ ] Live test run after merge (Netlify > Functions > sync-blocked-dates > Run
      now), confirm on `/contact`. The test calendar's sample dates will be
      publicly visible until swapped or removed.
- [ ] Caleb decides: swap in the client's real calendar (public-unlisted vs.
      private secret-ICS link) when ready to go live.
- [ ] Tear down the disposable test calendar once swapped.

## Netlify / infra notes

- Site: `mcm-cleaning` (6107c5ce-b679-4db2-808a-c2723f1ffcb7),
  `mckennascleaningandmaintenance.com`.
- Repo: `Axolotlpi/mcm_cleaning`, origin now on HTTPS (was SSH, switched
  because non-interactive SSH sessions can't use an ssh-agent).
- Laptop (`axolotlpc`) checkout:
  `/home/calebfavela/Documents/dev/web_dev/mcm_cleaning/axolotlpi-mcm_cleaning`,
  has `gh` (two copies — Homebrew v1.13.1 on PATH for interactive shells,
  v2.108.0 at `~/bin/gh` for non-interactive SSH) and Netlify CLI
  (`netlify-cli/27.31.0`), linked to the `mcm-cleaning` site.
