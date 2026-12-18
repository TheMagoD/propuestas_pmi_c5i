# Despliegue en el servidor

Una **máquina virtual con Ubuntu Server** propia (no la de monitoreoc5). Las
PCs entran por el **puerto 81** (el 80 lo usa otro sitio de la misma VM y no se toca).

```
           red del C5
               │
               ▼
       ┌───────────────┐
       │  nginx :81    │  sirve el frontend (dist/) y reenvía /api
       └───────┬───────┘
               │ 127.0.0.1:4100
       ┌───────▼───────┐
       │   backend     │  systemd: rutaspmi-backend
       └───────┬───────┘
               │ 127.0.0.1:5432
       ┌───────▼───────┐
       │  PostgreSQL   │  base: rutas_pmi
       └───────────────┘
```

Se da por hecho que en la VM ya están **Node 22+, pnpm, PostgreSQL, nginx y
git**. En este archivo `<repo>` es la carpeta donde se clona, por ejemplo
`~/Documents/rutaspmi`.

---

## Rápido (todo en el servidor)

```bash
cd ~/Documents && git clone https://github.com/videovigilanciac866-afk/propuesta_pmi.git rutaspmi
bash ~/Documents/rutaspmi/deploy/primera-vez.sh
```

Solo pregunta la **contraseña de PostgreSQL** del servidor. Crea el `.env` de
producción, la base `rutas_pmi` con su esquema, carga los **570 municipios
de Oaxaca**, instala el servicio, compila el frontend y configura nginx. La
base queda vacía: los PMI, propuestas y capas se cargan desde el propio
sistema (Importar PMI, Cargar KMZ, Capas).

Lo que sigue explica cada paso por si algo falla.

---

## Primera instalación (paso a paso)

### 1. Clonar

```bash
cd ~/Documents
git clone https://github.com/videovigilanciac866-afk/propuesta_pmi.git rutaspmi
chmod +x rutaspmi/deploy/*.sh
```

### 2. Base de datos

Hay dos caminos. **Elige uno**, no los dos.

**A. Traer la base con la que ya se ha trabajado** (PMI, propuestas con su
historial, capas KMZ, trazos y municipios). Es lo normal.

En la PC donde está hoy (Windows, en PowerShell):

```powershell
& "C:\Program Files\PostgreSQL\<versión>\bin\pg_dump.exe" -U postgres -d rutas_pmi -Fc -f rutas_pmi.dump
```

Cópialo al servidor (`scp`, USB, carpeta compartida) y ahí:

```bash
# El usuario postgres no puede leer tu carpeta personal: el archivo pasa por /tmp.
cp ~/rutas_pmi.dump /tmp/ && chmod 644 /tmp/rutas_pmi.dump

sudo -u postgres createdb rutas_pmi
sudo -u postgres pg_restore -d rutas_pmi --no-owner --role=postgres /tmp/rutas_pmi.dump

# Comprobar que llegaron los datos
sudo -u postgres psql -d rutas_pmi -c "SELECT (SELECT COUNT(*) FROM municipio) AS municipios, (SELECT COUNT(*) FROM pmi_base) AS pmi, (SELECT COUNT(*) FROM propuesta) AS propuestas;"
```

La versión de PostgreSQL del servidor tiene que ser **igual o mayor** que la
de la PC de origen (`psql --version` en los dos lados). Sobre una base
restaurada **no** se corre `esquema.sql` ni `seed:municipios`: ya vienen.

**B. Empezar en blanco:**

```bash
sudo -u postgres createdb rutas_pmi
sudo -u postgres psql -d rutas_pmi -f ~/Documents/rutaspmi/context/esquema.sql
# después del paso 3:  cd backend && pnpm seed:municipios
```

y luego, ya con el sistema arriba, importar los PMI desde **Importar PMI**
con el `.json` que exporta monitoreoc5.

### 3. El `.env` del backend

```bash
cd ~/Documents/rutaspmi/backend
cp .env.example .env
nano .env
```

| Variable | Valor en el servidor |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | `4100` (nginx lo busca ahí) |
| `DB_HOST` / `DB_PORT` / `DB_NAME` | `localhost` / `5432` / `rutas_pmi` |
| `DB_USER` / `DB_PASSWORD` | el usuario de PostgreSQL y su contraseña |
| `TRUST_PROXY` | **`1`** — sin esto el límite de peticiones lo consume la sala entera junta |
| `CORS_ORIGIN` | `http://<IP-del-servidor>:81` (con nginx todo sale del mismo origen; no estorba) |
| `IMPORTACION_MAX_MB` | `30` (nginx acepta hasta 40) |

### 4. Instalar todo

```bash
~/Documents/rutaspmi/deploy/instalar.sh
```

Hace, en orden: dependencias del backend + `db:check`, el servicio
**systemd** (con tu usuario y ruta reales), el build del frontend con
`VITE_API_URL=/api`, lo copia a `/var/www/rutaspmi`, instala el sitio de
**nginx** y comprueba que todo responda. Se puede volver a correr sin daño.

Si elegiste el camino **B**, ahora: `cd ~/Documents/rutaspmi/backend && pnpm seed:municipios`.

### 5. Abrir el puerto y probar

```bash
sudo ufw allow 81/tcp          # si el firewall está activo
curl http://127.0.0.1:81/health   # en el servidor
```

Desde otra PC: `http://<IP-del-servidor>:81`.

---

## Actualizar

En tu PC: subir los cambios a GitHub (`git push`). En el servidor:

```bash
~/Documents/rutaspmi/deploy/actualizar.sh
```

Hace `git pull`, reinstala dependencias, `db:check`, reinicia el backend,
recompila el frontend, lo copia a donde sirve nginx y comprueba que lo
servido sea lo recién compilado. Al terminar, en el navegador: **Ctrl+Shift+R**.

`deploy/actualizar.sh --sin-pull` despliega lo que ya esté en el disco.

Si una versión trae tablas nuevas (por ejemplo `limite_municipio`, la de los
límites de PMI por año), `db:check` las crea solo dentro de `actualizar.sh`,
sin tocar los datos que ya existen.

### Si se actualizan los límites municipales

Si un cambio trae un `backend/src/data/oaxaca-municipios.json` nuevo, después
de `actualizar.sh`:

```bash
cd ~/Documents/rutaspmi/backend
pnpm seed:municipios
pnpm municipios:recalcular            # revisa qué cambiaría
pnpm municipios:recalcular --aplicar
```

El mapa toma los límites nuevos solo (sin reiniciar ni borrar caché).

---

## Respaldo

```bash
sudo -u postgres pg_dump -Fc rutas_pmi > ~/rutas_pmi_$(date +%F).dump
```

Para hacerlo diario a las 2 a. m. (`sudo crontab -e`):

```
0 2 * * * sudo -u postgres pg_dump -Fc rutas_pmi > /var/backups/rutas_pmi_$(date +\%F).dump && find /var/backups -name 'rutas_pmi_*.dump' -mtime +30 -delete
```

---

## Cuando algo no funciona

| Síntoma | Dónde mirar |
| --- | --- |
| No abre desde otra PC | `sudo ufw status` (¿el 81?) y que la VM esté en **adaptador puente**, no NAT |
| Abre pero no carga datos | El build apunta a `localhost`: corre `deploy/actualizar.sh --sin-pull` (corrige `VITE_API_URL=/api`) |
| El mapa sale gris, sin calles | Las PCs necesitan **internet**: las calles y el satélite vienen de los servidores de Esri y OpenStreetMap |
| Recargar en /propuestas da 404 | Falta el `try_files ... /index.html` (usa `deploy/nginx-rutaspmi.conf`) |
| Importar un KMZ grande da 413 | `client_max_body_size` de nginx o `IMPORTACION_MAX_MB` del `.env` |
| "Demasiadas peticiones" | Falta `TRUST_PROXY=1` en el `.env` |
| El backend no arranca | `sudo journalctl -u rutaspmi-backend -n 50` |
| `$'\r': command not found` al correr un script | El script se guardó con saltos de Windows: `sed -i 's/\r$//' deploy/*.sh` |

**Sin login:** cualquiera que llegue a la IP puede usar todo. En la red del
C5 conviene limitar quién llega (firewall o VLAN) o volver a añadir
autenticación.
