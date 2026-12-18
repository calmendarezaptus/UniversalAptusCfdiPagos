import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import ts from 'typescript'

const toModule = source => 'data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext } }).outputText).toString('base64')
const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8')
const api = read('../src/lib/api.ts').replace(/import\.meta\.env\.DEV/g, 'true').replace(/import\.meta\.env\.\w+/g, 'undefined')
const cfdi = toModule(read('../src/lib/cfdi.ts').replace("from './api'", `from '${toModule(api)}'`))
const lib = await import(toModule(read('../src/lib/registrarPago.ts').replace("from '@/lib/cfdi'", `from '${cfdi}'`)))

const FACTURAS = [
  { invoice_id: '11', invoice_number: 'INV-1', moneda: 'MXN', total: 1160, saldo: 1160 },
  { invoice_id: '12', invoice_number: 'INV-2', moneda: 'MXN', total: 2320, saldo: 500.5 },
  { invoice_id: '13', invoice_number: 'INV-3', moneda: 'USD', total: 100, saldo: 100 },
]
const base = { customer_id: '9', fecha: '2026-12-15', modo_pago: 'Transferencia bancaria', cuenta_deposito_id: '77', tipo_cambio: '', referencia: '', descripcion: '', importes: { 11: '1160', 12: '500.50' } }

test('validarFormPago: arma el cuerpo y suma', () => {
  const r = lib.validarFormPago(base, FACTURAS, '2026-12-17')
  assert.equal(r.error, null)
  assert.equal(r.total, 1660.5); assert.equal(r.moneda, 'MXN')
  assert.deepEqual(r.cuerpo, { customer_id: '9', fecha: '2026-12-15', modo_pago: 'Transferencia bancaria', cuenta_deposito_id: '77', facturas: [{ invoice_id: '11', importe: 1160 }, { invoice_id: '12', importe: 500.5 }] })
  const usd = lib.validarFormPago({ ...base, importes: { 13: '100' }, tipo_cambio: ' 17.25 ', referencia: ' SPEI ', descripcion: ' nov ' }, FACTURAS, '2026-12-17')
  // Base USD (Ava Firm): el pago en MXN pide tipo de cambio; el de USD no.
  assert.match(lib.validarFormPago(base, FACTURAS, '2026-12-17', 'USD').error, /tipo de cambio.*MXN → USD/)
  assert.equal(lib.validarFormPago({ ...base, tipo_cambio: '0.0581' }, FACTURAS, '2026-12-17', 'USD').cuerpo.tipo_cambio, '0.0581')
  assert.equal(lib.validarFormPago({ ...base, importes: { 13: '100' } }, FACTURAS, '2026-12-17', 'USD').error, null)
  assert.match(lib.validarFormPago({ ...base, tipo_cambio: 'x' }, FACTURAS, '2026-12-17').error, /6 decimales/)
  assert.equal(usd.moneda, 'USD'); assert.equal(usd.cuerpo.tipo_cambio, '17.25'); assert.equal(usd.cuerpo.referencia, 'SPEI'); assert.equal(usd.cuerpo.descripcion, 'nov')
})

test('validarFormPago: rechazos', () => {
  const err = cambio => lib.validarFormPago({ ...base, ...cambio }, FACTURAS, '2026-12-17').error
  assert.match(err({ customer_id: '' }), /cliente/)
  assert.match(err({ importes: {} }), /al menos una factura/)
  assert.match(err({ importes: { 12: '500.51' } }), /pasa del saldo/)
  assert.match(err({ importes: { 11: '0' } }), /0\.01/)
  assert.match(err({ importes: { 11: '1.234' } }), /2 decimales/)
  assert.match(err({ importes: { 99: '1' } }), /ya no está/)
  assert.match(err({ importes: { 11: '1', 13: '1' } }), /misma moneda/)
  assert.match(err({ fecha: '2026-12-18' }), /futura/)
  assert.match(err({ modo_pago: '' }), /modo de pago/)
  assert.match(err({ cuenta_deposito_id: '' }), /cuenta/)
  assert.match(err({ importes: { 13: '1' } }), /tipo de cambio/)
  assert.match(err({ referencia: 'x'.repeat(101) }), /100/)
})

test('normalizar: opciones, vista previa y operación del servidor', () => {
  const o = lib.normalizarOpciones({ activo: true, fecha_hoy: '2026-12-17', modo_omision: 'Transferencia bancaria', cuenta_omision: { account_id: '77' },
    modos_pago: [{ modo: 'Transferencia bancaria', forma_sat: '03' }, 'Efectivo'], cuentas: [{ account_id: '77', account_name: 'BBVA', currency_code: 'MXN' }],
    moneda_base: 'usd', facturas: [{ invoice_id: '11', invoice_number: 'INV-1', saldo: 10, moneda: 'mxn', cfdi: [{ uuid: 'U' }], lleva_complemento: false, nota: 'PUE' }, { invoice_id: '12', saldo: 0 }] })
  assert.deepEqual(o.modos, [{ modo: 'Transferencia bancaria', nombre: 'Transferencia bancaria', forma_sat: '03' }, { modo: 'Efectivo', nombre: 'Efectivo', forma_sat: null }])
  assert.deepEqual(o.cuentas, [{ id: '77', nombre: 'BBVA', moneda: 'MXN' }])
  assert.equal(o.cuenta_omision, '77'); assert.equal(o.facturas.length, 1); assert.equal(o.facturas[0].uuid, 'U'); assert.equal(o.facturas[0].lleva_complemento, false); assert.equal(o.facturas[0].moneda, 'MXN'); assert.equal(o.moneda_base, 'USD')
  const p = lib.normalizarPreparado({ se_puede_registrar: true, bloqueantes: [], avisos: ['a'], pago_propuesto: { folio: 'PAG-1', monto: 10, moneda: 'MXN' }, complemento: { avisos: ['a', 'b'], documentos: [] } })
  assert.equal(p.se_puede_registrar, true); assert.deepEqual(p.avisos, ['a', 'b']); assert.equal(p.pago.folio, 'PAG-1'); assert.ok(p.complemento)
  assert.equal(lib.normalizarPreparado({ bloqueantes: ['x'] }).se_puede_registrar, false)
  const op = lib.normalizarOperacion({ operacion_id: 41, folio: 'OP-41', estado: 'complemento_iniciado', pago: { payment_id: '55', payment_number: 'PAY-9' }, complemento: { cfdi_id: 501 }, reintentar: false })
  assert.equal(op.operacion_id, '41'); assert.equal(op.payment_number, 'PAY-9'); assert.deepEqual(op.cfdi_ids, [501]); assert.equal(lib.pagoCreado(op), true)
})

test('esperarOperacion: sigue hasta terminar o hasta que el complemento queda en marcha', async () => {
  const estados = ['creando_pago', null, 'pago_creado', 'timbrando', 'completada']
  let i = 0
  const vistos = []
  const leer = async () => { const e = estados[i++]; if (!e) throw new Error('red'); return lib.normalizarOperacion({ operacion_id: 'op', estado: e }) }
  const r = await lib.esperarOperacion('1', 'op', { onTick: o => vistos.push(o.estado) }, leer, async () => {})
  assert.equal(r.estado, 'completada')
  assert.deepEqual(vistos, ['creando_pago', 'pago_creado', 'timbrando', 'completada'])
  const enMarcha = await lib.esperarOperacion('1', 'op', {}, async () => lib.normalizarOperacion({ operacion_id: 'op', estado: 'complemento_iniciado', complemento: { cfdi_id: 7 } }), async () => {})
  assert.deepEqual(enMarcha.cfdi_ids, [7])
})

test('contrato en vivo de Ava Firm: opciones y preparar', () => {
  const o = lib.normalizarOpciones({ activo: true, modos_pago: [{ modo: 'Bank Transfer', forma: '03', nombre: 'Transferencia' }], modo_omision: 'Bank Transfer', cuenta_deposito_omision: null, fecha_omision: '2026-12-18',
    cuentas_deposito: [{ account_id: '358', account_name: 'Fondos sin depositar', account_type: 'cash', currency_code: 'USD' }],
    facturas: [{ invoice_id: '44', invoice_number: '000044', moneda: 'MXN', total: 4640, saldo: 4640, cfdi: [{ cfdi_id: 24, uuid: 'U44', metodo_pago: 'PPD' }], lleva_complemento: true }, { invoice_id: '35', saldo: 13920, cfdi: [], lleva_complemento: false }] })
  assert.deepEqual(o.modos, [{ modo: 'Bank Transfer', nombre: 'Transferencia', forma_sat: '03' }])
  assert.equal(o.modo_omision, 'Bank Transfer'); assert.equal(o.cuenta_omision, null); assert.equal(o.fecha_hoy, '2026-12-18')
  assert.deepEqual(o.cuentas, [{ id: '358', nombre: 'Fondos sin depositar', moneda: 'USD' }])
  assert.equal(o.facturas[0].uuid, 'U44'); assert.equal(o.facturas[1].uuid, null); assert.equal(o.moneda_base, null)
  const p = lib.normalizarPreparado({ se_puede_registrar: false, bloqueantes: ['falta tipo_cambio'], avisos: [],
    pago_propuesto: { payment_number: null, amount: 1000, currency_code: 'MXN', exchange_rate: 0.0581, payment_mode: 'Bank Transfer', date: '2026-12-18', cuenta_deposito_id: '358', forma_pago_sat: '03', moneda_base: 'USD' }, complemento: { documentos: [] } })
  assert.deepEqual(p.pago, { folio: null, monto: 1000, moneda: 'MXN', fecha: '2026-12-18', modo_pago: 'Bank Transfer', forma_pago: '03', cuenta: null, cuenta_id: '358', tipo_cambio: 0.0581, moneda_base: 'USD' })
})

test('tipo de cambio sugerido: lo da el servidor en moneda base por 1 unidad del pago (no se invierte aquí)', () => {
  // Respuesta real del servidor de Ava Firm (2026-12-18).
  const vivo = lib.normalizarTipoCambio({ moneda: 'MXN', moneda_base: 'USD', fecha: '2026-12-18', tipo_cambio: 0.050186, fuente: 'banxico_fix', fix: [{ moneda: 'USD', valor: 19.9257, fecha_fix: '2026-12-17', fecha_solicitada: '2026-12-18' }], formula: 'USD por 1 MXN = 1 / FIX USD 19.9257 = 0.050186' }, 'MXN')
  assert.deepEqual(vivo, { moneda_base: 'USD', moneda: 'MXN', requiere: true, valor: 0.050186, fix: 19.9257, fecha_fix: '2026-12-17', fuente: 'banxico_fix', formula: 'USD por 1 MXN = 1 / FIX USD 19.9257 = 0.050186', error: null })
  const mismaMoneda = lib.normalizarTipoCambio({ moneda: 'USD', moneda_base: 'USD', tipo_cambio: 1, fuente: 'misma_moneda', fix: [], formula: 'El pago está en la moneda base (USD): tipo de cambio 1.' }, 'USD')
  assert.equal(mismaMoneda.requiere, false); assert.equal(mismaMoneda.fix, null)
  const t = lib.normalizarTipoCambio({ moneda_base: 'usd', moneda: 'MXN', tipo_cambio: 0.050085, fuente: 'banxico', fix: 19.966, fecha_fix: '2026-12-17' }, 'MXN')
  assert.deepEqual(t, { moneda_base: 'USD', moneda: 'MXN', requiere: true, valor: 0.050085, fix: 19.966, fecha_fix: '2026-12-17', fuente: 'banxico', formula: null, error: null })
  assert.equal(lib.tcTexto(t.valor), '0.050085'); assert.equal(lib.tcTexto(1 / 19.966), '0.050085')
  const igual = lib.normalizarTipoCambio({ moneda_base: 'USD', tipo_cambio: 1 }, 'usd')
  assert.equal(igual.requiere, false)
  const sinBx = lib.normalizarTipoCambio({ moneda_base: 'USD', moneda: 'MXN', tipo_cambio: null, banxico_error: 'sin FIX' }, 'MXN')
  assert.equal(sinBx.requiere, true); assert.equal(sinBx.valor, null); assert.equal(sinBx.error, 'sin FIX')
})
