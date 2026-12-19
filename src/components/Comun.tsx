import { useEffect, useState, type ReactNode } from 'react'
import { AlertTriangle, CloudUpload, Download, ExternalLink, FilterX, FlaskConical, Paperclip, RefreshCw, Search, ShieldCheck, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ThemeMenu } from '@/components/ThemeMenu'
import { MenuButton } from '@/components/MenuButton'
import { cn } from '@/lib/utils'
import { inputCls, labelCls } from '@/lib/ui'
import { MENU_URL, screenUrl, EMITIDOS_URL, PAGOS_URL, PENDIENTES_URL } from '@/lib/api'
import {
  abrirEnVentana, adjuntarCfdi, esProveedorAptus, ADJUNTO_LABEL, archivoPath, cuentaAdjuntos, destinoAdjunto, ESTADO_ADJUNTO_LABEL, quitarAdjuntos, descargarBlob, ESTADO_CLS, ESTADO_LABEL, formatFecha, formatFechaHora, formatMoney, FUENTE_TC_LABEL, MOMENTO_LABEL, esProduccion, getArchivo, getRazones, monedasDestino, nombreArchivo,
  razonKey, RESULTADO_LABEL, usaTipoCambio, validarTcManual,
  type ArchivoCfdi, type Cancelacion, type FiltroCfdi, type Cfdi, type Estado, type FuenteTc, type OpcionesMoneda, type Proveedor, type RazonesCliente, type ReceptorId, type TipoCambioInfo,
} from '@/lib/cfdi'

export function Encabezado({ icon: Icon, titulo, subtitulo, theme, setTheme, acciones }: {
  icon: React.ComponentType<{ className?: string }>; titulo: string; subtitulo: string; theme: string; setTheme: (t: string) => void; acciones?: ReactNode
}) {
  const regresar = () => {
    const params = new URLSearchParams(window.location.search)
    try { window.location.href = new URL(params.get('origin') || screenUrl(MENU_URL, {})).toString() }
    catch { window.location.href = screenUrl(MENU_URL, {}) }
  }
  return (
    <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center mb-5 gap-0 relative z-10 print:hidden">
      <div className="flex items-center gap-4 min-w-0">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-theme-from to-theme-to flex items-center justify-center shrink-0 shadow-sm border border-black/5 text-white"><Icon className="w-7 h-7" /></div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{titulo}</h1>
            <ThemeMenu theme={theme} setTheme={setTheme} />
            <MenuButton />
          </div>
          <p className="text-slate-500 text-sm mt-0.5">{subtitulo}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-3 mt-4 lg:mt-0 w-full lg:w-auto">
        {acciones}
        <Button variant="outline" type="button" onClick={regresar} className="flex-1 lg:flex-none h-11 px-6 rounded-lg border-slate-200 text-slate-700 font-medium">Regresar</Button>
      </div>
    </div>
  )
}

// Pestañas entre las tres pantallas del proyecto (cada una es su propia Slate).
// "Saldos" es una vista de la pantalla CFDI emitidos (?vista=saldos).
export function NavCfdi({ actual }: { actual: 'pendientes' | 'emitidos' | 'pagos' | 'saldos' }) {
  const items = [
    { id: 'pendientes', label: 'Por timbrar', href: screenUrl(PENDIENTES_URL, {}) },
    { id: 'emitidos', label: 'CFDI emitidos', href: screenUrl(EMITIDOS_URL, {}) },
    { id: 'pagos', label: 'Complementos de pago', href: screenUrl(PAGOS_URL, {}) },
    { id: 'saldos', label: 'Saldos de CFDI', href: screenUrl(EMITIDOS_URL, { vista: 'saldos' }) },
  ] as const
  return (
    <nav aria-label="Secciones de CFDI" className="relative z-10 mb-4 print:hidden flex gap-1 bg-slate-50 p-1 rounded-xl border border-slate-200 w-max max-w-full overflow-x-auto">
      {items.map(i => (
        <a key={i.id} href={i.href} aria-current={actual === i.id ? 'page' : undefined}
          className={cn('px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg whitespace-nowrap transition-all',
            actual === i.id ? 'bg-white text-theme-text shadow-sm border border-slate-200' : 'text-slate-500 hover:bg-theme-light border border-transparent')}>{i.label}</a>
      ))}
    </nav>
  )
}

// Aviso del ambiente (prueba o producción, según proveedor.modo) / proveedor. Con otro proveedor (Creator, interno) la pantalla solo consulta.
// Con `hibrido` se dice además que los CFDI de la app de Creator solo se consultan.
export function AvisoProveedor({ p, error }: { p: Proveedor | null; error: string }) {
  if (error) return <p role="alert" className="relative z-10 mb-4 text-xs rounded-lg border border-red-200 bg-red-50 p-2 text-red-700">{error}</p>
  if (!p) return null
  if (!esProveedorAptus(p)) {
    return (
      <p className="relative z-10 mb-4 text-xs rounded-lg border border-slate-200 bg-slate-50 p-2 text-slate-700 flex items-start gap-1.5">
        <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        Este despacho tiene el CFDI en {p.proveedor === 'creator' ? 'su app de Zoho Creator' : p.proveedor === 'interno' ? 'el registro interno' : '"sin CFDI"'}: aquí solo se consulta. Para timbrar desde Aptus, el proveedor debe ser "aptus" (Configuración del despacho).
      </p>
    )
  }
  const prod = esProduccion(p)
  return (
    <p data-ambiente={prod ? 'produccion' : 'prueba'} className={cn('relative z-10 mb-4 text-xs rounded-lg border p-2 flex flex-wrap items-center gap-1.5', prod ? 'border-emerald-300 bg-emerald-50 text-emerald-950' : 'border-amber-200 bg-amber-50 text-amber-900')}>
      {prod ? <ShieldCheck className="w-3.5 h-3.5 shrink-0" /> : <FlaskConical className="w-3.5 h-3.5 shrink-0" />}
      {prod
        ? <><b>Producción</b>: los CFDI se timbran con el emisor <b>{p.emisor}</b> y <b>son reales ante el SAT</b> (consumen timbres; para deshacer uno hay que cancelarlo).</>
        : <><b>Modo prueba</b>: los CFDI se timbran con el emisor <b>{p.emisor}</b> en el ambiente de pruebas y <b>no existen ante el SAT</b>.</>}
      {p.proveedor === 'hibrido' && <span> Híbrido: también se muestran los CFDI de la app de Creator{p.hibrido?.creator?.app ? <> (<b>{p.hibrido.creator.app}</b>)</> : null}; esos se timbraron fuera de Aptus{prod ? '' : ' (el modo prueba no aplica a ellos)'} y solo se consultan: no se cancelan ni se adjuntan desde aquí.{p.hibrido?.timbrar_en_pantallas ? null : <> Por ahora, con el proveedor híbrido estas pantallas no timbran.</>}</span>}
      {p.momento && <span> Se timbra {MOMENTO_LABEL[p.momento] ?? p.momento}.</span>}
      {p.api && !p.api.configurada && <span className="text-red-700"> Falta configurar la conexión con la API ({(p.api.faltan || []).join(', ')}).</span>}
      {p.adjuntos && !p.adjuntos.adjuntar_en_books && <span className="text-red-700"> Los archivos no se están adjuntando en Books: quedan en cola hasta activarlo en la configuración del CFDI.</span>}
      {p.adjuntos?.adjuntar_en_books && (!!p.adjuntos.pendientes || !!p.adjuntos.errores) && (
        <span> Archivos por subir a Books: {p.adjuntos.pendientes ?? 0}{p.adjuntos.errores ? <span className="text-red-700">, con error: {p.adjuntos.errores}</span> : null} (se reintentan solos).</span>
      )}
    </p>
  )
}

export const EstadoBadge = ({ e, prueba }: { e: Estado; prueba?: boolean }) => (
  <span className="inline-flex items-center gap-1 whitespace-nowrap">
    <span className={cn('text-[10px] font-semibold rounded px-1.5 py-0.5 border', ESTADO_CLS[e] ?? ESTADO_CLS.error)}>{ESTADO_LABEL[e] ?? e}</span>
    {prueba && <span className="text-[10px] font-semibold rounded px-1.5 py-0.5 border border-amber-200 bg-amber-50 text-amber-800">prueba</span>}
  </span>
)

// Botones de archivos. El PDF lleva la leyenda de cancelación que corresponda; el original, no.
export function Archivos({ org, c }: { org: string; c: Cfdi }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const run = async (archivo: ArchivoCfdi, abrir: boolean) => {
    const win = abrir ? window.open('', '_blank') : null
    setBusy(archivo + abrir); setError('')
    try { const b = await getArchivo(org, archivoPath(c.id, archivo)); const n = nombreArchivo(c, archivo); if (abrir) abrirEnVentana(win, b, n); else descargarBlob(b, n) }
    catch (e) { win?.close(); setError(e instanceof Error ? e.message : 'No se pudo obtener el archivo.') }
    finally { setBusy('') }
  }
  const a = c.archivos ?? { xml: !!c.uuid, pdf: !!c.uuid, acuse: false }
  const leyenda = c.pdf?.leyenda
  const btn = 'h-8 gap-1.5 border-slate-200 text-xs'
  const spin = (k: string) => busy === k ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : null
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" className={btn} disabled={!!busy || (!a.pdf && !c.pdf_pendiente)} onClick={() => void run('pdf', true)}>{spin('pdftrue') ?? <ExternalLink className="w-3.5 h-3.5" />}Ver PDF{leyenda ? ' (con leyenda)' : ''}</Button>
        <Button variant="outline" size="sm" className={btn} disabled={!!busy || (!a.pdf && !c.pdf_pendiente)} onClick={() => void run('pdf', false)}>{spin('pdffalse') ?? <Download className="w-3.5 h-3.5" />}PDF</Button>
        {leyenda && a.pdf_original && <Button variant="outline" size="sm" className={btn} disabled={!!busy} onClick={() => void run('pdf_original', false)}>{spin('pdf_originalfalse') ?? <Download className="w-3.5 h-3.5" />}PDF original</Button>}
        <Button variant="outline" size="sm" className={btn} disabled={!!busy || !a.xml} onClick={() => void run('xml', false)}>{spin('xmlfalse') ?? <Download className="w-3.5 h-3.5" />}XML</Button>
        {a.acuse && <Button variant="outline" size="sm" className={btn} disabled={!!busy} onClick={() => void run('acuse', false)}>{spin('acusefalse') ?? <Download className="w-3.5 h-3.5" />}Acuse (PDF)</Button>}
        {a.acuse_xml && <Button variant="outline" size="sm" className={btn} disabled={!!busy} onClick={() => void run('acuse_xml', false)}>{spin('acuse_xmlfalse') ?? <Download className="w-3.5 h-3.5" />}Acuse (XML)</Button>}
      </div>
      {leyenda && <p className="text-[11px] text-slate-500">El PDF lleva la leyenda "{leyenda === 'cancelado' ? 'CANCELADO' : 'EN PROCESO DE CANCELACIÓN'}". El XML no cambia: el timbrado no se modifica.</p>}
      {c.pdf_pendiente && <p className="text-[11px] text-amber-800">El PDF todavía se está generando; vuelve a intentar en un momento.</p>}
      {error && <p role="alert" className="text-[11px] text-red-700">{error}</p>}
    </div>
  )
}

// Archivos del CFDI adjuntos en la factura o el pago en Books. ReportesSandbox los sube y los reintenta
// solo; aquí se puede reintentar ya y, en un CFDI de prueba, quitarlos de Books.
const ADJ_CLS: Record<string, string> = {
  subido: 'border-emerald-200 bg-emerald-50 text-emerald-800', pendiente: 'border-amber-200 bg-amber-50 text-amber-800',
  error: 'border-red-200 bg-red-50 text-red-700', eliminado: 'border-slate-200 bg-slate-50 text-slate-600',
}
export function AdjuntosBooks({ org, c, puedeEscribir, onCambio }: { org: string; c: Cfdi; puedeEscribir: boolean; onCambio: () => void | Promise<void> }) {
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const lista = c.adjuntos ?? []
  const n = cuentaAdjuntos(lista)
  const avisos = (c.avisos ?? []).filter(a => /ADJUNTO/i.test(a))
  if (!lista.length && !avisos.length) return null
  const correr = async (accion: 'adjuntar' | 'quitar') => {
    if (busy) return
    if (accion === 'quitar' && !window.confirm('¿Quitar de Books los archivos de este CFDI de prueba? Se borran los adjuntos de la factura o el pago; el CFDI no cambia.')) return
    setBusy(accion); setMsg(null)
    try {
      const r = accion === 'adjuntar' ? await adjuntarCfdi(org, c.id) : await quitarAdjuntos(org, c.id)
      const partes = accion === 'adjuntar'
        ? [`Subidos: ${r.subidos ?? 0}`, r.pendientes ? `por subir: ${r.pendientes}` : '', r.errores ? `con error: ${r.errores}` : ''].filter(Boolean).join(', ')
        : r.mensaje || 'Adjuntos quitados de Books.'
      setMsg({ tipo: r.errores ? 'error' : 'ok', texto: [partes, ...(r.avisos ?? [])].join(' · ') })
      await onCambio()
    } catch (e) { setMsg({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudo completar.' }) }
    finally { setBusy('') }
  }
  const visibles = lista.filter(a => a.estado !== 'eliminado')
  return (
    <div className="rounded-lg border border-slate-200 p-2 space-y-1.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-slate-700 flex items-center gap-1.5"><Paperclip className="w-3.5 h-3.5" />Archivos en Books
          <span className="font-normal text-slate-500">{n.subidos} de {lista.length - n.eliminados} adjuntos{n.eliminados ? ` · ${n.eliminados} quitado(s)` : ''}</span></p>
        {puedeEscribir && (
          <div className="flex gap-2">
            {n.porReintentar > 0 && <Button variant="outline" size="sm" className="h-7 gap-1.5 border-slate-200 text-xs" disabled={!!busy} onClick={() => void correr('adjuntar')}>
              {busy === 'adjuntar' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CloudUpload className="w-3.5 h-3.5" />}Subir ahora</Button>}
            {c.prueba && n.subidos > 0 && <Button variant="outline" size="sm" className="h-7 gap-1.5 border-red-200 text-red-700 hover:bg-red-50 text-xs" disabled={!!busy} onClick={() => void correr('quitar')}
              title="Solo CFDI de prueba: quita de Books los adjuntos para no dejarlos en facturas reales">
              {busy === 'quitar' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}Quitar de Books</Button>}
          </div>
        )}
      </div>
      {!!visibles.length && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[460px]">
            <thead><tr className="border-b border-slate-200 text-left text-[11px] text-slate-500"><th className="py-1 pr-3 font-medium">Archivo</th><th className="py-1 pr-3 font-medium">Adjunto en</th><th className="py-1 pr-3 font-medium">Estado</th><th className="py-1 font-medium">Detalle</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{visibles.map(a => (
              <tr key={`${a.tipo}-${a.entidad}-${a.entidad_id}`}>
                <td className="py-1.5 pr-3">{ADJUNTO_LABEL[a.tipo] ?? a.tipo}<span className="block font-mono text-[10px] text-slate-500 break-all">{a.nombre}</span></td>
                <td className="py-1.5 pr-3 whitespace-nowrap">{destinoAdjunto(a, c)}</td>
                <td className="py-1.5 pr-3"><span className={cn('text-[10px] font-semibold rounded px-1.5 py-0.5 border whitespace-nowrap', ADJ_CLS[a.estado] ?? ADJ_CLS.error)}>{ESTADO_ADJUNTO_LABEL[a.estado] ?? a.estado}</span></td>
                <td className="py-1.5 text-[11px] text-slate-600">
                  {a.estado === 'subido' && a.subido_en ? `Subido ${formatFechaHora(a.subido_en)}${a.verificado_en ? ' · verificado' : ''}` : null}
                  {a.estado !== 'subido' && a.error ? <span className="text-red-700">{a.error}</span> : null}
                  {a.estado !== 'subido' && a.proximo_intento ? ` · próximo intento ${formatFechaHora(a.proximo_intento)}` : null}
                  {a.estado !== 'subido' && a.intentos ? ` · ${a.intentos} intento(s)` : null}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {!!avisos.length && <ul className="rounded border border-amber-200 bg-amber-50 p-1.5 text-[11px] text-amber-900 list-disc pl-5">{avisos.map(a => <li key={a}>{a}</li>)}</ul>}
      {msg && <p role={msg.tipo === 'error' ? 'alert' : 'status'} className={cn('text-[11px]', msg.tipo === 'error' ? 'text-red-700' : 'text-emerald-700')}>{msg.texto}</p>}
    </div>
  )
}

// Filtros de los reportes: fechas de timbrado, cliente, moneda, método y búsqueda. Se aplican en la
// pantalla sobre la lista completa; Excel y PDF exportan lo filtrado.
export function BarraFiltros({ f, set, clientes, monedas, metodo = false, placeholder = 'Buscar', fecha = 'Timbrado', children }: {
  f: FiltroCfdi; set: (f: FiltroCfdi) => void; clientes: { id: string; nombre: string }[]; monedas?: string[]; metodo?: boolean; placeholder?: string; fecha?: string; children?: ReactNode
}) {
  const sel = cn(inputCls, 'px-2 border h-9 text-xs')
  const activo = !!(f.desde || f.hasta || f.cliente || f.moneda || f.metodo || f.texto)
  const fechaMal = !!(f.desde && f.hasta && f.desde > f.hasta)
  return (
    <div className="space-y-1 print:hidden">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-[10px] text-slate-500">{fecha} desde<Input type="date" className={cn(sel, 'block w-[140px]')} value={f.desde ?? ''} max={f.hasta || undefined} onChange={e => set({ ...f, desde: e.target.value })} /></label>
        <label className="text-[10px] text-slate-500">hasta<Input type="date" className={cn(sel, 'block w-[140px]')} value={f.hasta ?? ''} min={f.desde || undefined} onChange={e => set({ ...f, hasta: e.target.value })} /></label>
        <select className={cn(sel, 'max-w-[220px]')} value={f.cliente ?? ''} onChange={e => set({ ...f, cliente: e.target.value })} aria-label="Cliente">
          <option value="">Todos los clientes</option>{clientes.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
        {monedas && monedas.length > 0 && <select className={sel} value={f.moneda ?? ''} onChange={e => set({ ...f, moneda: e.target.value })} aria-label="Moneda">
          <option value="">Todas las monedas</option>{monedas.map(m => <option key={m} value={m}>{m}</option>)}
        </select>}
        {metodo && <select className={sel} value={f.metodo ?? ''} onChange={e => set({ ...f, metodo: e.target.value })} aria-label="Método de pago">
          <option value="">PUE y PPD</option><option value="PUE">PUE (una exhibición)</option><option value="PPD">PPD (parcialidades)</option>
        </select>}
        {children}
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <Input className={cn(inputCls, 'pl-8 pr-8 h-9')} placeholder={placeholder} value={f.texto ?? ''} onChange={e => set({ ...f, texto: e.target.value })} aria-label="Buscar" />
          {f.texto && <button type="button" aria-label="Borrar búsqueda" className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" onClick={() => set({ ...f, texto: '' })}><X className="w-4 h-4" /></button>}
        </div>
        {activo && <Button type="button" variant="ghost" size="sm" className="h-9 gap-1 text-xs text-slate-600" onClick={() => set({})}><FilterX className="w-3.5 h-3.5" />Limpiar</Button>}
      </div>
      {fechaMal && <p role="alert" className="text-[11px] text-red-700">La fecha "desde" es posterior a "hasta".</p>}
    </div>
  )
}

// Estado de la cancelación de un CFDI: resultado, fechas, seguimiento y solicitudes anteriores.
export function CancelacionInfo({ c }: { c: Cancelacion }) {
  const tone = c.resultado === 'rechazada' ? 'border-sky-200 bg-sky-50 text-sky-900' : c.resultado === 'en_proceso' ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-slate-200 bg-slate-50 text-slate-700'
  const s = c.seguimiento
  return (
    <div className={cn('rounded-lg border p-2 text-xs space-y-1', tone)}>
      <p className="font-semibold">{c.resultado ? RESULTADO_LABEL[c.resultado] ?? c.resultado : 'Cancelación solicitada'}</p>
      {c.texto && <p>{c.texto}</p>}
      <p className="text-[11px]">Solicitada {formatFechaHora(c.fecha_solicitud)} · motivo {c.motivo}{c.motivo_descripcion ? ` (${c.motivo_descripcion})` : ''}{c.sustituto ? ` · sustituye ${c.sustituto}` : ''}{c.fecha_resultado ? ` · resultado ${formatFechaHora(c.fecha_resultado)}` : ''}</p>
      {c.resultado === 'rechazada' && <p className="text-[11px] font-medium">El CFDI sigue vigente; se puede volver a solicitar la cancelación.</p>}
      {s && c.resultado === 'en_proceso' && (
        <p className="text-[11px]">{s.terminado ? `Se dejó de consultar: ${s.terminado.motivo}` : s.activo ? `Se consulta solo; próxima consulta ${formatFechaHora(s.proxima_consulta)} (${s.consultas ?? 0} hechas).` : 'Sin seguimiento automático.'}
          {s.api && !s.api.activo && s.api.motivo ? ` ${s.api.motivo}` : ''}</p>
      )}
      {c.fuente_estatus && <p className="text-[10px] opacity-80">Fuente: {c.fuente_estatus}</p>}
      {!!c.anteriores?.length && <p className="text-[10px] opacity-80">Solicitudes anteriores: {c.anteriores.map(a => `${formatFecha(a.fecha_solicitud)} (${a.resultado ? RESULTADO_LABEL[a.resultado] ?? a.resultado : '—'})`).join(' · ')}</p>}
    </div>
  )
}

// Moneda del CFDI y tipo de cambio (facturas) o solo el tipo de cambio (complementos).
// `aplicar` vuelve a armar la vista previa; con TC manual espera a que se pulse "Aplicar".
export function MonedaTc({ monedaFactura, info, opciones, conMoneda, onCambio, disabled }: {
  monedaFactura?: string | null; info?: TipoCambioInfo | null; opciones: OpcionesMoneda; conMoneda: boolean
  onCambio: (o: OpcionesMoneda) => void; disabled?: boolean
}) {
  const [manual, setManual] = useState(opciones.tipo_cambio ?? '')
  useEffect(() => { setManual(opciones.tipo_cambio ?? '') }, [opciones.tipo_cambio])
  const conTc = usaTipoCambio(monedaFactura, opciones.moneda)
  if (!conMoneda && !conTc && !info?.valor) return null
  const moneda = opciones.moneda ?? 'factura'
  // Una factura en MXN no tiene TC en Books: al pasarla a USD/EUR solo hay FIX de Banxico o manual.
  const desdeMxn = !monedaFactura || monedaFactura.toUpperCase() === 'MXN'
  const fuentes: FuenteTc[] = desdeMxn ? ['banxico', 'manual'] : ['books', 'banxico', 'manual']
  const fuentePedida = opciones.tc_fuente ?? info?.fuente ?? (desdeMxn ? 'banxico' : 'books')
  const fuente = fuentes.includes(fuentePedida) ? fuentePedida : 'banxico'
  const errManual = fuente === 'manual' ? validarTcManual({ tc_fuente: 'manual', tipo_cambio: manual }) : null
  const seg = (on: boolean) => cn('px-3 h-8 text-xs font-semibold rounded-md border whitespace-nowrap', on ? 'bg-white text-theme-text shadow-sm border-slate-200' : 'text-slate-500 border-transparent hover:bg-theme-light')
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-2">
      <div className="flex flex-wrap items-end gap-3">
        {conMoneda && (
          <div className="space-y-1"><span className={cn(labelCls, 'block')}>Moneda del CFDI</span>
            <div role="radiogroup" aria-label="Moneda del CFDI" className="flex flex-wrap gap-1 bg-white p-1 rounded-lg border border-slate-200">
              {monedasDestino(monedaFactura).map(m => (
                <button key={m.v} type="button" role="radio" aria-checked={moneda === m.v} disabled={disabled} className={seg(moneda === m.v)}
                  onClick={() => onCambio(m.v === 'factura' && !usaTipoCambio(monedaFactura) ? { ...opciones, moneda: 'factura', tc_fuente: undefined, tipo_cambio: undefined }
                    : desdeMxn && (!opciones.tc_fuente || opciones.tc_fuente === 'books') ? { ...opciones, moneda: m.v, tc_fuente: 'banxico', tipo_cambio: undefined } : { ...opciones, moneda: m.v })}>{m.label}</button>
              ))}
            </div>
          </div>
        )}
        {conTc && <div className="space-y-1"><span className={cn(labelCls, 'block')}>Tipo de cambio</span>
          <div role="radiogroup" aria-label="Fuente del tipo de cambio" className="flex gap-1 bg-white p-1 rounded-lg border border-slate-200">
            {fuentes.map(f => (
              <button key={f} type="button" role="radio" aria-checked={fuente === f} disabled={disabled} className={seg(fuente === f)}
                onClick={() => { if (f === 'manual') onCambio({ ...opciones, tc_fuente: 'manual', tipo_cambio: manual || String(info?.valor ?? '') }); else onCambio({ ...opciones, tc_fuente: f, tipo_cambio: undefined }) }}>{FUENTE_TC_LABEL[f]}</button>
            ))}
          </div>
        </div>}
        {conTc && fuente === 'manual' && (
          <form className="flex items-end gap-2" onSubmit={e => { e.preventDefault(); if (!errManual) onCambio({ ...opciones, tc_fuente: 'manual', tipo_cambio: manual }) }}>
            <label className="space-y-1"><span className={cn(labelCls, 'block')}>Valor</span>
              <Input inputMode="decimal" className={cn(inputCls, 'w-28 text-right')} value={manual} onChange={e => setManual(e.target.value)} aria-label="Tipo de cambio manual" /></label>
            <Button type="submit" variant="outline" className="h-9 border-slate-200" disabled={disabled || !!errManual || manual.trim() === (opciones.tipo_cambio ?? '')}>Aplicar</Button>
          </form>
        )}
      </div>
      {errManual && <p role="alert" className="text-[11px] text-red-700">{errManual}</p>}
      {conTc && info && (
        <p className="text-[11px] text-slate-600">
          Usado: <b className="tabular-nums">{info.valor != null ? info.valor : '—'}</b> ({FUENTE_TC_LABEL[info.fuente] ?? info.fuente}{info.fecha_pago ? `, pago del ${formatFecha(info.fecha_pago)}` : ''})
          {' · '}Books: {info.books ?? '—'}
          {' · '}FIX Banxico: {info.banxico ? `${info.banxico.tipo_cambio} (${formatFecha(info.banxico.fecha_fix)})` : info.banxico_error ? 'no disponible' : '—'}
          {info.desviacion_vs_fix_pct != null && <> · <span className={cn(Math.abs(info.desviacion_vs_fix_pct) > 10 ? 'text-red-700 font-semibold' : '')}>{info.desviacion_vs_fix_pct}% contra el FIX</span></>}
          {info.banxico?.rango_aceptado?.maximo != null && <span className="text-slate-400"> · el SAT acepta hasta {formatMoney(info.banxico.rango_aceptado.maximo)}</span>}
          {info.valor != null && /\.\d{5,}$/.test(String(info.valor)) && <span className="text-amber-700"> · el PDF lo imprime con 4 decimales (el XML lleva el exacto)</span>}
        </p>
      )}
    </div>
  )
}

export const urlEmitido = (c: Pick<Cfdi, 'id'>) => screenUrl(EMITIDOS_URL, { cfdi_id: c.id })

// Receptor del CFDI: el cliente padre (datos de Books) o una de sus razones sociales hijas. El CFDI sigue
// ligado al cliente padre; solo cambia a quién se expide. Se administran en Configuración → Tarifas y clientes.
export function SelectorReceptor({ org, clienteId, value, onCambio, disabled, etiqueta = 'Receptor del CFDI', compacto }: {
  org: string; clienteId?: string | null; value: ReceptorId | undefined; onCambio: (v: ReceptorId | undefined) => void; disabled?: boolean; etiqueta?: string; compacto?: boolean
}) {
  const [datos, setDatos] = useState<{ r: RazonesCliente | null; error: string; cargando: boolean }>({ r: null, error: '', cargando: false })
  useEffect(() => {
    if (!clienteId) { setDatos({ r: null, error: '', cargando: false }); return }
    let vivo = true
    setDatos({ r: null, error: '', cargando: true })
    getRazones(org, clienteId).then(r => { if (vivo) setDatos({ r, error: '', cargando: false }) })
      .catch(e => { if (vivo) setDatos({ r: null, error: e instanceof Error ? e.message : 'No se pudieron cargar las razones sociales.', cargando: false }) })
    return () => { vivo = false }
  }, [org, clienteId])
  const r = datos.r
  if (!clienteId) return null
  const omision = r ? (r.receptor_omision === 'principal' ? 'principal' : r.receptor_omision) : undefined
  const actual = value ?? omision
  const elegida = r?.razones.find(x => razonKey(x) === actual)
  const val = elegida?.validacion
  return (
    <div className={cn('space-y-1', !compacto && 'rounded-lg border border-slate-200 bg-slate-50/60 p-3')}>
      <label className="block space-y-1">
        <span className={cn(labelCls, 'block')}>{etiqueta}</span>
        <select className={cn(inputCls, 'w-full h-9 bg-white text-xs')} disabled={disabled || datos.cargando || !r} value={actual === undefined ? '' : String(actual)}
          onChange={e => { const v = e.target.value; onCambio(v === 'principal' ? 'principal' : v ? Number(v) : undefined) }}>
          {datos.cargando && <option value="">Cargando razones sociales…</option>}
          {r?.razones.map(x => (
            <option key={String(razonKey(x))} value={String(razonKey(x))}>
              {x.principal ? 'Cliente padre: ' : ''}{x.nombre}{x.rfc ? ` · ${x.rfc}` : ' · sin RFC'}{razonKey(x) === omision ? ' (por omisión)' : ''}{x.validacion && x.validacion.estado !== 'lista' ? ` · ${x.validacion.estado}` : ''}
            </option>
          ))}
        </select>
      </label>
      {datos.error && <p role="alert" className="text-[11px] text-red-700">{datos.error}</p>}
      {r && r.razones.length === 1 && !compacto && <p className="text-[11px] text-slate-500">Este cliente no tiene razones sociales hijas. Se dan de alta en Configuración → Tarifas y clientes → Razones sociales.</p>}
      {elegida && !elegida.principal && !compacto && <p className="text-[11px] text-slate-600">El CFDI se expide a esta razón social y sigue ligado al cliente <b>{r?.cliente.nombre}</b>.</p>}
      {val && val.estado !== 'lista' && !compacto && <p className="text-[11px] text-amber-800">{val.estado === 'incompleta' ? 'Faltan datos' : 'Datos inválidos'}{val.faltan?.length ? `: ${val.faltan.join(', ')}` : ''}{val.bloqueantes?.length ? `. ${val.bloqueantes.join(' ')}` : ''}</p>}
    </div>
  )
}

// Bloqueantes (rojo) y avisos (ámbar) de una vista previa.
export function Mensajes({ bloqueantes, avisos, titulo = 'No se puede timbrar todavía:', ayuda }: { bloqueantes?: string[]; avisos?: string[]; titulo?: string; ayuda?: ReactNode }) {
  return (
    <>
      {!!bloqueantes?.length && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-700 space-y-1">
          <p className="font-semibold flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" />{titulo}</p>
          <ul className="list-disc pl-5 space-y-0.5">{bloqueantes.map(b => <li key={b}>{b}</li>)}</ul>
          {ayuda && <p className="text-[11px] text-red-600">{ayuda}</p>}
        </div>
      )}
      {!!avisos?.length && <ul className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900 list-disc pl-6 space-y-0.5">{avisos.map(a => <li key={a}>{a}</li>)}</ul>}
    </>
  )
}
