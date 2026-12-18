#!/usr/bin/env bash
#
# Deja Propuestas de PMI funcionando en el servidor en un solo paso.
#
#   bash ~/Documents/rutaspmi/deploy/primera-vez.sh
#
# Qué hace:
#   1. Crea backend/.env para producción (solo pregunta la contraseña de
#      PostgreSQL) y comprueba que con ella se pueda entrar.
#   2. Crea la base rutas_pmi con su esquema (si ya existe con datos, no la toca).
#   3. Corre deploy/instalar.sh (servicio, frontend y nginx).
#   4. Carga los 570 municipios de Oaxaca.
#
# La base queda vacía: PMI, propuestas y capas se cargan desde el sistema.
#
# (Opcional: si se le pasa una copia de otra base —un .sql o un .dump de
# pg_dump—, la restaura en vez de crear la base vacía.)

set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DUMP="${1:-}"
ENV="$REPO/backend/.env"

pregunta() { local r; read -rp "$1 (s/n) " r; [[ "$r" =~ ^[sS] ]]; }
valor() { grep -E "^$1=" "$ENV" | head -1 | cut -d= -f2-; }

echo "Repositorio : $REPO"
echo

# ================= 1. El .env =================
echo "== 1. Configuración (backend/.env) =="
if [[ -f "$ENV" ]]; then
  echo "  ya existe; se usa tal cual"
else
  read -rsp "  Contraseña del usuario postgres de PostgreSQL en ESTE servidor: " PASS
  echo
  IP="$(hostname -I | awk '{print $1}')"
  # Línea por línea (y no con sed) para que la contraseña pueda llevar cualquier carácter.
  while IFS= read -r linea || [[ -n "$linea" ]]; do
    case "$linea" in
      NODE_ENV=*)    echo "NODE_ENV=production" ;;
      DB_HOST=*)     echo "DB_HOST=localhost" ;;
      DB_NAME=*)     echo "DB_NAME=rutas_pmi" ;;
      DB_USER=*)     echo "DB_USER=postgres" ;;
      DB_PASSWORD=*) echo "DB_PASSWORD=$PASS" ;;
      TRUST_PROXY=*) echo "TRUST_PROXY=1" ;;
      CORS_ORIGIN=*) echo "CORS_ORIGIN=http://$IP:81" ;;
      *)             echo "$linea" ;;
    esac
  done < "$REPO/backend/.env.example" > "$ENV"
  chmod 600 "$ENV"
  echo "  creado (producción, TRUST_PROXY=1, CORS_ORIGIN=http://$IP:81)"
fi

DB_NAME="$(valor DB_NAME)"; DB_USER="$(valor DB_USER)"; DB_PASS="$(valor DB_PASSWORD)"
DB_HOST="$(valor DB_HOST)"; DB_PORT="$(valor DB_PORT)"
DB_NAME="${DB_NAME:-rutas_pmi}"; DB_HOST="${DB_HOST:-localhost}"; DB_PORT="${DB_PORT:-5432}"

# ¿Entra el backend con esa contraseña? Si no, se ofrece ponérsela a postgres.
if PGPASSWORD="$DB_PASS" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d postgres -tAc "SELECT 1" > /dev/null 2>&1; then
  echo "  conexión a PostgreSQL correcta"
else
  echo "  ! Con esa contraseña no se puede entrar como '$DB_USER'."
  if [[ "$DB_USER" == "postgres" ]] && pregunta "  ¿Le pongo esa contraseña al usuario postgres?"; then
    ESC="${DB_PASS//\'/\'\'}"
    sudo -u postgres psql -qc "ALTER USER postgres PASSWORD '$ESC';"
    PGPASSWORD="$DB_PASS" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d postgres -tAc "SELECT 1" > /dev/null
    echo "  listo: contraseña asignada y conexión correcta"
  else
    echo "  Corrige DB_USER / DB_PASSWORD en $ENV y vuelve a correr este script."
    exit 1
  fi
fi

# ================= 2. Base de datos =================
echo
echo "== 2. Base de datos ($DB_NAME) =="
EXISTE="$(sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'")"
CON_DATOS=""
if [[ "$EXISTE" == "1" ]]; then
  CON_DATOS="$(sudo -u postgres psql -d "$DB_NAME" -tAc "SELECT 1 FROM information_schema.tables WHERE table_name='propuesta'" || true)"
fi
SEMBRAR_MUNICIPIOS=0

if [[ -n "$DUMP" && -f "$DUMP" ]]; then
  echo "  copia encontrada: $DUMP ($(du -h "$DUMP" | cut -f1))"

  BINARIA=0
  [[ "$DUMP" == *.dump ]] && BINARIA=1
  # Una copia binaria (.dump) solo entra en un PostgreSQL igual o más nuevo
  # que el de origen; la .sql (la que saca enviar-base.ps1) entra en cualquiera.
  if [[ $BINARIA -eq 1 ]]; then
    ORIGEN="$(pg_restore -l "$DUMP" | grep -oP 'Dumped from database version: \K[0-9]+' | head -1 || true)"
    DESTINO="$(sudo -u postgres psql -tAc "SHOW server_version_num" | cut -c1-2)"
    echo "  PostgreSQL: copia $ORIGEN, servidor $DESTINO"
    if [[ -n "$ORIGEN" && "$DESTINO" -lt "$ORIGEN" ]]; then
      echo "  ERROR: el PostgreSQL del servidor ($DESTINO) es más viejo que el de la copia ($ORIGEN)."
      echo "  Saca la copia como .sql con deploy/enviar-base.ps1 (entra en cualquier versión)."
      exit 1
    fi
  fi

  if [[ -n "$CON_DATOS" ]]; then
    echo "  ! La base '$DB_NAME' YA EXISTE y tiene tablas."
    if ! pregunta "  ¿La borro y la reemplazo con la copia?"; then
      echo "  Se deja la base como está."
      DUMP=""
    fi
  fi

  if [[ -n "$DUMP" ]]; then
    sudo systemctl stop rutaspmi-backend 2> /dev/null || true
    # postgres no puede leer la carpeta personal de otro usuario: pasa por /tmp.
    TMP="/tmp/rutaspmi_copia"
    cp "$DUMP" "$TMP" && chmod 644 "$TMP"
    sudo -u postgres dropdb --if-exists "$DB_NAME"
    sudo -u postgres createdb "$DB_NAME"
    echo "  restaurando…"
    if [[ $BINARIA -eq 1 ]]; then
      sudo -u postgres pg_restore -d "$DB_NAME" --no-owner --role=postgres "$TMP" \
        || echo "  ! pg_restore reportó avisos (arriba). Si los conteos del final están bien, se pueden ignorar."
    else
      # Una copia de un PostgreSQL más nuevo puede traer algún SET que este no
      # conoce (p. ej. transaction_timeout de la 17): ese aviso es inofensivo.
      sudo -u postgres psql -q -d "$DB_NAME" -f "$TMP" 2>&1 | grep -v "transaction_timeout" || true
    fi
    rm -f "$TMP"
    echo "  copia restaurada"
  fi
elif [[ -z "$CON_DATOS" ]]; then
  echo "  se crea la base vacía con su esquema"
  [[ "$EXISTE" == "1" ]] || sudo -u postgres createdb "$DB_NAME"
  cp "$REPO/context/esquema.sql" /tmp/rutaspmi_esquema.sql && chmod 644 /tmp/rutaspmi_esquema.sql
  sudo -u postgres psql -q -v ON_ERROR_STOP=1 -d "$DB_NAME" -f /tmp/rutaspmi_esquema.sql
  rm -f /tmp/rutaspmi_esquema.sql
  SEMBRAR_MUNICIPIOS=1
  echo "  esquema creado"
else
  echo "  la base ya existe con datos: se deja como está"
fi

# Si el backend no entra como postgres, que al menos sea dueño de lo restaurado.
if [[ "$DB_USER" != "postgres" ]]; then
  sudo -u postgres psql -qc "ALTER DATABASE \"$DB_NAME\" OWNER TO \"$DB_USER\";"
  sudo -u postgres psql -q -d "$DB_NAME" -c "REASSIGN OWNED BY postgres TO \"$DB_USER\";" || true
fi

# ================= 3. Instalar =================
echo
echo "== 3. Instalación (servicio, frontend, nginx) =="
chmod +x "$REPO"/deploy/*.sh
"$REPO/deploy/instalar.sh"

if [[ $SEMBRAR_MUNICIPIOS -eq 1 ]]; then
  echo
  echo "== Municipios de Oaxaca =="
  (cd "$REPO/backend" && pnpm seed:municipios)
fi

# ================= 4. Resumen =================
echo
echo "== Datos en el servidor =="
sudo -u postgres psql -d "$DB_NAME" -c "SELECT (SELECT COUNT(*) FROM municipio) AS municipios, (SELECT COUNT(*) FROM pmi_base) AS pmi, (SELECT COUNT(*) FROM propuesta) AS propuestas, (SELECT COUNT(*) FROM capa) AS capas;"
IP="$(hostname -I | awk '{print $1}')"
echo "Listo. Entra desde otra PC a  http://$IP:81"
echo "Si no abre y el firewall está activo:  sudo ufw allow 81/tcp"
