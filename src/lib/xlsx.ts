// Libro de Excel (.xlsx) sin dependencias: hojas con encabezado en negritas, filtros, primera fila fija,
// importes como número con 2 decimales y fechas como fecha de Excel. El ZIP va sin comprimir (STORE).
// Esta librería es la misma en las tres pantallas de CFDI.

export type Formato = 'texto' | 'numero' | 'entero' | 'fecha'
export interface Columna<T> { titulo: string; valor: (r: T) => string | number | null | undefined; formato?: Formato; ancho?: number }
export interface Hoja<T = never> { nombre: string; columnas: Columna<T>[]; filas: T[]; encabezado?: string[] }

const enc = new TextEncoder()
// Sin caracteres de control (Excel no abre un XML con ellos).
// eslint-disable-next-line no-control-regex
const limpio = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
const xml = (s: string) => limpio(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export const nombreHoja = (s: string) => (s.replace(/[[\]:*?/\\]/g, ' ').trim() || 'Hoja').slice(0, 31)

export function columnaLetra(i: number): string {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}
// 'AAAA-MM-DD…' → número de serie de Excel (días desde 1899-12-30); null si no es fecha.
export function serieExcel(v: unknown): number | null {
  const m = typeof v === 'string' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(v) : null
  if (!m) return null
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return Number.isNaN(t) ? null : Math.round((t - Date.UTC(1899, 11, 30)) / 86400000)
}

// Estilos: 0 normal, 1 encabezado, 2 importe, 3 entero, 4 fecha, 5 título.
const ESTILO: Record<Formato, number> = { texto: 0, numero: 2, entero: 3, fecha: 4 }
function celda(ref: string, v: unknown, formato: Formato = 'texto', estilo?: number): string {
  if (v === null || v === undefined || v === '') return ''
  const s = estilo ?? ESTILO[formato]
  if (formato === 'fecha') {
    const n = serieExcel(v)
    if (n !== null) return `<c r="${ref}" s="${s}"><v>${n}</v></c>`
  } else if (formato !== 'texto' && typeof v === 'number' && Number.isFinite(v)) {
    return `<c r="${ref}" s="${s}"><v>${v}</v></c>`
  }
  return `<c r="${ref}" t="inlineStr"${estilo ? ` s="${estilo}"` : ''}><is><t xml:space="preserve">${xml(String(v))}</t></is></c>`
}

function hojaXml<T>(h: Hoja<T>): string {
  const filas: string[] = []
  let r = 0
  for (const linea of h.encabezado ?? []) { r++; filas.push(`<row r="${r}">${celda(`A${r}`, linea, 'texto', r === 1 ? 5 : 0)}</row>`) }
  if (h.encabezado?.length) r++
  const cab = ++r
  filas.push(`<row r="${cab}">${h.columnas.map((c, i) => celda(`${columnaLetra(i)}${cab}`, c.titulo, 'texto', 1)).join('')}</row>`)
  for (const f of h.filas) {
    r++
    filas.push(`<row r="${r}">${h.columnas.map((c, i) => celda(`${columnaLetra(i)}${r}`, c.valor(f), c.formato)).join('')}</row>`)
  }
  const ultima = columnaLetra(Math.max(h.columnas.length - 1, 0))
  const anchos = h.columnas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.ancho ?? (c.formato === 'fecha' ? 12 : c.formato === 'numero' ? 14 : 18)}" customWidth="1"/>`).join('')
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${cab}" topLeftCell="A${cab + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    + (anchos ? `<cols>${anchos}</cols>` : '')
    + `<sheetData>${filas.join('')}</sheetData>`
    + (h.columnas.length ? `<autoFilter ref="A${cab}:${ultima}${Math.max(r, cab)}"/>` : '')
    + '</worksheet>'
}

const ESTILOS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
  + '<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>'
  + '<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts>'
  + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/><bgColor indexed="64"/></patternFill></fill></fills>'
  + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  + '<cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
  + '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'
  + '<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
  + '<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
  + '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
  + '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>'
  + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
  + '</styleSheet>'

// ── ZIP sin compresión ──
const CRC = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 }
  return t
})()
export function crc32(b: Uint8Array): number {
  let c = 0xFFFFFFFF
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8)
  return (c ^ 0xFFFFFFFF) >>> 0
}
export function zip(archivos: { nombre: string; datos: Uint8Array }[]): Uint8Array {
  const partes: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const a of archivos) {
    const nombre = enc.encode(a.nombre)
    const crc = crc32(a.datos)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034B50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true)
    local.setUint32(14, crc, true); local.setUint32(18, a.datos.length, true); local.setUint32(22, a.datos.length, true); local.setUint16(26, nombre.length, true)
    const cd = new DataView(new ArrayBuffer(46))
    cd.setUint32(0, 0x02014B50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true)
    cd.setUint32(16, crc, true); cd.setUint32(20, a.datos.length, true); cd.setUint32(24, a.datos.length, true); cd.setUint16(28, nombre.length, true); cd.setUint32(42, offset, true)
    partes.push(new Uint8Array(local.buffer), nombre, a.datos)
    central.push(new Uint8Array(cd.buffer), nombre)
    offset += 30 + nombre.length + a.datos.length
  }
  const tamCentral = central.reduce((s, b) => s + b.length, 0)
  const fin = new DataView(new ArrayBuffer(22))
  fin.setUint32(0, 0x06054B50, true); fin.setUint16(8, archivos.length, true); fin.setUint16(10, archivos.length, true)
  fin.setUint32(12, tamCentral, true); fin.setUint32(16, offset, true)
  const todo = [...partes, ...central, new Uint8Array(fin.buffer)]
  const out = new Uint8Array(todo.reduce((s, b) => s + b.length, 0))
  let p = 0
  for (const b of todo) { out.set(b, p); p += b.length }
  return out
}

// Hojas de distinto tipo de fila en un mismo libro.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function libroXlsx(hojas: Hoja<any>[]): Uint8Array {
  const usados = new Set<string>()
  const nombres = hojas.map(h => {
    let n = nombreHoja(h.nombre), i = 2
    while (usados.has(n.toLowerCase())) n = `${nombreHoja(h.nombre).slice(0, 28)} ${i++}`
    usados.add(n.toLowerCase())
    return n
  })
  const ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
    + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    + hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
    + '</Types>'
  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
  const wb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
    + nombres.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets>'
    + '</workbook>'
  const wbRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
    + `<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`
  return zip([
    { nombre: '[Content_Types].xml', datos: enc.encode(ct) },
    { nombre: '_rels/.rels', datos: enc.encode(rels) },
    { nombre: 'xl/workbook.xml', datos: enc.encode(wb) },
    { nombre: 'xl/_rels/workbook.xml.rels', datos: enc.encode(wbRels) },
    { nombre: 'xl/styles.xml', datos: enc.encode(ESTILOS) },
    ...hojas.map((h, i) => ({ nombre: `xl/worksheets/sheet${i + 1}.xml`, datos: enc.encode(hojaXml({ ...h, nombre: nombres[i] })) })),
  ])
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
