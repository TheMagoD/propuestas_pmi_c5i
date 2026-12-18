/**
 * Convierte el contenido de un archivo subido a texto respetando acentos y ñ,
 * venga en la codificación que venga:
 *
 *   1. Marca BOM (UTF-8 / UTF-16) → esa codificación.
 *   2. XML/KML que declara su encoding (`<?xml … encoding="ISO-8859-1"?>`) o
 *      HTML con `<meta charset=…>` → la declarada.
 *   3. Si es UTF-8 válido → UTF-8.
 *   4. Si no → Windows-1252 (lo que guardan Excel y el Bloc de notas en
 *      Windows en español). Así "Juárez" no llega como "Ju�rez".
 */
export function decodificarTexto(buf: Buffer | Uint8Array): string {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);

  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return new TextDecoder("utf-8").decode(b.subarray(3));
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b.subarray(2));
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b.subarray(2));

  const declarada = codificacionDeclarada(b.subarray(0, 1024).toString("latin1"));
  if (declarada && !/^utf-?8$/i.test(declarada)) {
    try {
      return new TextDecoder(declarada).decode(b);
    } catch {
      /* etiqueta desconocida: se sigue con la detección */
    }
  }

  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(b);
  } catch {
    return new TextDecoder("windows-1252").decode(b);
  }
}

function codificacionDeclarada(inicio: string): string | null {
  const xml = /<\?xml[^>]*\bencoding\s*=\s*["']([\w.:-]+)["']/i.exec(inicio);
  if (xml) return xml[1];
  const meta = /<meta[^>]+charset\s*=\s*["']?([\w.:-]+)/i.exec(inicio);
  return meta ? meta[1] : null;
}

/**
 * Si un texto ya decodificado trae la declaración de otra codificación (un KML
 * "ISO-8859-1" ya convertido a texto JS), se cambia a UTF-8 para que el
 * lector de XML no intente volver a convertirlo.
 */
export function declararUtf8(xml: string): string {
  return xml.replace(/(<\?xml[^>]*\bencoding\s*=\s*["'])[\w.:-]+(["'])/i, "$1UTF-8$2");
}
