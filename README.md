# Delbros Leasing — Client & Vendor Portal

External client and vendor self-service portal.

Standalone project (split from the former `frontend` monorepo on 25-Oct-2026). It has its own copy of the shared code, so it builds, runs and deploys on its own:

| Folder | What it is |
|---|---|
| `src/` (except `src/lib`) | The portal screens, routing and app shell |
| `src/lib/ui` | Shared screen components (forms, tables, calendar, print preview…) and the theme |
| `src/lib/shared` | Types, formats, settings, business calculations, change log |
| `src/lib/api-client` | `remote/` = client for the real backend (Client_Portal_Backend); `api.ts` = in-browser mock API and its sample data |
| `.env.example` | Template for `.env` (git-ignored): API URL, cookie mode, dev-server / build settings — copy it to `.env` and fill in |
| `public/app-config.json` | Runtime settings (portal / staff links, `showDemoLogins`, `showChangeLog`, optional `apiBaseUrl` override) — editable after deploy |

The `src/lib` folders are also present in the staff app project. A fix to shared code must be made in both projects.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Install libraries (first time) |
| `npm run dev` | Start on http://localhost:5174 |
| `npm run typecheck` | TypeScript check |
| `npm test` | Unit tests (business calculations) |
| `npm run build` | Production build to `dist/` + no-CDN check |
| `npm run package:ec2` | Checks, build and `../deploy/delbros-portal-web-<version>.zip` (unpack into the Nginx web root on the EC2 server) |
| `npm run changelog:md` | Regenerate `CHANGELOG.md` from `src/lib/shared/changelog.ts` |

## Backend connection

Copy `.env.example` to `.env` and set the values (`.env` is git-ignored). `VITE_API_BASE_URL`:
- `/api/v1` (default) — every portal call goes to the Node backend on the same domain. On the EC2 server Nginx serves this
  build and forwards `/api` to the backend; in development `npm run dev` forwards `/api` to `API_TARGET`
  (default http://localhost:4000). Start the backend first (see Client_Portal_Backend/README.md).
- a full URL such as `https://api.example.com/api/v1` — backend on another domain (the backend then needs this portal's
  origin in `CORS_ORIGINS`, and `COOKIE_SAMESITE=none` + `COOKIE_SECURE=true`).
- empty — the in-browser mock (no backend needed; demo data in local storage).

`VITE_*` values are compiled into the bundle and are public — never put secrets in `.env`. The session cookie is httpOnly
and is configured on the backend (`SESSION_SECRET`, `SESSION_COOKIE_NAME`, `COOKIE_SECURE`, `COOKIE_SAMESITE`).
To change the API address after deploy without a rebuild, add `"apiBaseUrl"` to the deployed `app-config.json`; when present it wins over `.env`.

Files picked in the forms are uploaded to the backend (`POST /api/v1/files` → `PUT /api/v1/files/:id/content`) and stored on the server.

End-to-end check against a running backend with the sample data:
`LIVE_API_URL=http://localhost:4000/api/v1 npx vitest run src/lib/api-client/remote/live.integration.test.ts`
