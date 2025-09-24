# Web app image with Chrome for job spawning
FROM node:18-slim

# Install Chrome + ffmpeg for puppeteer jobs triggered from web API
RUN apt-get update && apt-get install -y \
    wget \
    gnupg \
    ca-certificates \
    curl \
    ffmpeg \
    --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

# Install Google Chrome Stable
RUN wget -q -O - https://dl-ssl.google.com/linux/linux_signing_key.pub | apt-key add - \
    && sh -c 'echo "deb [arch=amd64] http://dl.google.com/linux/chrome/deb/ stable main" >> /etc/apt/sources.list.d/google.list' \
    && apt-get update \
    && apt-get install -y google-chrome-stable --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome-stable

WORKDIR /app

# Install root deps (for extract/cleanup scripts spawned by web)
COPY package*.json ./
RUN npm ci --omit=dev || npm install --production

# Install web deps
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci --include=dev || npm install

# Copy the whole repo (so /app/src scripts exist)
WORKDIR /app
COPY . .

# Build Next.js
WORKDIR /app/web
RUN npm run build

EXPOSE 3000
CMD ["npm", "start"]
