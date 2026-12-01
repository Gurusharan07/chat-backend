# Chat Backend

A chat backend (1:1 chats, plus group chats as a bonus) built with **NestJS** and **strict TypeScript**.

- **PostgreSQL** (via Prisma ORM, with migrations) stores users, chats and chat members.
- **Firebase Firestore** stores messages, read receipts and last-seen per user.

## Contents

1. [Prerequisites](#1-prerequisites)
2. [Setup and start](#2-setup-and-start)
3. [Environment variables](#3-environment-variables)
4. [API reference and examples](#4-api-reference-and-examples)
5. [Tests](#5-tests)
6. [Project structure](#6-project-structure)
7. [Data model](#7-data-model)
8. [Design decisions](#8-design-decisions)
9. [Scope notes](#9-scope-notes)

## 1. Prerequisites

| Tool | Version | Used for |
|------|---------|----------|
| Node.js | 20 or newer | running the app |
| npm | 10 or newer | installing packages |
| Docker + Docker Compose | recent | local PostgreSQL and Firestore emulator |
| curl and jq (optional) | any | trying the API from the terminal |

## 2. Setup and start

```bash
# 1. Get the code and go into the folder
git clone <this-repo-url> chat-backend
cd chat-backend

# 2. Create your env file (defaults already match docker-compose)
cp .env.example .env

# 3. Start PostgreSQL (port 5432) and the Firestore emulator (port 8080)
docker compose up -d
docker compose ps            # both services should be running

# 4. Install packages (this also generates the Prisma client)
npm install

# 5. Create the database tables by applying the Prisma migrations
npm run db:migrate

# 6a. Start in development mode
npm run start:dev

# 6b. Or build and run the compiled app
npm run build
npm start
```

The server listens on `http://localhost:3000`. Check it:

```bash
curl localhost:3000/health          # {"status":"ok"}
```

Tables come from the SQL migrations in `prisma/migrations` (step 5). Run `npm run db:migrate` again after pulling new migrations. To stop the services: `docker compose down` (add `-v` to also delete the data).

**Using real Firebase instead of the emulator:** remove `FIRESTORE_EMULATOR_HOST` from `.env`, set `FIREBASE_PROJECT_ID` to your project, and set `GOOGLE_APPLICATION_CREDENTIALS` to the path of a service account JSON file. Never commit that file.

## 3. Environment variables

Copy `.env.example` to `.env`. All values below are in that file.

| Variable | Default | Meaning |
|----------|---------|---------|
| `PORT` | `3000` | HTTP port |
| `DATABASE_URL` | `postgresql://chat:chat@localhost:5432/chat?schema=public` | PostgreSQL connection string (matches docker-compose). Read by Prisma |
| `AUTH_MODE` | `off` | `off` = trust the user ids in requests (as the brief describes). `jwt` = require a bearer token, see [Authentication](#authentication) |
| `JWT_SECRET` | `change-me-in-production` | Secret used to sign tokens (only when `AUTH_MODE=jwt`) |
| `JWT_EXPIRES_IN` | `1h` | Token lifetime |
| `FIREBASE_PROJECT_ID` | `demo-chat` | Firebase project id |
| `FIRESTORE_EMULATOR_HOST` | `localhost:8080` | When set, the app uses the emulator and needs no credentials |
| `GOOGLE_APPLICATION_CREDENTIALS` | unset | Service account file, only for real Firebase |

## 4. API reference and examples

| # | Endpoint | Input | Output |
|---|----------|-------|--------|
| 1 | `POST /chat/create` | body: `userAId`, `userBId` | `{ chatId }` (201 new, 200 already existed) |
| 2 | `POST /chat/:chatId/message/send` | body: `senderId`, `text` | the stored message (201) |
| 3 | `GET /chat/:chatId/messages?limit=50` | query: `limit` 1-200 (default 50), optional `before=<messageId>` | `{ messages, nextBefore }` ordered by timestamp, oldest first. Pass `nextBefore` as `before` for the next older page; `null` means no more |
| 4 | `POST /chat/:chatId/message/:messageId/read` | body: `userId` | `{ messageId, userId, readAt }` |
| 5 | `POST /chat/:chatId/lastseen` | body: `userId`, `messageId` | `{ chatId, userId, messageId, updatedAt }` |
| 6 | `GET /user/:userId/chats` | | `{ chats }`, each with `id`, `type`, `name`, `memberIds`, `createdAt`, `lastActivityAt`; most recent activity first |
| bonus | `POST /chat/group` | body: `creatorId`, `name`, `memberIds` (others; creator is added) | `{ chatId, chat }` (201) |
| bonus | `POST /chat/:chatId/members` | body: `requesterId` (a member), `userId` | updated chat |
| bonus | `DELETE /chat/:chatId/members/:userId?requesterId=` | leave (requester = user) or, as creator, remove | updated chat |
| bonus | `PATCH /chat/:chatId/message/:messageId` | body: `userId`, `text` | edited message |
| bonus | `DELETE /chat/:chatId/message/:messageId?userId=` | query: `userId` | soft-deleted message |
| extra | `POST /users`, `GET /users/:userId` | body: `displayName` | user (gives you ids to test with) |
| extra | `GET /health` | | `{ status: "ok" }` |
| extra | `POST /auth/token` | body: `userId` (only when `AUTH_MODE=jwt`) | `{ accessToken }` |

Errors use one shape: `{ "statusCode": 404, "error": "NotFoundError", "message": "..." }`. Status codes: 400 invalid input, 401 missing/invalid token, 403 not a member / not the sender / not the token owner, 404 not found.

Group rules: any member can add someone; anyone can leave; only the creator can remove others; 1:1 chats cannot change members.

Full walk-through with curl:

```bash
JSON='content-type: application/json'
API=localhost:3000

# Create two users
ALICE=$(curl -s -X POST $API/users -H "$JSON" -d '{"displayName":"Alice"}' | jq -r .id)
BOB=$(curl -s -X POST $API/users -H "$JSON" -d '{"displayName":"Bob"}' | jq -r .id)

# 1. Create (or get) the chat
CHAT=$(curl -s -X POST $API/chat/create -H "$JSON" -d "{\"userAId\":\"$ALICE\",\"userBId\":\"$BOB\"}" | jq -r .chatId)

# 2. Send messages
MSG=$(curl -s -X POST $API/chat/$CHAT/message/send -H "$JSON" -d "{\"senderId\":\"$ALICE\",\"text\":\"Hi Bob\"}" | jq -r .id)
curl -s -X POST $API/chat/$CHAT/message/send -H "$JSON" -d "{\"senderId\":\"$BOB\",\"text\":\"Hi Alice\"}"

# 3. Read the messages (latest 50, oldest first)
curl -s "$API/chat/$CHAT/messages?limit=50" | jq

# 4. Bob marks Alice's message as read
curl -s -X POST $API/chat/$CHAT/message/$MSG/read -H "$JSON" -d "{\"userId\":\"$BOB\"}"

# 5. Bob's last seen message
curl -s -X POST $API/chat/$CHAT/lastseen -H "$JSON" -d "{\"userId\":\"$BOB\",\"messageId\":\"$MSG\"}"

# 6. Alice's chats
curl -s $API/user/$ALICE/chats | jq

# Older messages: pass the cursor returned as nextBefore
curl -s "$API/chat/$CHAT/messages?limit=1&before=$MSG" | jq

# Bonus: a group chat
CY=$(curl -s -X POST $API/users -H "$JSON" -d '{"displayName":"Cy"}' | jq -r .id)
curl -s -X POST $API/chat/group -H "$JSON" -d "{\"creatorId\":\"$ALICE\",\"name\":\"Team\",\"memberIds\":[\"$BOB\",\"$CY\"]}" | jq

# Bonus: edit and delete (only the sender can)
curl -s -X PATCH $API/chat/$CHAT/message/$MSG -H "$JSON" -d "{\"userId\":\"$ALICE\",\"text\":\"Hi Bob!\"}"
curl -s -X DELETE "$API/chat/$CHAT/message/$MSG?userId=$ALICE"
```

### Authentication

By default (`AUTH_MODE=off`) the API works exactly as the brief describes: the caller names the user in the request body. With `AUTH_MODE=jwt`:

1. `POST /auth/token` with `{ "userId": "..." }` returns `{ accessToken }` (a demo issuer: there are no passwords in this project, so it only checks the user exists; a real system would use an identity provider).
2. Send `Authorization: Bearer <accessToken>` on every request. Only `/health`, `POST /users` and `POST /auth/token` are open.
3. The user id in the request (`senderId`, `userId`, `userAId`/`userBId`, `creatorId`, `requesterId`, or the path user) must be the token owner, otherwise 403. Reading a chat's messages needs membership.

## 5. Tests

```bash
npm test             # 23 fast tests, no Docker, no database: services and HTTP (auth off and on)
npm run typecheck    # strict TypeScript check
npm run test:db      # the Prisma repositories against a real PostgreSQL with the real migrations
```

`npm run test:db` starts a throwaway PostgreSQL from the `embedded-postgres` dev dependency (no Docker needed), applies `prisma/migrations`, and runs the real repositories, including a race test (8 simultaneous "create chat" requests for one pair must create exactly one chat). To use your docker-compose database instead: `TEST_DATABASE_URL=postgresql://chat:chat@localhost:5432/chat npm run test:db` (use a scratch database, tests add rows).

Add the Firestore emulator (`docker compose up -d`) to also run the Firestore adapter test and a full-stack test that boots the real Nest modules and calls the six endpoints:

```bash
FIRESTORE_EMULATOR_HOST=localhost:8080 npm test          # adds the Firestore adapter test
FIRESTORE_EMULATOR_HOST=localhost:8080 npm run test:db   # adds the full-stack test
```

- `src/**/*.spec.ts`: service unit tests (rules, errors, ordering, idempotency, groups, paging).
- `test/api.e2e.spec.ts`: HTTP tests through all six endpoints, the bonus endpoints and error codes.
- `test/api.auth.e2e.spec.ts`: the same HTTP layer with `AUTH_MODE=jwt`.
- `test/prisma-repositories.db.spec.ts`: Prisma repositories on a real PostgreSQL.
- `test/firestore-store.integration.spec.ts`: the real Firestore adapter (needs the emulator host).
- `test/full-stack.db.spec.ts`: real Nest modules, real PostgreSQL and the Firestore emulator.

## 6. Project structure

```
src/
  main.ts                 starts the app
  app.module.ts           wires config, Prisma, Firebase and the feature modules
  common/                 domain errors, error-to-HTTP filter, shared validation setup, health check
  auth/                   optional JWT guard, token issuer, @Public and @AuthUserId decorators
  prisma/                 PrismaService (the one database client)
  users/                  controller, service, repository interface, Prisma adapter, DTO
  chats/                  controller, service, repository interface, Prisma adapter, DTO
  messages/               controller, service, store interfaces, Firestore adapter, DTOs
  firebase/               provides the Firestore client
prisma/                   schema.prisma and SQL migrations
test/                     in-memory adapters, HTTP tests, real-database tests
```

Request flow: **controller** (HTTP, DTO validation) -> **service** (business rules) -> **repository / store interface** -> **adapter** (Prisma or Firestore).

## 7. Data model

**PostgreSQL** (column names are camelCase):

| Table | Columns | Keys and indexes |
|-------|---------|------------------|
| `users` | `id` uuid, `displayName`, `createdAt` | primary key `id` |
| `chats` | `id` uuid, `type` (`direct`/`group`), `name` (groups), `createdBy` (groups), `directKey` (nullable), `createdAt`, `lastActivityAt` | primary key `id`, **unique index on `directKey`**, index on `lastActivityAt` |
| `chatMembers` | `chatId`, `userId`, `joinedAt` | primary key (`chatId`, `userId`), foreign key `chatId` -> `chats` (cascade), index on `userId` |

`directKey` is the two user ids sorted and joined with `:` (null for groups). Alice+Bob and Bob+Alice give the same key, so the unique index guarantees one chat per pair, even for concurrent requests.

**Firestore:**

```
chats/{chatId}/messages/{messageId}
    senderId, text (null if deleted), createdAt (server time), editedAt, deletedAt,
    readBy: { <userId>: timestamp }
chats/{chatId}/lastSeen/{userId}
    messageId, updatedAt (server time)
```

## 8. Design decisions

- **Interfaces and adapters.** Services depend on interfaces (`ChatRepository`, `MessageStore`, ...) injected through Nest DI tokens. Swapping Prisma/Postgres for another database, or Firestore for another store, only touches an adapter. Tests use in-memory adapters.
- **Data split.** Users, chats and membership need integrity and joins: Postgres. Messages are append-heavy and read by chat in time order: Firestore.
- **Race-safe create-or-get.** The unique `directKey` index lets the database enforce one chat per pair. The loser of a race catches Prisma's unique-violation error (`P2002`) and returns the winner's chat.
- **Read receipts on the message.** One query returns messages with their receipts; two users reading at once write different fields; a transaction keeps the first read time.
- **Server timestamps.** Ordering does not depend on app server clocks. Ties break on document id.
- **Rules in services.** Only members can send, read or set last seen. You cannot mark your own message read. Last seen must point to a real message in that chat. Only the sender can edit or delete. Delete is soft, so ids and ordering stay stable.
- **Errors.** Services throw framework-free domain errors; one filter maps them to 400 / 403 / 404. Input is validated with `class-validator`, unknown fields are rejected.
- **Prisma for the relational side.** One `schema.prisma` is the source of truth for tables and generated, fully typed queries (no `any`). Schema changes ship as reviewable SQL migrations.
- **Group chats share the 1:1 model.** `chats.type` and the `chatMembers` table cover both; only the member rules differ.
- **Recent-activity ordering.** Sending a message bumps `chats.lastActivityAt`. The message is already in Firestore by then, so if this bump fails it is logged, not returned as a failed send.
- **Backward paging.** `before=<messageId>` uses the same sort keys as the main query (`createdAt`, document id), so pages never skip or repeat messages.
- **Optional JWT.** A global guard plus a check that the acting user id equals the token owner. Off by default so the API matches the brief.
- **Strict TypeScript.** `strict`, `noUncheckedIndexedAccess`, unused checks, no `any`. camelCase names everywhere, including database columns and Firestore fields.

## 9. Scope notes

- Auth is optional (see above). The token issuer is a demo: it has no passwords.
- Schema changes go through Prisma migrations: edit `prisma/schema.prisma`, run `npm run db:migrate:dev -- --name <change>`, commit the new folder under `prisma/migrations`.
- docker-compose itself has not been run by the author of this README (no Docker available); the same PostgreSQL was exercised through the embedded server in `npm run test:db`.
- If a group creator leaves, nobody holds the "remove others" right any more (no admin transfer).
- Messages in a group are visible to current members only; people who leave lose access to the chat.
