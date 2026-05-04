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

# Buat template .env — user tinggal isi nilainya dan upload ke Pterodactyl
cat > "$DEPLOY_DIR/.env" <<'EOF'
# ====================================================
# WAJIB DIISI — Salin file ini ke Pterodactyl
# Ganti nilai <...> dengan nilai yang sebenarnya
# ====================================================

TELEGRAM_BOT_TOKEN=<token dari @BotFather>
OWNER_ID=<Telegram ID kamu>
DATABASE_URL=<postgresql://... dari Neon/Supabase>
SESSION_SECRET=<string acak panjang>
PORT=3000
EOF

echo ""
echo "✅ Deploy package siap di: $DEPLOY_DIR"
echo ""
echo "📋 ISI FOLDER (upload SEMUA ke Pterodactyl):"
ls -lah "$DEPLOY_DIR"
echo ""
echo "⚙️  Pengaturan Startup Pterodactyl:"
echo "   MAIN_FILE    = index.js"
echo "   NODE_PACKAGES= (kosongkan)"
echo "   AUTO_UPDATE  = 0"
echo ""
echo "📝 CARA PAKAI .env (tanpa perlu isi Variables panel):"
echo "   1. Edit file .env di atas, isi semua nilai yang dibutuhkan"
echo "   2. Upload .env ke /home/container/.env di Pterodactyl"
echo "   3. Bot akan baca otomatis saat startup"
