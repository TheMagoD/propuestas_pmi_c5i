#!/usr/bin/env bash
#
# Primera instalación de Propuestas de PMI en el servidor (Ubuntu Server).
# Supone que ya están instalados Node, pnpm, PostgreSQL y nginx, y que la
# base ya existe y tiene el esquema (ver deploy/README.md, pasos 1 y 2).
#
#   deploy/instalar.sh
#
# Qué hace:
#   1. Instala dependencias del backend y comprueba la base (db:check).
#   2. Instala el servicio systemd con el usuario y la ruta reales.
#   3. Compila el frontend con VITE_API_URL=/api y lo copia a /var/www/rutaspmi.
#   4. Instala el sitio de nginx y lo recarga.
#   5. Comprueba que todo responda.
#
# Se puede volver a correr sin daño. Pide sudo para systemd, nginx y /var/www.

set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
USUARIO="$(id -un)"
SERVICIO="rutaspmi-backend"
WEB="/var/www/rutaspmi"
# Puerto de nginx para este sistema: el 80 lo usa otro sitio de la VM.
PUERTO=81

echo "Repositorio : $REPO"
echo "Usuario     : $USUARIO"
echo

if [[ ! -f "$REPO/backend/.env" ]]; then
  echo "Falta backend/.env. Créalo primero:"
  echo "  cp $REPO/backend/.env.example $REPO/backend/.env && nano $REPO/backend/.env"
  echo "(ver \"El .env\" en deploy/README.md)"
  exit 1
fi

# ---------- Backend ----------
echo "== backend =="
cd "$REPO/backend"
pnpm install --prefer-offline
pnpm db:check

echo
echo "== servicio systemd =="
sed -e "s|__USUARIO__|$USUARIO|g" -e "s|__REPO__|$REPO|g" \
  "$REPO/deploy/$SERVICIO.service" | sudo tee "/etc/systemd/system/$SERVICIO.service" > /dev/null
sudo systemctl daemon-reload
sudo systemctl enable "$SERVICIO" > /dev/null
sudo systemctl restart "$SERVICIO"

sleep 3
if curl -fsS -m 5 http://127.0.0.1:4100/health > /dev/null; then
  echo "  backend respondiendo en 127.0.0.1:4100"
else
  echo "  ERROR: el backend no responde. Mira:  sudo journalctl -u $SERVICIO -n 50"
  exit 1
fi

# ---------- Frontend ----------
echo
echo "== frontend =="
cd "$REPO/frontend"
# /api (mismo origen): con localhost el sistema funcionaría en el servidor y
# fallaría desde cualquier otra PC.
echo "VITE_API_URL=/api" > .env
pnpm install --prefer-offline
pnpm build

sudo mkdir -p "$WEB"
sudo find "$WEB" -mindepth 1 -delete
sudo cp -r dist/. "$WEB/"

# ---------- nginx ----------
echo
echo "== nginx =="
# Si otro sitio ya usa este puerto, nginx no arrancaría: mejor decir cuál es.
OTROS="$(grep -rlE "listen[[:space:]]+(\[::\]:)?$PUERTO([^0-9]|$)" /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ 2>/dev/null | grep -v '/rutaspmi$' || true)"
if [[ -n "$OTROS" ]]; then
  echo "  ! Otro sitio de nginx ya usa el puerto $PUERTO:"
  echo "$OTROS" | sed 's/^/      /'
  echo "  Cambia el puerto en deploy/nginx-rutaspmi.conf y PUERTO en deploy/*.sh."
  exit 1
fi

sudo cp "$REPO/deploy/nginx-rutaspmi.conf" /etc/nginx/sites-available/rutaspmi
sudo ln -sf /etc/nginx/sites-available/rutaspmi /etc/nginx/sites-enabled/rutaspmi
# Los demás sitios (el del puerto 80) no se tocan.
sudo nginx -t
sudo systemctl reload nginx

# ---------- Comprobación ----------
echo
echo "== comprobación =="
curl -fsS -m 5 http://127.0.0.1:$PUERTO/health && echo
curl -fsS -m 5 -o /dev/null -w "  página principal: %{http_code}\n" http://127.0.0.1:$PUERTO/
if grep -rql "localhost:4100" "$WEB/assets" 2>/dev/null; then
  echo "  ! OJO: el build apunta a localhost:4100. Revisa frontend/.env"
else
  echo "  build correcto (no apunta a localhost)"
fi

IP="$(hostname -I | awk '{print $1}')"
echo
echo "LISTO. Desde otra PC:  http://$IP:$PUERTO"
echo "Si no abre: sudo ufw allow $PUERTO/tcp  (y que la VM esté en adaptador puente)."
