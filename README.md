# Puppeteer Demo

A Node.js project using Puppeteer for web automation tasks.

## Prerequisites

- Node.js 16+
- npm or yarn
- Docker (optional, for containerized deployment)
- Google Chrome or Chromium (for local development)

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
