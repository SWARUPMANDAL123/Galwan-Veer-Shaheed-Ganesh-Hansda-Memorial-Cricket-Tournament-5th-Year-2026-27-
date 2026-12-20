# Boundary Cricket

A responsive cricket tournament platform built with Next.js App Router, TypeScript, Prisma, Neon PostgreSQL, Auth.js credentials, and role-based API authorization.

## Local setup

Requirements: Node.js 20.9 or newer and npm.

1. Install packages:

   ```powershell
   npm install
   ```

2. Copy `.env.example` to `.env` and configure the pooled `DATABASE_URL`, direct `DATABASE_URL_UNPOOLED`, unique `AUTH_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` (at least 12 characters). Neon can link and populate these database settings with `neon init`. The initial administrator is created only by the seed command; there is no hard-coded default account.

   ```powershell
   Copy-Item .env.example .env
   ```

   To generate a secret, run:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

3. Apply the PostgreSQL migrations and generate the client:

   ```powershell
   npx prisma migrate deploy
   npm run db:generate
   ```

   For development, run `npm run db:migrate` only against a non-production Neon branch. Run `npm run db:seed` only for a new, empty database; it is not a migration or restore command.

4. Start the website:

   ```powershell
   npm run dev
   ```

   - Public site: `http://localhost:3000`
   - Admin sign-in: `http://localhost:3000/admin/login`

The former SQLite database remains preserved at `prisma/dev.db`; its schema and migration history are archived under `prisma/sqlite-archive/` and `prisma/migrations-sqlite-legacy/`. The active Prisma schema and migrations target PostgreSQL. Keep `.env`, database backups, and uploaded images out of source control.

## Implemented workflows

- Public tournament and match directories, tournament details, points tables, live scorecards, batting/bowling figures, and ball-by-ball commentary.
- Admin credentials login, signed eight-hour sessions, password changes that revoke existing sessions, and Super Admin / Tournament Admin / Scorer / Viewer roles.
- Tournament and team CRUD, player registration and profiles, team rosters, captain/wicketkeeper, playing XI and substitutes.
- Match scheduling/editing, toss and batting-first details, start/pause/resume/cancel/complete actions, manual ball-by-ball scoring, extras, wickets, undo, delivery correction, innings changes, and scorer assignments.
- Public live-score refresh (3-second admin polling, 5-second spectator polling), automatic scorecards, points, NRR, manual points adjustments with audit entries.
- Homepage announcements/news, sponsors, contact details, featured tournaments and featured matches.
- Team logo uploads accept JPEG, PNG, GIF or WebP up to 4 MB and are stored in Vercel Blob. Existing Neon-served logo URLs continue to work. Tournament logos and banners continue to use Neon Object Storage and accept images up to 5 MB.
- Activity history for management and scoring changes; snapshot backup export excludes password hashes.

## Database backups

Run `npm run db:backup` to export tournament, team, player, match, scorecard, standings adjustment, and public content data to a timestamped JSON file under `backups/`. This export omits user rows/password hashes and tournament-admin assignments, and is not a full database restore. Use Neon backups/PITR and separately stored full snapshots for recovery; test restore procedures periodically.

## Deployment notes

- Set the pooled `DATABASE_URL`, direct `DATABASE_URL_UNPOOLED`, and `AUTH_SECRET` as Vercel secrets. Use the pooled URL for runtime and the direct URL for migrations. Use HTTPS and a trusted reverse proxy.
- Create a Vercel Blob store and connect it to the Vercel project, then configure `BLOB_READ_WRITE_TOKEN` for Production and any Preview/Development environments that need team logo uploads. Keep the token server-side; never expose it with a `NEXT_PUBLIC_` prefix. Local development can use a development Blob store token in `.env`.
- Team logos upload server-side to Vercel Blob and save the returned absolute URL in PostgreSQL. The existing Neon image-serving route remains available for previously saved relative URLs. Tournament logos and banners still require the Neon Object Storage `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and `AWS_ENDPOINT_URL_S3` settings.
- Apply migrations during deployment with `npx prisma migrate deploy`. Do not run the seed against an existing database; configure reverse-proxy rate limiting for the login endpoint.
