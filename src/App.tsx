import { useEffect, useMemo, useRef, useState } from 'react'
import 'animate.css'
import { Toaster, toast } from 'sonner'
import { CheckCircle2, HandCoins, Info, Loader2, Printer, RefreshCw, Stamp } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { EncabezadoImpresion, imprimir } from '@/components/Exportar'
import { BotonExcel, encabezadoLibro, hoy } from '@/components/ExportarExcel'
import { Button } from '@/components/ui/button'
import { StatusModal, type StatusModalType } from '@/components/StatusModal'
import { AvisoProveedor, BarraFiltros, Encabezado, EstadoBadge, Mensajes, MonedaTc, NavCfdi, urlEmitido } from '@/components/Comun'
import { ResultadoCfdis } from '@/components/Fase3'
import { BotonesVistaPrevia } from '@/components/VistaPrevia'
import { RegistrarPago } from '@/components/RegistrarPago'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { gradientBtnCls, inputCls, useTheme } from '@/lib/ui'
import { tieneCapacidad, avisoAmbiente, esProduccion,
  borradorComplementoManual, borradorComplementoPath, clientesDe, clientesDePagos, getArchivo, COLS_CFDI, COLS_DOCS_COMPLEMENTO, COLS_PAGOS, describirFiltro, docsComplementos, ESTADO_LABEL, esperarTrabajo, etiquetaParte, facturasCfdi, filtrarCfdis, filtrarPagos,
  formatFecha, formatMoney, getCfdis, getPagos, idsDeTrabajo, monedasDe, getProveedor, prepararComplemento, prepararComplementoManual, serieFolio,
  timbrarComplemento, timbrarComplementoManual,
  type Cfdi, type DocumentoManual, type Estado, type FiltroCfdi, type OpcionesMoneda, type Pago, type Preparado, type Proveedor, timbraEnPantallas
} from '@/lib/cfdi'

type Modal = { isOpen: boolean; type: StatusModalType; title: string; message: string }
const th = 'py-1.5 pr-3 font-medium text-[11px] text-slate-500 text-left'
const num = 'tabular-nums text-right whitespace-nowrap'

type Pestana = 'books' | 'registrar'
const PESTANAS: [Pestana, string][] = [['books', 'Complemento de un pago de Books'], ['registrar', 'Registrar pago y timbrar complemento']]

function App() {
  const [theme, setTheme] = useTheme()
  const [org] = useState(() => new URLSearchParams(window.location.search).get('organization_id'))
  const [modal, setModal] = useState<Modal>({ isOpen: !org, type: 'error', title: 'Error de Inicialización', message: 'No se detectó la organización relacionada. Es necesario incluir el parámetro "organization_id" en la URL.' })
  const [prov, setProv] = useState<{ p: Proveedor | null; error: string }>({ p: null, error: '' })
  useEffect(() => { if (org) getProveedor(org).then(p => setProv({ p, error: '' })).catch(e => setProv({ p: null, error: e instanceof Error ? e.message : 'No se pudo consultar el proveedor.' })) }, [org])
  const puedeTimbrar = timbraEnPantallas(prov.p) && tieneCapacidad(prov.p, 'complemento') && !!prov.p?.activo && prov.p?.api?.configurada !== false
  const puedeRegistrar = tieneCapacidad(prov.p, 'registrar_pagos')
  const pestanas = PESTANAS.filter(([k]) => k === 'books' || puedeRegistrar)
  // Por qué no se puede timbrar (ni registrar un pago con su complemento) desde aquí, o null.
  const motivoSinTimbrar = puedeTimbrar ? null : !prov.p ? (prov.error || 'Consultando el proveedor de CFDI…')
    : prov.p.proveedor === 'hibrido' && !timbraEnPantallas(prov.p) ? 'Con el proveedor híbrido el timbrado desde esta pantalla aún no está habilitado.'
    : !timbraEnPantallas(prov.p) ? 'Este despacho no timbra con Aptus.' : !tieneCapacidad(prov.p, 'complemento') ? 'El servidor de esta instancia no timbra complementos desde las pantallas.' : !prov.p.activo ? 'El CFDI con Aptus está desactivado en este despacho.' : 'Falta configurar la conexión con el servicio de timbrado.'
  // Dos formas de llegar al complemento: desde un pago que ya está en Books, o registrando el pago aquí (Books + complemento en un paso).
  const [pestana, setPestana] = useState<Pestana>(() => new URLSearchParams(window.location.search).get('pestana') === 'registrar' ? 'registrar' : 'books')
  // Sin registrar_pagos en el servidor (p. ej. ?pestana=registrar en otra instancia) se vuelve a la de Books.
  useEffect(() => { if (prov.p && !puedeRegistrar && pestana === 'registrar') setPestana('books') }, [prov.p, puedeRegistrar, pestana])

  const [data, setData] = useState<{ pagos: Pago[]; ppd: number; hechos: Cfdi[] } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const load = async () => {
    if (!org) return
    setLoading(true); setError('')
    try {
      const [p, h] = await Promise.all([getPagos(org), getCfdis(org, { tipo: 'P' })])
      setData({ pagos: p.pagos, ppd: p.cfdi_ppd_vigentes, hechos: h.sort((a, b) => (b.fecha_timbrado || '').localeCompare(a.fecha_timbrado || '')) })
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cargar.') } finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [org]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Filtros y exportación de las dos tablas ──
  const [fp, setFp] = useState<FiltroCfdi>({})
  const [fh, setFh] = useState<FiltroCfdi>({})
  const [estadoH, setEstadoH] = useState<'' | Estado>('')
  const clientesP = useMemo(() => clientesDePagos(data?.pagos ?? []), [data])
  const clientesH = useMemo(() => clientesDe(data?.hechos ?? []), [data])
  const pagosF = useMemo(() => filtrarPagos(data?.pagos ?? [], fp), [data, fp])
  const hechosF = useMemo(() => filtrarCfdis(data?.hechos ?? [], fh).filter(c => !estadoH || c.estado === estadoH), [data, fh, estadoH])
  const filtroP = describirFiltro(fp, clientesP, 'Pago')
  const filtroH = [estadoH && ESTADO_LABEL[estadoH], describirFiltro(fh, clientesH)].filter(Boolean).join(' · ')
  // PDF de una sola tabla: la otra se oculta solo mientras se imprime.
  const [soloImprimir, setSoloImprimir] = useState<'' | 'pagos' | 'hechos'>('')
  const pdf = (cual: 'pagos' | 'hechos', titulo: string) => {
    setSoloImprimir(cual)
    const fin = () => { setSoloImprimir(''); window.removeEventListener('afterprint', fin) }
    window.addEventListener('afterprint', fin)
    setTimeout(() => imprimir(titulo), 50)
  }
  const botonPdf = (cual: 'pagos' | 'hechos', titulo: string, disabled: boolean) => (
    <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 border-slate-200 print:hidden" disabled={disabled} onClick={() => pdf(cual, titulo)} title="Imprimir o guardar como PDF"><Printer className="w-3.5 h-3.5" />PDF</Button>
  )

  const [sel, setSel] = useState<string | null>(null)
  const [prep, setPrep] = useState<{ data: Preparado | null; loading: boolean; error: string }>({ data: null, loading: false, error: '' })
  const [resultado, setResultado] = useState<Cfdi[]>([])
  // Reparto manual del pago entre los CFDI de cada factura (cuando una factura tiene varios CFDI).
  const [manual, setManual] = useState<Record<number, string> | null>(null)
  const documentosManual = (): DocumentoManual[] | null => manual && Object.entries(manual).map(([id, v]) => ({ cfdi_id: Number(id), importe: Number(v) }))
  const detalleRef = useRef<HTMLDivElement>(null)
  const [opts, setOpts] = useState<OpcionesMoneda>({})
  const [confirmarTc, setConfirmarTc] = useState(false)
  const [compVer, setCompVer] = useState(1) // qué complemento se ve en la vista previa PDF/XML (pago separado por receptor)
  const cargar = async (paymentId: string, o: OpcionesMoneda, docs: DocumentoManual[] | null = null) => {
    if (!org) return
    setPrep(x => ({ data: x.data, loading: true, error: '' }))
    try { setPrep({ data: docs ? await prepararComplementoManual(org, paymentId, docs, o) : await prepararComplemento(org, paymentId, o), loading: false, error: '' }) }
    catch (e) { setPrep({ data: null, loading: false, error: e instanceof Error ? e.message : 'No se pudo preparar el complemento.' }) }
  }
  const elegir = async (p: Pago) => {
    setSel(p.payment_id); setCompVer(1); setResultado([]); setManual(null); setOpts({}); setConfirmarTc(false); setPrep({ data: null, loading: true, error: '' })
    setTimeout(() => detalleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
    await cargar(p.payment_id, {})
  }
  const cambiarTc = (o: OpcionesMoneda) => { const limpio = { tc_fuente: o.tc_fuente, tipo_cambio: o.tipo_cambio }; setOpts(limpio); setConfirmarTc(false); if (sel) void cargar(sel, limpio, documentosManual()) }
  const errorManual = (() => {
    if (!manual) return null
    for (const v of Object.values(manual)) if (!/^\d{1,12}(\.\d{1,2})?$/.test(v.trim()) || Number(v) < 0.01) return 'Cada importe debe ser mayor o igual a 0.01, con hasta 2 decimales.'
    return null
  })()

  const [timbrando, setTimbrando] = useState(false)
  const busy = useRef(false)
  const pago = data?.pagos.find(p => p.payment_id === sel)
  const timbrar = async () => {
    const d = prep.data
    if (!org || !sel || !d?.puede_timbrar || busy.current) return
    if (d.requiere_confirmar_tipo_cambio && !confirmarTc) return
    const varios = (d.complementos?.length ?? 0) > 1
    const detalle = varios ? d.complementos!.map(x => `  ${x.folio ?? ''}: ${formatMoney(x.monto, d.moneda)} a ${x.receptor?.nombre ?? '—'} (${x.receptor?.rfc ?? 'sin RFC'})`).join('\n') : `Facturas: ${(d.documentos ?? []).map(x => x.invoice_number).join(', ')}`
    if (!window.confirm(`¿Timbrar ${varios ? `${d.complementos!.length} complementos` : 'el complemento'} del pago ${pago?.payment_number ?? ''} por ${formatMoney(d.monto_total ?? d.monto ?? pago?.monto, d.moneda)}?\n\n${detalle}\n\n${avisoAmbiente(esProduccion(prov.p))}`)) return
    busy.current = true; setTimbrando(true)
    try {
      const docs = documentosManual()
      const t = docs ? await timbrarComplementoManual(org, sel, docs, opts, confirmarTc) : await timbrarComplemento(org, sel, opts, confirmarTc)
      const ids = idsDeTrabajo(t)
      const res: Cfdi[] = []
      const finales = await Promise.all(ids.map((id, i) => esperarTrabajo(org, id, { onTick: c => { res[i] = c; setResultado(res.filter(Boolean)) } })))
      setResultado(finales)
      const conError = finales.filter(c => c.estado === 'error')
      if (finales.every(c => c.estado === 'vigente')) toast.success(finales.length === 1 ? `Complemento timbrado: ${finales[0].uuid}` : `${finales.length} complementos timbrados`)
      else if (finales.some(c => c.estado === 'timbrando')) setModal({ isOpen: true, type: 'warning', title: 'Sigue timbrando', message: 'El servicio sigue trabajando. Revisa en unos minutos en "CFDI emitidos"; no lo vuelvas a timbrar.' })
      else setModal({ isOpen: true, type: 'error', title: 'No se timbró', message: conError.map(c => [c.error, ...(c.bloqueantes ?? [])].filter(Boolean).join(' ')).join('\n') || 'El servicio no pudo timbrar el complemento.' })
      void load()
    } catch (e) {
      const incierto = (e as { uncertain?: boolean })?.uncertain
      setModal({ isOpen: true, type: 'error', title: incierto ? 'Resultado por verificar' : 'No se timbró', message: e instanceof Error ? e.message : 'Error.' })
    } finally { busy.current = false; setTimbrando(false) }
  }

  const d = prep.data
  return (
    <div className="min-h-screen bg-slate-50/50 p-2 sm:p-4 lg:p-8 print:p-0 flex justify-center items-start font-sans w-full">
      <Toaster position="top-center" richColors />
      <Card className="w-full bg-gradient-to-b from-[#F3F9FD] to-white border border-slate-200 rounded-[20px] overflow-hidden p-3 sm:p-5 lg:p-8 print:p-0 print:border-0 print:shadow-none print:rounded-none print:bg-none print:bg-white relative animate__animated animate__fadeIn animate__faster">
        <div className="absolute top-0 left-0 right-0 h-15 bg-gradient-to-b from-theme-light to-transparent pointer-events-none z-0 print:hidden"></div>
        <Encabezado icon={HandCoins} titulo="Complementos de pago" subtitulo="Pagos de Books a facturas PPD que necesitan su complemento de pago" theme={theme} setTheme={setTheme}
          acciones={<><Button variant="outline" onClick={() => void load()} disabled={loading} className="flex-1 lg:flex-none h-11 px-4 rounded-lg border-slate-200 text-slate-700 gap-2"><RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />Actualizar</Button></>} />
        <NavCfdi actual="pagos" />
        <AvisoProveedor p={prov.p} error={prov.error} />
        {prov.p?.proveedor === 'aptus' && prov.p.momento === 'al_pagar' && (
          <p className="relative z-10 mb-4 text-xs rounded-lg border border-slate-200 bg-slate-50 p-2 text-slate-600">El despacho timbra al cobrar (PUE): solo las facturas que se timbraron como PPD llevan complemento.</p>
        )}

        <div className="relative z-10 mb-4 print:hidden">
          <div role="tablist" aria-label="Cómo generar el complemento" className="flex flex-wrap gap-1 bg-slate-50 p-1 rounded-lg border border-slate-200 w-max max-w-full">
            {pestanas.map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={pestana === k} disabled={timbrando}
                className={cn('px-3 h-9 text-sm font-semibold rounded-md border whitespace-nowrap disabled:opacity-40', pestana === k ? 'bg-white text-theme-text shadow-sm border-slate-200' : 'text-slate-500 border-transparent hover:bg-theme-light')}
                onClick={() => setPestana(k)}>{l}</button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-slate-500">{pestana === 'books' ? 'El pago ya está registrado en Books: elige el pago y timbra solo su complemento.' : 'El pago todavía no está en Books: captúralo aquí y se registra en Books y se timbra su complemento en un solo paso.'}</p>
        </div>

        {pestana === 'registrar' && puedeRegistrar && org && (
          <section role="tabpanel" aria-label="Registrar pago y timbrar complemento" className="relative z-10 border border-slate-200 rounded-xl bg-white p-3 sm:p-4 min-w-0 print:hidden">
            <RegistrarPago org={org} motivoSinTimbrar={motivoSinTimbrar} produccion={esProduccion(prov.p)} onCambio={() => void load()} />
          </section>
        )}

        <div role="tabpanel" aria-label="Complemento de un pago de Books" hidden={pestana !== 'books' && puedeRegistrar} className="relative z-10 grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-4 items-start print:block" inert={timbrando}>
          <div className="space-y-4 min-w-0">
            <section className={cn('border border-slate-200 rounded-xl bg-white p-3 sm:p-4', soloImprimir === 'hechos' && 'print:hidden')}>
              <EncabezadoImpresion titulo="Pagos por complementar" lineas={[filtroP || 'Sin filtros', `${pagosF.length} pago(s)`]} />
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h2 className="text-sm font-semibold text-slate-800 print:hidden">Pagos por complementar{data ? ` (${pagosF.length}${pagosF.length !== data.pagos.length ? ` de ${data.pagos.length}` : ''})` : ''}</h2>
                <div className="flex gap-2">
                  <BotonExcel nombre={`Pagos por complementar ${hoy()}`} disabled={!pagosF.length} hojas={() => [{ nombre: 'Pagos por complementar', encabezado: encabezadoLibro('Pagos por complementar', filtroP), columnas: COLS_PAGOS, filas: pagosF }]} />
                  {botonPdf('pagos', `Pagos por complementar ${hoy()}`, !pagosF.length)}
                </div>
              </div>
              {!!data?.pagos.length && <div className="mb-2"><BarraFiltros f={fp} set={setFp} clientes={clientesP} monedas={monedasDe(data.pagos)} fecha="Pago" placeholder="Pago, factura o cliente" /></div>}
              {error && <p role="alert" className="text-xs text-red-700 mb-2">{error}</p>}
              {loading && !data ? <p className="text-xs text-slate-500">Cargando…</p> : !data?.pagos.length ? (
                <p className="text-sm text-emerald-700 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" />No hay pagos pendientes de complemento{data ? ` (${data.ppd} CFDI PPD vigente${data.ppd === 1 ? '' : 's'})` : ''}.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-xs">
                    <thead><tr className="border-b border-slate-200"><th className={th}>Pago</th><th className={th}>Cliente</th><th className={th}>Facturas</th><th className={cn(th, 'text-right')}>Monto</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {!pagosF.length && <tr><td colSpan={4} className="py-2 text-slate-500">Ningún pago con estos filtros.</td></tr>}
                      {pagosF.map(p => (
                        <tr key={p.payment_id} onClick={() => void elegir(p)} className={cn('cursor-pointer align-top hover:bg-theme-light/50', sel === p.payment_id && 'bg-theme-light')}>
                          <td className="py-2 pr-3 whitespace-nowrap"><span className="font-semibold">#{p.payment_number}</span><span className="block text-[10px] text-slate-500">{formatFecha(p.fecha)} · forma {p.forma_pago || '—'}</span></td>
                          <td className="py-2 pr-3">{p.cliente_nombre}{p.error_ultimo_intento && <span className="block text-[10px] text-red-600">{p.error_ultimo_intento}</span>}</td>
                          <td className="py-2 pr-3">{p.documentos.map(x => x.invoice_number).join(', ')}
                            {p.documentos.some(x => (x.cfdi?.length ?? 0) > 1) && <span className="block text-[10px] text-slate-500">factura con varios CFDI</span>}
                            {(p.complementos_necesarios ?? 1) > 1 && <span className="block text-[10px] text-amber-700">{p.complementos_necesarios} complementos (un receptor distinto por CFDI)</span>}</td>
                          <td className={cn(num, 'py-2')}>{formatMoney(p.monto, p.moneda)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            {!!data?.hechos.length && (
              <section className={cn('border border-slate-200 rounded-xl bg-white p-3 sm:p-4', soloImprimir === 'pagos' && 'print:hidden')}>
                <EncabezadoImpresion titulo="Complementos de pago timbrados" lineas={[filtroH || 'Sin filtros', `${hechosF.length} complemento(s)`]} />
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <h2 className="text-sm font-semibold text-slate-800 print:hidden">Complementos timbrados ({hechosF.length}{hechosF.length !== data.hechos.length ? ` de ${data.hechos.length}` : ''})</h2>
                  <div className="flex gap-2">
                    <BotonExcel nombre={`Complementos timbrados ${hoy()}`} disabled={!hechosF.length} hojas={() => [
                      { nombre: 'Complementos', encabezado: encabezadoLibro('Complementos de pago timbrados', filtroH), columnas: COLS_CFDI, filas: hechosF },
                      { nombre: 'Facturas pagadas', encabezado: encabezadoLibro('Facturas pagadas en cada complemento', filtroH), columnas: COLS_DOCS_COMPLEMENTO, filas: docsComplementos(hechosF) },
                    ]} />
                    {botonPdf('hechos', `Complementos timbrados ${hoy()}`, !hechosF.length)}
                  </div>
                </div>
                <div className="mb-2"><BarraFiltros f={fh} set={setFh} clientes={clientesH} placeholder="Complemento, pago, factura, UUID o cliente">
                  <select className={cn(inputCls, 'px-2 border h-9 text-xs')} value={estadoH} onChange={e => setEstadoH(e.target.value as '' | Estado)} aria-label="Estado">
                    <option value="">Todos los estados</option>{(Object.keys(ESTADO_LABEL) as Estado[]).map(e => <option key={e} value={e}>{ESTADO_LABEL[e]}</option>)}
                  </select>
                </BarraFiltros></div>
                <div className="overflow-x-auto max-h-[480px] overflow-y-auto print:max-h-none print:overflow-visible">
                  <table className="w-full min-w-[560px] text-xs">
                    <thead className="sticky top-0 bg-white print:static"><tr className="border-b border-slate-200"><th className={th}>Complemento</th><th className={th}>Cliente</th><th className={th}>Facturas pagadas</th><th className={cn(th, 'text-right')}>Pagado</th><th className={th}>Estado</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {!hechosF.length && <tr><td colSpan={5} className="py-2 text-slate-500">Ningún complemento con estos filtros.</td></tr>}
                      {hechosF.map(c => (
                        <tr key={c.id} className="align-top">
                          <td className="py-1.5 pr-3 whitespace-nowrap"><a href={urlEmitido(c)} className="font-semibold hover:underline">{serieFolio(c)}</a>
                            <span className="block text-[10px] text-slate-500">{formatFecha(c.fecha_timbrado)}{c.payment_id ? ` · pago ${c.payment_id.slice(-6)}` : ''}</span></td>
                          <td className="py-1.5 pr-3">{c.cliente?.nombre ?? '—'}<span className="block font-mono text-[10px] text-slate-500">{c.receptor_rfc}</span></td>
                          <td className="py-1.5 pr-3">{(c.documentos ?? []).map(d => (
                            <span key={`${d.invoice_id}-${d.cfdi_id ?? d.uuid}`} className="block">{d.invoice_number}<span className="text-[10px] text-slate-500"> · parc. {d.num_parcialidad ?? '—'} · queda {formatMoney(d.saldo_insoluto)}</span></span>
                          ))}{!c.documentos?.length && (facturasCfdi(c).join(', ') || '—')}</td>
                          <td className={cn(num, 'py-1.5 pr-3')}>{c.documentos?.length ? formatMoney(c.documentos.reduce((t, d) => t + Number(d.importe_pagado ?? 0), 0), c.documentos[0]?.moneda_dr) : '—'}</td>
                          <td className="py-1.5"><EstadoBadge e={c.estado} prueba={c.prueba} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>

          <section ref={detalleRef} className="border border-slate-200 rounded-xl bg-white p-3 sm:p-4 min-w-0 print:hidden">
            {!sel ? <p className="text-sm text-slate-500 flex items-center gap-1.5"><Info className="w-4 h-4" />Elige un pago para ver su complemento.</p>
              : prep.loading ? <p role="status" className="text-sm text-slate-600 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin text-theme-text" />Armando el complemento…</p>
              : prep.error ? <p role="alert" className="text-sm text-red-700">{prep.error}</p>
              : d && (
                <div className="space-y-4">
                  <div className="flex flex-wrap justify-between gap-2">
                    <div><h2 className="text-lg font-bold">Pago #{pago?.payment_number}</h2><p className="text-xs text-slate-500">{pago?.cliente_nombre} · {formatFecha(pago?.fecha)} · forma {d.forma_pago || pago?.forma_pago}</p></div>
                    <div className="text-right"><p className="text-[11px] text-slate-500">Monto</p><p className="text-xl font-bold tabular-nums">{formatMoney(d.monto_total ?? d.monto ?? pago?.monto, d.moneda)}</p></div>
                  </div>
                  {org && <ResultadoCfdis org={org} cfdis={resultado} />}
                  <Mensajes bloqueantes={d.bloqueantes} avisos={d.avisos.filter(a => !(d.requiere_confirmar_tipo_cambio && /REVISA EL TIPO DE CAMBIO/i.test(a)))} />
                  {d.tipo_cambio_info && (
                    <MonedaTc monedaFactura={pago?.moneda} info={d.tipo_cambio_info} opciones={{ tc_fuente: opts.tc_fuente ?? d.opciones?.tc_fuente, tipo_cambio: opts.tipo_cambio }}
                      conMoneda={false} onCambio={cambiarTc} disabled={prep.loading || timbrando} />
                  )}
                  {d.requiere_confirmar_tipo_cambio && (
                    <label className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800">
                      <input type="checkbox" className="mt-0.5" checked={confirmarTc} onChange={e => setConfirmarTc(e.target.checked)} />
                      Confirmo el tipo de cambio {d.tipo_cambio_info?.valor} aunque se aleja {d.tipo_cambio_info?.desviacion_vs_fix_pct}% del FIX de Banxico.
                    </label>
                  )}
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[520px] text-xs">
                      <thead><tr className="border-b border-slate-200"><th className={th}>Factura (CFDI PPD)</th><th className={cn(th, 'text-right')}>Parcialidad</th><th className={cn(th, 'text-right')}>Saldo anterior</th><th className={cn(th, 'text-right')}>Pagado</th><th className={cn(th, 'text-right')}>Saldo</th></tr></thead>
                      <tbody className="divide-y divide-slate-100">
                        {(d.separado && d.complementos?.length ? d.complementos.flatMap(k => k.documentos) : d.documentos ?? []).map(x => (
                          <tr key={`${x.cfdi_id ?? x.invoice_id}`} className="align-top"><td className="py-1.5 pr-3">{x.invoice_number}{x.moneda_dr && <span className="ml-1 text-[10px] text-slate-500">{x.moneda_dr}{x.equivalencia && x.equivalencia !== 1 ? ` · equivalencia ${x.equivalencia}` : ''}</span>}<span className="block font-mono text-[10px] text-slate-500">{x.uuid || 'sin CFDI'}</span>
                            {(etiquetaParte(x) || (x.facturas?.length ?? 0) > 1) && <span className="block text-[10px] text-slate-500">{etiquetaParte(x)}{(x.facturas?.length ?? 0) > 1 ? ` · ${x.facturas!.map(ff => `${ff.invoice_number} ${formatMoney(ff.importe)}`).join(', ')}` : ''}</span>}</td>
                            <td className={cn(num, 'pr-3')}>{x.num_parcialidad ?? '—'}</td><td className={cn(num, 'pr-3')}>{formatMoney(x.saldo_anterior)}</td><td className={cn(num, 'pr-3')}>{formatMoney(x.importe_pagado ?? x.aplicado)}</td><td className={num}>{formatMoney(x.saldo_insoluto)}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!!d.reparto?.some(r => r.cfdi.length > 1) && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-700">Reparto del pago entre los CFDI de cada factura</p>
                        {manual ? <button type="button" className="text-xs underline text-slate-600" onClick={() => { setManual(null); if (sel) void cargar(sel, opts) }}>Volver al reparto automático</button>
                          : <button type="button" className="text-xs underline text-theme-text" onClick={() => setManual(Object.fromEntries(d.reparto!.flatMap(r => r.cfdi.map(x => [x.cfdi_id, x.importe.toFixed(2)]))))}>Ajustar a mano</button>}
                      </div>
                      <table className="w-full text-xs">
                        <tbody className="divide-y divide-slate-100">
                          {d.reparto!.map(r => r.cfdi.map((x, i) => (
                            <tr key={x.cfdi_id}>
                              <td className="py-1 pr-3">{i === 0 ? <><b>{r.invoice_number}</b> <span className="text-slate-500">aplicado {formatMoney(r.aplicado)}</span></> : null}</td>
                              <td className="py-1 pr-3">{x.parte ? `Parte ${x.parte}` : etiquetaParte(x) || 'CFDI'} <span className="font-mono text-[10px] text-slate-500">{x.uuid?.slice(0, 8)}</span></td>
                              <td className={cn(num, 'py-1')}>{manual ? <Input inputMode="decimal" aria-label={`Importe al CFDI ${x.cfdi_id}`} className={cn(inputCls, 'h-7 w-28 text-right ml-auto')} value={manual[x.cfdi_id] ?? ''}
                                onChange={e => { const v = e.target.value; setManual(m => ({ ...(m ?? {}), [x.cfdi_id]: v })) }} /> : formatMoney(x.importe)}</td>
                            </tr>
                          )))}
                        </tbody>
                      </table>
                      {manual && (
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {errorManual && <p role="alert" className="text-[11px] text-red-700 mr-auto">{errorManual}</p>}
                          <Button variant="outline" size="sm" className="h-8 border-slate-200" disabled={!!errorManual || prep.loading} onClick={() => { const docs = documentosManual(); if (sel && docs) void cargar(sel, opts, docs) }}>Recalcular con este reparto</Button>
                        </div>
                      )}
                      <p className="text-[11px] text-slate-500">Cada importe va al CFDI de esa parte; deben sumar lo aplicado a cada factura.</p>
                    </div>
                  )}
                  {d.separado && !!d.complementos?.length && (
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-slate-700">Se timbran {d.complementos.length} complementos, uno por receptor:</p>
                      <ul className="text-xs text-slate-600 space-y-0.5">{d.complementos.map(x => (
                        <li key={x.complemento} className="flex flex-wrap justify-between gap-2"><span>Folio <span className="font-mono">{x.folio ?? '—'}</span> · {x.receptor?.nombre} · {x.receptor?.rfc || 'sin RFC'} · {x.documentos.map(dd => dd.invoice_number).join(', ')}</span><span className="tabular-nums">{formatMoney(x.monto, d.moneda)}</span></li>
                      ))}</ul>
                    </div>
                  )}
                  {d.receptor && !d.separado && <p className="text-xs text-slate-600">Receptor: {d.receptor.nombre} · {d.receptor.rfc || <span className="text-red-600">sin RFC</span>} · régimen {d.receptor.regimen_fiscal || '—'} · CP {d.receptor.cp || '—'}</p>}
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
                    {(d.complementos?.length ?? 0) > 1 && (
                      <select aria-label="Complemento para la vista previa" className={cn(inputCls, 'h-10 px-2 border text-xs w-auto')} value={compVer} onChange={e => setCompVer(Number(e.target.value))}>
                        {d.complementos!.map(x => <option key={x.complemento} value={x.complemento}>Complemento {x.complemento} · {x.receptor?.rfc || x.receptor?.nombre || 'receptor'}</option>)}
                      </select>
                    )}
                    <BotonesVistaPrevia key={sel ?? ''} disabled={!d.puede_timbrar || !tieneCapacidad(prov.p, 'vista_previa') || prep.loading || timbrando || !!errorManual}
                      title={!d.puede_timbrar ? 'Primero resuelve lo que impide timbrar' : errorManual || undefined}
                      obtener={f => { const docs = documentosManual(); const n = Math.min(compVer, d.complementos?.length || 1); return docs ? borradorComplementoManual(org!, sel!, docs, opts, n, f) : getArchivo(org!, borradorComplementoPath(sel!, opts, n, f)) }}
                      nombre={f => `Borrador-complemento-${pago?.payment_number ?? sel}${(d.complementos?.length ?? 0) > 1 ? '-' + compVer : ''}.${f}`} />
                    <Button className={cn('h-10 gap-1.5 border-0', gradientBtnCls)} disabled={!d.puede_timbrar || !puedeTimbrar || timbrando || prep.loading || resultado.some(c => c.estado === 'vigente') || !!errorManual || (!!d.requiere_confirmar_tipo_cambio && !confirmarTc)} onClick={() => void timbrar()}>
                      {timbrando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Stamp className="w-4 h-4" />}{(d.complementos?.length ?? 0) > 1 ? `Timbrar ${d.complementos!.length} complementos` : 'Timbrar complemento'}
                    </Button>
                  </div>
                  {timbrando && <p role="status" className="text-xs text-slate-600 text-right">Timbrando… puede tardar hasta 2 minutos; no cierres esta pantalla.</p>}
                </div>
              )}
          </section>
        </div>
        <p className="mt-4 text-[11px] text-slate-500 relative z-10">El complemento acredita el pago de facturas timbradas como PPD. Su XML y PDF se guardan como adjuntos en Books.</p>
      </Card>
      <StatusModal isOpen={modal.isOpen} onClose={!org ? undefined : () => setModal(m => ({ ...m, isOpen: false }))} type={modal.type} title={modal.title} message={modal.message} />
    </div>
  )
}

export default App
