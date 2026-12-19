import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import ts from 'typescript'

const toModule = source => 'data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext } }).outputText).toString('base64')
const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8')
const api = read('../src/lib/api.ts').replace(/import\.meta\.env\.DEV/g, 'true').replace(/import\.meta\.env\.\w+/g, 'undefined')
const lib = await import(toModule(read('../src/lib/cfdi.ts').replace("from './api'", `from '${toModule(api)}'`)))
const xlsx = await import(toModule(read('../src/lib/xlsx.ts')))

test('desglose honorarios/gastos: proporcional al CFDI, null sin líneas, totales por moneda', () => {
  // Factura MXN timbrada en USD (datos del Sandbox, PRB-000587-1): las líneas vienen en MXN.
  const conv = { tipo: 'I', estado: 'vigente', moneda: 'USD', total: 58.23, facturas: [{ total: 1160, subtotal: 1000, iva: 160, subtotal_cfdi: 50.2, iva_cfdi: 8.03, total_cfdi: 58.23,
    lineas: [{ linea_id: 'a', concepto: 'honorarios', base: 1000, iva: 160, importe: 1160 }] }] }
  assert.deepEqual(lib.desgloseCfdi(conv), { honorarios: 50.2, iva_honorarios: 8.03, gastos: 0, iva_gastos: 0, sin_clasificar: 0 })
  const mixto = { tipo: 'I', estado: 'vigente', moneda: 'MXN', total: 1740, facturas: [{ total: 1740, subtotal_cfdi: 1500, iva_cfdi: 240, lineas: [
    { linea_id: 'h', concepto: 'honorarios', base: 1000, iva: 160, importe: 1160 }, { linea_id: 'g', concepto: 'gastos', base: 500, iva: 80, importe: 580 },
    { linea_id: 'x', concepto: 'gastos', base: 99, iva: 0, importe: 99, excluido: true }] }] }
  assert.deepEqual(lib.desgloseCfdi(mixto), { honorarios: 1000, iva_honorarios: 160, gastos: 500, iva_gastos: 80, sin_clasificar: 0 })
  assert.equal(lib.desgloseCfdi({ tipo: 'I', facturas: [{ total: 1740, lineas: null }] }), null)
  assert.equal(lib.desgloseCfdi({ tipo: 'P', facturas: mixto.facturas }), null)
  const sal = (c, situacion = 'pue') => ({ c, situacion, total: c.total, complementado: 0, insoluto: 0, sinComplemento: 0, porCobrar: 0, complementos: [], cobros: [] })
  const t = lib.totalesSaldos([sal(mixto), sal({ ...mixto }, 'cancelado'), sal({ tipo: 'I', estado: 'vigente', moneda: 'MXN', total: 100, facturas: [] }), sal(conv)])
  assert.deepEqual(t.map(x => [x.moneda, x.cfdi, x.total, x.honorarios, x.iva_honorarios, x.gastos, x.iva_gastos, x.sin_desglose]),
    [['MXN', 2, 1840, 1000, 160, 500, 80, 1], ['USD', 1, 58.23, 50.2, 8.03, 0, 0, 0]])
})

test('capacidades: con la lista, solo lo listado; sin ella, lo anterior al 18 dic', () => {
  const ava = { capacidades: ['timbrar', 'vista_previa', 'registrar_pagos'] }
  assert.equal(lib.tieneCapacidad(ava, 'registrar_pagos'), true)
  assert.equal(lib.tieneCapacidad(ava, 'cancelar'), false)
  assert.equal(lib.tieneCapacidad({ capacidades: [] }, 'timbrar'), false)
  for (const c of ['timbrar', 'vista_previa', 'cancelar', 'complemento', 'dividir', 'agrupar']) assert.equal(lib.tieneCapacidad({}, c), true, c)
  for (const c of ['quitar_prueba', 'registrar_pagos', 'datos_fiscales_editables', 'catalogos_fiscales', 'importar_creator']) assert.equal(lib.tieneCapacidad({}, c), false, c)
  assert.equal(lib.tieneCapacidad(null, 'timbrar'), true)
})

test('ambiente: producción solo si el servidor dice modo produccion', () => {
  assert.equal(lib.esProduccion({ modo: 'produccion' }), true)
  assert.equal(lib.esProduccion({ modo: 'prueba' }), false)
  assert.equal(lib.esProduccion({}), false)
  assert.equal(lib.esProduccion(null), false)
  assert.match(lib.avisoAmbiente(true), /^PRODUCCIÓN: es un CFDI real ante el SAT y consume timbre\./)
  assert.match(lib.avisoAmbiente(true, true), /son CFDI reales ante el SAT y consumen timbres/)
  assert.equal(lib.avisoAmbiente(false), 'Modo prueba: no existe ante el SAT.')
  assert.equal(lib.avisoAmbiente(false, true), 'Modo prueba: no existen ante el SAT.')
})

test('momento de timbrado y quitar CFDI de prueba', () => {
  assert.equal(lib.MOMENTO_LABEL.al_enviar, 'al enviar la factura')
  assert.equal(lib.MOMENTO_LABEL.al_pagar, 'al cobrar (PUE)')
  assert.equal(lib.RESULTADO_LABEL.quitado_prueba, 'Quitado (prueba, sin cancelación)')
  const c = { prueba: true, estado: 'vigente', origen: 'aptus', uuid: 'A' }
  assert.equal(lib.sePuedeOfrecerQuitar(c), true)
  assert.equal(lib.sePuedeOfrecerQuitar({ ...c, prueba: false }), false)
  assert.equal(lib.sePuedeOfrecerQuitar({ ...c, origen: 'creator' }), false)
  assert.equal(lib.sePuedeOfrecerQuitar({ ...c, estado: 'cancelado' }), false)
  assert.equal(lib.sePuedeOfrecerQuitar({ ...c, uuid: null }), false)
  assert.equal(lib.sePuedeOfrecerQuitar(null), false)
})

test('timbrar en pantallas: aptus siempre; híbrido solo con su interruptor', () => {
  assert.equal(lib.timbraEnPantallas({ proveedor: 'aptus', activo: true }), true)
  assert.equal(lib.timbraEnPantallas({ proveedor: 'hibrido', activo: true, hibrido: { activo: true } }), false)
  assert.equal(lib.timbraEnPantallas({ proveedor: 'hibrido', activo: true, hibrido: { activo: true, timbrar_en_pantallas: false } }), false)
  assert.equal(lib.timbraEnPantallas({ proveedor: 'hibrido', activo: true, hibrido: { activo: true, timbrar_en_pantallas: true } }), true)
  assert.equal(lib.timbraEnPantallas({ proveedor: 'otro', activo: true, hibrido: { activo: true, timbrar_en_pantallas: true } }), false)
  assert.equal(lib.timbraEnPantallas(null), false)
})

test('cancelación: motivo válido y UUID sustituto solo con 01', () => {
  assert.equal(lib.validarCancelacion('', ''), 'Elige el motivo de cancelación.')
  assert.equal(lib.validarCancelacion('02', ''), null)
  assert.equal(lib.validarCancelacion('01', 'abc'), 'Escribe el UUID del CFDI que sustituye al cancelado.')
  assert.equal(lib.validarCancelacion('01', ' 843B5A51-A5C8-4CA9-BCC0-396179F37ECC '), null)
})

test('lista: query solo con filtros puestos; acepta arreglo u objeto', async () => {
  assert.equal(lib.listaQuery({ tipo: 'P', estado: '', origen: 'aptus' }), '?tipo=P&origen=aptus')
  assert.equal(lib.listaQuery({}), '')
  const original = globalThis.fetch
  try {
    globalThis.fetch = async () => new Response(JSON.stringify([{ id: 1 }]), { status: 200 })
    assert.equal((await lib.getCfdis('1')).length, 1)
    globalThis.fetch = async () => new Response(JSON.stringify({ cfdi: [{ id: 1 }, { id: 2 }] }), { status: 200 })
    assert.equal((await lib.getCfdis('1')).length, 2)
    globalThis.fetch = async () => new Response(JSON.stringify({ x: 1 }), { status: 200 })
    await assert.rejects(lib.getCfdis('1'), /inesperada/)
  } finally { globalThis.fetch = original }
})

test('timbrar: cuerpo con confirmar; red caída = incierto; 422 con el mensaje', async () => {
  const original = globalThis.fetch
  try {
    let req
    globalThis.fetch = async (u, o) => { req = [u, o.method, o.body]; return new Response(JSON.stringify({ cfdi_id: 7, estado: 'timbrando' }), { status: 202 }) }
    assert.equal((await lib.timbrarFactura('636939444', '446794000021109021')).cfdi_id, 7)
    assert.deepEqual(req, ['/api/636939444/cfdi/timbrar', 'POST', '{"invoice_id":"446794000021109021","confirmar":true}'])
    await lib.cancelarCfdi('1', 7, '02', 'ignorado')
    assert.equal(req[2], '{"motivo":"02","confirmar":true}')
    globalThis.fetch = async () => { throw new TypeError('x') }
    await assert.rejects(lib.timbrarFactura('1', '2'), e => e.uncertain === true)
    globalThis.fetch = async () => new Response(JSON.stringify({ error: 'El cliente no tiene RFC', stage: 'validation', outcome_unknown: false }), { status: 422 })
    await assert.rejects(lib.timbrarComplemento('1', '2'), e => e.uncertain === false && /RFC/.test(e.message))
    globalThis.fetch = async () => new Response(JSON.stringify({ estado: 'timbrando' }), { status: 202 })
    await assert.rejects(lib.timbrarFactura('1', '2'), e => e.uncertain === true)
  } finally { globalThis.fetch = original }
})

test('esperar trabajo: sigue mientras "timbrando" y devuelve el estado final', async () => {
  const estados = ['timbrando', 'timbrando', 'vigente']
  let i = 0
  const ticks = []
  const c = await lib.esperarTrabajo('1', 7, { cada: 1, onTick: x => ticks.push(x.estado) }, async () => ({ id: 7, estado: estados[i++] }), async () => {})
  assert.equal(c.estado, 'vigente')
  assert.deepEqual(ticks, ['timbrando', 'timbrando', 'vigente'])
  const sigue = await lib.esperarTrabajo('1', 7, { cada: 1, max: 5 }, async () => ({ id: 7, estado: 'timbrando' }), async () => new Promise(r => setTimeout(r, 2)))
  assert.equal(sigue.estado, 'timbrando')
})

test('presentación', () => {
  assert.equal(lib.serieFolio({ serie: 'PRB', folio: '856' }), 'PRB-856')
  assert.equal(lib.nombreArchivo({ serie: 'PRB', folio: '856', id: 1 }, 'acuse'), 'PRB-856-acuse-cancelacion.pdf')
  assert.equal(lib.coincide('avolar 796', 'INV-000796', 'Avolar'), true)
  assert.equal(lib.formatFecha('2026-11-25T09:57:00'), '25/11/2026')
})

test('fase 2: opciones de moneda y TC, archivos y cancelable', async () => {
  assert.equal(lib.opcionesQuery({ moneda: 'mxn', tc_fuente: 'manual', tipo_cambio: ' 19.5 ' }), 'moneda=mxn&tc_fuente=manual&tipo_cambio=19.5')
  assert.equal(lib.opcionesQuery({ tc_fuente: 'books', tipo_cambio: '19' }), 'tc_fuente=books')
  assert.equal(lib.opcionesQuery({ moneda: 'mxn', tc_fuente: 'banxico' }, { conMoneda: false }), 'tc_fuente=banxico')
  assert.equal(lib.validarTcManual({ tc_fuente: 'manual', tipo_cambio: '' }), 'Escribe el tipo de cambio.')
  assert.equal(lib.validarTcManual({ tc_fuente: 'manual', tipo_cambio: '19.1234567' }), 'Tipo de cambio inválido: mayor que 0 y hasta 6 decimales.')
  assert.equal(lib.validarTcManual({ tc_fuente: 'banxico' }), null)
  assert.equal(lib.borradorPath('9', { moneda: 'mxn' }), 'cfdi/preparar/9/borrador?moneda=mxn')
  assert.equal(lib.archivoPath(3, 'acuse_xml'), 'cfdi/3/acuse?formato=xml')
  assert.equal(lib.archivoPath(3, 'pdf_original'), 'cfdi/3/pdf?original=1')
  assert.equal(lib.nombreArchivo({ serie: 'PRB', folio: '1', id: 3, pdf: { leyenda: 'en_proceso' } }, 'pdf'), 'PRB-1_EN_CANCELACION.pdf')
  assert.equal(lib.nombreArchivo({ serie: 'PRB', folio: '1', id: 3 }, 'acuse_xml'), 'PRB-1-acuse-cancelacion.xml')
  const original = globalThis.fetch
  try {
    let req
    globalThis.fetch = async (u, o) => { req = [u, o?.body]; return new Response(JSON.stringify({ cfdi_id: 9, estado: 'timbrando', puede: false, bloqueantes: [] }), { status: 200 }) }
    await lib.timbrarFactura('1', '2', { moneda: 'mxn', tc_fuente: 'manual', tipo_cambio: '22' }, true)
    assert.equal(req[1], '{"invoice_id":"2","confirmar":true,"moneda":"mxn","tc_fuente":"manual","tipo_cambio":"22","confirmar_tipo_cambio":true}')
    await lib.timbrarComplemento('1', '5', { moneda: 'mxn', tc_fuente: 'banxico' })
    assert.equal(req[1], '{"payment_id":"5","confirmar":true,"tc_fuente":"banxico"}')
    await lib.getCancelable('1', 3, '01', 'no-uuid')
    assert.equal(req[0], '/api/1/cfdi/3/cancelable?motivo=01')
  } finally { globalThis.fetch = original }
})

test('formatFecha: un instante UTC se muestra con el día de México, no el de UTC', () => {
  const antes = process.env.TZ
  process.env.TZ = 'America/Mexico_City'
  try {
    assert.equal(lib.formatFecha('2026-11-26T02:05:32.135Z'), '25/11/2026') // 20:05 del 25 en CDMX
    assert.equal(lib.formatFecha('2026-11-25T21:05:32.135Z'), '25/11/2026')
    assert.equal(lib.formatFecha('2026-11-26T02:05:32-06:00'), '26/11/2026')
    assert.equal(lib.formatFecha('2026-11-25T23:59:00'), '25/11/2026') // sin zona: ya es hora local
    assert.equal(lib.formatFecha('2026-11-25'), '25/11/2026')
    assert.equal(lib.formatFecha(null), '—')
  } finally { if (antes === undefined) delete process.env.TZ; else process.env.TZ = antes }
})

// Lee un .xlsx sin comprimir: { nombre: texto } (y comprueba el CRC de cada archivo).
function leerZip(bytes) {
  const buf = Buffer.from(bytes)
  const out = {}
  let p = 0
  while (buf.readUInt32LE(p) === 0x04034B50) {
    const crc = buf.readUInt32LE(p + 14), size = buf.readUInt32LE(p + 18), nlen = buf.readUInt16LE(p + 26)
    const nombre = buf.toString('utf8', p + 30, p + 30 + nlen)
    const datos = buf.subarray(p + 30 + nlen, p + 30 + nlen + size)
    assert.equal(xlsx.crc32(datos), crc, nombre)
    out[nombre] = datos.toString('utf8')
    p += 30 + nlen + size
  }
  assert.equal(buf.readUInt32LE(buf.length - 22), 0x06054B50)
  return out
}

test('Excel: libro con encabezado, números, fechas y texto seguro', () => {
  assert.equal(xlsx.crc32(new TextEncoder().encode('123456789')), 0xCBF43926)
  assert.deepEqual([0, 25, 26, 701, 702].map(xlsx.columnaLetra), ['A', 'Z', 'AA', 'ZZ', 'AAA'])
  assert.equal(xlsx.serieExcel('2026-12-14T18:04:39Z'), 46370)
  assert.equal(xlsx.serieExcel('no'), null)
  assert.equal(xlsx.nombreHoja('Pagos [x]: a/b'), 'Pagos  x   a b')
  const z = leerZip(xlsx.libroXlsx([
    { nombre: 'CFDI', encabezado: ['Título', 'Filtros'], columnas: [{ titulo: 'Folio', valor: r => r.f }, { titulo: 'Total', valor: r => r.t, formato: 'numero' }, { titulo: 'Fecha', valor: r => r.d, formato: 'fecha' }], filas: [{ f: '=1+1 <b>&', t: 10.5, d: '2026-12-14' }] },
    { nombre: 'CFDI', columnas: [{ titulo: 'x', valor: () => null }], filas: [{}] },
  ]))
  assert.deepEqual(Object.keys(z), ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml'])
  assert.match(z['xl/workbook.xml'], /name="CFDI" sheetId="1".*name="CFDI 2" sheetId="2"/)
  const h = z['xl/worksheets/sheet1.xml']
  assert.match(h, /<row r="4"><c r="A4" t="inlineStr" s="1">/) // encabezado en la fila 4 (2 líneas + 1 vacía)
  assert.match(h, /<c r="A5" t="inlineStr"><is><t xml:space="preserve">=1\+1 &lt;b&gt;&amp;<\/t><\/is><\/c>/) // texto, nunca fórmula
  assert.match(h, /<c r="B5" s="2"><v>10.5<\/v><\/c><c r="C5" s="4"><v>46370<\/v><\/c>/)
  assert.match(h, /<pane ySplit="4" topLeftCell="A5"/)
  assert.match(h, /<autoFilter ref="A4:C5"\/>/)
  assert.match(z['xl/worksheets/sheet2.xml'], /<row r="2"><\/row>/) // celda vacía
})

const cliente = (id, nombre) => ({ cliente_id: id, cliente: { id, nombre } })
const ppd = { id: 1, tipo: 'I', origen: 'aptus', estado: 'vigente', serie: 'PRB', folio: '000900', uuid: 'AAAA', total: 1000, moneda: 'MXN', metodo_pago: 'PPD', fecha_timbrado: '2026-12-01T10:00:00', invoice_number: 'INV-900', ...cliente('c1', 'Zeta') }
const pue = { id: 2, tipo: 'I', origen: 'aptus', estado: 'vigente', serie: 'PRB', folio: '000901', uuid: 'BBBB', total: 500, moneda: 'USD', metodo_pago: 'PUE', fecha_timbrado: '2026-12-10T10:00:00', invoice_number: 'INV-901', ...cliente('c2', 'Alfa') }
const cancelado = { ...ppd, id: 3, folio: '000902', uuid: 'CCCC', estado: 'cancelado', invoice_number: 'INV-902' }
const comp = (id, estado, docs, fecha = '2026-12-05T10:00:00') => ({ id, tipo: 'P', origen: 'aptus', estado, serie: 'PRBP', folio: String(id), uuid: `P${id}`, payment_id: `9${id}`, fecha_timbrado: fecha, moneda: 'XXX', documentos: docs, ...cliente('c1', 'Zeta') })

test('filtros de los reportes: fechas, cliente, moneda, método y búsqueda', () => {
  const l = [ppd, pue, comp(10, 'vigente', [{ invoice_number: 'INV-900', cfdi_id: 1, uuid: 'AAAA', importe_pagado: 300 }])]
  assert.deepEqual(lib.filtrarCfdis(l, { desde: '2026-12-02' }).map(c => c.id), [2, 10])
  assert.deepEqual(lib.filtrarCfdis(l, { hasta: '2026-12-05' }).map(c => c.id), [1, 10])
  assert.deepEqual(lib.filtrarCfdis(l, { cliente: 'c2' }).map(c => c.id), [2])
  assert.deepEqual(lib.filtrarCfdis(l, { moneda: 'USD' }).map(c => c.id), [2])
  assert.deepEqual(lib.filtrarCfdis(l, { metodo: 'PPD' }).map(c => c.id), [1])
  assert.deepEqual(lib.filtrarCfdis(l, { texto: 'inv-900' }).map(c => c.id), [1, 10]) // el complemento por su factura pagada
  assert.deepEqual(lib.filtrarCfdis(l, { texto: 'alfa' }).map(c => c.id), [2])
  assert.deepEqual(lib.clientesDe(l), [{ id: 'c2', nombre: 'Alfa' }, { id: 'c1', nombre: 'Zeta' }])
  assert.deepEqual(lib.monedasDe(l), ['MXN', 'USD'])
  assert.equal(lib.describirFiltro({ desde: '2026-12-01', cliente: 'c2', texto: ' x ' }, lib.clientesDe(l)), 'Timbrado del 01/12/2026 · Cliente: Alfa · Búsqueda: "x"')
  const pagos = [{ payment_id: '1', payment_number: '7', fecha: '2026-12-04', cliente_id: 'c1', cliente_nombre: 'Zeta', monto: 10, moneda: 'MXN', documentos: [{ invoice_number: 'INV-900' }] },
    { payment_id: '2', payment_number: '8', fecha: '2026-12-09', cliente_id: 'c2', cliente_nombre: 'Alfa', monto: 10, moneda: 'USD', documentos: [{ invoice_number: 'INV-901' }] }]
  assert.deepEqual(lib.filtrarPagos(pagos, { desde: '2026-12-05' }).map(p => p.payment_number), ['8'])
  assert.deepEqual(lib.filtrarPagos(pagos, { texto: 'INV-900' }).map(p => p.payment_number), ['7'])
  assert.deepEqual(lib.clientesDePagos(pagos).map(c => c.nombre), ['Alfa', 'Zeta'])
})

test('saldos: complementos vigentes, cancelados, cobros sin complemento y totales', () => {
  const cfdis = [ppd, pue, cancelado,
    comp(10, 'vigente', [{ invoice_number: 'INV-900', cfdi_id: 1, uuid: 'AAAA', num_parcialidad: 1, saldo_anterior: 1000, importe_pagado: 300, saldo_insoluto: 700 }]),
    comp(11, 'cancelado', [{ invoice_number: 'INV-900', cfdi_id: 1, uuid: 'AAAA', num_parcialidad: 2, saldo_anterior: 700, importe_pagado: 200, saldo_insoluto: 500 }]),
    comp(12, 'cancelacion_en_proceso', [{ invoice_number: 'INV-900', cfdi_id: null, uuid: 'aaaa', num_parcialidad: 2, saldo_anterior: 700, importe_pagado: 100, saldo_insoluto: 600 }], '2026-12-06T10:00:00')]
  const pagos = [{ payment_id: '50', payment_number: '9406', fecha: '2026-12-11', documentos: [{ invoice_number: 'INV-900', cfdi_id: 1, importe_pagado: 250 }] },
    { payment_id: '51', payment_number: '9407', fecha: '2026-12-12', documentos: [{ invoice_number: 'INV-900', cfdi: [{ cfdi_id: 1 }, { cfdi_id: 4 }], aplicado: 99 }] }]
  const [a, b, c] = lib.saldosCfdi(cfdis, pagos)
  assert.deepEqual([a.c.id, b.c.id, c.c.id], [1, 2, 3])
  assert.deepEqual(a.complementos.map(x => [x.cfdi_id, x.cuenta]), [[10, true], [11, false], [12, true]]) // por parcialidad; el 12 se liga por UUID
  assert.deepEqual([a.total, a.complementado, a.insoluto, a.sinComplemento, a.porCobrar, a.situacion], [1000, 400, 600, 250, 350, 'parcial'])
  assert.deepEqual(a.cobros.map(x => [x.payment_number, x.importe, x.por_repartir]), [['9406', 250, false], ['9407', null, true]])
  assert.deepEqual([b.insoluto, b.porCobrar, b.situacion], [0, 0, 'pue'])
  assert.equal(c.situacion, 'cancelado')
  const liquidado = lib.saldosCfdi([ppd, comp(13, 'vigente', [{ cfdi_id: 1, importe_pagado: 1000 }])])[0]
  assert.deepEqual([liquidado.insoluto, liquidado.situacion], [0, 'liquidado'])
  assert.equal(lib.saldosCfdi([ppd])[0].situacion, 'sin_pagos')
  const todos = lib.saldosCfdi(cfdis, pagos)
  assert.deepEqual(lib.filtrarSaldos(todos, '').map(s => s.c.id), [1, 2])
  assert.deepEqual(lib.filtrarSaldos(todos, '', true).map(s => s.c.id), [1, 2, 3])
  assert.deepEqual(lib.filtrarSaldos(todos, 'con_saldo').map(s => s.c.id), [1])
  assert.deepEqual(lib.filtrarSaldos(todos, 'pue').map(s => s.c.id), [2])
  assert.deepEqual(lib.filtrarSaldos(todos, 'sin_complemento').map(s => s.c.id), [1])
  assert.deepEqual(lib.filtrarSaldos(todos, 'cancelado').map(s => s.c.id), [3])
  assert.deepEqual(lib.totalesSaldos(todos).map(({ moneda, cfdi, total, complementado, insoluto, sinComplemento, porCobrar }) => ({ moneda, cfdi, total, complementado, insoluto, sinComplemento, porCobrar })), [
    { moneda: 'MXN', cfdi: 1, total: 1000, complementado: 400, insoluto: 600, sinComplemento: 250, porCobrar: 350 },
    { moneda: 'USD', cfdi: 1, total: 500, complementado: 0, insoluto: 0, sinComplemento: 0, porCobrar: 0 }])
  // Columnas de Excel
  const fila = col => lib.COLS_SALDOS.find(x => x.titulo === col).valor(a)
  assert.equal(fila('Complementos'), 'PRBP-10, PRBP-11 (cancelado), PRBP-12')
  assert.equal(fila('Pagos sin complemento'), '#9406, #9407 (por repartir)')
  assert.equal(fila('Saldo insoluto'), 600)
  assert.equal(lib.complementosDeSaldos([a]).length, 3)
  assert.equal(lib.COLS_CFDI.find(x => x.titulo === 'Total').valor(cfdis[3]), 300) // complemento: lo pagado
  assert.equal(lib.docsComplementos([cfdis[3], ppd]).length, 1)
})

test('fase 3: monedas, importes, partes por conceptos y trabajos', () => {
  assert.deepEqual(lib.monedasDestino('MXN').map(m => m.v), ['factura', 'usd', 'eur'])
  assert.deepEqual(lib.monedasDestino('USD').map(m => m.v), ['factura', 'mxn'])
  assert.deepEqual(lib.monedasDestino('EUR').map(m => m.v), ['factura', 'mxn'])
  assert.equal(lib.usaTipoCambio('MXN', 'factura'), false)
  assert.equal(lib.usaTipoCambio('MXN', 'usd'), true)
  assert.equal(lib.usaTipoCambio('USD'), true)

  assert.deepEqual(lib.validarImportes(['232', '100.50'], 580), { error: null, total: 332.5, queda: 247.5 })
  assert.match(lib.validarImportes(['300', '300'], 580).error, /más que el saldo/)
  assert.match(lib.validarImportes(['0'], 580).error, /Parte 1/)
  assert.match(lib.validarImportes(['1', '1.234'], 580).error, /Parte 2/)
  assert.equal(lib.validarImportes(['0.1', '0.2'], 0.3).queda, 0)

  assert.deepEqual(lib.partesPorConceptos({ a: 1, b: 2, c: 1 }, 2), { partes: [['a', 'c'], ['b']], error: null })
  assert.equal(lib.partesPorConceptos({ a: 1, b: 1 }, 2).error, 'La parte 2 no tiene conceptos.')

  assert.deepEqual(lib.idsDeTrabajo({ cfdi_ids: [5, 6], estado: 'timbrando' }), [5, 6])
  assert.deepEqual(lib.idsDeTrabajo({ cfdi_id: 9, estado: 'timbrando' }), [9])
  assert.deepEqual(lib.idsDeTrabajo({ complementos: [{ cfdi_id: 3 }, { cfdi_id: 4 }], estado: 'timbrando' }), [3, 4])
  assert.equal(lib.etiquetaParte({ modo: 'por_importe', parte: 1, partes: 2 }), 'Parte 1 de 2')
  assert.equal(lib.etiquetaParte({ modo: 'agrupada' }), 'Agrupado')
  assert.equal(lib.etiquetaParte({ modo: 'completa' }), '')
  assert.equal(lib.opcionesQuery({ receptor_id: 3, moneda: 'usd', tc_fuente: 'banxico' }), 'receptor_id=3&moneda=usd&tc_fuente=banxico')
  assert.equal(lib.opcionesQuery({ receptor_id: 'principal' }, { conMoneda: false }), '')
})

test('fase 3: cuerpos de división, agrupado, sustituto y razones sociales', async () => {
  const original = globalThis.fetch
  try {
    const reqs = []
    globalThis.fetch = async (u, o = {}) => {
      reqs.push([u, o.method ?? 'GET', o.body ?? null])
      const body = /timbrar|sustituir$/.test(u) && o.method === 'POST' ? { cfdi_ids: [5, 6], estado: 'timbrando' } : /razones/.test(u) ? { razones: [] } : { bloqueantes: [], partes: [], facturas: [] }
      return new Response(JSON.stringify(body), { status: 200 })
    }
    await lib.prepararDivision('1', '99', { partes: [{ importe: 232, receptor_id: 2 }, { importe: 348 }] }, { moneda: 'usd', tc_fuente: 'banxico' })
    await lib.timbrarDivision('1', '99', { agrupar: 'concepto' }, { receptor_id: 'principal' }, true, 'sol-12345678')
    await lib.prepararAgrupado('1', ['7', '8'], true, { receptor_id: 4 })
    await lib.timbrarAgrupado('1', ['7', '8'], false, {}, false, 'sol-abcdefgh')
    await lib.getSustituto('1', 9, { receptor_id: 2 })
    await lib.timbrarSustituto('1', 9, { moneda: 'mxn' })
    await lib.getRazones('1', '446794000018976759')
    await lib.prepararComplementoManual('1', '183', [{ cfdi_id: 2, importe: 10 }])
    assert.deepEqual(reqs, [
      ['/api/1/cfdi/preparar-division', 'POST', '{"invoice_id":"99","partes":[{"importe":232,"receptor_id":2},{"importe":348}],"moneda":"usd","tc_fuente":"banxico"}'],
      ['/api/1/cfdi/timbrar', 'POST', '{"invoice_id":"99","agrupar":"concepto","solicitud_id":"sol-12345678","confirmar":true,"receptor_id":"principal","confirmar_tipo_cambio":true}'],
      ['/api/1/cfdi/preparar-agrupado', 'POST', '{"invoice_ids":["7","8"],"consolidar":true,"receptor_id":4}'],
      ['/api/1/cfdi/timbrar', 'POST', '{"agrupado":{"invoice_ids":["7","8"],"consolidar":false,"solicitud_id":"sol-abcdefgh"},"confirmar":true}'],
      ['/api/1/cfdi/9/sustituir?receptor_id=2', 'GET', null],
      ['/api/1/cfdi/9/sustituir', 'POST', '{"confirmar":true,"moneda":"mxn"}'],
      ['/api/1/clientes/446794000018976759/razones-sociales?activa=1', 'GET', null],
      ['/api/1/cfdi/complemento/preparar/183', 'POST', '{"documentos":[{"cfdi_id":2,"importe":10}]}'],
    ])
    // Una vista previa caída no es un resultado incierto; un timbrado sí.
    globalThis.fetch = async () => { throw new TypeError('red') }
    await assert.rejects(lib.prepararAgrupado('1', ['7', '8'], false), e => !e.uncertain && /conexión/.test(e.message))
    await assert.rejects(lib.timbrarAgrupado('1', ['7', '8'], false), e => e.uncertain === true)
  } finally { globalThis.fetch = original }
})

test('adjuntos en Books: conteo, destino y rutas de reintentar / quitar', async () => {
  const adj = (estado, entidad = 'invoice', entidad_id = '11') => ({ tipo: 'xml', entidad, entidad_id, en_books: estado === 'subido', estado, nombre: 'x.xml' })
  assert.deepEqual(lib.cuentaAdjuntos([adj('subido'), adj('pendiente'), adj('error'), adj('eliminado')]), { subidos: 1, pendientes: 1, errores: 1, eliminados: 1, porReintentar: 2 })
  assert.deepEqual(lib.cuentaAdjuntos(), { subidos: 0, pendientes: 0, errores: 0, eliminados: 0, porReintentar: 0 })
  const agrupado = { invoice_id: null, invoice_number: null, facturas: [{ invoice_id: '11', invoice_number: 'INV-000803' }, { invoice_id: '12', invoice_number: 'INV-000806' }] }
  assert.equal(lib.destinoAdjunto(adj('subido', 'invoice', '12'), agrupado), 'Factura INV-000806')
  assert.equal(lib.destinoAdjunto(adj('subido', 'invoice', '99'), { invoice_id: '99', invoice_number: 'INV-000590' }), 'Factura INV-000590')
  assert.equal(lib.destinoAdjunto(adj('subido', 'invoice', '5'), { documentos: [{ invoice_id: '5', invoice_number: 'INV-000001' }] }), 'Factura INV-000001')
  assert.equal(lib.destinoAdjunto(adj('subido', 'customerpayment', '7'), {}), 'Pago')
  const original = globalThis.fetch
  const calls = []
  try {
    globalThis.fetch = async (u, o = {}) => { calls.push([String(u), o.method ?? 'GET', o.body]); return new Response(JSON.stringify({ subidos: 1, errores: 0, pendientes: 0, adjuntos: [] }), { status: 200, headers: { 'content-type': 'application/json' } }) }
    await lib.adjuntarCfdi('1', 15)
    await lib.quitarAdjuntos('1', 15)
    await lib.getAdjuntos('1', 15)
    assert.deepEqual(calls.map(c => [c[0].replace(/^.*\/1\//, ''), c[1], c[2]]), [['cfdi/15/adjuntar', 'POST', '{"confirmar":true}'], ['cfdi/15/adjuntos', 'DELETE', '{"confirmar":true}'], ['cfdi/15/adjuntos', 'GET', undefined]])
  } finally { globalThis.fetch = original }
})

test('proveedor hibrido: se muestra como Aptus (modo prueba) y los CFDI de Creator tienen su etiqueta', () => {
  assert.equal(lib.esProveedorAptus({ proveedor: 'aptus', activo: true }), true)
  assert.equal(lib.esProveedorAptus({ proveedor: 'hibrido', activo: true }), true)
  assert.equal(lib.esProveedorAptus({ proveedor: 'creator', activo: true }), false)
  assert.equal(lib.esProveedorAptus(null), false)
  assert.equal(lib.ORIGEN_LABEL.creator, 'Importado de Creator')
  assert.equal(lib.listaQuery({ origen: 'creator' }), '?origen=creator')
})

test('vista previa PDF/XML: rutas del borrador', () => {
  assert.equal(lib.borradorPath('123'), 'cfdi/preparar/123/borrador')
  assert.equal(lib.borradorPath('123', { moneda: 'usd' }, 'xml'), 'cfdi/preparar/123/borrador?moneda=usd&formato=xml')
  assert.equal(lib.borradorComplementoPath('9'), 'cfdi/complemento/preparar/9/borrador?formato=pdf')
  assert.equal(lib.borradorComplementoPath('9', { tc_fuente: 'banxico', moneda: 'usd' }, 2, 'xml'), 'cfdi/complemento/preparar/9/borrador?tc_fuente=banxico&formato=xml&complemento=2')
})
