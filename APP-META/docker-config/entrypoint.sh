#!/bin/sh
set -eu

if [ "${MIGRATE_ON_START:-false}" = "true" ]; then
  ./node_modules/.bin/prisma migrate deploy
fi

exec "$@"
