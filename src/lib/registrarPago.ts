// Registrar un pago en Books y timbrar su complemento en un solo paso. La función de Catalyst valida y pasa
// todo a ReportesSandbox, que crea el pago en Books y timbra (modo prueba). Contrato propuesto: ReportesSandbox
// confirma la forma final; si cambia, se ajusta aquí.
import { formatMoney, read, url, type Preparado } from '@/lib/cfdi'

export interface ClientePago { cliente_id: string; nombre: string; rfc?: string | null; moneda?: string | null }
export interface CuentaPago { cuenta_id: string; nombre: string; moneda?: string | null; tipo?: string | null }
export interface FacturaSaldo {
  invoice_id: string; invoice_number: string; fecha?: string | null; vencimiento?: string | null; moneda: string; total: number; saldo: number
  metodo_pago?: string | null; uuid?: string | null; puede_complementar?: boolean; motivo?: string | null
}
export interface OpcionesPago {
  puede_registrar: boolean; motivo?: string | null; modo?: string | null
  clientes?: ClientePago[]; cuentas?: CuentaPago[]; formas_pago?: { clave: string; nombre: string }[]
  cliente_id?: string | null; facturas?: FacturaSaldo[]
}
// Vista previa: lo mismo que el complemento de un pago existente más el resumen del pago y si se puede registrar.
export type PagoPreparado = Preparado & {
  puede_registrar: boolean
  pago?: { monto: number; moneda: string; fecha: string; forma_pago: string; cuenta?: string | null; tipo_cambio?: number | null; referencia?: string | null }
  sin_complemento?: { invoice_number: string; motivo: string }[]
}
export type EstadoOperacion = 'registrando_pago' | 'pago_registrado' | 'timbrando' | 'completada' | 'error_pago' | 'error_timbrado'
export interface OperacionPago {
  operacion_id: string; estado: EstadoOperacion; payment_id?: string | null; payment_number?: string | null
  cfdi_ids?: number[]; error?: string | null; avisos?: string[]
}
export const OPERACION_TERMINADA: EstadoOperacion[] = ['completada', 'error_pago', 'error_timbrado']

export interface FormaPagoOpcion { v: string; label: string }
// Respaldo si el servidor no manda el catálogo. Sin 99: un pago siempre tiene forma conocida.
export const FORMAS_PAGO_PAGO: FormaPagoOpcion[] = [
  ['01', 'Efectivo'], ['02', 'Cheque nominativo'], ['03', 'Transferencia electrónica de fondos'], ['04', 'Tarjeta de crédito'],
  ['05', 'Monedero electrónico'], ['06', 'Dinero electrónico'], ['08', 'Vales de despensa'], ['12', 'Dación en pago'],
  ['13', 'Pago por subrogación'], ['14', 'Pago por consignación'], ['15', 'Condonación'], ['17', 'Compensación'], ['23', 'Novación'],
  ['24', 'Confusión'], ['25', 'Remisión de deuda'], ['26', 'Prescripción o caducidad'], ['27', 'A satisfacción del acreedor'],
  ['28', 'Tarjeta de débito'], ['29', 'Tarjeta de servicios'], ['30', 'Aplicación de anticipos'], ['31', 'Intermediario pagos'],
].map(([v, l]) => ({ v, label: `${v} · ${l}` }))
export const formasPago = (o?: OpcionesPago | null): FormaPagoOpcion[] =>
  o?.formas_pago?.length ? o.formas_pago.filter(f => f.clave !== '99').map(f => ({ v: f.clave, label: `${f.clave} · ${f.nombre}` })) : FORMAS_PAGO_PAGO

export interface FormPago {
  cliente_id: string; fecha: string; forma_pago: string; cuenta_id: string; moneda: string; tipo_cambio: string; referencia: string
  importes: Record<string, string> // invoice_id → importe escrito; solo las facturas elegidas
}
export interface CuerpoPago {
  cliente_id: string; fecha: string; forma_pago: string; cuenta_id: string; moneda: string; tipo_cambio?: string; referencia?: string
  facturas: { invoice_id: string; importe: number }[]
}

const redondear = (n: number) => Math.round(n * 100) / 100
// Revisa el formulario y arma el cuerpo. Los importes no pueden pasar del saldo de cada factura.
export function validarFormPago(f: FormPago, facturas: FacturaSaldo[]): { error: string | null; cuerpo: CuerpoPago | null; total: number } {
  const elegidas = Object.entries(f.importes)
  let total = 0
  const fallo = (error: string) => ({ error, cuerpo: null, total })
  if (!f.cliente_id) return fallo('Elige el cliente.')
  if (!elegidas.length) return fallo('Elige al menos una factura y el monto que se paga.')
  const lista: CuerpoPago['facturas'] = []
  for (const [id, texto] of elegidas) {
    const fac = facturas.find(x => x.invoice_id === id)
    if (!fac) return fallo('Una factura elegida ya no está en la lista. Vuelve a cargar las facturas.')
    const v = texto.trim()
    if (!/^\d{1,12}(\.\d{1,2})?$/.test(v) || Number(v) < 0.01) return fallo(`${fac.invoice_number}: escribe un monto mayor o igual a 0.01, con hasta 2 decimales.`)
    if (Number(v) > fac.saldo + 0.001) return fallo(`${fac.invoice_number}: el monto (${formatMoney(Number(v), fac.moneda)}) pasa del saldo (${formatMoney(fac.saldo, fac.moneda)}).`)
    total = redondear(total + Number(v))
    lista.push({ invoice_id: id, importe: Number(v) })
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha)) return fallo('Escribe la fecha del pago.')
  if (f.fecha > hoyIso()) return fallo('La fecha del pago no puede ser futura.')
  if (!f.forma_pago) return fallo('Elige la forma de pago.')
  if (!f.cuenta_id) return fallo('Elige la cuenta de depósito.')
  if (!['MXN', 'USD', 'EUR'].includes(f.moneda)) return fallo('Elige la moneda del pago.')
  const tc = f.tipo_cambio.trim()
  if (f.moneda !== 'MXN' && (!/^\d{1,6}(\.\d{1,6})?$/.test(tc) || Number(tc) <= 0)) return fallo('Escribe el tipo de cambio del pago (hasta 6 decimales).')
  if (f.referencia.trim().length > 100) return fallo('La referencia admite hasta 100 caracteres.')
  return {
    error: null, total,
    cuerpo: {
      cliente_id: f.cliente_id, fecha: f.fecha, forma_pago: f.forma_pago, cuenta_id: f.cuenta_id, moneda: f.moneda,
      ...(f.moneda !== 'MXN' ? { tipo_cambio: tc } : {}), ...(f.referencia.trim() ? { referencia: f.referencia.trim() } : {}), facturas: lista,
    },
  }
}
export function hoyIso(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

const isObj = (d: unknown): d is Record<string, unknown> => !!d && typeof d === 'object' && !Array.isArray(d)
export const esOperacion = (d: unknown): d is OperacionPago => isObj(d) && typeof d.operacion_id === 'string' && typeof d.estado === 'string'
type Fail = Error & { uncertain?: boolean; status?: number }
const fail = (message: string, uncertain: boolean, status?: number) => Object.assign(new Error(message), { uncertain, status }) as Fail

export const getOpcionesPago = (org: string, clienteId?: string) =>
  read<OpcionesPago>(org, `pagos/opciones${clienteId ? `?cliente_id=${encodeURIComponent(clienteId)}` : ''}`, d => isObj(d) && typeof d.puede_registrar === 'boolean')

export async function prepararPago(org: string, cuerpo: CuerpoPago): Promise<PagoPreparado> {
  let r: Response
  try { r = await fetch(url(org, 'pagos/preparar'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(40000) }) }
  catch { throw new Error('No hay conexión con el servicio de CFDI.') }
  const data = await r.json().catch(() => null)
  if (!r.ok) throw fail(typeof data?.error === 'string' ? data.error : 'No se pudo armar la vista previa del pago.', false, r.status)
  if (!isObj(data) || !Array.isArray(data.bloqueantes) || typeof data.puede_registrar !== 'boolean') throw new Error('Respuesta inesperada del servicio de CFDI.')
  return data as unknown as PagoPreparado
}

// Crea el pago en Books. Si se pierde la respuesta, el resultado es incierto: se reintenta con la MISMA
// solicitud_id (el servidor no duplica el pago) o se revisa en Books antes de volver a capturarlo.
export async function registrarPago(org: string, cuerpo: CuerpoPago, solicitudId: string, confirmarTc = false): Promise<OperacionPago> {
  let r: Response
  try {
    r = await fetch(url(org, 'pagos/registrar-y-timbrar'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(60000),
      body: JSON.stringify({ ...cuerpo, solicitud_id: solicitudId, confirmar: true, ...(confirmarTc ? { confirmar_tipo_cambio: true } : {}) }),
    })
  } catch { throw fail('Se perdió la respuesta. Puede que el pago sí se haya registrado: usa "Reintentar" (no lo duplica) o revisa en Books.', true) }
  const data = await r.json().catch(() => null)
  if (!r.ok) {
    const incierto = data?.outcome_unknown === true || (!data?.stage && r.status >= 500)
    throw fail(`${data?.error || `El servidor rechazó el pago (HTTP ${r.status}).`}${incierto ? ' Puede que el pago sí se haya registrado: usa "Reintentar" (no lo duplica) o revisa en Books.' : ''}`, incierto, r.status)
  }
  if (!esOperacion(data)) throw fail('No se pudo confirmar el registro. Usa "Reintentar" (no lo duplica) o revisa en Books.', true)
  return data
}

export const getOperacion = (org: string, id: string) => read<OperacionPago>(org, `pagos/operacion/${encodeURIComponent(id)}`, esOperacion)

// Sigue la operación hasta que termina (crear el pago y timbrar puede tardar hasta 2 min).
export async function esperarOperacion(org: string, id: string, { cada = 3000, max = 200000, onTick }: { cada?: number; max?: number; onTick?: (o: OperacionPago) => void } = {},
  leer: (org: string, id: string) => Promise<OperacionPago> = getOperacion, dormir = (ms: number) => new Promise(r => setTimeout(r, ms))): Promise<OperacionPago> {
  const inicio = Date.now()
  let ultima: OperacionPago | null = null
  while (Date.now() - inicio < max) {
    try { ultima = await leer(org, id); onTick?.(ultima) } catch { /* reintenta */ }
    if (ultima && OPERACION_TERMINADA.includes(ultima.estado)) return ultima
    await dormir(cada)
  }
  if (ultima) return ultima
  throw new Error('No se pudo seguir la operación. Revisa "Pagos por complementar" y Books antes de volver a capturarlo.')
}

export const ETAPA_LABEL: Record<EstadoOperacion, string> = {
  registrando_pago: 'Registrando el pago en Books…', pago_registrado: 'Pago registrado en Books', timbrando: 'Timbrando el complemento…',
  completada: 'Pago registrado y complemento timbrado', error_pago: 'No se registró el pago', error_timbrado: 'Pago registrado; el complemento no se timbró',
}
