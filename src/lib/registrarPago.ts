// Registrar un pago en Books y timbrar su complemento en un solo paso. La función de Catalyst valida y pasa
// todo a ReportesSandbox, que crea el pago en Books y timbra (modo prueba). Contrato de ReportesSandbox
// (2026-12-17): opciones, preparar, registrar, operacion/:id (+ reintentar / descartar) y operaciones.
// Las respuestas se normalizan aquí: si el servidor cambia un nombre de campo, solo se toca este archivo.
import { formatMoney, idsDeTrabajo, postArchivo, read, url, type FormatoBorrador, type Preparado, type Trabajo } from '@/lib/cfdi'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Obj = Record<string, any>
const isObj = (d: unknown): d is Obj => !!d && typeof d === 'object' && !Array.isArray(d)
const str = (...v: unknown[]) => { for (const x of v) if ((typeof x === 'string' && x !== '') || typeof x === 'number') return String(x); return '' }
const numero = (...v: unknown[]) => { for (const x of v) if (x !== null && x !== undefined && x !== '' && Number.isFinite(Number(x))) return Number(x); return null }

export interface ClientePago { customer_id: string; nombre: string }
export interface ModoPago { modo: string; nombre: string; forma_sat: string | null } // modo: el de Books (se manda); nombre: para mostrar
export interface CuentaPago { id: string; nombre: string; moneda: string | null }
export interface FacturaSaldo {
  invoice_id: string; invoice_number: string; fecha: string | null; moneda: string; total: number | null; saldo: number
  uuid: string | null; lleva_complemento: boolean; nota: string | null
}
export interface OpcionesPago {
  activo: boolean; motivo: string | null; modos: ModoPago[]; cuentas: CuentaPago[]
  modo_omision: string | null; cuenta_omision: string | null; fecha_hoy: string | null; facturas: FacturaSaldo[]
  moneda_base: string | null // moneda base de Books (USD en Ava Firm): un pago en otra moneda pide tipo de cambio
}
export function normalizarOpciones(d: Obj): OpcionesPago {
  const modos = (Array.isArray(d.modos_pago) ? d.modos_pago : []).map((m: any): ModoPago => typeof m === 'string' ? { modo: m, nombre: m, forma_sat: null }
    : { modo: str(m?.modo, m?.payment_mode, m?.nombre, m?.name), nombre: str(m?.nombre, m?.modo, m?.payment_mode, m?.name), forma_sat: str(m?.forma_sat, m?.forma_pago, m?.forma) || null }).filter((m: ModoPago) => m.modo)
  const cuentas = (Array.isArray(d.cuentas_deposito) ? d.cuentas_deposito : Array.isArray(d.cuentas) ? d.cuentas : []).map((c: any): CuentaPago => ({
    id: str(c?.cuenta_deposito_id, c?.account_id, c?.cuenta_id, c?.id), nombre: str(c?.nombre, c?.account_name, c?.name) || 'Cuenta', moneda: str(c?.moneda, c?.currency_code) || null,
  })).filter((c: CuentaPago) => c.id)
  const facturas = (Array.isArray(d.facturas) ? d.facturas : []).map((f: any): FacturaSaldo => ({
    invoice_id: str(f?.invoice_id), invoice_number: str(f?.invoice_number, f?.numero) || str(f?.invoice_id), fecha: str(f?.fecha, f?.date) || null,
    moneda: (str(f?.moneda, f?.currency_code) || 'MXN').toUpperCase(), total: numero(f?.total), saldo: numero(f?.saldo, f?.balance) ?? 0,
    uuid: str(f?.uuid, Array.isArray(f?.cfdi) ? f.cfdi.find((c: any) => c?.uuid)?.uuid : f?.cfdi?.uuid) || null, lleva_complemento: f?.lleva_complemento !== false, nota: str(f?.nota) || null,
  })).filter((f: FacturaSaldo) => f.invoice_id && f.saldo > 0)
  const om = d.cuenta_deposito_omision ?? d.cuenta_omision
  const cuentaOm = isObj(om) ? str(om.cuenta_deposito_id, om.account_id, om.id) : str(om)
  const modoOm = isObj(d.modo_omision) ? str(d.modo_omision.modo, d.modo_omision.nombre) : str(d.modo_omision)
  return { activo: d.activo !== false, motivo: str(d.motivo, d.mensaje) || null, modos, cuentas, modo_omision: modoOm || null, cuenta_omision: cuentaOm || null, fecha_hoy: str(d.fecha_omision, d.fecha_hoy) || null, facturas,
    moneda_base: str(d.moneda_base, d.base_currency, d.base_currency_code).toUpperCase() || null }
}

// Vista previa: el pago propuesto (folio provisional) y el complemento.
export interface PagoPreparado {
  se_puede_registrar: boolean; bloqueantes: string[]; avisos: string[]
  pago: { folio: string | null; monto: number | null; moneda: string | null; fecha: string | null; modo_pago: string | null; forma_pago: string | null; cuenta: string | null; cuenta_id: string | null; tipo_cambio: number | null; moneda_base: string | null }
  complemento: (Preparado & { sin_complemento?: { invoice_number: string; motivo: string }[] }) | null
}
export function normalizarPreparado(d: Obj): PagoPreparado {
  const p: Obj = isObj(d.pago_propuesto) ? d.pago_propuesto : {}
  const c: Obj | null = isObj(d.complemento) ? d.complemento : null
  return {
    se_puede_registrar: d.se_puede_registrar === true,
    bloqueantes: [...(Array.isArray(d.bloqueantes) ? d.bloqueantes : []), ...(Array.isArray(c?.bloqueantes) ? c.bloqueantes : [])].map(String),
    avisos: [...new Set([...(Array.isArray(d.avisos) ? d.avisos : []), ...(Array.isArray(c?.avisos) ? c.avisos : [])].map(String))],
    pago: {
      folio: str(p.folio, p.payment_number) || null, monto: numero(p.monto, p.amount), moneda: str(p.moneda, p.currency_code) || null, fecha: str(p.fecha, p.date) || null,
      modo_pago: str(p.modo_pago, p.payment_mode) || null, forma_pago: str(p.forma_pago_sat, p.forma_pago, p.forma_sat) || null, cuenta: str(p.cuenta, p.cuenta_deposito, p.account_name) || null, cuenta_id: str(p.cuenta_deposito_id, p.account_id) || null,
      tipo_cambio: numero(p.tipo_cambio, p.exchange_rate), moneda_base: str(p.moneda_base, d.moneda_base).toUpperCase() || null,
    },
    complemento: c ? ({ bloqueantes: [], avisos: [], puede_timbrar: true, ...c } as unknown as PagoPreparado['complemento']) : null,
  }
}

// Tipo de cambio sugerido para el pago (FIX de Banxico), ya expresado como lo pide Books:
// moneda base por 1 unidad del pago (en Ava Firm, USD por 1 MXN = 1 / FIX). Lo calcula el servidor; aquí no se invierte.
// Servidor de Ava Firm (2026-12-18): { moneda, moneda_base, fecha, tipo_cambio, fuente, fix: [{ moneda, valor, fecha_fix, fecha_solicitada }], formula }.
export interface TipoCambioPago { moneda_base: string | null; moneda: string; requiere: boolean; valor: number | null; fix: number | null; fecha_fix: string | null; fuente: string | null; formula: string | null; error: string | null }
export function normalizarTipoCambio(d: Obj, moneda: string): TipoCambioPago {
  // fix: lista de FIX usados (el de USD primero); antes se aceptaba un número o banxico{}.
  const fixes: Obj[] = Array.isArray(d.fix) ? d.fix.filter(isObj) : []
  const bx: Obj = fixes.find(x => str(x.moneda).toUpperCase() === 'USD') ?? fixes[0] ?? (isObj(d.banxico) ? d.banxico : {})
  const base = str(d.moneda_base, d.base_currency).toUpperCase() || null
  const m = (str(d.moneda) || moneda).toUpperCase()
  const valor = numero(d.tipo_cambio, d.valor, d.sugerido)
  return {
    moneda_base: base, moneda: m, requiere: typeof d.requiere === 'boolean' ? d.requiere : !!base && base !== m,
    valor: valor !== null && valor > 0 ? valor : null, fix: numero(bx.valor, bx.tipo_cambio, Array.isArray(d.fix) ? null : d.fix, d.tipo_cambio_fix), fecha_fix: str(bx.fecha_fix, d.fecha_fix) || null,
    fuente: str(d.fuente) || null, formula: str(d.formula) || null, error: str(d.error, d.banxico_error) || null,
  }
}
export const getTipoCambioPago = (org: string, fecha: string, moneda: string) =>
  read<Obj>(org, `pagos/tipo-cambio?fecha=${encodeURIComponent(fecha)}&moneda=${encodeURIComponent(moneda)}`, isObj).then(d => normalizarTipoCambio(d, moneda))
// Hasta 6 decimales, sin ceros de sobra (lo que se escribe en el campo).
export const tcTexto = (n: number) => String(Number(n.toFixed(6)))
// Vista previa del complemento (PDF o XML) del pago que todavía no está en Books. No escribe.
export const borradorPagoNuevo = (org: string, cuerpo: CuerpoPago, complemento: number, formato: FormatoBorrador) =>
  postArchivo(org, `pagos/preparar/borrador?formato=${formato}`, { ...cuerpo, ...(complemento > 1 ? { complemento } : {}) })

export type EstadoOperacion = 'nueva' | 'creando_pago' | 'pago_creado' | 'timbrando' | 'complemento_iniciado' | 'completada' | 'error_pago' | 'error_complemento' | 'descartada'
export const OPERACION_TERMINADA: string[] = ['completada', 'error_pago', 'error_complemento', 'descartada']
export interface OperacionPago {
  operacion_id: string; folio: string | null; estado: EstadoOperacion | string; error: string | null; reintentar: boolean
  payment_id: string | null; payment_number: string | null; cliente: string | null; monto: number | null; moneda: string | null; fecha: string | null
  cfdi_ids: number[]; avisos: string[]
}
export function normalizarOperacion(d: Obj): OperacionPago {
  const pago: Obj = isObj(d.pago) ? d.pago : {}
  const comp: Obj = isObj(d.complemento) ? d.complemento : {}
  const ids = Array.isArray(d.cfdi_ids) ? d.cfdi_ids : idsDeTrabajo(comp as Trabajo)
  return {
    operacion_id: str(d.operacion_id), folio: str(d.folio) || null, estado: str(d.estado), error: str(d.error, isObj(d.error) ? d.error.message : '') || null,
    reintentar: d.reintentar === true, payment_id: str(pago.payment_id, d.payment_id) || null, payment_number: str(pago.payment_number, pago.folio, d.payment_number) || null,
    cliente: str(pago.customer_name, pago.cliente, d.cliente, d.customer_name) || null, monto: numero(pago.monto, pago.amount, d.monto), moneda: str(pago.moneda, pago.currency_code, d.moneda) || null,
    fecha: str(pago.fecha, d.creado_en, d.fecha) || null, cfdi_ids: ids.filter((x: unknown) => Number.isInteger(x)), avisos: Array.isArray(d.avisos) ? d.avisos.map(String) : [],
  }
}
const esOperacionCruda = (d: unknown): d is Obj => isObj(d) && (typeof d.operacion_id === 'string' || Number.isInteger(d.operacion_id)) && typeof d.estado === 'string'

export interface FormPago {
  customer_id: string; fecha: string; modo_pago: string; cuenta_deposito_id: string; tipo_cambio: string; referencia: string; descripcion: string
  importes: Record<string, string> // invoice_id → monto escrito; solo las facturas elegidas
}
export interface CuerpoPago {
  customer_id: string; fecha: string; modo_pago: string; cuenta_deposito_id: string; tipo_cambio?: string; referencia?: string; descripcion?: string
  facturas: { invoice_id: string; importe: number }[]; confirmar_tipo_cambio?: boolean
}

const redondear = (n: number) => Math.round(n * 100) / 100
export const monedaDe = (facturas: FacturaSaldo[], importes: Record<string, string>) => facturas.find(x => x.invoice_id in importes)?.moneda ?? facturas[0]?.moneda ?? 'MXN'
// Revisa el formulario y arma el cuerpo. Los montos no pueden pasar del saldo de cada factura.
// El tipo de cambio se pide si la moneda del pago no es la base de Books (si no se sabe la base, si no es MXN);
// escrito en cualquier otro caso, también se manda.
export const pideTipoCambio = (moneda: string, monedaBase?: string | null) => moneda !== (monedaBase || 'MXN')
export function validarFormPago(f: FormPago, facturas: FacturaSaldo[], hoy = hoyIso(), monedaBase: string | null = null): { error: string | null; cuerpo: CuerpoPago | null; total: number; moneda: string } {
  const moneda = monedaDe(facturas, f.importes)
  let total = 0
  const fallo = (error: string) => ({ error, cuerpo: null, total, moneda })
  if (!f.customer_id) return fallo('Elige el cliente.')
  const elegidas = Object.entries(f.importes)
  if (!elegidas.length) return fallo('Elige al menos una factura y el monto que se paga.')
  const lista: CuerpoPago['facturas'] = []
  for (const [id, texto] of elegidas) {
    const fac = facturas.find(x => x.invoice_id === id)
    if (!fac) return fallo('Una factura elegida ya no está en la lista. Vuelve a cargar las facturas.')
    if (fac.moneda !== moneda) return fallo('Todas las facturas del pago deben estar en la misma moneda.')
    const v = texto.trim()
    if (!/^\d{1,12}(\.\d{1,2})?$/.test(v) || Number(v) < 0.01) return fallo(`${fac.invoice_number}: escribe un monto mayor o igual a 0.01, con hasta 2 decimales.`)
    if (Number(v) > fac.saldo + 0.001) return fallo(`${fac.invoice_number}: el monto (${formatMoney(Number(v), fac.moneda)}) pasa del saldo (${formatMoney(fac.saldo, fac.moneda)}).`)
    total = redondear(total + Number(v))
    lista.push({ invoice_id: id, importe: Number(v) })
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha)) return fallo('Escribe la fecha del pago.')
  if (f.fecha > hoy) return fallo('La fecha del pago no puede ser futura.')
  if (!f.modo_pago) return fallo('Elige el modo de pago.')
  if (!f.cuenta_deposito_id) return fallo('Elige la cuenta de depósito.')
  const tc = f.tipo_cambio.trim()
  const tcValido = /^\d{1,6}(\.\d{1,6})?$/.test(tc) && Number(tc) > 0
  if (pideTipoCambio(moneda, monedaBase) && !tcValido) return fallo(`Escribe el tipo de cambio del pago (${moneda} → ${monedaBase || 'MXN'}, hasta 6 decimales).`)
  if (tc && !tcValido) return fallo('El tipo de cambio admite hasta 6 decimales y debe ser mayor que 0.')
  if (f.referencia.trim().length > 100) return fallo('La referencia admite hasta 100 caracteres.')
  if (f.descripcion.trim().length > 500) return fallo('La descripción admite hasta 500 caracteres.')
  return {
    error: null, total, moneda,
    cuerpo: {
      customer_id: f.customer_id, fecha: f.fecha, modo_pago: f.modo_pago, cuenta_deposito_id: f.cuenta_deposito_id,
      ...(tc ? { tipo_cambio: tc } : {}), ...(f.referencia.trim() ? { referencia: f.referencia.trim() } : {}),
      ...(f.descripcion.trim() ? { descripcion: f.descripcion.trim() } : {}), facturas: lista,
    },
  }
}
export function hoyIso(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

type Fail = Error & { uncertain?: boolean; status?: number }
const fail = (message: string, uncertain: boolean, status?: number) => Object.assign(new Error(message), { uncertain, status }) as Fail
const INCIERTO = ' Puede que el pago sí se haya registrado: usa "Reintentar" (no lo duplica) o revisa en Books.'
const mensajeError = (data: any, status: number, porOmision: string) =>
  [typeof data?.error === 'string' ? data.error : `${porOmision} (HTTP ${status}).`, ...(Array.isArray(data?.bloqueantes) ? data.bloqueantes : [])].join(' ')

async function enviar(org: string, path: string, body: unknown, incierto: boolean): Promise<Obj> {
  let r: Response
  try { r = await fetch(url(org, path), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) }) }
  catch { throw incierto ? fail('Se perdió la respuesta.' + INCIERTO, true) : new Error('No hay conexión con el servicio de CFDI.') }
  const data = await r.json().catch(() => null)
  if (!r.ok) {
    const duda = incierto && (data?.outcome_unknown === true || (!data?.stage && r.status >= 500))
    throw fail(mensajeError(data, r.status, 'El servidor rechazó la petición') + (duda ? INCIERTO : ''), duda, r.status)
  }
  if (!isObj(data)) throw incierto ? fail('No se pudo confirmar.' + INCIERTO, true) : new Error('Respuesta inesperada del servicio de CFDI.')
  return data
}

export const getClientesPago = (org: string) =>
  read<any[]>(org, 'clientes', Array.isArray).then(rows => rows.map(r => ({ customer_id: str(r?.zoho_id, r?.customer_id), nombre: str(r?.nombre, r?.display_name) }))
    .filter(c => /^\d+$/.test(c.customer_id) && c.nombre).sort((a, b) => a.nombre.localeCompare(b.nombre)))
export const getOpcionesPago = (org: string, customerId?: string) =>
  read<Obj>(org, `pagos/opciones${customerId ? `?customer_id=${encodeURIComponent(customerId)}` : ''}`, isObj).then(normalizarOpciones)
export const prepararPago = (org: string, cuerpo: CuerpoPago) => enviar(org, 'pagos/preparar', cuerpo, false).then(normalizarPreparado)

// Crea el pago en Books. Si se pierde la respuesta, se reintenta con la MISMA clave (el servidor no duplica el pago).
export async function registrarPago(org: string, cuerpo: CuerpoPago, clave: string): Promise<OperacionPago> {
  const d = await enviar(org, 'pagos/registrar', { ...cuerpo, clave_idempotencia: clave, confirmar: true }, true)
  if (!esOperacionCruda(d)) throw fail('No se pudo confirmar el registro.' + INCIERTO, true)
  return normalizarOperacion(d)
}
export const getOperacion = (org: string, id: string) => read<Obj>(org, `pagos/operacion/${encodeURIComponent(id)}`, esOperacionCruda).then(normalizarOperacion)
export async function accionOperacion(org: string, id: string, accion: 'reintentar' | 'descartar'): Promise<OperacionPago> {
  const d = await enviar(org, `pagos/operacion/${encodeURIComponent(id)}/${accion}`, { confirmar: true }, false)
  if (!esOperacionCruda(d)) throw new Error('Respuesta inesperada del servicio de CFDI.')
  return normalizarOperacion(d)
}
export const getOperaciones = (org: string) =>
  read<unknown>(org, 'pagos/operaciones', d => Array.isArray(d) || (isObj(d) && Array.isArray(d.operaciones)))
    .then(d => (Array.isArray(d) ? d : (d as Obj).operaciones as unknown[]).filter(esOperacionCruda).map(normalizarOperacion))

// Sigue la operación hasta que termina o deja el complemento en marcha (crear el pago y timbrar puede tardar hasta 2 min).
export async function esperarOperacion(org: string, id: string, { cada = 3000, max = 200000, onTick }: { cada?: number; max?: number; onTick?: (o: OperacionPago) => void } = {},
  leer: (org: string, id: string) => Promise<OperacionPago> = getOperacion, dormir = (ms: number) => new Promise(r => setTimeout(r, ms))): Promise<OperacionPago> {
  const inicio = Date.now()
  let ultima: OperacionPago | null = null
  while (Date.now() - inicio < max) {
    try { ultima = await leer(org, id); onTick?.(ultima) } catch { /* reintenta */ }
    if (ultima && (OPERACION_TERMINADA.includes(ultima.estado) || (ultima.estado === 'complemento_iniciado' && ultima.cfdi_ids.length))) return ultima
    await dormir(cada)
  }
  if (ultima) return ultima
  throw new Error('No se pudo seguir la operación. Revisa "Operaciones recientes" y Books antes de volver a capturarlo.')
}

export const ETAPA_LABEL: Record<string, string> = {
  nueva: 'Iniciando…', creando_pago: 'Creando el pago en Books…', pago_creado: 'Pago creado en Books', timbrando: 'Timbrando el complemento…', complemento_iniciado: 'Complemento en proceso',
  completada: 'Pago registrado y complemento timbrado', error_pago: 'No se creó el pago', error_complemento: 'Pago creado; el complemento no se timbró', descartada: 'Operación descartada',
}
export const pagoCreado = (o: OperacionPago) => !!o.payment_id || ['pago_creado', 'timbrando', 'complemento_iniciado', 'completada', 'error_complemento'].includes(o.estado)
