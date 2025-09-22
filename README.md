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

### Using Docker

Build and run the container:
```bash
# Build the image
docker-compose build

# Run the container
docker-compose up

# Run in detached mode
docker-compose up -d

# View logs
docker-compose logs -f

# Stop the container
docker-compose down
```

### Environment Variables

- `NODE_ENV`: Environment (development/production)
- `HEADLESS`: Run browser in headless mode (true/false)
- `SLOW_MO`: Slow down Puppeteer operations by milliseconds (for debugging)
- `TIMEOUT`: Default timeout in milliseconds for page operations
 - `DATABASE_URL`: Postgres connection URL used by Drizzle ORM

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

## Scheduler (hourly extract and download)

Start the scheduler to run two cron jobs:

- Extract: runs at the top of every hour (cron: `0 * * * *`)
- Download worker: runs 10 minutes after every hour (cron: `10 * * * *`)

```bash
npm run start:scheduler
```

Manual download worker run:

```bash
npm run run:download
```

Configuration via `.env`:

- `TZ` timezone for cron (default `UTC`)
- `DOWNLOAD_BATCH_SIZE` number of video parts to claim per run (default 5)
- `DOWNLOAD_CONCURRENCY` segments concurrency per video (default 4)
- `CATEGORY_LIMIT` optional limit on categories processed by extractor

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

### Docker Deployment

1. Build the Docker image: `docker-compose build`
2. Run the container: `docker-compose up -d`
3. View logs: `docker-compose logs -f`

## License

MIT
