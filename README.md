# Puppeteer Demo

A Node.js project using Puppeteer for web automation tasks.

## Prerequisites

- Node.js 16+
- npm or yarn
- Docker (optional, for containerized deployment)
- Google Chrome or Chromium (for local development)
 - Postgres 13+ (local or Docker) if you want to persist data

## Installation

1. Clone the repository
2. Install dependencies:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env` and configure your environment variables:
   ```bash
   cp .env.example .env
   ```
   - Ensure `DATABASE_URL` is set, e.g. `postgres://postgres:postgres@localhost:5432/puppeteer_demo`

## Usage

### Local Development

Run the script directly:
```bash
# Development mode with auto-reload
npm run dev

# Production mode
npm start

# Debug mode (attach debugger on port 9229)
npm run debug
```

### Using Docker (Full Stack: Postgres + Worker + Web UI)

This repo includes a Docker Compose stack with three services:

- `db`: Postgres 15
- `app`: the worker/scheduler container (runs migrations on start, then cron jobs)
- `web`: the Next.js web UI with API routes (streams videos and triggers jobs)

Key environment wiring:
- Both `app` and `web` use `DATABASE_URL=postgresql://postgres:postgres@db:5432/puppeteer_demo`
- Both mount a shared volume `media:/media` so downloads are immediately streamable by the web server
- Optional `JOBS_SECRET` can be set to protect job-trigger API routes

Build and run the stack:

```bash
docker-compose up -d --build
```

Inspect logs:

```bash
docker-compose logs -f
```

Stop the stack:

```bash
docker-compose down
```

Access the web UI:

- http://localhost:3000
- Home shows links to `Liked`, `Disliked`, and `Admin: Extract`

Admin page (job triggers):

- `/admin/extract` lets you:
  - Start extraction across all subcategories for a given page number (defaults to 1). The extractor will open `/page/{N}/` for each subcategory when N > 1
  - Run the download worker immediately (optionally pass batch size and concurrency)
  - Run daily cleanup immediately (deletes disliked videos from disk and soft-deletes the page)

Job security:

- Set `JOBS_SECRET` in your environment to require a header `x-jobs-secret: <secret>` for `/api/extract`, `/api/jobs/download`, and `/api/jobs/cleanup`

Media storage and streaming:

- The worker writes under `/media/downloads` inside the container; the relative path is stored to DB
- The web server streams from the same `MEDIA_ROOT` (`/media`), so files appear instantly after download
- On the host, the `media` volume is managed by Docker (use `docker volume ls/inspect` to locate)

## Project Structure

```
.
├── src/
│   └── index.js         # Main application entry point
├── config/              # Configuration files
├── screenshots/         # Screenshots taken during execution
├── .env                 # Environment variables
├── .eslintrc.js         # ESLint configuration
├── .gitignore           # Git ignore file
├── .dockerignore        # Docker ignore file
├── docker-compose.yml   # Docker Compose configuration
├── Dockerfile           # Docker configuration
└── package.json         # Project dependencies and scripts
```

## Database (Postgres + Drizzle)

You can run Postgres locally or via Docker. Example Docker command:

```bash
docker run --name puppeteer-demo-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_USER=postgres -e POSTGRES_DB=puppeteer_demo -p 5432:5432 -d postgres:16
```

Set your `.env` `DATABASE_URL` accordingly, e.g.:

```
DATABASE_URL=postgres://postgres:postgres@localhost:5432/puppeteer_demo
```

### Drizzle setup

Generate migrations from the schema:

```bash
npm run db:generate
```

Apply the migrations to your database (choose one):

```bash
# Using Drizzle Kit
npm run db:migrate

# Or using the Node migrator
npm run db:migrate:node
```

Launch the Drizzle Studio (optional):

```bash
npm run db:studio
```

## Running the extractor

Once the database is ready, run the extractor which will crawl categories, subcategories, video pages and persist them, and also collect provider links for each video page:

```bash
npm run start:extract
```

## Scheduler (cron jobs)

Start the scheduler to run two cron jobs:

- Extract: (currently disabled placeholder in scheduler; extraction can be triggered via Admin UI `/admin/extract`)
- Download worker: runs every minute (cron: `*/1 * * * *`)
- Cleanup disliked: runs daily at 03:00 (cron: `0 3 * * *`)

```bash
npm run start:scheduler
```

Manual download worker run (local/dev):

```bash
npm run run:download
```

Configuration via `.env`:

- `TZ` timezone for cron (default `UTC`)
- `DOWNLOAD_BATCH_SIZE` number of video parts to claim per run (default 5)
- `DOWNLOAD_CONCURRENCY` segments concurrency per video (default 4)
- `CATEGORY_LIMIT` optional limit on categories processed by extractor (defaults to 3 in the extractor for safety; override by env)
- `MEDIA_ROOT` base path for downloads and streaming (Compose sets `/media`)

## Debugging

1. **VS Code**: Use the built-in debugger with the provided launch configuration
2. **Chrome DevTools**: Run `npm run debug` and open `chrome://inspect` in Chrome
3. **Screenshots**: The app automatically saves screenshots in the `screenshots/` directory

## Deployment

### VPS Deployment

1. Clone the repository on your VPS
2. Install dependencies: `npm install --production`
3. Set up environment variables in `.env`
4. Run with PM2:
   ```bash
   npm install -g pm2
   pm2 start npm --name "puppeteer-demo" -- start
   pm2 save
   pm2 startup
   ```

### Architecture Compatibility

This application automatically detects the system architecture and uses the appropriate browser:

- **AMD64/x86_64 systems**: Uses Google Chrome stable for full compatibility
- **ARM64 systems** (Apple Silicon, ARM VPS): Uses Chromium browser since Google Chrome stable doesn't provide ARM64 binaries for Linux

The Docker containers will automatically:
- Install Google Chrome on AMD64 systems
- Install Chromium on ARM64 systems
- Set the correct `PUPPETEER_EXECUTABLE_PATH` environment variable
- Both browsers provide equivalent functionality for Puppeteer automation

### Docker Commands

**Note**: Since this project uses `version: '3.9'` in `docker-compose.yml`, use `docker-compose` (with hyphen):

```bash
# Build and start
docker-compose up -d --build

# View logs
docker-compose logs -f

# Stop services
docker-compose down

# Rebuild containers
docker-compose build --no-cache
```

## Web UI Development and Scripts (from repo root)

Run Next.js commands without changing directories using root scripts:

```bash
# install web deps
npm run web:install

# dev server on http://localhost:3000
npm run web:dev

# build and start
npm run web:build
npm run web:start

# lint
npm run web:lint
```

Database migrations (local/dev):

```bash
npm run db:generate
npm run db:migrate:node
```

## License

MIT
