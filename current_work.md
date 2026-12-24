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
      discreet, leave it).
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
- [ ] Add `source` (`"manual"` / `"google"`) and `googleEventId` fields to the
      `blockedDates` array in `src/schemas/contactPage.js`.
- [ ] Write `netlify/functions/sync-blocked-dates.mjs`:
      - fetch `BLOCKED_DATES_ICS_URL`, parse all-day events
      - map to `{startDate, endDate, reason: summary, source: "google", googleEventId: uid}`
      - diff against current Sanity `blockedDates`: upsert google-sourced
        entries, delete ones whose `googleEventId` is gone, never touch
        `source: "manual"` entries
      - patch the `contactPage` singleton via Sanity client using
        `SANITY_AUTH_TOKEN` (already in Netlify env)
      - schedule `@daily` via `netlify.toml`
- [ ] Test run against the test calendar, confirm blocked dates show up on
      `/contact`.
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
