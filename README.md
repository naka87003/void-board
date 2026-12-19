# Void Board

A shared canvas for ideas. Sign in with GitHub to create a board and share its link so others can add, edit, move, and delete sticky notes, text, lines, and arrows.

## How it works

- **Void** routes pages through `pages/` and WebSocket requests through `routes/`. It deploys the app to Cloudflare Workers.
- **Vite+** runs the local development server and builds the app through `pnpm dev` and `pnpm build`.
- **Cloudflare D1** stores GitHub sign-in accounts, sessions, and the board directory with ownership and titles. Void uses Drizzle to query it.
- **Cloudflare Durable Objects** maintain one room per board and persist its contents, including their final positions after a drop.
- **WebSocket** connections synchronize board changes, cursor positions, and drag previews among everyone on the same board.

## Local development

Use the Node.js version in `.nvmrc` and the pnpm version pinned in `package.json`.

Register a GitHub OAuth App with `http://localhost:5173/api/auth/callback/github` as its authorization callback URL. Set `AUTH_GITHUB_CLIENT_ID` and `AUTH_GITHUB_CLIENT_SECRET` in the root `.env` file.

```sh
pnpm install --frozen-lockfile
pnpm exec void env check
pnpm dev --port 5173 --strictPort
```

Open `http://localhost:5173`, sign in with GitHub, and select **Create a board**. Anyone with the board link can edit it.

To check live collaboration, select **Share link** → **Open this board in a new tab**. Enter a display name or continue as **Guest** when prompted. Once both tabs show **Live**, drag a note in one tab and verify that it moves in the other.

## Checks and build

```sh
pnpm typecheck
pnpm test --run
pnpm build
pnpm preview
```

## Deploy to Cloudflare

Register `https://<your-worker-host>/api/auth/callback/github` as the production callback URL. You can add it as a second callback URL on the development GitHub OAuth App, or register a separate OAuth App if you want independent credentials for production. Before deploying, save the production credentials with `pnpm exec void secret put AUTH_GITHUB_CLIENT_ID` and `pnpm exec void secret put AUTH_GITHUB_CLIENT_SECRET`.

Run the following from the repository root. Void prompts you to sign in to Cloudflare and select an account when needed, then applies the checked-in D1 migrations.

```sh
pnpm deploy
```
