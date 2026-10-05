# Local development / testing image for the citation widget.
#
#   docker compose up dev              -> live-reload dev server   http://localhost:5173/citation-widget/
#   docker compose up preview          -> built UMD bundle         http://localhost:4173/citation-widget/
#   docker compose run --rm test       -> Playwright tests (Chromium + Firefox)
#
# Needs a valid pnpm-lock.yaml: installs are --frozen-lockfile, so a broken or
# out-of-date lockfile fails here, as it should in CI.

# Same Node major as .nvmrc / volta
ARG NODE_IMAGE=node:24-alpine
# Must match the @playwright/test version in package.json exactly
ARG PLAYWRIGHT_IMAGE=mcr.microsoft.com/playwright:v1.57.0-noble

# --- dependencies -------------------------------------------------------------
FROM ${NODE_IMAGE} AS deps
ENV HUSKY=0 \
    CI=true
RUN npm install -g pnpm@10 --no-fund --no-audit
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# --- dev server (source is bind-mounted by compose) ----------------------------
FROM deps AS dev
COPY . .
EXPOSE 5173
CMD ["pnpm", "exec", "vite", "serve", "--config", "vite.docker.config.ts"]

# --- production bundle, served exactly as dist/ will be published ----------------
FROM deps AS preview
COPY . .
RUN pnpm run build
EXPOSE 4173
CMD ["pnpm", "exec", "vite", "preview", "--host", "0.0.0.0", "--port", "4173", "--strictPort"]

# --- Playwright tests (image ships the browsers) --------------------------------
FROM ${PLAYWRIGHT_IMAGE} AS test
ENV HUSKY=0 \
    CI=true
RUN npm install -g pnpm@10 --no-fund --no-audit
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
# playwright.config.ts starts its own dev server (pnpm run start) on :5173
CMD ["pnpm", "exec", "playwright", "test"]
