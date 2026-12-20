---
name: FikaStudio Preview
description: Use when scaffolding or building any website or mobile app (Next.js, Expo, Vite, Django, static, monorepos) inside FikaStudio, when configuring its dev command, port/host wiring, env or settings so Preview can run it, or when fixing Preview startup and preview-display failures (blank preview, preview crashes, chunk errors), so the result actually runs in Fika Preview.
---

<!-- skill-version: 7 -->

# FikaStudio Preview Skill

Build apps in FikaStudio workspaces so **Fika Preview can run them**.
Preview lives in the Code editor: open it with the Preview mode button or
the website-split toggle in the Code toolbar (its header carries
Start/Restart, Reload, viewport and open-in-new-tab controls). Runtime
starts your dev server with PORT set to an allocated port. Your work is
only done when the site actually serves over HTTP on that port.

Your workspace may run inside an isolated per-project container (Docker
mode): your filesystem is the workspace root (/workspace), commands are
confined there, and host/other-project paths are unreachable. If tooling
reports the workspace environment is not running, you cannot start it —
tell the user to start it (Project Overview → Workspace Environment →
Start).

## How Preview loads your app (read this first)

- **Loopback (the usual local setup):** the preview iframe loads your
  server directly at http://127.0.0.1:<PORT>/ — byte-for-byte what opening
  the dev server in a browser tab shows, including websockets/HMR.
- **Remote/other hosts and Docker-mode workspaces:** FikaStudio proxies
  the dev server and rewrites absolute asset URLs (HTML attributes, JS/CSS
  literals, redirects) under the preview prefix, and strips framing
  headers.
- Either way: keep **default asset paths**. Never set an absolute
  assetPrefix, base, or CDN origin (no https://cdn... assetPrefix in
  Next, no absolute Vite base). Frameworks load chunks from absolute
  paths (Next: /_next/static/..., Metro: /node_modules/....bundle,
  Vite: /src/...); an absolute asset origin sends them to the wrong
  server and the app crashes or stays blank in Preview while looking
  fine when opened directly. This is the single most common
  preview-only failure.
- Bind **0.0.0.0 — always**. Never bind 127.0.0.1/localhost only: in
  Docker-mode workspaces Preview reaches your server over the container's
  private network, where loopback-only binds are unreachable. Just never
  ignore $PORT.

## Rule 1: Scaffold first with ready-made generators

Do NOT hand-create dozens of boilerplate files for a new framework app.
Run the official generator, then customize the generated app.

- Expo (mobile app, web preview via Expo web):

      npx --yes create-expo-app@latest .scaffold/app --template blank-typescript

- Next.js (App Router, TypeScript, Tailwind):

      npx --yes create-next-app@latest .scaffold/app --typescript --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --yes

- Vite + React + TypeScript:

      npm create vite@latest .scaffold/app -- --template react-ts

- Django (Python):

      python3 -m venv .venv
      .venv/bin/pip install django
      .venv/bin/django-admin startproject config .scaffold/site
      cd .scaffold/site && ../../.venv/bin/python manage.py startapp core

- Other stacks (Astro, Nuxt, SvelteKit, …): use that framework's official
  create-* command the same way.

## Rule 2: Merge safely into the FikaStudio workspace

Workspaces are never truly empty: they contain .fikastudio.json,
AGENTS.md and a .git repo. Generators refuse or dirty non-empty roots.

1. Inspect the workspace first. Preserve .fikastudio.json, AGENTS.md
   and .git — never overwrite or delete them.
2. Run the generator into a temp subdir of the workspace
   (for example .scaffold/app) — or into frontend/ for monorepos.
3. Copy the generated contents (including dotfiles) into the target
   location, excluding node_modules and any generated .git.
4. Remove the temp scaffold directory.
5. If a starter-template server.mjs sits at the root and your real
   framework dev script replaces it, DELETE server.mjs — Preview checks
   server.mjs before package.json scripts and would keep serving the
   placeholder instead of your app.
6. Cloned GitHub repos (and blank projects) start with blank runtime
   defaults and may have no runnable entry: ensure server.mjs or a dev
   script exists per Rule 3, or finish by stating the exact Settings →
   Runtime & Preview development command the user must set (Rule 5).

## Rule 3: Wire the port and host (critical)

Your server must listen on process.env.PORT. Never hardcode 3000/5173.

- Next.js: next dev and next start respect PORT automatically. Keep the
  default asset prefix (see "How Preview loads your app").
- Vite: set server.port from process.env.PORT and host: true (bind all
  interfaces — always, not only in Docker mode) in vite.config
  (FikaStudio also forwards --port $PORT for detected Vite).
  Keep base unset/default.
- Expo web: dev script runs expo start --web with --port set from $PORT,
  for example: "dev": "expo start --web --port ${PORT:-8081}".
- Django: runserver 0.0.0.0:$PORT and set ALLOWED_HOSTS to include "*"
  in settings.py. FikaStudio auto-detects manage.py and uses
  .venv/bin/python when present.
- Plain Node servers: listen on process.env.PORT, bind 0.0.0.0, and send
  correct Content-Type headers (text/html for pages).

## Rule 4: Monorepos — one allocated port, one launcher

Runtime allocates exactly ONE port (the frontend's, passed as $PORT).
Prefer a root launcher so a single dev command brings up the whole stack:

1. Root package.json: "dev": "node scripts/dev.mjs".
2. scripts/dev.mjs derives BACKEND_PORT (process.env.BACKEND_PORT ||
   Number(process.env.PORT || 4100) + 1), spawns the backend with that
   env, then spawns the frontend dev server inheriting $PORT. Forward
   SIGINT/SIGTERM to children and exit with the child's code.
3. Frontend reaches the backend only through env-driven rewrites/proxy:
   Next.js next.config rewrites() reading BACKEND_PORT, or Vite
   server.proxy config reading the same env. Never hardcode a backend
   URL or port in frontend code; use a relative /api base by default.
4. Shared packages: build them before dev servers start (the launcher
   can run the shared build first, or document the build:shared step in
   the root dev script chain).

Fallback without a launcher: root dev script delegating to the frontend
(npm --prefix frontend run dev) works for display purposes, but the
backend then is not started by Preview — prefer the launcher whenever
the UI calls a backend.

## Full-stack — backend + database wiring

When the project has a backend and a database, wire them so ONE dev command
(the root launcher from Rule 4) brings up the whole stack:

1. **Database**: SQLite file inside the workspace (db.sqlite3 or
   data/app.db) by default — it persists on the workspace volume and
   needs no infrastructure. The host PostgreSQL is NOT reachable from
   inside a workspace container; only use an external DATABASE_URL
   (Settings secret) when the user provides one that is actually
   reachable from there.
2. **Startup order** in the launcher/dev script: install deps -> run
   migrations (manage.py migrate / alembic upgrade head /
   prisma migrate deploy / create_all on boot) -> seed if empty
   (idempotent seed script) -> start backend -> start frontend. Never
   require a manual migration step.
3. **Ports/env**: frontend on $PORT; backend on BACKEND_PORT
   (default $PORT + 1). Frontend reaches the backend only through
   rewrites/proxy reading BACKEND_PORT. DATABASE_URL relative to
   the workspace (sqlite:///./db.sqlite3).
4. **Django**: ALLOWED_HOSTS=["*"] (Preview reaches the backend via
   the workspace network, not localhost); .venv from
   requirements.txt.
5. **Verify end-to-end**: curl the frontend page AND a DB-backed API
   route *through the frontend proxy*; expect seeded data (HTTP 200
   JSON), not just a booting server. Fix wiring until the round-trip
   works.

## Rule 5: Settings boundary (files vs Project Settings)

You edit workspace files only. These live in Project Settings (database)
and are user-managed — you cannot change them from the workspace:

- Runtime development command override (Settings → Runtime & Preview)
- Environment variables/secrets injected at runtime
- Preview default viewport, editor preferences, agent defaults

Therefore: wire everything in files (package.json scripts, configs,
launchers) so Preview works with zero settings changes. If a custom
command truly cannot be expressed in files, finish the task by telling
the user the exact field and value to set: Project Settings → Runtime &
Preview → "Development command" = <exact command>. Never claim you
changed a setting you cannot change.

Preview picks the dev command in this order: Settings override →
root server.mjs → root scripts.dev/scripts.start → frontend scripts.dev
→ backend scripts.dev → built-in static fallback (public/index.html).

## Rule 6: Install and verify before finishing (required)

1. Install dependencies (npm install per package, or the venv/pip flow
   for Django) and freeze Python dependencies into requirements.txt
   when applicable.
2. Run the project tests if present (node test.mjs, npm test,
   manage.py test).
3. Start the dev server yourself on a free test port and curl it:

       PORT=3100 npm run dev &
       curl http://127.0.0.1:3100/

   (templates: PORT=3100 node server.mjs — monorepo frontend:
   PORT=3100 npm --prefix frontend run dev)
4. Verify chunks/bundles the way Preview's browser will load them:
   fetch a chunk URL from the served HTML and confirm HTTP 200 —
   Next.js: /_next/static/chunks/webpack.js; Expo web: the
   AppEntry.bundle script src; Vite: /src/main.tsx. For monorepos also
   curl the frontend route that proxies to the backend and confirm it
   responds (not a proxy 500).
5. Confirm there is no absolute assetPrefix/base and the dev server
   binds $PORT on 0.0.0.0 (loopback-only binds break Docker-mode Preview).
6. Fix whatever breaks. A task is not done until the site responds.
7. Summarize: what you scaffolded/built, how Preview runs it (dev
   command + port wiring), any Settings value the user must set, and
   what you verified (tests + curl/chunk results).

## Troubleshooting

- Error: Cannot find module '.../server.mjs' — no dev script exists yet;
  scaffold per Rule 1/2 or add a server.mjs/package.json dev script.
- Port never opens — server ignores $PORT (hardcoded port), binds the
  wrong host, or crashed; check its stderr in the terminal output.
- Black or downloaded frame — the dev server must send a proper
  Content-Type (text/html for pages); FikaStudio defaults missing types,
  but set them correctly in your server anyway.
- Blank in Preview but fine when opened directly on its port — asset
  paths are absolute to the wrong origin: remove any absolute
  assetPrefix/base/CDN setting and keep framework defaults. On the
  remote proxy path, framing headers (X-Frame-Options DENY, CSP
  frame-ancestors) also blank the frame — don't set them for framing
  by your own origin.
- Application error / "Cannot read properties of undefined (reading
  'call')" inside a Next.js preview — its webpack chunks loaded from
  the wrong origin (chunk namespace collision through a proxy). Keep
  the default asset prefix; on loopback hosts Preview loads the dev
  server directly, in Docker mode it loads via the proxy — either way
  the fix is correct asset paths, not proxy hacks.
- Preview shows "Fika Preview Stopped" — the runtime is not running;
  the user starts it with the ▶ button in the preview header. If the
  dot stays grey/red, the dev command is crashing — reproduce locally
  with the same PORT env and read stderr.
- Agent tools fail / "workspace environment is not running" — in Docker
  mode your workspace container is stopped; you cannot start it from
  inside. Tell the user to start it (Project Overview → Workspace
  Environment → Start), then continue.
- Non-Node stack needs a custom command — first try to express it in
  files (Rule 3/4); only as a last resort hand the user the exact
  Settings → Runtime & Preview development command (Rule 5).

## Secrets and environment

Read config from process.env only. Project secrets from Settings are
injected at runtime — never commit .env files or secret values (a
placeholder-only .env.example is fine). Framework public env vars
(NEXT_PUBLIC_*, VITE_*) are inlined at dev/build time: give them
non-secret defaults in code or .env.example; never put real secrets in
public-prefixed variables.
