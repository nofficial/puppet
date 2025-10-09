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

# Install browser for Puppeteer with ARM64 compatibility
RUN apt-get update && apt-get install -y wget gnupg ca-certificates curl ffmpeg --no-install-recommends && \
    ARCH=$(dpkg --print-architecture) && \
    if [ "$ARCH" = "arm64" ]; then \
        echo "ARM64 architecture detected - using Chromium instead of Chrome"; \
        apt-get update; \
        apt-get install -y --no-install-recommends chromium fonts-ipafont-gothic fonts-wqy-zenhei fonts-thai-tlwg fonts-khmeros fonts-kacst fonts-freefont-ttf dbus dbus-x11; \
    else \
        echo "AMD64 architecture detected - using Google Chrome"; \
        wget -q -O - https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor -o /usr/share/keyrings/googlechrome-linux-keyring.gpg; \
        echo "deb [arch=amd64 signed-by=/usr/share/keyrings/googlechrome-linux-keyring.gpg] http://dl.google.com/linux/chrome/deb/ stable main" | tee /etc/apt/sources.list.d/google.list; \
        apt-get update; \
        apt-get install -y --no-install-recommends google-chrome-stable fonts-ipafont-gothic fonts-wqy-zenhei fonts-thai-tlwg fonts-khmeros fonts-kacst fonts-freefont-ttf dbus dbus-x11; \
    fi && \
    rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true

# Set executable path based on architecture
RUN ARCH=$(dpkg --print-architecture) && \
    if [ "$ARCH" = "arm64" ]; then \
        echo "export PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium" >> ~/.bashrc; \
    else \
        echo "export PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome-stable" >> ~/.bashrc; \
    fi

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
