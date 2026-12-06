# MineStars RPG

MineStars is a React/Vite client with an Express + MySQL API. The web application is the game client; Minecraft account linking is completed with a short-lived code created by the server plugin.

## Requirements

- Node.js 20+
- MySQL 8+
- A Minecraft server plugin that inserts `username`, `code` and `created_at` into the `zajmij` table when a player uses `/zajmij`

## Database

Create the database and tables:

```bash
mysql -u root -p < database/schema.sql
```

The schema creates the `minestars` database, user accounts, inventory, quests, shop products, wallet history and the `zajmij` link-code table.

## Backend

```bash
cd backend
cp .env.example .env
```

Set a strong random `JWT_SECRET` (at least 32 characters) and your MySQL credentials in `.env`.

```bash
npm install
npm run dev
```

The API listens on port 3000 by default. Check `http://localhost:3000/api/health`.

## Frontend

From the repository root:

```bash
npm install
npm run dev
```

Vite runs on port 5173 and proxies `/api` requests to the backend at `http://localhost:3000`.

For production, build the client with `npm run build` and serve the generated `dist` directory. Set `WEB_ORIGIN` to the actual frontend origin in the backend environment.

## Implemented game flows

- Email registration and login with bcrypt password hashes and JWT sessions
- Minecraft account linking through a one-time code in `zajmij`, valid for 15 minutes
- Persistent player position and basic top-down world movement
- Character stats, inventory and MCOIN wallet
- Quest progress for account linking, visiting the world and walking
- Server-side quest reward claims with duplicate-claim protection
- Server-side shop purchases with balance checks and inventory updates
- Wallet transaction history API

## API

- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/me`
- `POST /api/link/minecraft`
- `GET /api/game/overview`
- `PUT /api/game/position`
- `POST /api/quests/:key/claim`
- `POST /api/shop/:id/buy`
- `GET /api/wallet/history`
- `GET /api/health`

All game and account endpoints except registration, login and health require `Authorization: Bearer <token>`.

## Notes

The current 2D world is a client-rendered prototype with persistent coordinates, not a multiplayer synchronized Minecraft world. Combat, crafting, NPCs, live server synchronization, cosmetic delivery to Minecraft and production-grade anti-cheat still require dedicated server-side systems and the corresponding Minecraft plugin integration.
