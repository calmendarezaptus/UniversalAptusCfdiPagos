import { API_BASE } from './api'
import type { Columna } from './xlsx'

// CFDI con el proveedor `aptus` de ReportesSandbox vía aptus_cfdi_services (modo prueba o producción, según proveedor.modo).
// Esta librería es la misma en las tres pantallas del proyecto (Por timbrar, CFDI emitidos y
// Complementos de pago).
export interface Option { ID: string; display: string; secondary?: string; fotoUrl?: string }

export type Estado = 'timbrando' | 'vigente' | 'cancelacion_en_proceso' | 'cancelado' | 'error'
export interface Proveedor {
  proveedor: string; proveedor_nombre?: string; activo: boolean; modo?: string; emisor?: string; momento?: 'al_pagar' | 'al_facturar' | 'al_enviar'
  capacidades?: string[] // lo que soporta el servidor de esta instancia (los servidores anteriores no lo mandan)
  api?: { configurada: boolean; faltan?: string[]; error?: string | null; host?: string }
  trabajos_en_curso?: unknown[]
  adjuntos?: ResumenAdjuntos
  // Proveedor `hibrido`: API v2 de Aptus + la app de CFDI del despacho en Creator (sus CFDI se importan con origen `creator`).
  hibrido?: { activo: boolean; creator?: { cuenta?: string; app?: string }; cancelar_ajenos?: string; revisar_antes_de_timbrar?: boolean; timbrar_en_pantallas?: boolean; importados?: number }
}
// Proveedores cuyos CFDI timbra Aptus (con el aviso de modo prueba o de producción).
export const esProveedorAptus = (p?: Proveedor | null) => p?.proveedor === 'aptus' || p?.proveedor === 'hibrido'
// Si estas pantallas timbran: `aptus` siempre; `hibrido` solo con su interruptor `timbrar_en_pantallas` (lo enciende el servidor).
// El servidor dice el ambiente en proveedor.modo ('prueba' | 'produccion'). Sin modo se trata como prueba (como antes).
export const esProduccion = (p?: Pick<Proveedor, 'modo'> | null) => p?.modo === 'produccion'
// Última línea de las confirmaciones de timbrar.
export const avisoAmbiente = (produccion: boolean, varios = false) => produccion
  ? `PRODUCCIÓN: ${varios ? 'son CFDI reales' : 'es un CFDI real'} ante el SAT y consume${varios ? 'n' : ''} timbre${varios ? 's' : ''}. Para deshacerlo hay que cancelarlo.`
  : `Modo prueba: no exist${varios ? 'en' : 'e'} ante el SAT.`
// Capacidades del servidor (GET cfdi/proveedor → capacidades). Si las manda, se muestra solo lo listado.
// Si no (servidor anterior), se muestra lo que ya había antes del 18 dic y se oculta lo nuevo, que daría 404.
export type Capacidad = 'timbrar' | 'vista_previa' | 'cancelar' | 'quitar_prueba' | 'complemento' | 'registrar_pagos' | 'dividir' | 'agrupar'
  | 'datos_fiscales_editables' | 'catalogos_fiscales' | 'importar_creator'
export const CAPACIDADES_NUEVAS: Capacidad[] = ['quitar_prueba', 'registrar_pagos', 'datos_fiscales_editables', 'catalogos_fiscales', 'importar_creator']
export const tieneCapacidad = (p: Pick<Proveedor, 'capacidades'> | null | undefined, c: Capacidad) =>
  Array.isArray(p?.capacidades) ? p.capacidades.includes(c) : !CAPACIDADES_NUEVAS.includes(c)
export const timbraEnPantallas = (p?: Proveedor | null) => p?.proveedor === 'aptus' || (p?.proveedor === 'hibrido' && p.hibrido?.timbrar_en_pantallas === true)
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
// concepto_unico: la clave del concepto (p. ej. 'honorarios') = un solo concepto; '' = detallado; ausente = lo que sugiera el servidor.
// fiscales: datos fiscales que el usuario cambia al timbrar; solo van los que cambió (ausente = los de Books / la razón social).
// tipo_receptor cambia el receptor: con nacional van rfc y cp; con extranjero, residencia_fiscal y num_reg_id_trib.
export type TipoReceptor = 'nacional' | 'extranjero' | 'publico_general'
export interface DatosFiscales { metodo_pago?: 'PUE' | 'PPD'; forma_pago?: string; uso_cfdi?: string; regimen_fiscal?: string; tipo_receptor?: TipoReceptor; rfc?: string; cp?: string; residencia_fiscal?: string; num_reg_id_trib?: string }
export const CAMPOS_FISCALES = ['tipo_receptor', 'rfc', 'cp', 'residencia_fiscal', 'num_reg_id_trib', 'metodo_pago', 'forma_pago', 'uso_cfdi', 'regimen_fiscal'] as const
// Lo que saldría en el CFDI y qué campos eligió el usuario (solo en las instancias que permiten cambiarlos).
export type DatosFiscalesResp = { metodo_pago?: string; forma_pago?: string; uso_cfdi?: string; regimen_fiscal?: string; tipo_receptor?: string; rfc?: string; cp?: string; residencia_fiscal?: string | null; num_reg_id_trib?: string | null; elegidos?: string[] }
export interface CatalogosFiscales {
  metodos_pago?: { clave: string; nombre?: string }[]; formas_pago?: { clave: string; solo_ppd?: boolean }[]
  usos_cfdi?: { clave: string; regimenes: string[] | null }[]; regimenes?: { clave: string; persona: 'moral' | 'fisica' | 'ambas' }[]; reglas?: string[]
}
export interface OpcionesMoneda { moneda?: MonedaCfdi; tc_fuente?: FuenteTc; tipo_cambio?: string; receptor_id?: ReceptorId; concepto_unico?: string; fiscales?: DatosFiscales }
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
  datos_fiscales?: DatosFiscalesResp | null
  invoice_id: string; invoice_number: string; status_books?: string; cliente?: { id: string; nombre: string }; modo: 'por_conceptos' | 'por_importe'; agrupar?: 'concepto' | null
  moneda_factura: string; moneda_cfdi: string; conversion?: string | null; tipo_cambio?: number | null; tipo_cambio_info?: TipoCambioInfo | null; requiere_confirmar_tipo_cambio?: boolean
  total_factura: number; timbrado: number; saldo_por_timbrar: number; saldo_timbrable: number; total_partes: number; saldo_despues: number
  lineas: LineaFactura[]; partes: ParteDivision[]; cfdi_existentes?: Cfdi[]; puede_timbrar: boolean; bloqueantes: string[]; avisos: string[]
}
export interface Agrupado {
  datos_fiscales?: DatosFiscalesResp | null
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
  resultado: 'en_proceso' | 'sin_aceptacion' | 'aceptada' | 'plazo_vencido' | 'rechazada' | 'quitado_prueba' | null; texto?: string; estado_sat?: string; mensaje_sat?: string
  motivo?: string; motivo_descripcion?: string; sustituto?: string | null; fecha_solicitud?: string | null; fecha_resultado?: string | null
  puede_volver_a_solicitar?: boolean; fuente_estatus?: string
  seguimiento?: { activo: boolean; proxima_consulta?: string | null; consultas?: number; ultima_consulta?: string | null; terminado?: { fin: string; motivo: string } | null; api?: { activo: boolean; motivo?: string } } | null
  anteriores?: Cancelacion[]
}
// Quitar un CFDI de PRUEBA que el SAT no tiene (sin cancelación). GET revisa con el SAT; POST lo quita.
export interface RevisionQuitarPrueba {
  cfdi?: Partial<Cfdi> | null
  consulta_sat?: { rfc_emisor?: string; rfc_receptor?: string; total?: string | number; uuid?: string } | null
  sat?: { codigo?: string | null; estado?: string | null; es_cancelable?: string | null; estatus_cancelacion?: string | null; no_encontrado?: boolean } | null
  bloqueantes: string[]; avisos: string[]; se_puede_quitar: boolean
}
export interface Cancelable {
  cfdi_id: number; puede: boolean; bloqueantes: string[]; avisos: string[]
  complementos_vigentes: { cfdi_id: number; uuid: string; serie: string; folio: string; estado: Estado; payment_id: string }[]
  // fase 3: qué saldo vuelve a cada factura si se cancela
  facturas_liberadas?: { invoice_id: string; invoice_number: string; moneda: string; vuelve_al_saldo: number; otros_cfdi_vivos: number; timbrado_despues: number }[]
}

export interface Preparado {
  datos_fiscales?: DatosFiscalesResp | null
  invoice_id?: string; invoice_number?: string; payment_id?: string; status_books?: string; fecha_books?: string; cliente_nombre?: string; prebill_id?: number | null
  momento?: string; metodo_pago?: string; forma_pago?: string; moneda: string; tipo_cambio?: number | null; receptor?: Receptor
  conceptos?: ConceptoPrep[]; impuestos?: { tasa: number; base: number; importe: number }[]
  totales?: { books?: Record<string, number>; cfdi?: Record<string, number> }
  documentos?: DocumentoPago[]; monto?: number
  idempotency_key?: string; cfdi_existentes?: Cfdi[]; puede_timbrar: boolean; bloqueantes: string[]; avisos: string[]
  moneda_factura?: string; moneda_cfdi?: string; conversion?: string | null; requiere_confirmar_tipo_cambio?: boolean
  // Solo en las instancias que lo usan (Ava Firm): si viene, la pantalla ofrece "un solo concepto / detallado".
  concepto_unico_sugerido?: { clave: string; nombre: string } | null
  concepto_unico_origen?: 'omision' | 'elegido' | 'detallado_elegido' | 'detallado' | null
  opciones?: { moneda?: MonedaCfdi; tc_fuente?: FuenteTc; tipo_cambio?: number | null; receptor_id?: ReceptorId | null; concepto_unico?: string | null }; tipo_cambio_info?: TipoCambioInfo | null; tipo_cambio_p?: number | null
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
export type Origen = 'aptus' | 'interno' | 'creator'
export const ORIGEN_LABEL: Record<Origen, string> = { aptus: 'Timbrado en Aptus', interno: 'Registro manual', creator: 'Importado de Creator' }
export interface Cfdi {
  id: number; tipo: 'I' | 'E' | 'P'; origen: Origen; estado: Estado; trabajo_en_curso?: unknown
  creator?: { id: string; reporte?: string; importado?: boolean } | null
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
export const getCatalogosFiscales = (org: string) => read<CatalogosFiscales>(org, 'cfdi/catalogos-fiscales', isObj)
export const getPendientes = (org: string, todas: boolean) => read<Pendientes>(org, `cfdi/pendientes${todas ? '?todas=1' : ''}`, d => isObj(d) && Array.isArray(d.facturas))
// Solo lo elegido; el tipo de cambio solo con la fuente manual.
export function opcionesQuery(o: OpcionesMoneda = {}, { conMoneda = true } = {}): string {
  const q = new URLSearchParams()
  if (conMoneda && o.receptor_id !== undefined) q.set('receptor_id', String(o.receptor_id))
  if (conMoneda && o.moneda) q.set('moneda', o.moneda)
  if (conMoneda && o.concepto_unico !== undefined) q.set('concepto_unico', o.concepto_unico)
  if (conMoneda) for (const k of CAMPOS_FISCALES) { const v = o.fiscales?.[k]; if (v) q.set(k, v) }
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
// Vista previa (borrador sin timbrar) en PDF o XML.
export type FormatoBorrador = 'pdf' | 'xml'
const unirQuery = (...q: string[]) => q.filter(Boolean).join('&')
export const borradorPath = (invoiceId: string, o: OpcionesMoneda = {}, formato: FormatoBorrador = 'pdf') =>
  conQuery(`cfdi/preparar/${encodeURIComponent(invoiceId)}/borrador`, unirQuery(opcionesQuery(o), formato === 'xml' ? 'formato=xml' : ''))
// Complemento de un pago; `complemento` = cuál, si el pago se separa por receptor (1 por omisión).
export const borradorComplementoPath = (paymentId: string, o: OpcionesMoneda = {}, complemento = 1, formato: FormatoBorrador = 'pdf') =>
  conQuery(`cfdi/complemento/preparar/${encodeURIComponent(paymentId)}/borrador`, unirQuery(opcionesQuery(o, { conMoneda: false }), `formato=${formato}`, complemento > 1 ? `complemento=${complemento}` : ''))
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
  if (conMoneda && o.concepto_unico !== undefined) b.concepto_unico = o.concepto_unico
  if (conMoneda) for (const k of CAMPOS_FISCALES) { const v = o.fiscales?.[k]; if (v) b[k] = v }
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

export const getQuitarPrueba = (org: string, id: number) =>
  read<RevisionQuitarPrueba>(org, `cfdi/${id}/quitar-prueba`, d => isObj(d) && typeof d.se_puede_quitar === 'boolean' && Array.isArray(d.bloqueantes))
export const quitarPrueba = (org: string, id: number) =>
  write<Record<string, unknown>>(org, `cfdi/${id}/quitar-prueba`, { confirmar: true }, isObj)
// Se ofrece solo en CFDI de prueba vigentes timbrados por Aptus (no los de Creator); el servidor revalida.
export const sePuedeOfrecerQuitar = (c?: Pick<Cfdi, 'prueba' | 'estado' | 'origen' | 'uuid'> | null) => !!c && c.prueba === true && c.estado === 'vigente' && c.origen === 'aptus' && !!c.uuid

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
// Vista previa por POST (división, agrupado, complemento con reparto): mismo manejo de errores que getArchivo.
export async function postArchivo(org: string, path: string, body: unknown): Promise<Blob> {
  let response: Response
  try { response = await fetch(url(org, path), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(40000) }) } catch { throw new Error('No hay conexión con el servicio de CFDI.') }
  const type = response.headers.get('content-type') || ''
  if (!response.ok || /json/.test(type)) {
    const data = await response.json().catch(() => null)
    throw new Error(typeof data?.error === 'string' ? data.error : `No se pudo generar la vista previa (HTTP ${response.status}).`)
  }
  return response.blob()
}
export const borradorDivision = (org: string, invoiceId: string, div: CuerpoDivision, o: OpcionesMoneda = {}, parte = 1, formato: FormatoBorrador = 'pdf') =>
  postArchivo(org, `cfdi/preparar-division/borrador?formato=${formato}`, { invoice_id: invoiceId, ...div, ...cuerpoMoneda(o, false, true), parte })
export const borradorAgrupado = (org: string, invoiceIds: string[], consolidar: boolean, o: OpcionesMoneda = {}, formato: FormatoBorrador = 'pdf') =>
  postArchivo(org, `cfdi/preparar-agrupado/borrador?formato=${formato}`, { invoice_ids: invoiceIds, consolidar, ...cuerpoMoneda(o, false, true) })
export const borradorComplementoManual = (org: string, paymentId: string, documentos: DocumentoManual[], o: OpcionesMoneda = {}, complemento = 1, formato: FormatoBorrador = 'pdf') =>
  postArchivo(org, `cfdi/complemento/preparar/${encodeURIComponent(paymentId)}/borrador?formato=${formato}`, { documentos, ...cuerpoMoneda(o, false, false), complemento })
// Abre la vista previa en otra pestaña (se abre antes de pedirla para que el navegador no la bloquee).
export async function abrirVistaPrevia(obtener: () => Promise<Blob>, nombre: string): Promise<void> {
  const win = window.open('', '_blank')
  win?.document.write('<p style="font-family:sans-serif;color:#555;padding:24px">Generando la vista previa…</p>')
  try { abrirEnVentana(win, await obtener(), nombre) } catch (e) { win?.close(); throw e }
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
  plazo_vencido: 'Cancelado por plazo vencido', rechazada: 'El receptor rechazó la cancelación', quitado_prueba: 'Quitado (prueba, sin cancelación)',
}
// Cuándo se timbra (proveedor.momento / pendientes.momento).
export const MOMENTO_LABEL: Record<string, string> = {
  al_pagar: 'al cobrar (PUE)', al_facturar: 'al facturar (PPD, con complementos de pago)', al_enviar: 'al enviar la factura',
}
export const FUENTE_TC_LABEL: Record<FuenteTc, string> = { books: 'El de Books', banxico: 'FIX de Banxico', manual: 'Manual' }
export function formatFechaHora(iso?: string | null) {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })
}

// ── Filtros de los reportes (en la pantalla: la API filtra solo por tipo, estado, origen y factura) ──
// Día local AAAA-MM-DD, igual que formatFecha: con zona es un instante; sin zona ya es hora local.
export function diaLocal(iso?: string | null): string {
  if (!iso) return ''
  if (/T\d{2}:\d{2}.*(Z|[+-]\d{2}:?\d{2})$/.test(iso)) {
    const t = new Date(iso)
    if (!Number.isNaN(t.getTime())) return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
  }
  return /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : ''
}
export const fechaCfdi = (c: Pick<Cfdi, 'fecha_timbrado' | 'fecha' | 'creado_en'>) => diaLocal(c.fecha_timbrado || c.fecha || c.creado_en)
export const facturasCfdi = (c: Pick<Cfdi, 'documentos' | 'facturas' | 'invoice_number'>) =>
  (c.documentos?.length ? c.documentos.map(d => d.invoice_number) : c.facturas?.length ? c.facturas.map(f => f.invoice_number) : [c.invoice_number]).filter((x): x is string => !!x)
export const clienteId = (c: Pick<Cfdi, 'cliente' | 'cliente_id'>) => c.cliente?.id ?? c.cliente_id ?? ''
export interface FiltroCfdi { desde?: string; hasta?: string; cliente?: string; moneda?: string; metodo?: string; texto?: string }
export const buscarCfdi = (c: Cfdi, texto: string) => coincide(texto, serieFolio(c), c.uuid, c.receptor_rfc, c.receptor?.nombre, c.cliente?.nombre, c.payment_id, c.invoice_number, ...facturasCfdi(c),
  ...(c.documentos ?? []).map(d => d.uuid))
export function filtrarCfdis(l: Cfdi[], f: FiltroCfdi): Cfdi[] {
  return l.filter(c => {
    const dia = fechaCfdi(c)
    if (f.desde && (!dia || dia < f.desde)) return false
    if (f.hasta && (!dia || dia > f.hasta)) return false
    if (f.cliente && clienteId(c) !== f.cliente) return false
    if (f.moneda && (c.moneda ?? '') !== f.moneda) return false
    if (f.metodo && (c.metodo_pago ?? '') !== f.metodo) return false
    return !f.texto || buscarCfdi(c, f.texto)
  })
}
// Opciones de los filtros con lo que hay en la lista.
export function clientesDe(l: Pick<Cfdi, 'cliente' | 'cliente_id'>[]): { id: string; nombre: string }[] {
  const m = new Map<string, string>()
  for (const c of l) { const id = clienteId(c); if (id && (!m.has(id) || c.cliente?.nombre)) m.set(id, c.cliente?.nombre ?? m.get(id) ?? id) }
  return [...m].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
}
// Pagos por complementar: fecha del pago, cliente, moneda y búsqueda (pago, factura, cliente).
export function filtrarPagos(l: Pago[], f: FiltroCfdi): Pago[] {
  return l.filter(p => {
    const dia = diaLocal(p.fecha)
    if (f.desde && (!dia || dia < f.desde)) return false
    if (f.hasta && (!dia || dia > f.hasta)) return false
    if (f.cliente && p.cliente_id !== f.cliente) return false
    if (f.moneda && p.moneda !== f.moneda) return false
    return !f.texto || coincide(f.texto, p.payment_number, p.payment_id, p.cliente_nombre, ...p.documentos.map(d => d.invoice_number))
  })
}
export const clientesDePagos = (l: Pago[]) => clientesDe(l.map(p => ({ cliente_id: p.cliente_id, cliente: { id: p.cliente_id, nombre: p.cliente_nombre } })))
export const monedasDe = (l: { moneda?: string | null }[]) => [...new Set(l.map(c => c.moneda).filter((m): m is string => !!m && m !== 'XXX'))].sort()
export function describirFiltro(f: FiltroCfdi, clientes: { id: string; nombre: string }[] = [], fecha = 'Timbrado'): string {
  return [f.desde || f.hasta ? `${fecha} ${f.desde ? `del ${formatFecha(f.desde)}` : ''}${f.hasta ? ` al ${formatFecha(f.hasta)}` : ''}`.trim() : '',
    f.cliente ? `Cliente: ${clientes.find(c => c.id === f.cliente)?.nombre ?? f.cliente}` : '', f.moneda ? `Moneda: ${f.moneda}` : '', f.metodo ? `Método: ${f.metodo}` : '',
    f.texto?.trim() ? `Búsqueda: "${f.texto.trim()}"` : ''].filter(Boolean).join(' · ')
}

// ── Saldos de los CFDI de ingreso: sus complementos de pago y lo cobrado sin complemento ──
// Un complemento cuenta si está vigente o en cancelación (el SAT lo sigue viendo vigente).
const cuentaComplemento = (e: Estado) => e === 'vigente' || e === 'cancelacion_en_proceso'
const r2 = (n: number) => Math.round(n * 100) / 100
export type SituacionSaldo = 'pue' | 'liquidado' | 'parcial' | 'sin_pagos' | 'cancelado'
export const SITUACION_LABEL: Record<SituacionSaldo, string> = { pue: 'PUE: pagado en una exhibición', liquidado: 'Liquidado', parcial: 'Con saldo', sin_pagos: 'Sin pagos', cancelado: 'CFDI cancelado' }
export interface ComplementoDe {
  cfdi_id: number; serie_folio: string; estado: Estado; prueba?: boolean; fecha: string; uuid: string | null; payment_id: string | null
  parcialidad: number | null; saldo_anterior: number | null; pagado: number; insoluto: number | null; cuenta: boolean
}
export interface CobroSinComplemento { payment_id: string; payment_number: string; fecha: string; importe: number | null; por_repartir: boolean; error?: string | null }
export interface SaldoCfdi {
  c: Cfdi; total: number; complementado: number; insoluto: number; sinComplemento: number; porCobrar: number
  complementos: ComplementoDe[]; cobros: CobroSinComplemento[]; situacion: SituacionSaldo
}
export function saldosCfdi(cfdis: Cfdi[], pagos: Pago[] = []): SaldoCfdi[] {
  const comps = cfdis.filter(p => p.tipo === 'P')
  return cfdis.filter(c => c.tipo === 'I').map(c => {
    const complementos: ComplementoDe[] = []
    for (const p of comps) for (const d of p.documentos ?? []) {
      if (d.cfdi_id !== c.id && !(c.uuid && d.uuid && d.uuid.toUpperCase() === c.uuid.toUpperCase())) continue
      complementos.push({ cfdi_id: p.id, serie_folio: serieFolio(p), estado: p.estado, prueba: p.prueba, fecha: fechaCfdi(p), uuid: p.uuid, payment_id: p.payment_id,
        parcialidad: d.num_parcialidad ?? null, saldo_anterior: d.saldo_anterior ?? null, pagado: Number(d.importe_pagado ?? 0), insoluto: d.saldo_insoluto ?? null, cuenta: cuentaComplemento(p.estado) })
    }
    complementos.sort((a, b) => (a.parcialidad ?? 0) - (b.parcialidad ?? 0) || a.fecha.localeCompare(b.fecha))
    const cobros: CobroSinComplemento[] = []
    for (const p of pagos) for (const d of p.documentos) {
      const varios = (d.cfdi?.length ?? 0) > 1
      if (d.cfdi_id === c.id && !varios) cobros.push({ payment_id: p.payment_id, payment_number: p.payment_number, fecha: diaLocal(p.fecha), importe: Number(d.importe_pagado ?? d.aplicado ?? d.monto_books ?? 0), por_repartir: false, error: p.error_ultimo_intento })
      else if (d.cfdi?.some(x => x.cfdi_id === c.id)) cobros.push({ payment_id: p.payment_id, payment_number: p.payment_number, fecha: diaLocal(p.fecha), importe: varios ? null : Number(d.importe_pagado ?? d.aplicado ?? d.monto_books ?? 0), por_repartir: varios, error: p.error_ultimo_intento })
    }
    const total = Number(c.total ?? 0)
    if (c.estado === 'cancelado' || c.estado === 'error') return { c, total, complementado: 0, insoluto: 0, sinComplemento: 0, porCobrar: 0, complementos, cobros, situacion: 'cancelado' as const }
    if (c.metodo_pago !== 'PPD') return { c, total, complementado: 0, insoluto: 0, sinComplemento: 0, porCobrar: 0, complementos, cobros, situacion: 'pue' as const }
    const complementado = r2(complementos.filter(x => x.cuenta).reduce((s, x) => s + x.pagado, 0))
    const insoluto = r2(Math.max(0, total - complementado))
    const sinComplemento = r2(cobros.reduce((s, x) => s + (x.importe ?? 0), 0))
    const porCobrar = r2(Math.max(0, insoluto - sinComplemento))
    return { c, total, complementado, insoluto, sinComplemento, porCobrar, complementos, cobros, situacion: insoluto <= 0 ? 'liquidado' as const : complementado > 0 ? 'parcial' as const : 'sin_pagos' as const }
  })
}
export type FiltroSaldo = '' | 'con_saldo' | 'liquidado' | 'pue' | 'sin_complemento' | 'cancelado'
export function filtrarSaldos(l: SaldoCfdi[], situacion: FiltroSaldo, incluirCancelados = false): SaldoCfdi[] {
  return l.filter(s => {
    if (situacion === 'cancelado') return s.situacion === 'cancelado'
    if (!incluirCancelados && s.situacion === 'cancelado') return false
    if (situacion === 'con_saldo') return s.insoluto > 0
    if (situacion === 'liquidado') return s.situacion === 'liquidado'
    if (situacion === 'pue') return s.situacion === 'pue'
    if (situacion === 'sin_complemento') return s.cobros.length > 0
    return true
  })
}
// Totales por moneda (sin los cancelados).
export function totalesSaldos(l: SaldoCfdi[]) {
  const m = new Map<string, { moneda: string; cfdi: number; total: number; complementado: number; insoluto: number; sinComplemento: number; porCobrar: number }>()
  for (const s of l) {
    if (s.situacion === 'cancelado') continue
    const k = s.c.moneda ?? '—'
    const t = m.get(k) ?? { moneda: k, cfdi: 0, total: 0, complementado: 0, insoluto: 0, sinComplemento: 0, porCobrar: 0 }
    t.cfdi++; t.total = r2(t.total + s.total); t.complementado = r2(t.complementado + s.complementado); t.insoluto = r2(t.insoluto + s.insoluto)
    t.sinComplemento = r2(t.sinComplemento + s.sinComplemento); t.porCobrar = r2(t.porCobrar + s.porCobrar)
    m.set(k, t)
  }
  return [...m.values()].sort((a, b) => a.moneda.localeCompare(b.moneda))
}

// ── Desglose honorarios / gastos de un CFDI de ingreso o egreso, en la moneda del CFDI ──
// Sale de facturas[].lineas: cada línea trae su concepto y su base e IVA en la moneda de la factura. Por factura se reparte
// en proporción a su subtotal_cfdi e iva_cfdi (así cuadra con el CFDI aunque se haya timbrado en otra moneda).
// null = sin líneas (p. ej. importados de Creator) o complemento de pago: no se puede desglosar.
export interface Desglose { honorarios: number; iva_honorarios: number; gastos: number; iva_gastos: number; sin_clasificar: number }
export function desgloseCfdi(c: Pick<Cfdi, 'tipo' | 'facturas'>): Desglose | null {
  if (c.tipo === 'P' || !c.facturas?.length) return null
  const d: Desglose = { honorarios: 0, iva_honorarios: 0, gastos: 0, iva_gastos: 0, sin_clasificar: 0 }
  for (const f of c.facturas) {
    const ls = (f.lineas ?? []).filter(l => !l.excluido)
    if (!ls.length) return null
    const sb = ls.reduce((t, l) => t + Number(l.base || 0), 0), si = ls.reduce((t, l) => t + Number(l.iva || 0), 0)
    const rb = f.subtotal_cfdi != null && sb ? f.subtotal_cfdi / sb : 1, ri = f.iva_cfdi != null && si ? f.iva_cfdi / si : 1
    for (const l of ls) {
      const base = Number(l.base || 0) * rb, iva = Number(l.iva || 0) * ri
      if (l.concepto === 'honorarios') { d.honorarios += base; d.iva_honorarios += iva }
      else if (l.concepto === 'gastos') { d.gastos += base; d.iva_gastos += iva }
      else d.sin_clasificar += base + iva
    }
  }
  return { honorarios: r2(d.honorarios), iva_honorarios: r2(d.iva_honorarios), gastos: r2(d.gastos), iva_gastos: r2(d.iva_gastos), sin_clasificar: r2(d.sin_clasificar) }
}
// Totales por moneda de los CFDI que cuentan: vigentes o con cancelación en proceso, sin complementos (los de egreso restan).
export interface TotalMoneda extends Desglose { moneda: string; total: number; cfdi: number; sin_desglose: number }
export function totalesPorMoneda(l: Cfdi[]): TotalMoneda[] {
  const m = new Map<string, TotalMoneda>()
  for (const c of l) {
    if (c.tipo === 'P' || (c.estado !== 'vigente' && c.estado !== 'cancelacion_en_proceso')) continue
    const s = c.tipo === 'E' ? -1 : 1, mon = c.moneda || '—'
    const t = m.get(mon) ?? { moneda: mon, total: 0, cfdi: 0, sin_desglose: 0, honorarios: 0, iva_honorarios: 0, gastos: 0, iva_gastos: 0, sin_clasificar: 0 }
    t.cfdi++; t.total = r2(t.total + s * Number(c.total || 0))
    const d = desgloseCfdi(c)
    if (!d) t.sin_desglose++
    else for (const k of ['honorarios', 'iva_honorarios', 'gastos', 'iva_gastos', 'sin_clasificar'] as const) t[k] = r2(t[k] + s * d[k])
    m.set(mon, t)
  }
  return [...m.values()].sort((a, b) => a.moneda.localeCompare(b.moneda))
}

// ── Columnas de Excel de cada reporte ──
const ORIGEN = (c: Cfdi) => ORIGEN_LABEL[c.origen] ?? c.origen
const pagadoComplemento = (c: Cfdi) => r2((c.documentos ?? []).reduce((s, d) => s + Number(d.importe_pagado ?? 0), 0))
export const COLS_CFDI: Columna<Cfdi>[] = [
  { titulo: 'Serie-folio', valor: serieFolio, ancho: 14 }, { titulo: 'Tipo', valor: c => TIPO_LABEL[c.tipo] ?? c.tipo, ancho: 12 },
  { titulo: 'Estado', valor: c => ESTADO_LABEL[c.estado] ?? c.estado, ancho: 20 }, { titulo: 'Prueba', valor: c => c.prueba ? 'Sí' : '', ancho: 8 },
  { titulo: 'Origen', valor: ORIGEN }, { titulo: 'Timbrado', valor: fechaCfdi, formato: 'fecha' },
  { titulo: 'Cliente', valor: c => c.cliente?.nombre ?? '', ancho: 30 }, { titulo: 'RFC receptor', valor: c => c.receptor_rfc ?? '', ancho: 15 },
  { titulo: 'Receptor', valor: c => c.receptor?.nombre ?? '', ancho: 30 }, { titulo: 'Razón social hija', valor: c => c.receptor && !c.receptor.principal ? 'Sí' : '', ancho: 10 },
  { titulo: 'Facturas', valor: c => facturasCfdi(c).join(', '), ancho: 24 }, { titulo: 'Parte', valor: c => etiquetaParte(c), ancho: 12 },
  { titulo: 'Pago', valor: c => c.payment_id ?? '' }, { titulo: 'Prebill', valor: c => c.prebill_id ?? '', formato: 'entero', ancho: 8 },
  { titulo: 'Honorarios', valor: c => desgloseCfdi(c)?.honorarios ?? null, formato: 'numero' }, { titulo: 'IVA honorarios', valor: c => desgloseCfdi(c)?.iva_honorarios ?? null, formato: 'numero' },
  { titulo: 'Gastos', valor: c => desgloseCfdi(c)?.gastos ?? null, formato: 'numero' }, { titulo: 'IVA gastos', valor: c => desgloseCfdi(c)?.iva_gastos ?? null, formato: 'numero' },
  { titulo: 'Total', valor: c => c.tipo === 'P' ? pagadoComplemento(c) : c.total, formato: 'numero' }, { titulo: 'Moneda', valor: c => c.moneda ?? '', ancho: 8 },
  { titulo: 'Tipo de cambio', valor: c => c.tipo_cambio ?? null, formato: 'numero' }, { titulo: 'Método', valor: c => c.metodo_pago ?? '', ancho: 8 },
  { titulo: 'Forma', valor: c => c.forma_pago ?? '', ancho: 8 }, { titulo: 'UUID', valor: c => c.uuid ?? '', ancho: 38 }, { titulo: 'Estatus SAT', valor: c => c.status_sat ?? '', ancho: 14 },
  { titulo: 'Motivo de cancelación', valor: c => c.motivo_cancelacion ?? '', ancho: 10 },
]
// Una fila por factura pagada en cada complemento.
export type DocComplemento = { p: Cfdi; d: DocumentoPago }
export const docsComplementos = (l: Cfdi[]): DocComplemento[] => l.flatMap(p => (p.documentos ?? []).map(d => ({ p, d })))
export const COLS_DOCS_COMPLEMENTO: Columna<DocComplemento>[] = [
  { titulo: 'Complemento', valor: x => serieFolio(x.p), ancho: 14 }, { titulo: 'Estado', valor: x => ESTADO_LABEL[x.p.estado] ?? x.p.estado, ancho: 20 },
  { titulo: 'Timbrado', valor: x => fechaCfdi(x.p), formato: 'fecha' }, { titulo: 'Pago', valor: x => x.p.payment_id ?? '' },
  { titulo: 'Factura', valor: x => x.d.invoice_number }, { titulo: 'CFDI pagado (UUID)', valor: x => x.d.uuid ?? '', ancho: 38 },
  { titulo: 'Parcialidad', valor: x => x.d.num_parcialidad ?? null, formato: 'entero', ancho: 10 }, { titulo: 'Saldo anterior', valor: x => x.d.saldo_anterior ?? null, formato: 'numero' },
  { titulo: 'Pagado', valor: x => x.d.importe_pagado ?? null, formato: 'numero' }, { titulo: 'Saldo insoluto', valor: x => x.d.saldo_insoluto ?? null, formato: 'numero' },
  { titulo: 'Moneda del CFDI', valor: x => x.d.moneda_dr ?? '', ancho: 10 }, { titulo: 'Equivalencia', valor: x => x.d.equivalencia ?? null, formato: 'numero' },
]
export const COLS_PENDIENTES: Columna<Pendiente>[] = [
  { titulo: 'Factura', valor: f => f.invoice_number, ancho: 14 }, { titulo: 'Fecha', valor: f => f.fecha, formato: 'fecha' }, { titulo: 'Cliente', valor: f => f.cliente_nombre, ancho: 30 },
  { titulo: 'Prebill', valor: f => f.prebill_id ?? null, formato: 'entero', ancho: 8 }, { titulo: 'Estado en Books', valor: f => f.status_books, ancho: 12 },
  { titulo: 'Total', valor: f => f.total, formato: 'numero' }, { titulo: 'Saldo', valor: f => f.saldo, formato: 'numero' }, { titulo: 'Moneda', valor: f => f.moneda, ancho: 8 },
  { titulo: 'Timbrado', valor: f => f.timbrado ?? 0, formato: 'numero' }, { titulo: 'Por timbrar', valor: f => f.saldo_por_timbrar ?? f.total, formato: 'numero' },
  { titulo: 'Por qué está aquí', valor: f => f.motivo, ancho: 30 }, { titulo: 'Último CFDI', valor: f => f.ultimo_cfdi?.estado ? ESTADO_LABEL[f.ultimo_cfdi.estado] ?? f.ultimo_cfdi.estado : '', ancho: 20 },
]
export const COLS_PAGOS: Columna<Pago>[] = [
  { titulo: 'Pago', valor: p => p.payment_number, ancho: 12 }, { titulo: 'Fecha', valor: p => p.fecha, formato: 'fecha' }, { titulo: 'Cliente', valor: p => p.cliente_nombre, ancho: 30 },
  { titulo: 'Forma de pago', valor: p => p.forma_pago ?? '', ancho: 10 }, { titulo: 'Facturas', valor: p => p.documentos.map(d => d.invoice_number).join(', '), ancho: 24 },
  { titulo: 'Monto', valor: p => p.monto, formato: 'numero' }, { titulo: 'Moneda', valor: p => p.moneda, ancho: 8 },
  { titulo: 'Complementos necesarios', valor: p => p.complementos_necesarios ?? 1, formato: 'entero', ancho: 12 }, { titulo: 'Error del último intento', valor: p => p.error_ultimo_intento ?? '', ancho: 30 },
]
export const COLS_SALDOS: Columna<SaldoCfdi>[] = [
  { titulo: 'Serie-folio', valor: s => serieFolio(s.c), ancho: 14 }, { titulo: 'Estado', valor: s => ESTADO_LABEL[s.c.estado] ?? s.c.estado, ancho: 20 },
  { titulo: 'Prueba', valor: s => s.c.prueba ? 'Sí' : '', ancho: 8 }, { titulo: 'Timbrado', valor: s => fechaCfdi(s.c), formato: 'fecha' },
  { titulo: 'Cliente', valor: s => s.c.cliente?.nombre ?? '', ancho: 30 }, { titulo: 'RFC receptor', valor: s => s.c.receptor_rfc ?? '', ancho: 15 },
  { titulo: 'Facturas', valor: s => facturasCfdi(s.c).join(', '), ancho: 24 }, { titulo: 'Método', valor: s => s.c.metodo_pago ?? '', ancho: 8 },
  { titulo: 'Moneda', valor: s => s.c.moneda ?? '', ancho: 8 }, { titulo: 'Total', valor: s => s.total, formato: 'numero' },
  { titulo: 'Pagado con complemento', valor: s => s.complementado, formato: 'numero' }, { titulo: 'Saldo insoluto', valor: s => s.insoluto, formato: 'numero' },
  { titulo: 'Cobrado sin complemento', valor: s => s.sinComplemento, formato: 'numero' }, { titulo: 'Por cobrar', valor: s => s.porCobrar, formato: 'numero' },
  { titulo: 'Situación', valor: s => SITUACION_LABEL[s.situacion], ancho: 18 },
  { titulo: 'Complementos', valor: s => s.complementos.map(x => `${x.serie_folio}${x.cuenta ? '' : ' (cancelado)'}`).join(', '), ancho: 24 },
  { titulo: 'Pagos sin complemento', valor: s => s.cobros.map(x => `#${x.payment_number}${x.por_repartir ? ' (por repartir)' : ''}`).join(', '), ancho: 20 },
  { titulo: 'UUID', valor: s => s.c.uuid ?? '', ancho: 38 },
]
export type ComplementoDeSaldo = { s: SaldoCfdi; x: ComplementoDe }
export const complementosDeSaldos = (l: SaldoCfdi[]): ComplementoDeSaldo[] => l.flatMap(s => s.complementos.map(x => ({ s, x })))
export const COLS_SALDOS_COMPLEMENTOS: Columna<ComplementoDeSaldo>[] = [
  { titulo: 'CFDI', valor: r => serieFolio(r.s.c), ancho: 14 }, { titulo: 'UUID del CFDI', valor: r => r.s.c.uuid ?? '', ancho: 38 },
  { titulo: 'Complemento', valor: r => r.x.serie_folio, ancho: 14 }, { titulo: 'Estado', valor: r => ESTADO_LABEL[r.x.estado] ?? r.x.estado, ancho: 20 },
  { titulo: 'Cuenta en el saldo', valor: r => r.x.cuenta ? 'Sí' : 'No', ancho: 10 }, { titulo: 'Timbrado', valor: r => r.x.fecha, formato: 'fecha' },
  { titulo: 'Parcialidad', valor: r => r.x.parcialidad, formato: 'entero', ancho: 10 }, { titulo: 'Saldo anterior', valor: r => r.x.saldo_anterior, formato: 'numero' },
  { titulo: 'Pagado', valor: r => r.x.pagado, formato: 'numero' }, { titulo: 'Saldo insoluto', valor: r => r.x.insoluto, formato: 'numero' },
  { titulo: 'Moneda', valor: r => r.s.c.moneda ?? '', ancho: 8 }, { titulo: 'UUID del complemento', valor: r => r.x.uuid ?? '', ancho: 38 },
]
