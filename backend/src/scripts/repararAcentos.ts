import type { Pool } from "pg";

/**
 * Repara acentos "rotos" que quedaron guardados en la base por archivos
 * cargados antes de que el sistema detectara la codificación:
 *
 *   "repeticiÃ³n" → "repetición", "MontaÃ±a" → "Montaña", "â€œ" → "“"
 *
 * Eso pasa cuando un texto UTF-8 se lee como Latin-1/Windows-1252. Se revierte
 * volviendo a juntar los bytes y leyéndolos como UTF-8. Solo se toca un
 * fragmento si la reversa da UTF-8 válido; lo demás se deja igual, así que es
 * seguro correrlo muchas veces (lo ya correcto no cambia).
 *
 * El "�" no tiene arreglo (el acento original se perdió al guardar): solo se
 * cuenta para avisar que hay que volver a cargar ese archivo.
 */

// Windows-1252 en 0x80–0x9F (lo demás de 0x00–0xFF es igual a Latin-1).
const CP1252: Record<string, number> = {
  "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "ˆ": 0x88, "‰": 0x89,
  "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95,
  "–": 0x96, "—": 0x97, "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f,
};
const CONT = "\\u0080-\\u00BF€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
// Inicio de secuencia UTF-8 (Ã, Â, â, ð…) seguido de 1 a 3 bytes de continuación.
const FRAGMENTO = new RegExp(`[\\u00C2-\\u00F4][${CONT}]{1,3}`, "g");
const DETECTA = new RegExp(`[\\u00C2-\\u00F4][${CONT}]`);
const utf8Estricto = new TextDecoder("utf-8", { fatal: true });

function aBytes(s: string): number[] | null {
  const bytes: number[] = [];
  for (const c of s) {
    const code = c.codePointAt(0)!;
    if (code <= 0xff) bytes.push(code);
    else if (CP1252[c] !== undefined) bytes.push(CP1252[c]);
    else return null;
  }
  return bytes;
}

export function repararTexto(s: string): string {
  if (!DETECTA.test(s)) return s;
  return s.replace(FRAGMENTO, (frag) => {
    const bytes = aBytes(frag);
    if (!bytes) return frag;
    try {
      return utf8Estricto.decode(Uint8Array.from(bytes));
    } catch {
      return frag;
    }
  });
}

export async function repararAcentos(pool: Pool): Promise<{ corregidos: number; perdidos: { donde: string; n: number }[] }> {
  const { rows: columnas } = await pool.query(
    `SELECT c.table_name, c.column_name, c.data_type
       FROM information_schema.columns c
       JOIN information_schema.tables t ON t.table_name = c.table_name AND t.table_schema = c.table_schema
      WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
        AND c.data_type IN ('character varying', 'text', 'jsonb')
        -- contraseñas y fotos no son texto para personas
        AND NOT (c.table_name = 'usuario_sistema' AND c.column_name IN ('password', 'foto'))
        AND NOT (c.table_name = 'usuario')`
  );

  let corregidos = 0;
  const perdidos: { donde: string; n: number }[] = [];
  const patronSql = "(Ã|Â|â€|Ã±|ð)";

  for (const { table_name: t, column_name: c, data_type: tipo } of columnas) {
    const col = `"${c}"`;
    const comoTexto = tipo === "jsonb" ? `${col}::text` : col;
    const { rows } = await pool.query(
      `SELECT ctid::text AS ctid, ${comoTexto} AS v FROM "${t}" WHERE ${comoTexto} ~ $1`,
      [patronSql]
    );
    for (const r of rows) {
      const nuevo = repararTexto(r.v);
      if (nuevo === r.v) continue;
      if (tipo === "jsonb") {
        try {
          JSON.parse(nuevo);
        } catch {
          continue; // nunca dejar un JSON inválido
        }
        await pool.query(`UPDATE "${t}" SET ${col} = $1::jsonb WHERE ctid = $2::tid`, [nuevo, r.ctid]);
      } else {
        await pool.query(`UPDATE "${t}" SET ${col} = $1 WHERE ctid = $2::tid`, [nuevo, r.ctid]);
      }
      corregidos++;
    }
    const { rows: rotos } = await pool.query(`SELECT COUNT(*)::int AS n FROM "${t}" WHERE ${comoTexto} LIKE '%�%'`);
    if (rotos[0].n) perdidos.push({ donde: `${t}.${c}`, n: rotos[0].n });
  }
  return { corregidos, perdidos };
}
