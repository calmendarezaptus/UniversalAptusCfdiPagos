import { API_BASE } from './api'

// CFDI con el proveedor `aptus` de ReportesSandbox vía aptus_cfdi_services (hoy solo modo prueba).
// Esta librería es la misma en las tres pantallas del proyecto (Por timbrar, CFDI emitidos y
// Complementos de pago).
export interface Option { ID: string; display: string; secondary?: string; fotoUrl?: string }

export type Estado = 'timbrando' | 'vigente' | 'cancelacion_en_proceso' | 'cancelado' | 'error'
export interface Proveedor {
  proveedor: string; proveedor_nombre?: string; activo: boolean; modo?: string; emisor?: string; momento?: 'al_pagar' | 'al_facturar'
  api?: { configurada: boolean; faltan?: string[]; error?: string | null; host?: string }
  trabajos_en_curso?: unknown[]
  adjuntos?: ResumenAdjuntos
}
// ── Archivos adjuntos en Books (ReportesSandbox ya no los guarda en disco) ──
export type EstadoAdjunto = 'pendiente' | 'subido' | 'error' | 'eliminado'
export interface Adjunto {
  tipo: 'xml' | 'pdf' | 'acuse_xml'; entidad: 'invoice' | 'customerpayment'; entidad_id: string; en_books: boolean; estado: EstadoAdjunto
  nombre: string; bytes?: number | null; subido_en?: string | null; verificado_en?: string | null; intentos?: number; error?: string | null; proximo_intento?: string | null
}
export interface ResumenAdjuntos { adjuntar_en_books: boolean; campo_uuid?: string | null; subidos?: number; pendientes?: number; errores?: number; aviso?: string | null }
export interface ResultadoAdjuntar { subidos?: number; errores?: number; pendientes?: number; avisos?: string[]; mensaje?: string }
export const ADJUNTO_LABEL: Record<Adjunto['tipo'], string> = { xml: 'XML', pdf: 'PDF', acuse_xml: 'Acuse de cancelación (XML)' }
export const ESTADO_ADJUNTO_LABEL: Record<EstadoAdjunto, string> = { pendiente: 'Por subir', subido: 'En Books', error: 'Error', eliminado: 'Quitado' }
// Cuántos hay en cada estado; `porReintentar` = pendientes + errores.
export function cuentaAdjuntos(l: Adjunto[] = []) {
  const n = (e: EstadoAdjunto) => l.filter(a => a.estado === e).length
  return { subidos: n('subido'), pendientes: n('pendiente'), errores: n('error'), eliminados: n('eliminado'), porReintentar: n('pendiente') + n('error') }
}
// Dónde quedó cada adjunto: la factura (por número, si el CFDI la conoce) o el pago.
export function destinoAdjunto(a: Adjunto, c: Pick<Cfdi, 'invoice_id' | 'invoice_number' | 'facturas' | 'documentos'>): string {
  if (a.entidad === 'customerpayment') return 'Pago'
  const num = c.facturas?.find(f => f.invoice_id === a.entidad_id)?.invoice_number
    ?? (c.invoice_id === a.entidad_id ? c.invoice_number : null)
    ?? c.documentos?.find(d => d.invoice_id === a.entidad_id)?.invoice_number
  return num ? `Factura ${num}` : 'Factura'
}
export interface Pendiente {
  invoice_id: string; invoice_number: string; status_books: string; fecha: string; total: number; saldo: number; moneda: string
  cliente_id: string; cliente_nombre: string; prebill_id: number | null; motivo: string; ultimo_cfdi: { id?: number; uuid?: string; estado?: Estado } | null
  // fase 3: una factura puede tener varios CFDI y quedar timbrada en parte
  estado?: 'pendiente' | 'parcial' | 'timbrando'; timbrado?: number; saldo_por_timbrar?: number
  cfdi?: { cfdi_id: number; estado: Estado; modo?: ModoCfdi; parte?: number | null; partes?: number | null; uuid?: string | null; porcion?: number; excluido?: number }[]
}
export interface Pendientes { proveedor: string; momento: string; solo_prebills: boolean; total: number; parciales?: number; facturas: Pendiente[] }
export interface ConceptoPrep {
  linea: number; nombre?: string; descripcion_books?: string; concepto: string | null; reconocido_por?: string | null; cantidad: number; valor_unitario: number
  importe: number; descuento: number; iva?: number; iva_books?: number; tasa?: number; clave_prod_serv?: string; clave_unidad?: string; objeto_imp?: string; incluido: boolean
}
export interface Receptor {
  rfc: string; nombre: string; regimen_fiscal: string; cp: string; uso_cfdi: string; tipo: string; residencia_fiscal?: string | null; num_reg_id_trib?: string | null
  origen?: Record<string, string>
}
// ── Moneda y tipo de cambio (fase 2; USD y EUR desde la fase 3) y receptor (fase 3) ──
export type MonedaCfdi = 'factura' | 'mxn' | 'usd' | 'eur'
export type FuenteTc = 'books' | 'banxico' | 'manual'
// receptor_id: ausente = el de omisión del cliente; 'principal' = el cliente padre; número = razón social hija.
export type ReceptorId = number | 'principal'
export interface OpcionesMoneda { moneda?: MonedaCfdi; tc_fuente?: FuenteTc; tipo_cambio?: string; receptor_id?: ReceptorId }
// Monedas a las que se puede timbrar una factura: la suya, de MXN a USD/EUR y de USD/EUR a MXN (USD↔EUR no).
export function monedasDestino(monedaFactura?: string | null): { v: MonedaCfdi; label: string }[] {
  const m = (monedaFactura || 'MXN').toUpperCase()
  const propia = { v: 'factura' as MonedaCfdi, label: `${m} (la de la factura)` }
  if (m === 'MXN') return [propia, { v: 'usd', label: 'USD (convertir)' }, { v: 'eur', label: 'EUR (convertir)' }]
  return [propia, { v: 'mxn', label: 'MXN (convertir)' }]
}
// Hay tipo de cambio que elegir si la factura o el CFDI no están en MXN.
export const usaTipoCambio = (monedaFactura?: string | null, moneda?: MonedaCfdi) =>
  (!!monedaFactura && monedaFactura.toUpperCase() !== 'MXN') || moneda === 'usd' || moneda === 'eur'

// ── Razones sociales (fase 3): el cliente padre (id null, principal) y sus hijas ──
export interface RazonSocial {
  id: number | null; principal: boolean; cliente_id: string; rfc: string; nombre: string; regimen_fiscal: string; cp: string; uso_cfdi_omision?: string
  residencia_fiscal?: string | null; num_reg_id_trib?: string | null; email?: string | null; notas?: string | null; activa: boolean; tipo?: string
  validacion?: { estado: 'lista' | 'incompleta' | 'invalida'; faltan?: string[]; bloqueantes?: string[]; avisos?: string[] }
  cfdi?: { total: number; vigentes: number; monto_por_moneda?: { moneda: string; monto: number }[] }; ultimo_uso?: string | null
}
export interface RazonesCliente {
  cliente: { id: string; nombre: string; moneda?: string; status?: string }; razon_social_omision_id: number | null
  receptor_omision: 'principal' | number; razones: RazonSocial[]
}
export const razonKey = (r: Pick<RazonSocial, 'id'>): ReceptorId => r.id ?? 'principal'

// ── Varios CFDI por factura (fase 3) ──
export type ModoCfdi = 'completa' | 'por_conceptos' | 'por_importe' | 'agrupada'
export const MODO_LABEL: Record<string, string> = { completa: 'Completa', por_conceptos: 'Por conceptos', por_importe: 'Por importe', agrupada: 'Agrupado' }
export interface LineaFactura {
  linea_id: string; linea: number; nombre: string; concepto: string | null; timbrable: boolean; motivo: string | null; tasa: number | null; moneda: string
  base: number; iva: number; importe: number; timbrado: number; saldo_base: number; saldo_iva: number; saldo: number
}
export interface Porcion {
  invoice_id?: string; invoice_number?: string; moneda_factura?: string; subtotal?: number; iva?: number; total: number; excluido?: number
  moneda_cfdi?: string; tipo_cambio?: number | null; subtotal_cfdi?: number; iva_cfdi?: number; total_cfdi?: number
  lineas?: { linea_id: string; concepto?: string | null; base: number; iva: number; importe: number; importe_linea?: number; completa?: boolean; excluido?: boolean }[]
}
export interface ConceptoSolicitud { claveProd?: string; cantidad?: number; descripcion?: string; valorUnitario?: number; importe?: number; descuento?: number; descripcionPDF?: string }
export interface ParteDivision {
  parte: number; partes: number; folio: string; receptor_id: ReceptorId | null; receptor_fuente?: string; receptor?: Receptor
  lineas: Porcion['lineas']; importe_pedido?: number | null; porcion?: Porcion; moneda_cfdi?: string; conversion?: string | null; tipo_cambio?: number | null
  metodo_pago?: string; forma_pago?: string; referencias?: string[]; conceptos?: (ConceptoPrep | ConceptoSolicitud)[]
  totales?: { cfdi?: Record<string, number>; books?: Record<string, number> }; puede_timbrar: boolean; bloqueantes: string[]; avisos: string[]
}
export interface Division {
  invoice_id: string; invoice_number: string; status_books?: string; cliente?: { id: string; nombre: string }; modo: 'por_conceptos' | 'por_importe'; agrupar?: 'concepto' | null
  moneda_factura: string; moneda_cfdi: string; conversion?: string | null; tipo_cambio?: number | null; tipo_cambio_info?: TipoCambioInfo | null; requiere_confirmar_tipo_cambio?: boolean
  total_factura: number; timbrado: number; saldo_por_timbrar: number; saldo_timbrable: number; total_partes: number; saldo_despues: number
  lineas: LineaFactura[]; partes: ParteDivision[]; cfdi_existentes?: Cfdi[]; puede_timbrar: boolean; bloqueantes: string[]; avisos: string[]
}
export interface Agrupado {
  modo: 'agrupada'; consolidar: boolean; folio: string; cliente?: { id: string; nombre: string }; receptor_id: ReceptorId | null; receptor_fuente?: string; receptor?: Receptor
  moneda_cfdi: string; tipo_cambio?: number | null; metodo_pago?: string; forma_pago?: string
  facturas: { invoice_id: string; invoice_number: string; status_books?: string; moneda: string; total_factura: number; timbrado: number; saldo_por_timbrar: number
    conversion?: string | null; tipo_cambio?: number | null; metodo_pago?: string; forma_pago?: string; porcion?: Porcion; bloqueantes: string[] }[]
  conceptos: ConceptoSolicitud[]
  totales: { cfdi: Record<string, number> & { moneda?: string }; facturas?: { moneda: string; total: number }[]; suma_cfdi_por_factura?: number; diferencia_consolidado?: number }
  referencias?: string[]; requiere_confirmar_tipo_cambio?: boolean; tipo_cambio_info?: TipoCambioInfo | null; puede_timbrar: boolean; bloqueantes: string[]; avisos: string[]
}
// Lo que se pide al dividir: por conceptos (lineas) o por importe (con IVA); receptor por parte opcional.
export type ParteSolicitud = { lineas: string[]; receptor_id?: ReceptorId } | { importe: number; receptor_id?: ReceptorId }
export interface Sustituto {
  cfdi_id_anterior: number; uuid_anterior: string; modo: ModoCfdi; folio: string; tipo_relacion: string; receptor_id: ReceptorId | null; receptor?: Receptor
  moneda_cfdi?: string; tipo_cambio?: number | null; metodo_pago?: string; forma_pago?: string
  facturas?: { invoice_id: string; invoice_number: string; porcion_anterior?: Porcion; porcion?: Porcion }[]; conceptos?: ConceptoSolicitud[]
  totales?: { cfdi?: { moneda?: string; subtotal?: number; total?: number }; anterior?: { moneda?: string; total?: number }; diferencia?: number }
  referencias?: string[]; cancelacion_anterior?: { motivo: string; cuando: string }
  requiere_confirmar_tipo_cambio?: boolean; tipo_cambio_info?: TipoCambioInfo | null; puede_timbrar: boolean; bloqueantes: string[]; avisos: string[]
}
export interface TipoCambioInfo {
  valor: number | null; fuente: FuenteTc; moneda: string; en_cfdi?: boolean; books?: number | null; fecha_pago?: string
  banxico?: { tipo_cambio: number; fecha_fix: string; rango_aceptado?: { maximo: number; maximo_sat?: number } } | null
  banxico_error?: string | null; desviacion_vs_fix_pct?: number | null; requiere_confirmacion?: boolean
}
export interface Cancelacion {
  resultado: 'en_proceso' | 'sin_aceptacion' | 'aceptada' | 'plazo_vencido' | 'rechazada' | null; texto?: string; estado_sat?: string; mensaje_sat?: string
  motivo?: string; motivo_descripcion?: string; sustituto?: string | null; fecha_solicitud?: string | null; fecha_resultado?: string | null
  puede_volver_a_solicitar?: boolean; fuente_estatus?: string
  seguimiento?: { activo: boolean; proxima_consulta?: string | null; consultas?: number; ultima_consulta?: string | null; terminado?: { fin: string; motivo: string } | null; api?: { activo: boolean; motivo?: string } } | null
  anteriores?: Cancelacion[]
}
export interface Cancelable {
  cfdi_id: number; puede: boolean; bloqueantes: string[]; avisos: string[]
  complementos_vigentes: { cfdi_id: number; uuid: string; serie: string; folio: string; estado: Estado; payment_id: string }[]
  // fase 3: qué saldo vuelve a cada factura si se cancela
  facturas_liberadas?: { invoice_id: string; invoice_number: string; moneda: string; vuelve_al_saldo: number; otros_cfdi_vivos: number; timbrado_despues: number }[]
}

export interface Preparado {
  invoice_id?: string; invoice_number?: string; payment_id?: string; status_books?: string; fecha_books?: string; cliente_nombre?: string; prebill_id?: number | null
  momento?: string; metodo_pago?: string; forma_pago?: string; moneda: string; tipo_cambio?: number | null; receptor?: Receptor
  conceptos?: ConceptoPrep[]; impuestos?: { tasa: number; base: number; importe: number }[]
  totales?: { books?: Record<string, number>; cfdi?: Record<string, number> }
  documentos?: DocumentoPago[]; monto?: number
  idempotency_key?: string; cfdi_existentes?: Cfdi[]; puede_timbrar: boolean; bloqueantes: string[]; avisos: string[]
  moneda_factura?: string; moneda_cfdi?: string; conversion?: string | null; requiere_confirmar_tipo_cambio?: boolean
  opciones?: { moneda?: MonedaCfdi; tc_fuente?: FuenteTc; tipo_cambio?: number | null; receptor_id?: ReceptorId | null }; tipo_cambio_info?: TipoCambioInfo | null; tipo_cambio_p?: number | null
  // fase 3
  cliente?: { id: string; nombre: string }; receptor_id?: ReceptorId | null; receptor_fuente?: string
  modo?: ModoCfdi; total_factura?: number; timbrado?: number; saldo_por_timbrar?: number; porcion?: Porcion; lineas?: LineaFactura[]
  // complementos: reparto entre los CFDI de cada factura y un complemento por receptor
  reparto?: { invoice_id: string; invoice_number: string; aplicado: number; cfdi: { cfdi_id: number; uuid: string; modo?: ModoCfdi; parte?: number | null; importe: number }[] }[]
  separado?: boolean; monto_total?: number
  complementos?: { complemento: number; receptor?: Receptor; receptor_id?: ReceptorId | null; folio?: string; monto: number; documentos: DocumentoPago[] }[]
}
export interface DocumentoPago {
  invoice_id: string; invoice_number: string; cfdi_id?: number | null; uuid?: string | null; num_parcialidad?: number
  saldo_anterior?: number; importe_pagado?: number; saldo_insoluto?: number; monto_books?: number; aplicado?: number
  moneda_dr?: string; equivalencia?: number
  facturas?: { invoice_id: string; invoice_number: string; importe: number }[]; modo?: ModoCfdi; parte?: number | null; partes?: number | null
  cfdi?: { cfdi_id: number; uuid: string; modo?: ModoCfdi; parte?: number | null; partes?: number | null; receptor_rfc?: string; razon_social_id?: number | null }[]
}
export interface Cfdi {
  id: number; tipo: 'I' | 'E' | 'P'; origen: 'aptus' | 'interno'; estado: Estado; trabajo_en_curso?: unknown
  invoice_id: string | null; invoice_number: string | null; payment_id: string | null; prebill_id: number | null; cliente_id: string | null
  serie: string | null; folio: string | null; uuid: string | null; total: number | null; moneda: string | null; tipo_cambio?: number | null
  metodo_pago?: string | null; forma_pago?: string | null; fecha?: string | null; fecha_timbrado?: string | null; status_sat?: string | null
  motivo_cancelacion?: string | null; sustituto?: string | null; cancelacion_solicitada_en?: string | null; ultima_consulta?: string | null
  emisor?: string | null; prueba?: boolean; receptor_rfc?: string | null; monto_excluido?: number | null; impuestos?: { tasa: number; base: number; importe: number }[] | null
  error?: string | null; intentos?: number; pdf_pendiente?: boolean; archivos?: { xml: boolean; pdf: boolean; acuse: boolean; pdf_original?: boolean; acuse_xml?: boolean }
  documentos?: DocumentoPago[]; notas?: string | null; creado_en?: string; actualizado_en?: string
  cancelacion?: Cancelacion | null
  pdf?: { leyenda: 'en_proceso' | 'cancelado' | null; leyenda_esperada?: string | null; disponible?: boolean; original_disponible?: boolean; pendiente?: boolean }
  moneda_factura?: string | null; total_factura?: number | null; conversion?: string | null; tipo_cambio_fuente?: FuenteTc | null
  tipo_cambio_books?: number | null; tipo_cambio_fix?: number | null; tipo_cambio_fix_fecha?: string | null; tipo_cambio_confirmado?: boolean; advertencias?: string[] | null
  // fase 3
  modo?: ModoCfdi; division_id?: string | null; parte?: number | null; partes?: number | null; solicitud_id?: string | null
  cliente?: { id: string; nombre: string } | null
  receptor?: { razon_social_id: number | null; principal: boolean; rfc: string; nombre: string; regimen_fiscal?: string; cp?: string; uso_cfdi?: string } | null
  facturas?: (Porcion & { invoice_id: string; invoice_number: string })[]
  hermanos?: { cfdi_id: number; parte: number | null; partes: number | null; estado: Estado; uuid: string | null; serie: string | null; folio: string | null; total: number | null; moneda: string | null; razon_social_id?: number | null; receptor_rfc?: string | null }[]
  sustitucion?: { cfdi_id_anterior: number; uuid_anterior: string; estado: string; error?: string | null } | null
  sustituido_por?: { cfdi_id: number; uuid?: string | null; estado?: Estado } | number | null
  error_api?: { code?: string; message?: string; status?: number; detalle?: unknown } | null; bloqueantes?: string[]
  adjuntos?: Adjunto[]; avisos?: string[]
}
export interface Pago {
  payment_id: string; payment_number: string; fecha: string; monto: number; moneda: string; modo_pago_books?: string; forma_pago?: string
  cliente_id: string; cliente_nombre: string; documentos: DocumentoPago[]; complementos_cancelados?: number; error_ultimo_intento?: string | null
  complementos_necesarios?: number
}
// 202 de un timbrado: un CFDI (completa, agrupado, sustituto, complemento) o varios (división, complementos por receptor).
export interface Trabajo {
  cfdi_id?: number; estado: Estado; idempotency_key?: string; avisos?: string[]; folio_solicitado?: string
  cfdi_ids?: number[]; partes?: { parte: number; partes: number; cfdi_id: number; folio_solicitado?: string; total?: number; moneda?: string }[]; saldo_despues?: number
  complementos?: { cfdi_id: number; complemento: number; receptor_rfc?: string; folio_solicitado?: string; monto?: number }[]
}
// Los CFDI que creó un timbrado, en orden.
export const idsDeTrabajo = (t: Trabajo): number[] =>
  t.cfdi_ids?.length ? t.cfdi_ids : t.complementos?.length ? t.complementos.map(c => c.cfdi_id) : Number.isInteger(t.cfdi_id) ? [t.cfdi_id as number] : []

// ── Lectura y escritura ──
type Fail = Error & { uncertain?: boolean; status?: number }
const fail = (message: string, uncertain: boolean, status?: number) => Object.assign(new Error(message), { uncertain, status }) as Fail
export const url = (org: string, path: string) => `${API_BASE}/${encodeURIComponent(org)}/${path}`

export async function read<T>(org: string, path: string, valid: (d: unknown) => boolean = () => true): Promise<T> {
  let response: Response
  try { response = await fetch(url(org, path)) } catch { throw new Error('No hay conexión con el servicio de CFDI.') }
  const data = await response.json().catch(() => null)
  if (!response.ok) throw fail(typeof data?.error === 'string' ? data.error : 'No se pudo consultar.', false, response.status)
  if (!valid(data)) throw new Error('Respuesta inesperada del servicio de CFDI.')
  return data as T
}

// Red caída o respuesta sin la forma esperada = resultado incierto (puede que sí se haya timbrado).
async function write<T>(org: string, path: string, body: unknown, ok: (d: unknown) => boolean, method: 'POST' | 'DELETE' = 'POST'): Promise<T> {
  let response: Response
  try {
    response = await fetch(url(org, path), { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) })
  } catch {
    throw fail('Se perdió la respuesta. Revisa la lista de CFDI emitidos antes de volver a intentarlo.', true)
  }
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const uncertain = data?.outcome_unknown === true || (!data?.stage && response.status >= 500)
    throw fail(`${data?.error || `El servidor rechazó la petición (HTTP ${response.status}).`}${uncertain ? ' Revisa la lista de CFDI emitidos antes de volver a intentarlo.' : ''}`, uncertain, response.status)
  }
  if (!ok(data)) throw fail('No se pudo confirmar. Revisa la lista de CFDI emitidos antes de volver a intentarlo.', true)
  return data as T
}
const isObj = (d: unknown): d is Record<string, unknown> => !!d && typeof d === 'object' && !Array.isArray(d)
const enteros = (l: unknown) => Array.isArray(l) && l.length > 0 && l.every(Number.isInteger)
const esTrabajo = (d: unknown) => isObj(d) && (Number.isInteger(d.cfdi_id) || enteros(d.cfdi_ids)
  || (Array.isArray(d.complementos) && enteros(d.complementos.map(c => isObj(c) ? c.cfdi_id : null))))

export const getProveedor = (org: string) => read<Proveedor>(org, 'cfdi/proveedor', isObj)
export const getPendientes = (org: string, todas: boolean) => read<Pendientes>(org, `cfdi/pendientes${todas ? '?todas=1' : ''}`, d => isObj(d) && Array.isArray(d.facturas))
// Solo lo elegido; el tipo de cambio solo con la fuente manual.
export function opcionesQuery(o: OpcionesMoneda = {}, { conMoneda = true } = {}): string {
  const q = new URLSearchParams()
  if (conMoneda && o.receptor_id !== undefined) q.set('receptor_id', String(o.receptor_id))
  if (conMoneda && o.moneda) q.set('moneda', o.moneda)
  if (o.tc_fuente) q.set('tc_fuente', o.tc_fuente)
  if (o.tc_fuente === 'manual' && o.tipo_cambio?.trim()) q.set('tipo_cambio', o.tipo_cambio.trim())
  return q.toString()
}
export function validarTcManual(o: OpcionesMoneda): string | null {
  if (o.tc_fuente !== 'manual') return null
  const v = (o.tipo_cambio ?? '').trim()
  if (!v) return 'Escribe el tipo de cambio.'
  if (!/^\d{1,6}(\.\d{1,6})?$/.test(v) || Number(v) <= 0) return 'Tipo de cambio inválido: mayor que 0 y hasta 6 decimales.'
  return null
}
const conQuery = (path: string, q: string) => q ? `${path}?${q}` : path
export const prepararFactura = (org: string, invoiceId: string, o: OpcionesMoneda = {}) =>
  read<Preparado>(org, conQuery(`cfdi/preparar/${encodeURIComponent(invoiceId)}`, opcionesQuery(o)), d => isObj(d) && Array.isArray(d.bloqueantes))
export const prepararComplemento = (org: string, paymentId: string, o: OpcionesMoneda = {}) =>
  read<Preparado>(org, conQuery(`cfdi/complemento/preparar/${encodeURIComponent(paymentId)}`, opcionesQuery(o, { conMoneda: false })), d => isObj(d) && Array.isArray(d.bloqueantes))
export const borradorPath = (invoiceId: string, o: OpcionesMoneda = {}) => conQuery(`cfdi/preparar/${encodeURIComponent(invoiceId)}/borrador`, opcionesQuery(o))
export const getCancelable = (org: string, id: number, motivo?: string, sustituto?: string) => {
  const q = new URLSearchParams()
  if (motivo) q.set('motivo', motivo)
  if (motivo === '01' && sustituto && UUID_RE.test(sustituto.trim())) q.set('sustituto', sustituto.trim())
  return read<Cancelable>(org, conQuery(`cfdi/${id}/cancelable`, q.toString()), d => isObj(d) && typeof d.puede === 'boolean')
}
export const getPagos = (org: string) => read<{ cfdi_ppd_vigentes: number; pagos: Pago[] }>(org, 'pagos-por-complementar', d => isObj(d) && Array.isArray(d.pagos))
export function listaQuery(f: { tipo?: string; estado?: string; origen?: string; invoice_id?: string; invoice_number?: string; payment_id?: string }) {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(f)) if (v) q.set(k, v)
  const s = q.toString()
  return s ? '?' + s : ''
}
export async function getCfdis(org: string, f: Parameters<typeof listaQuery>[0] = {}): Promise<Cfdi[]> {
  const data = await read<unknown>(org, 'cfdi' + listaQuery(f))
  const list = Array.isArray(data) ? data : isObj(data) ? (data.cfdi ?? data.registros ?? data.items) : null
  if (!Array.isArray(list)) throw new Error('Respuesta inesperada del servicio de CFDI.')
  return list as Cfdi[]
}
export const getCfdi = (org: string, id: number) => read<Cfdi>(org, `cfdi/${id}`, d => isObj(d) && Number.isInteger(d.id))
export const getEstatus = (org: string, id: number) => read<{ registro?: Cfdi; api?: Record<string, unknown> }>(org, `cfdi/${id}/estatus`, isObj)

function cuerpoMoneda(o: OpcionesMoneda, confirmarTc: boolean, conMoneda: boolean) {
  const b: Record<string, unknown> = {}
  if (conMoneda && o.receptor_id !== undefined) b.receptor_id = o.receptor_id
  if (conMoneda && o.moneda) b.moneda = o.moneda
  if (o.tc_fuente) b.tc_fuente = o.tc_fuente
  if (o.tc_fuente === 'manual' && o.tipo_cambio?.trim()) b.tipo_cambio = o.tipo_cambio.trim()
  if (confirmarTc) b.confirmar_tipo_cambio = true
  return b
}
export const timbrarFactura = (org: string, invoiceId: string, o: OpcionesMoneda = {}, confirmarTc = false) =>
  write<Trabajo>(org, 'cfdi/timbrar', { invoice_id: invoiceId, confirmar: true, ...cuerpoMoneda(o, confirmarTc, true) }, esTrabajo)
export const timbrarComplemento = (org: string, paymentId: string, o: OpcionesMoneda = {}, confirmarTc = false) =>
  write<Trabajo>(org, 'cfdi/complemento', { payment_id: paymentId, confirmar: true, ...cuerpoMoneda(o, confirmarTc, false) }, esTrabajo)
// ── Fase 3: razones sociales, división, agrupado, sustituto y reparto manual de un pago ──
export const getRazones = (org: string, clienteId: string) =>
  read<RazonesCliente>(org, `clientes/${encodeURIComponent(clienteId)}/razones-sociales?activa=1`, d => isObj(d) && Array.isArray(d.razones))
// Vista previa por POST (no timbra): un error de red no es incierto.
async function previa<T>(org: string, path: string, body: unknown, valid: (d: unknown) => boolean): Promise<T> {
  let response: Response
  try { response = await fetch(url(org, path), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) }) }
  catch { throw new Error('No hay conexión con el servicio de CFDI.') }
  const data = await response.json().catch(() => null)
  if (!response.ok) throw fail(typeof data?.error === 'string' ? data.error : 'No se pudo armar la vista previa.', false, response.status)
  if (!valid(data)) throw new Error('Respuesta inesperada del servicio de CFDI.')
  return data as T
}
const conBloqueantes = (d: unknown) => isObj(d) && Array.isArray(d.bloqueantes)
// Partes que se pueden pedir en una división (la función acepta hasta 20).
export const MAX_PARTES_UI = 20
// Facturas en un CFDI agrupado (la API acepta de 2 a 50).
export const MAX_AGRUPAR_UI = 50
export type CuerpoDivision = { partes: ParteSolicitud[] } | { agrupar: 'concepto' }
export const prepararDivision = (org: string, invoiceId: string, div: CuerpoDivision, o: OpcionesMoneda = {}) =>
  previa<Division>(org, 'cfdi/preparar-division', { invoice_id: invoiceId, ...div, ...cuerpoMoneda(o, false, true) }, d => conBloqueantes(d) && Array.isArray((d as { partes?: unknown }).partes))
export const timbrarDivision = (org: string, invoiceId: string, div: CuerpoDivision, o: OpcionesMoneda = {}, confirmarTc = false, solicitudId?: string) =>
  write<Trabajo>(org, 'cfdi/timbrar', { invoice_id: invoiceId, ...div, ...(solicitudId ? { solicitud_id: solicitudId } : {}), confirmar: true, ...cuerpoMoneda(o, confirmarTc, true) }, esTrabajo)
export const prepararAgrupado = (org: string, invoiceIds: string[], consolidar: boolean, o: OpcionesMoneda = {}) =>
  previa<Agrupado>(org, 'cfdi/preparar-agrupado', { invoice_ids: invoiceIds, consolidar, ...cuerpoMoneda(o, false, true) }, d => conBloqueantes(d) && Array.isArray((d as { facturas?: unknown }).facturas))
export const timbrarAgrupado = (org: string, invoiceIds: string[], consolidar: boolean, o: OpcionesMoneda = {}, confirmarTc = false, solicitudId?: string) =>
  write<Trabajo>(org, 'cfdi/timbrar', { agrupado: { invoice_ids: invoiceIds, consolidar, ...(solicitudId ? { solicitud_id: solicitudId } : {}) }, confirmar: true, ...cuerpoMoneda(o, confirmarTc, true) }, esTrabajo)
export const getSustituto = (org: string, id: number, o: OpcionesMoneda = {}) =>
  read<Sustituto>(org, conQuery(`cfdi/${id}/sustituir`, opcionesQuery(o)), conBloqueantes)
export const timbrarSustituto = (org: string, id: number, o: OpcionesMoneda = {}, confirmarTc = false) =>
  write<Trabajo>(org, `cfdi/${id}/sustituir`, { confirmar: true, ...cuerpoMoneda(o, confirmarTc, true) }, esTrabajo)
export type DocumentoManual = { cfdi_id: number; importe: number }
export const prepararComplementoManual = (org: string, paymentId: string, documentos: DocumentoManual[], o: OpcionesMoneda = {}) =>
  previa<Preparado>(org, `cfdi/complemento/preparar/${encodeURIComponent(paymentId)}`, { documentos, ...cuerpoMoneda(o, false, false) }, conBloqueantes)
export const timbrarComplementoManual = (org: string, paymentId: string, documentos: DocumentoManual[], o: OpcionesMoneda = {}, confirmarTc = false) =>
  write<Trabajo>(org, 'cfdi/complemento', { payment_id: paymentId, documentos, confirmar: true, ...cuerpoMoneda(o, confirmarTc, false) }, esTrabajo)
// Llave de la solicitud: la misma si se reintenta el mismo timbrado tras un error de red (repetirla da 409, no duplica).
export const nuevaSolicitud = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`)

// Importes con 2 decimales y al menos 0.01; la suma no puede pasar del saldo (lo que quede se timbra después).
export function validarImportes(importes: string[], saldo: number): { error: string | null; total: number; queda: number } {
  let total = 0
  for (const [i, s] of importes.entries()) {
    const v = s.trim()
    if (!/^\d{1,12}(\.\d{1,2})?$/.test(v) || Number(v) < 0.01) return { error: `Parte ${i + 1}: escribe un importe mayor o igual a 0.01, con hasta 2 decimales.`, total, queda: saldo - total }
    total = Math.round((total + Number(v)) * 100) / 100
  }
  const queda = Math.round((saldo - total) * 100) / 100
  if (queda < 0) return { error: `Las partes suman ${formatMoney(total)}, más que el saldo por timbrar (${formatMoney(saldo)}).`, total, queda }
  return { error: null, total, queda }
}
// Partes por conceptos: cada línea timbrable en una sola parte; ninguna parte vacía.
export function partesPorConceptos(asignacion: Record<string, number>, n: number): { partes: string[][]; error: string | null } {
  const partes: string[][] = Array.from({ length: n }, () => [])
  for (const [linea, p] of Object.entries(asignacion)) if (p >= 1 && p <= n) partes[p - 1].push(linea)
  const vacia = partes.findIndex(l => !l.length)
  return { partes, error: vacia >= 0 ? `La parte ${vacia + 1} no tiene conceptos.` : null }
}
export const etiquetaParte = (c: { modo?: string | null; parte?: number | null; partes?: number | null }) =>
  c.modo === 'agrupada' ? 'Agrupado' : c.parte && c.partes ? `Parte ${c.parte} de ${c.partes}` : c.modo && c.modo !== 'completa' ? MODO_LABEL[c.modo] ?? c.modo : ''

// Adjuntos en Books: consultar, reintentar la subida y (solo CFDI de prueba) quitarlos de Books.
export const getAdjuntos = (org: string, id: number) =>
  read<{ cfdi_id: number; adjuntos: Adjunto[] }>(org, `cfdi/${id}/adjuntos`, d => isObj(d) && Array.isArray(d.adjuntos))
export const getAdjuntosPendientes = (org: string) =>
  read<ResumenAdjuntos & { total: number; archivos: (Adjunto & { cfdi_id?: number; en_cola?: boolean })[] }>(org, 'cfdi/adjuntos-pendientes', d => isObj(d) && Array.isArray(d.archivos))
export const adjuntarCfdi = (org: string, id: number) => write<ResultadoAdjuntar>(org, `cfdi/${id}/adjuntar`, { confirmar: true }, isObj)
export const quitarAdjuntos = (org: string, id: number) => write<ResultadoAdjuntar>(org, `cfdi/${id}/adjuntos`, { confirmar: true }, isObj, 'DELETE')

export const cancelarCfdi = (org: string, id: number, motivo: string, sustituto?: string) =>
  write<{ registro?: Cfdi; api?: Record<string, unknown>; en_proceso?: boolean; mensaje?: string }>(org, `cfdi/${id}/cancelar`, { motivo, ...(motivo === '01' ? { sustituto } : {}), confirmar: true }, isObj)

// Sigue un trabajo hasta que deja de estar "timbrando" (la API puede tardar hasta 2 min).
export async function esperarTrabajo(org: string, id: number, { cada = 3000, max = 200000, onTick }: { cada?: number; max?: number; onTick?: (c: Cfdi) => void } = {},
  leer: (org: string, id: number) => Promise<Cfdi> = getCfdi, dormir = (ms: number) => new Promise(r => setTimeout(r, ms))): Promise<Cfdi> {
  const inicio = Date.now()
  let ultimo: Cfdi | null = null
  while (Date.now() - inicio < max) {
    try { ultimo = await leer(org, id); onTick?.(ultimo) } catch { /* reintenta */ }
    if (ultimo && ultimo.estado !== 'timbrando' && !ultimo.trabajo_en_curso) return ultimo
    await dormir(cada)
  }
  if (ultimo) return ultimo
  throw new Error('No se pudo seguir el timbrado. Revisa la lista de CFDI emitidos.')
}

// Archivos: se piden como blob para mostrar el error en pantalla si falla.
export async function getArchivo(org: string, path: string): Promise<Blob> {
  let response: Response
  try { response = await fetch(url(org, path), { signal: AbortSignal.timeout(40000) }) } catch { throw new Error('No hay conexión con el servicio de CFDI.') }
  const type = response.headers.get('content-type') || ''
  if (!response.ok || /json/.test(type)) {
    const data = await response.json().catch(() => null)
    throw new Error(typeof data?.error === 'string' ? data.error : `No se pudo obtener el archivo (HTTP ${response.status}).`)
  }
  return response.blob()
}
export function descargarBlob(blob: Blob, nombre: string) {
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href; a.download = nombre
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 60000)
}
export function abrirEnVentana(win: Window | null, blob: Blob, nombre: string) {
  const href = URL.createObjectURL(blob)
  if (win && !win.closed) win.location.href = href
  else descargarBlob(blob, nombre)
  setTimeout(() => URL.revokeObjectURL(href), 5 * 60000)
}
export type ArchivoCfdi = 'xml' | 'pdf' | 'pdf_original' | 'acuse' | 'acuse_xml'
export const archivoPath = (id: number, a: ArchivoCfdi) =>
  a === 'pdf_original' ? `cfdi/${id}/pdf?original=1` : a === 'acuse_xml' ? `cfdi/${id}/acuse?formato=xml` : `cfdi/${id}/${a}`
export const nombreArchivo = (c: Pick<Cfdi, 'serie' | 'folio' | 'uuid' | 'id'> & { pdf?: Cfdi['pdf'] }, archivo: ArchivoCfdi) => {
  const base = [c.serie, c.folio].filter(Boolean).join('-') || 'CFDI-' + c.id
  const sufijo = archivo === 'acuse' || archivo === 'acuse_xml' ? '-acuse-cancelacion' : archivo === 'pdf_original' ? '-original'
    : archivo === 'pdf' && c.pdf?.leyenda === 'cancelado' ? '_CANCELADO' : archivo === 'pdf' && c.pdf?.leyenda === 'en_proceso' ? '_EN_CANCELACION' : ''
  return `${base}${sufijo}.${archivo === 'xml' || archivo === 'acuse_xml' ? 'xml' : 'pdf'}`
}

// ── Presentación ──
export const ESTADO_LABEL: Record<Estado, string> = {
  timbrando: 'Timbrando…', vigente: 'Vigente', cancelacion_en_proceso: 'Cancelación en proceso', cancelado: 'Cancelado', error: 'Error',
}
export const ESTADO_CLS: Record<Estado, string> = {
  timbrando: 'bg-sky-50 text-sky-800 border-sky-200', vigente: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  cancelacion_en_proceso: 'bg-amber-50 text-amber-800 border-amber-200', cancelado: 'bg-slate-100 text-slate-600 border-slate-200', error: 'bg-red-50 text-red-700 border-red-200',
}
export const TIPO_LABEL: Record<string, string> = { I: 'Ingreso', E: 'Egreso', P: 'Complemento de pago' }
export const MOTIVOS: { id: string; label: string; desc: string }[] = [
  { id: '02', label: '02 · Comprobante emitido con errores sin relación', desc: 'El caso más común: se cancela y no se sustituye.' },
  { id: '01', label: '01 · Comprobante emitido con errores con relación', desc: 'Ya existe un CFDI nuevo que lo sustituye: se indica su UUID.' },
  { id: '03', label: '03 · No se llevó a cabo la operación', desc: 'La operación facturada no ocurrió.' },
  { id: '04', label: '04 · Operación nominativa relacionada en factura global', desc: 'Solo para facturas globales.' },
]
export const UUID_RE = /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/
export function validarCancelacion(motivo: string, sustituto: string): string | null {
  if (!MOTIVOS.some(m => m.id === motivo)) return 'Elige el motivo de cancelación.'
  if (motivo === '01' && !UUID_RE.test(sustituto.trim())) return 'Escribe el UUID del CFDI que sustituye al cancelado.'
  return null
}
export function formatMoney(n: number | null | undefined, moneda?: string | null) {
  if (n == null) return '—'
  const s = Number(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return moneda ? `${s} ${moneda}` : s
}
export function formatFecha(iso?: string | null) {
  if (!iso) return '—'
  // Con zona (…Z o ±hh:mm) es un instante: se muestra el día local. Cortar a 10 caracteres daba el día
  // de UTC, uno de más entre las 18:00 y las 24:00 en México. Sin zona (fecha_timbrado) ya es hora local.
  if (/T\d{2}:\d{2}.*(Z|[+-]\d{2}:?\d{2})$/.test(iso)) {
    const t = new Date(iso)
    if (!Number.isNaN(t.getTime())) return `${String(t.getDate()).padStart(2, '0')}/${String(t.getMonth() + 1).padStart(2, '0')}/${t.getFullYear()}`
  }
  const [y, m, d] = iso.slice(0, 10).split('-')
  return y && m && d ? `${d}/${m}/${y}` : iso
}
export const serieFolio = (c: Pick<Cfdi, 'serie' | 'folio'>) => [c.serie, c.folio].filter(Boolean).join('-') || '—'
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
export const coincide = (texto: string, ...campos: (string | number | null | undefined)[]) => {
  const words = norm(texto.trim()).split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const hay = norm(campos.filter(v => v !== null && v !== undefined).join(' '))
  return words.every(w => hay.includes(w))
}

export const RESULTADO_LABEL: Record<string, string> = {
  en_proceso: 'Cancelación en proceso', sin_aceptacion: 'Cancelado sin aceptación', aceptada: 'Cancelación aceptada por el receptor',
  plazo_vencido: 'Cancelado por plazo vencido', rechazada: 'El receptor rechazó la cancelación',
}
export const FUENTE_TC_LABEL: Record<FuenteTc, string> = { books: 'El de Books', banxico: 'FIX de Banxico', manual: 'Manual' }
export function formatFechaHora(iso?: string | null) {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })
}

// ── CSV (con BOM para que Excel respete acentos) ──
// Texto que empieza con = + - @ se antepone con ' para que Excel no lo tome como fórmula (salvo números).
const csvCell = (v: unknown) => {
  let s = String(v ?? '')
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
const csv = (head: string[], rows: unknown[][]) => '﻿' + [head, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n')

// CFDI emitidos (también los complementos de pago: sus facturas van en "Facturas").
export function cfdisCsv(rows: Cfdi[]): string {
  return csv(['Serie-folio', 'Tipo', 'Estado', 'Modo prueba', 'Origen', 'Facturas', 'Pago', 'Prebill', 'RFC receptor', 'Total', 'Moneda', 'Método', 'Forma', 'Fecha timbrado', 'UUID', 'Estatus SAT'],
    rows.map(c => [serieFolio(c), TIPO_LABEL[c.tipo] ?? c.tipo, ESTADO_LABEL[c.estado] ?? c.estado, c.prueba ? 'Sí' : '', c.origen === 'interno' ? 'Registro manual' : 'Timbrado en Aptus',
      (c.documentos ?? []).map(d => d.invoice_number).join(' ') || (c.facturas ?? []).map(f => f.invoice_number).join(' ') || c.invoice_number || '', c.payment_id ?? '', c.prebill_id ?? '', c.receptor_rfc ?? '',
      c.tipo === 'P' ? '' : c.total ?? '', c.moneda ?? '', c.metodo_pago ?? '', c.forma_pago ?? '', c.fecha_timbrado || c.fecha || '', c.uuid ?? '', c.status_sat ?? '']))
}
export function pendientesCsv(rows: Pendiente[]): string {
  return csv(['Factura', 'Fecha', 'Cliente', 'Prebill', 'Estado en Books', 'Total', 'Saldo', 'Moneda', 'Timbrado', 'Por timbrar', 'Por qué está aquí', 'Último CFDI'],
    rows.map(f => [f.invoice_number, f.fecha, f.cliente_nombre, f.prebill_id ?? '', f.status_books, f.total, f.saldo, f.moneda, f.timbrado ?? 0, f.saldo_por_timbrar ?? f.total, f.motivo, f.ultimo_cfdi?.estado ? ESTADO_LABEL[f.ultimo_cfdi.estado] ?? f.ultimo_cfdi.estado : '']))
}
export function pagosCsv(rows: Pago[]): string {
  return csv(['Pago', 'Fecha', 'Cliente', 'Forma de pago', 'Facturas', 'Monto', 'Moneda', 'Error del último intento'],
    rows.map(p => [p.payment_number, p.fecha, p.cliente_nombre, p.forma_pago ?? '', p.documentos.map(d => d.invoice_number).join(' '), p.monto, p.moneda, p.error_ultimo_intento ?? '']))
}
