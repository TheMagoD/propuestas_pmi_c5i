# Origen de los límites municipales

`oaxaca-municipios.json` es un GeoJSON (FeatureCollection, WGS84) con los
**570 municipios de Oaxaca** y sus polígonos, tomado del **Marco
Geoestadístico del INEGI, versión diciembre de 2025**, directo del servicio
oficial:

    https://gaia.inegi.org.mx/wscatgeo/v2/geo/mgem/20

(El servicio entrega EPSG:6365 —ITRF2008 geográficas—, que para este uso es
igual a WGS84: la diferencia es de centímetros.)

## Simplificación

El original trae ~292 000 vértices (8 MB). Se simplificó con
Douglas-Peucker a **10 m de tolerancia** (~137 000 vértices, ~3 MB)
**conservando la topología**: los municipios vecinos comparten exactamente
el mismo borde, así que no quedan huecos ni encimados entre ellos.

Validación (10 694 puntos de prueba dentro de Oaxaca, incluida una malla
densa en la zona metropolitana): 0 puntos sin municipio, 0 en dos
municipios a la vez y 5 en otro municipio, todos a menos de 10 m de un
borde.

> El archivo anterior (un espejo de terceros del MG 2023, simplificado por
> municipio por separado) dejaba huecos de cientos de metros entre
> vecinos: con la misma prueba, 15 puntos quedaban sin municipio y 215 en
> otro municipio.

Propiedades de cada feature: `CVEGEO` (5 dígitos, entidad + municipio),
`CVE_ENT` (`20`), `CVE_MUN`, `NOMGEO`, `NOM_ENT`.

`CVEGEO` coincide con la `clave_inegi` de la tabla `municipio` de monitoreoc5,
así que los dos sistemas hablan del mismo municipio con la misma clave.

## Para actualizarlo

1. Descargar `https://gaia.inegi.org.mx/wscatgeo/v2/geo/mgem/20`.
2. Simplificar conservando topología (mapshaper `-simplify dp interval=10`
   o equivalente) y dejar las propiedades de arriba.
3. `pnpm seed:municipios` y luego `pnpm municipios:recalcular --aplicar`.

Además, `localizarMunicipio` asigna el municipio más cercano a un punto que
no cae en ningún polígono pero está a menos de 1 km de uno (orillas del
estado); más lejos, el punto se considera fuera de Oaxaca.
