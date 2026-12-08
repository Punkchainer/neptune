#!/usr/bin/env bash
# Neptune Client: instalador de un comando para Ubuntu/Debian.
#   curl -fsSL https://raw.githubusercontent.com/Punkchainer/neptune/main/install.sh | sudo bash
set -euo pipefail
REPO="${REPO:-https://github.com/Punkchainer/neptune}"
DIR="${DIR:-/opt/neptune}"
PORT="${PORT:-8080}"

[ "$(id -u)" -eq 0 ] || { echo "Ejecuta con sudo."; exit 1; }
echo "==> Neptune Client · open source"

if ! command -v docker >/dev/null 2>&1; then
  echo "==> Instalando Docker…"
  curl -fsSL https://get.docker.com | sh
fi
docker compose version >/dev/null 2>&1 || { echo "Falta 'docker compose'. Instálalo y repite."; exit 1; }
command -v git >/dev/null 2>&1 || { apt-get update -qq && apt-get install -y -qq git; }

if [ -d "$DIR/.git" ]; then
  echo "==> Actualizando $DIR…"
  git -C "$DIR" pull --ff-only
else
  echo "==> Descargando en $DIR…"
  git clone --depth 1 "$REPO" "$DIR"
fi
cd "$DIR"

if [ ! -f .env ]; then
  PASS="$(head -c 18 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 16)"
  printf 'PORT=%s\nDASHBOARD_PASSWORD=%s\n' "$PORT" "$PASS" > .env
  chmod 600 .env
fi
PORT="$(grep -E '^PORT=' .env | cut -d= -f2)"
PASS="$(grep -E '^DASHBOARD_PASSWORD=' .env | cut -d= -f2-)"

echo "==> Arrancando…"
docker compose up -d --build

if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
  ufw allow "$PORT"/tcp >/dev/null && echo "==> Puerto $PORT abierto en ufw"
fi

IP="$(curl -fsS4 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')"
cat <<MSG

  Listo. Neptune Client está en marcha (modo SIMULACIÓN, piloto automático).

  Panel:       http://$IP:$PORT
  Contraseña:  $PASS

  1. Entra al panel y, en Conexión, copia tu código de conexión (NEP-…).
  2. En la Plataforma › Configuración › Webhooks pulsa «Kit de Desarrollo»
     y pégalo.
  3. En Piloto automático elige % de la cuenta, apalancamiento, stop,
     take profit y break-even, y mira cómo opera.

MSG
