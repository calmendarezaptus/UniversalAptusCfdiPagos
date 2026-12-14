import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import ts from 'typescript'

const toModule = source => 'data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext } }).outputText).toString('base64')
const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8')
const api = read('../src/lib/api.ts').replace(/import\.meta\.env\.DEV/g, 'true').replace(/import\.meta\.env\.\w+/g, 'undefined')
const lib = await import(toModule(read('../src/lib/cfdi.ts').replace("from './api'", `from '${toModule(api)}'`)))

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

test('CSV: CFDI emitidos, facturas por timbrar y pagos por complementar', () => {
  const lineas = s => s.replace('﻿', '').split('\r\n')
  const ingreso = { id: 4, tipo: 'I', origen: 'aptus', estado: 'vigente', prueba: true, serie: 'A', folio: '4', invoice_number: 'INV-000874', payment_id: null, prebill_id: 14,
    receptor_rfc: 'XIA190128J61', total: 11600, moneda: 'MXN', metodo_pago: 'PUE', forma_pago: '03', fecha_timbrado: '2026-12-01T10:00:00', uuid: 'U-1', status_sat: 'Vigente' }
  const pago = { id: 5, tipo: 'P', origen: 'aptus', estado: 'vigente', serie: 'P', folio: '1', invoice_number: null, payment_id: '99', total: 0, moneda: 'XXX', documentos: [{ invoice_number: 'INV-1' }, { invoice_number: 'INV-2' }] }
  const c = lineas(lib.cfdisCsv([ingreso, pago]))
  assert.equal(c[0], 'Serie-folio,Tipo,Estado,Modo prueba,Origen,Facturas,Pago,Prebill,RFC receptor,Total,Moneda,Método,Forma,Fecha timbrado,UUID,Estatus SAT')
  assert.equal(c[1], 'A-4,Ingreso,Vigente,Sí,Timbrado en Aptus,INV-000874,,14,XIA190128J61,11600,MXN,PUE,03,2026-12-01T10:00:00,U-1,Vigente')
  assert.equal(c[2], 'P-1,Complemento de pago,Vigente,,Timbrado en Aptus,INV-1 INV-2,99,,,,XXX,,,,,')
  const p = lineas(lib.pendientesCsv([{ invoice_number: 'INV-000875', fecha: '2026-12-03', cliente_nombre: 'Cliente, de Prueba', prebill_id: 15, status_books: 'paid', total: 500, saldo: 0, moneda: 'MXN', motivo: 'Pagada sin CFDI', ultimo_cfdi: { estado: 'cancelado' } }]))
  assert.equal(p[1], 'INV-000875,2026-12-03,"Cliente, de Prueba",15,paid,500,0,MXN,0,500,Pagada sin CFDI,Cancelado')
  const g = lineas(lib.pagosCsv([{ payment_number: '7', fecha: '2026-12-04', cliente_nombre: 'X', forma_pago: '03', documentos: [{ invoice_number: 'INV-1' }], monto: 100, moneda: 'MXN', error_ultimo_intento: '=fallo' }]))
  assert.equal(g[1], "7,2026-12-04,X,03,INV-1,100,MXN,'=fallo")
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
