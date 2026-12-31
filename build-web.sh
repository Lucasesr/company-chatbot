#!/usr/bin/env bash
# Interface estática. VITE_ADAPTER=mock (padrão, sem rede) gera dist-web/; http gera dist-http/ e usa VITE_API_BASE.
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v pnpm >/dev/null 2>&1; then corepack enable; fi
pnpm install --frozen-lockfile
export VITE_ADAPTER="${VITE_ADAPTER:-mock}" VITE_API_BASE="${VITE_API_BASE:-http://127.0.0.1:4750}"
pnpm exec vite build --config web/vite.config.ts
test -f "dist-$([ "$VITE_ADAPTER" = http ] && echo http || echo web)/index.html"
