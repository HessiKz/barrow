# Shared brief: read fully before doing anything

Barrow (پیاده بار) is a Persian RTL delivery app: customer, courier, admin.
Go API (`apps/api`), Next.js 15 web (`apps/web`), Postgres 16 + PostGIS.

**Work only in** `/opt/barrow/.claude/worktrees/redesign-osm` (branch `redesign-osm`), called WT below.

## This host is PRODUCTION. Hard limits
- `/opt/barrow` outside WT is the live checkout. Never edit, build or run git there.
- Never restart, stop or reconfigure any existing service or process (barrow-api, barrow-web, caddy, postgres on 5432, sms relay, sing-box, opencode, others). Stop only processes you started, by PID.
- Never connect to the production database (port 5432) and never read `/etc/barrow/*`, uploads under `/opt/barrow/apps/api/data`, or `/root/barrow-backups`. They hold real personal data and secrets.
- Never send requests that change data to ports 3000/8080 or https://ai-barrow.ir.
- Never call real ZarinPal, sms.ir or Kavenegar.
- Do not deploy, push or merge.
- In requests to outside services, never include the user's name, email, or the project's name or domain. Use a generic User-Agent.
- If something blocks you, do not work around a limit above. Stop and report it.

## Test environment (staging)
- Own Postgres cluster on 127.0.0.1:55432, API on 127.0.0.1:18080, web on 127.0.0.1:13000. Synthetic data only.
- Scripts and usage: `WT/docs/redesign/STAGING.md` (written by the staging agent).

## Memory is tight (about 2 GB free, 4 cores)
- Any `next build`, `next dev`, `tsc`, `go build/test` or browser run goes through `scripts/staging/heavy.sh [-t seconds] <command>` (fair queue, low priority, 300 s limit by default). Do not call flock directly. Never hold the lock on a long-running server; the staging agent owns the servers.
- One browser, one page at a time. Keep each run under 3 minutes: test a few pages per run, not the whole suite. Have at most one job queued. Typecheck with `tsc --noEmit --incremental --tsBuildInfoFile /var/tmp/barrow-staging/web.tsbuildinfo`, once per batch of edits. While you wait, keep writing code.

## Working together
- Several agents share WT. Edit only the files your task assigns. If you need a change elsewhere, put it in your report.
- Commit your own files by explicit path: `git add <paths> && git commit -m "..." -- <paths>`. Never `git add -A`, `stash`, `reset`, `checkout` or `rebase`. If the index is locked, wait and retry.
- Commits only ever go on top: never `--amend`, `update-ref`, or move the branch or index in any other way, not even to undo your own mistake. A wrong commit is fixed with a new commit, or reported. (On 2026-12-24 an undo dropped 24 commits of other agents; `2cb4390` brought them back.)
- `git commit` without `-- <paths>` also takes what others have staged. Always name the paths.
- End commit messages with: `Co-Authored-By: Claude <noreply@anthropic.com>`
- No new spawned agents.

## Product rules
- User-visible text is Persian, RTL, Persian digits, plain and short.
- Nothing fake: no invented numbers, stub buttons or placeholder data. A control works end to end or is removed.
- Exception: paying an order from the wallet stays disabled. Show it honestly as unavailable.
- Neshan is being removed everywhere. Maps use OpenStreetMap data with fallbacks.

## Design v2 rules (2026-12-24, from the owner)
- The design is made by the lead and is **final**: `docs/redesign/DESIGN.md`, `docs/redesign/v2/`. Open the PNG of every screen you build and match it. Do not design, simplify or invent variants. If real data does not fit, use the closest documented pattern and report it.
- **The admin panel is out of scope.** It must look and work as on the live site (commit efb277d). Only the agent assigned to restore it may touch `src/app/(admin)`, `src/components/admin`, `src/components/layouts/Admin*` or `src/styles/admin*`.
- No `tabular-nums` and no `letter-spacing` on customer, courier and sign-in screens: in Estedad the fixed-width digits are far too wide («۴۵ , ۰۰۰»). A running clock gets a fixed-width box instead. Admin keeps its own rules.
- Icons on customer, courier and sign-in screens come only from the v2 set. No lucide there.
- Keep every feature that works today, including error, empty, loading and offline states.
- Compare your own screenshot with the mockup side by side before you report, at 390 and 360 wide. List the differences that remain.

## Keep commands short
Split test runs into independent parts of about a minute each. Do not skip checks to save time.

## Report format
Under 500 words: what changed (files), what you actually ran and its result, what you could not verify, problems found outside your files. Never claim something works if you did not run it.
