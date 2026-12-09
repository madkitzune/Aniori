# Aniori

[![CI](https://github.com/madkitzune/Aniori/actions/workflows/ci.yml/badge.svg)](https://github.com/madkitzune/Aniori/actions/workflows/ci.yml)

Anime streaming web app: catalog with search and filters, video player with seasons and quality switch, watch history and customizable user profiles.

## Stack

- Next.js 16 (App Router), TypeScript, Tailwind CSS
- Supabase Auth
- hls.js for video playback
- Docker, GitHub Actions, Vercel

## Run locally

```bash
npm ci
cp .env.local.example .env.local   # fill in the values
npm run dev
```

Open http://localhost:3000.

Without Supabase keys the site runs in guest mode: the catalog and the player work, sign-in and sign-up are disabled.

## Environment variables

| Variable | When it is read | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | build time | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | build time | Supabase public anon key |
| `KODIK_TOKEN` | runtime, server only | Kodik API token for episode search |

## Database

User data (profile customization, watch history, bookmarks) is stored in Supabase.
Apply the schema once per Supabase project (and again whenever a new migration file appears):

- Dashboard: open **SQL Editor** and run every file in `supabase/migrations/` in name order.
- Or with the Supabase CLI: `supabase link` then `supabase db push`.

The migration is idempotent. It creates `profiles`, `watch_history` and `bookmarks` with row level security (each user can only read and change their own rows), and a trigger that creates a profile on sign-up.

## Auth

- Email and password with a 6-digit confirmation code (`/verify`). The Supabase **Confirm signup** email template must contain `{{ .Token }}`.
- Google and Discord sign-in via Supabase OAuth. Enable both providers in Supabase and add `https://<site>/auth/callback` to the redirect URLs.

Guests keep everything in `localStorage`. On first sign-in on a device, guest history, bookmarks and profile settings are copied into the account. Signing out clears the local copy.

## Docker

The image uses Next.js standalone output and runs as a non-root user.

```bash
docker build -t aniori \
  --build-arg NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key> .
docker run -p 3000:3000 -e KODIK_TOKEN=<token> aniori
```

## CI/CD

- GitHub Actions runs on every push to `main` and on every pull request: lint, production build, then a Docker image build with a smoke test that starts the container and requests `/catalog`.
- Vercel deploys `main` automatically.

## Project structure

```
app/          pages and route handlers (catalog, watch, profile, auth, API proxies)
components/   UI components
lib/          anime data, utilities, Supabase clients, sync/ (localStorage ↔ Supabase)
supabase/     SQL migrations
proxy.ts      session refresh and protected routes
```
