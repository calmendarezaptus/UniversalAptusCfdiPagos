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
]
const base = { cliente_id: '9', fecha: '2026-12-15', forma_pago: '03', cuenta_id: '77', moneda: 'MXN', tipo_cambio: '', referencia: '', importes: { 11: '1160', 12: '500.50' } }

test('validarFormPago: arma el cuerpo y suma', () => {
  const r = lib.validarFormPago(base, FACTURAS)
  assert.equal(r.error, null)
  assert.equal(r.total, 1660.5)
  assert.deepEqual(r.cuerpo, { cliente_id: '9', fecha: '2026-12-15', forma_pago: '03', cuenta_id: '77', moneda: 'MXN', facturas: [{ invoice_id: '11', importe: 1160 }, { invoice_id: '12', importe: 500.5 }] })
  const usd = lib.validarFormPago({ ...base, moneda: 'USD', tipo_cambio: ' 17.25 ', referencia: ' SPEI ' }, FACTURAS)
  assert.equal(usd.cuerpo.tipo_cambio, '17.25'); assert.equal(usd.cuerpo.referencia, 'SPEI')
})

test('validarFormPago: rechazos', () => {
  const err = cambio => lib.validarFormPago({ ...base, ...cambio }, FACTURAS).error
  assert.match(err({ cliente_id: '' }), /cliente/)
  assert.match(err({ importes: {} }), /al menos una factura/)
  assert.match(err({ importes: { 12: '500.51' } }), /pasa del saldo/)
  assert.match(err({ importes: { 11: '0' } }), /0\.01/)
  assert.match(err({ importes: { 11: '1.234' } }), /2 decimales/)
  assert.match(err({ importes: { 99: '1' } }), /ya no está/)
  assert.match(err({ fecha: '2999-01-01' }), /futura/)
  assert.match(err({ forma_pago: '' }), /forma de pago/)
  assert.match(err({ cuenta_id: '' }), /cuenta/)
  assert.match(err({ moneda: 'USD' }), /tipo de cambio/)
  assert.match(err({ referencia: 'x'.repeat(101) }), /100/)
})

test('formasPago: sin 99, del servidor o la lista local', () => {
  assert.ok(!lib.formasPago(null).some(f => f.v === '99'))
  assert.deepEqual(lib.formasPago({ puede_registrar: true, formas_pago: [{ clave: '03', nombre: 'Transferencia' }, { clave: '99', nombre: 'Por definir' }] }), [{ v: '03', label: '03 · Transferencia' }])
})

test('esperarOperacion: sigue hasta terminar y tolera errores de red', async () => {
  const estados = ['registrando_pago', null, 'pago_registrado', 'timbrando', 'completada']
  let i = 0
  const vistos = []
  const leer = async () => { const e = estados[i++]; if (!e) throw new Error('red'); return { operacion_id: 'op', estado: e, payment_id: e === 'registrando_pago' ? null : '55' } }
  const r = await lib.esperarOperacion('1', 'op', { onTick: o => vistos.push(o.estado) }, leer, async () => {})
  assert.equal(r.estado, 'completada')
  assert.deepEqual(vistos, ['registrando_pago', 'pago_registrado', 'timbrando', 'completada'])
  const err = await lib.esperarOperacion('1', 'op', {}, async () => ({ operacion_id: 'op', estado: 'error_timbrado', payment_id: '55' }), async () => {})
  assert.equal(err.estado, 'error_timbrado')
})
