# syntax=docker/dockerfile:1

FROM node:20-alpine AS base
WORKDIR /app
RUN apk add --no-cache openssl libc6-compat

# ---------------------------------------------------------------------------
FROM base AS deps
COPY package.json package-lock.json ./
# --ignore-scripts: no prisma/schema.prisma yet, generated explicitly below
# once the full source is copied into the builder stage.
RUN npm ci --ignore-scripts

# ---------------------------------------------------------------------------
FROM base AS prod-deps
COPY package.json package-lock.json ./
# --ignore-scripts: no prisma/schema.prisma in this stage yet, the generated
# client is copied from the builder stage below instead.
RUN npm ci --omit=dev --ignore-scripts

# ---------------------------------------------------------------------------
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate
RUN npm run build

# ---------------------------------------------------------------------------
FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 secureshare \
    && adduser --system --uid 1001 --ingroup secureshare secureshare

# --chown sur chaque COPY (pas un `RUN chown -R` a posteriori) : Prisma a
# besoin d'écrire dans node_modules/@prisma/engines au démarrage
# (`migrate deploy`), et l'utilisateur non-root doit donc posséder tout
# /app, pas seulement storage/.next.
COPY --from=prod-deps --chown=secureshare:secureshare /app/node_modules ./node_modules
COPY --from=builder --chown=secureshare:secureshare /app/.next ./.next
COPY --from=builder --chown=secureshare:secureshare /app/public ./public
COPY --from=builder --chown=secureshare:secureshare /app/next.config.ts ./next.config.ts
COPY --from=builder --chown=secureshare:secureshare /app/tsconfig.json ./tsconfig.json
COPY --from=builder --chown=secureshare:secureshare /app/package.json ./package.json
# prisma.config.ts (racine du projet, PAS dans prisma/) fournit datasource.url
# à `prisma migrate deploy` au démarrage — sans lui, Prisma ne trouve la
# variable DATABASE_URL nulle part.
COPY --from=builder --chown=secureshare:secureshare /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder --chown=secureshare:secureshare /app/prisma ./prisma
# lib/ complet (pas seulement lib/generated) : prisma/seed.ts importe
# lib/crypto.ts et lib/db.ts, exécutés via tsx (voir `npm run db:seed`).
COPY --from=builder --chown=secureshare:secureshare /app/lib ./lib

RUN mkdir -p /app/storage && chown -R secureshare:secureshare /app/storage

USER secureshare
EXPOSE 3000

CMD ["sh", "-c", "npx prisma migrate deploy && npm run start"]
