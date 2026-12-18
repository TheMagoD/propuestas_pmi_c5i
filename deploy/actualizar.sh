#!/usr/bin/env bash
#
# Actualiza Propuestas de PMI en el servidor después de subir cambios a GitHub.
#
#   deploy/actualizar.sh              trae los cambios (git pull) y despliega todo
#   deploy/actualizar.sh --sin-pull   usa lo que ya está en el disco
#
# El frontend es un build estático: `git pull` trae el código fuente, pero
# nginx sigue sirviendo el JavaScript compilado de antes. Hay que recompilar Y
# copiar; este script hace las dos cosas y comprueba que quedó bien.
#
# Pide sudo para copiar a /var/www y reiniciar el servicio.

set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVICIO="rutaspmi-backend"

PUERTO=81
# El root del sitio de ESTE sistema: en la VM hay otro sitio (puerto 80) y su
# carpeta no se debe tocar.
WEB="$(grep -hoP '^\s*root\s+\K[^;]+' /etc/nginx/sites-enabled/rutaspmi 2>/dev/null | head -1 || true)"
if [[ -z "$WEB" ]]; then
  echo "No pude leer el 'root' de /etc/nginx/sites-enabled/rutaspmi."
  echo "¿Ya corriste deploy/instalar.sh?"
  exit 1
fi

echo "Repositorio : $REPO"
echo "nginx sirve : $WEB"

if [[ "${1:-}" != "--sin-pull" ]]; then
  echo
  echo "== git pull =="
  git -C "$REPO" pull --ff-only
  git -C "$REPO" log --oneline -1
fi

# ---------- Backend ----------
echo
echo "== backend =="
cd "$REPO/backend"
pnpm install --prefer-offline

# Antes de reiniciar: si al esquema le falta algo, mejor saberlo aquí.
pnpm db:check

sudo systemctl restart "$SERVICIO"
sleep 3
if curl -fsS -m 5 http://127.0.0.1:4100/health > /dev/null; then
  echo "  backend respondiendo"
else
  echo "  ERROR: el backend no responde. Mira:  sudo journalctl -u $SERVICIO -n 50"
  exit 1
fi

# ---------- Frontend ----------
echo
echo "== frontend =="
cd "$REPO/frontend"
if ! grep -qs "^VITE_API_URL=/api$" .env; then
  echo "  ! .env no tenía VITE_API_URL=/api — se corrige"
  echo "VITE_API_URL=/api" > .env
fi
pnpm install --prefer-offline
pnpm build

# Se vacía antes de copiar: los assets llevan hash en el nombre y, si no, se
# acumulan los de todas las versiones anteriores.
sudo mkdir -p "$WEB"
sudo find "$WEB" -mindepth 1 -delete
sudo cp -r dist/. "$WEB/"

# ---------- Comprobación ----------
echo
echo "== comprobación =="
curl -fsS -m 5 http://127.0.0.1:$PUERTO/health && echo
if diff -q <(ls dist/assets) <(ls "$WEB/assets") > /dev/null 2>&1; then
  echo "  lo servido coincide con lo compilado"
else
  echo "  ! OJO: $WEB/assets no coincide con dist/assets"
fi
if grep -rql "localhost:4100" "$WEB/assets" 2>/dev/null; then
  echo "  ! OJO: el build apunta a localhost:4100. Revisa frontend/.env"
else
  echo "  build correcto (no apunta a localhost)"
fi

echo
echo "LISTO. En el navegador: Ctrl+Shift+R para saltarse la caché."
