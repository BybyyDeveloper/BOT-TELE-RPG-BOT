#!/usr/bin/env bash
# ============================================================
# make-deploy.sh
# Membuat paket deploy siap upload ke Pterodactyl
# Jalankan dari root monorepo:
#   bash artifacts/api-server/scripts/make-deploy.sh
# ============================================================
set -e

ARTIFACT_DIR="artifacts/api-server"
DEPLOY_DIR="$ARTIFACT_DIR/dist/deploy"

echo "🔨 Building bot..."
pnpm --filter @workspace/api-server run build

echo "📦 Menyiapkan folder deploy: $DEPLOY_DIR"
rm -rf "$DEPLOY_DIR"
mkdir -p "$DEPLOY_DIR"

# Salin bundle sebagai index.js
cp "$ARTIFACT_DIR/dist/index.mjs" "$DEPLOY_DIR/index.js"

# Buat package.json minimal (TANPA preinstall guard — penting untuk Pterodactyl)
cat > "$DEPLOY_DIR/package.json" <<'EOF'
{
  "name": "rpg-bot",
  "version": "1.0.0",
  "type": "module"
}
EOF

echo ""
echo "✅ Deploy package siap di: $DEPLOY_DIR"
echo ""
echo "📋 ISI FOLDER (upload semuanya ke Pterodactyl):"
ls -lh "$DEPLOY_DIR"
echo ""
echo "⚙️  Pengaturan Pterodactyl yang benar:"
echo "   MAIN_FILE    = index.js"
echo "   NODE_PACKAGES= (kosongkan)"
echo "   AUTO_UPDATE  = 0"
echo ""
echo "🌍 Environment Variables yang wajib di Pterodactyl:"
echo "   TELEGRAM_BOT_TOKEN = <token bot kamu>"
echo "   OWNER_ID           = <telegram ID kamu>"
echo "   DATABASE_URL       = <postgres connection string>"
echo "   SESSION_SECRET     = <random string panjang>"
