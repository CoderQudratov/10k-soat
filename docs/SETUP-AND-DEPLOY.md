# 10K SOAT — Setup, Database & Deployment Guide

## 1. Prerequisites

- **Node.js**: `>= 20.19.0` (verified on `v20.20.0`)
- **pnpm**: `10.x` (`corepack enable` or `npm i -g pnpm@10.32.1`)
- **PostgreSQL**: `16+` locally, or a **Neon PostgreSQL** project

---

## 2. Environment Setup

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Generate strong 32+ byte JWT secrets:
   ```bash
   node -e "console.log('JWT_ACCESS_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
   node -e "console.log('JWT_REFRESH_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
   ```
3. Configure `DATABASE_URL` and `DIRECT_URL`:
   - **Local PostgreSQL:**
     ```env
     DATABASE_URL=postgresql://tenk_soat:tenk_soat_dev_pass@localhost:5432/tenk_soat_dev
     DIRECT_URL=postgresql://tenk_soat:tenk_soat_dev_pass@localhost:5432/tenk_soat_dev
     ```
   - **Neon PostgreSQL (Production / Staging):**
     - `DATABASE_URL`: Use the **pooled** (`-pooler`) connection string for runtime query traffic.
     - `DIRECT_URL`: Use the **direct (unpooled)** connection string for Prisma migrations and `pg_dump`.

---

## 3. Install, Migrate, Seed & Build

```bash
# Install all workspace dependencies
pnpm install

# Generate Prisma Client & build shared packages
pnpm db:generate
pnpm --filter @10k-soat/contracts build
pnpm --filter @10k-soat/domain build
pnpm --filter @10k-soat/database build

# Apply PostgreSQL migrations
pnpm db:migrate

# Seed curated skill categories, skills, and achievements
pnpm db:seed

# Build all applications & packages
pnpm build
```

---

## 4. Running Locally

```bash
# Backend API (http://localhost:3001, Swagger at http://localhost:3001/docs)
pnpm --filter @10k-soat/api start:dev

# Web Verification Shell (http://localhost:3000)
pnpm --filter @10k-soat/web dev

# Mobile Verification Shell (Expo)
pnpm --filter @10k-soat/mobile start
```

---

## 5. Verification & Tests

```bash
# Unit tests (domain, api-client, api services)
pnpm test

# End-to-end tests against real PostgreSQL (tenk_soat_test)
pnpm --filter @10k-soat/api test:e2e

# Typecheck & Lint across all workspaces
pnpm typecheck
pnpm lint
```

---

## 6. Production Deployment Checklist

- **API (`apps/api`)**:
  - Run `prisma migrate deploy` against `DIRECT_URL` before rolling new containers.
  - Set `NODE_ENV=production`, `TRUST_PROXY=1` (behind reverse proxy/LB), strict `CORS_ORIGINS`, `SENTRY_DSN`, and `REDIS_URL` (if running >1 replica).
  - Configure `EMAIL_PROVIDER=resend` (with `RESEND_API_KEY`) or `smtp` for email verification & password resets.
  - Configure `PUSH_PROVIDER=expo` (with `EXPO_ACCESS_TOKEN`) for mobile push delivery.
- **Web (`apps/web`)**: Deploy to Vercel/Node with `NEXT_PUBLIC_API_URL` pointing to your public API `/api/v1`.
- **Mobile (`apps/mobile`)**: Configure `EXPO_PUBLIC_API_URL` and build via EAS (`eas build`).
