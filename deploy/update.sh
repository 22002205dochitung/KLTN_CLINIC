#!/usr/bin/env bash
# THCT Clinic – cập nhật code mới nhất trên VPS (GitHub Actions gọi script này sau mỗi lần push lên main).
# Chạy tay cũng được:  bash /var/www/thct-clinic/deploy/update.sh
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
BRANCH="${1:-main}"
# .env của host để ngoài thư mục code: repo có backend/.env của máy phát triển, kéo code về sẽ ghi đè
HOST_ENV="/etc/thct-clinic.env"

cd "$APP_DIR"
if [[ ! -f "$HOST_ENV" ]]; then
  cp backend/.env "$HOST_ENV"
  chmod 600 "$HOST_ENV"
  echo "Đã lưu cấu hình của host vào $HOST_ENV (từ nay sửa cấu hình ở file này)"
fi

echo "==> Lấy code mới nhất ($BRANCH)"
git fetch --prune origin "$BRANCH"
OLD="$(git rev-parse HEAD)"
git reset --hard "origin/$BRANCH"
NEW="$(git rev-parse HEAD)"
cp "$HOST_ENV" backend/.env
chmod 600 backend/.env
changed() { [[ "$OLD" == "$NEW" ]] || ! git diff --quiet "$OLD" "$NEW" -- "$@"; }

echo "==> Thư viện backend"
if changed backend/package.json backend/package-lock.json; then
  (cd backend && npm ci --omit=dev)
else
  echo "   không đổi – bỏ qua"
fi

echo "==> Build giao diện"
if changed frontend || [[ ! -f frontend/build/index.html ]]; then
  cd frontend
  if changed frontend/package.json frontend/package-lock.json || [[ ! -d node_modules ]]; then npm ci; fi
  GENERATE_SOURCEMAP=false npm run build
  cd "$APP_DIR"
else
  echo "   không đổi – bỏ qua"
fi

echo "==> Khởi động lại ứng dụng"
mkdir -p logs backend/storage/tts
pm2 startOrReload deploy/ecosystem.config.js --update-env
pm2 save >/dev/null

for i in $(seq 1 15); do
  if curl -fsS http://127.0.0.1:5000/api/health >/dev/null; then
    echo "✅ Đã cập nhật lên $(git log -1 --format='%h – %s')"
    exit 0
  fi
  sleep 2
done
echo "❌ Backend không chạy sau khi cập nhật – xem: pm2 logs thct-clinic --lines 50"
exit 1
