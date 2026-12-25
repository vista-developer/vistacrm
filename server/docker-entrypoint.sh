#!/bin/sh
# Applies pending migrations (never reset, never push), then starts the API.
# Set RUN_MIGRATIONS=false to skip, e.g. when restoring a database by hand.
set -e

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "[entrypoint] prisma migrate deploy"
  npx prisma migrate deploy
fi

echo "[entrypoint] starting the API"
exec node dist/main.js
