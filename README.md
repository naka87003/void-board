# Void Board

A shared canvas for ideas. Sign in with GitHub to create a board and share its link so others can add, edit, move, and delete sticky notes, text, lines, and arrows.

## How it works

- **Void** routes pages through `pages/` and WebSocket requests through `routes/`. It deploys the app to Cloudflare Workers.
- **Vite+** runs the local development server and builds the app through `pnpm dev` and `pnpm build`.
- **Cloudflare D1** stores GitHub sign-in accounts, sessions, and the board directory with ownership and titles. Void uses Drizzle to query it.
- **Cloudflare Durable Objects** maintain one room per board and persist its contents, including their final positions after a drop.
- **WebSocket** connections synchronize board changes, cursor positions, and drag previews among everyone on the same board.

## Local development

Use the Node.js version in `.nvmrc`, which includes npm 11.20.0. Install the pnpm version pinned in `package.json`, for example by enabling Corepack.

Register a GitHub OAuth App with `http://localhost:5173/api/auth/callback/github` as its authorization callback URL. Set `AUTH_GITHUB_CLIENT_ID` and `AUTH_GITHUB_CLIENT_SECRET` in the root `.env` file. Void reads the required keys from `env.ts`.

```sh
pnpm install --frozen-lockfile
pnpm exec void env check
pnpm dev --port 5173 --strictPort
```

Open `http://localhost:5173`, sign in with GitHub, and select **Create a board**. Created boards appear under **Your boards** on the home page.

From the board, select **Share link** → **Open this board in a new tab**. Both tabs should show the same `/boards/<boardId>` URL and a **Live** status. Creating a board generates a different URL.

When you first open a board in a tab, enter a display name or continue as **Guest**. The tab remembers your choice for the session. Drag a note or move your cursor over the canvas to see it update live in the other tab. Select your name below the canvas to change the name shown next to your cursor.

Anyone with the link can edit a registered board. Links created before sign-in was introduced are no longer available.

Choose **Add line** to add a straight line or arrow. Select it on the board, then drag either endpoint to change its length and direction.

```sh
pnpm typecheck
pnpm test --run
pnpm build
pnpm preview
```

`pnpm typecheck` runs `prepare:types`, which generates Void types with `void prepare` and loads the Vite config to generate Nuxt UI types before running `vue-tsc`.

## Deploy to Cloudflare

Register `https://<your-worker-host>/api/auth/callback/github` as the production callback URL. You can add it as a second callback URL on the development GitHub OAuth App, or register a separate OAuth App if you want independent credentials for production. Before deploying, save the production credentials with `pnpm exec void secret put AUTH_GITHUB_CLIENT_ID` and `pnpm exec void secret put AUTH_GITHUB_CLIENT_SECRET`.

Run the following from the repository root. Void prompts you to sign in to Cloudflare and select an account when needed, then applies the checked-in D1 migrations.

```sh
pnpm deploy
```

## One-time legacy board cleanup

Set the `LEGACY_CLEANUP_API_TOKEN` Worker secret to a Cloudflare API token scoped to the app's Cloudflare account with `Workers Scripts Read`. The cleanup uses the configured production account ID in the code and looks up the `void-board` Worker's `BoardsBoardWs` namespace via the [Cloudflare namespace list API](https://developers.cloudflare.com/api/resources/durable_objects/subresources/namespaces/methods/list/).

After deployment, any signed-in user can open **Legacy cleanup** from the home page. Review the number of legacy stores, then delete them in batches until none remain. The cleanup excludes Durable Objects associated with any board registered in D1. Afterward, revert the temporary cleanup commit, remove its Worker secret, revoke the temporary API token, and deploy again.
