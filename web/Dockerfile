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

# Install Google Chrome Stable using architecture-aware method
RUN apt-get update && apt-get install -y wget gnupg ca-certificates curl ffmpeg --no-install-recommends && \
    ARCH=$(dpkg --print-architecture) && \
    if [ "$ARCH" = "arm64" ]; then \
        echo "ARM64 architecture detected, using alternative Chrome installation"; \
        wget -q -O - https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor -o /usr/share/keyrings/googlechrome-linux-keyring.gpg; \
        echo "deb [arch=arm64 signed-by=/usr/share/keyrings/googlechrome-linux-keyring.gpg] http://dl.google.com/linux/chrome/deb/ stable main" | tee /etc/apt/sources.list.d/google.list; \
        apt-get update; \
        apt-get install -y google-chrome-stable --no-install-recommends || echo "Chrome not available for ARM64, will use Chromium instead"; \
    else \
        wget -q -O - https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor -o /usr/share/keyrings/googlechrome-linux-keyring.gpg; \
        echo "deb [arch=amd64 signed-by=/usr/share/keyrings/googlechrome-linux-keyring.gpg] http://dl.google.com/linux/chrome/deb/ stable main" | tee /etc/apt/sources.list.d/google.list; \
        apt-get update; \
        apt-get install -y google-chrome-stable --no-install-recommends; \
    fi && \
    apt-get install -y fonts-ipafont-gothic fonts-wqy-zenhei fonts-thai-tlwg fonts-khmeros fonts-kacst fonts-freefont-ttf dbus dbus-x11 --no-install-recommends && \
    rm -rf /var/lib/apt/lists/*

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
