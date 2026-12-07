import { useEffect, useRef, useState } from 'react'
import 'animate.css'
import { Toaster, toast } from 'sonner'
import { AlertTriangle, CheckCircle2, ExternalLink, FileCheck2, HandCoins, Info, Loader2, RefreshCw, Stamp } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { BotonCsv, BotonPdf, EncabezadoImpresion } from '@/components/Exportar'
import { Button } from '@/components/ui/button'
import { StatusModal, type StatusModalType } from '@/components/StatusModal'
import { Archivos, AvisoProveedor, Encabezado, EstadoBadge, MonedaTc, NavCfdi, urlEmitido } from '@/components/Comun'
import { cn } from '@/lib/utils'
import { gradientBtnCls, useTheme } from '@/lib/ui'
import {
  cfdisCsv, esperarTrabajo, formatFecha, formatMoney, getCfdis, getPagos, pagosCsv, getProveedor, prepararComplemento, serieFolio, timbrarComplemento,
  type Cfdi, type OpcionesMoneda, type Pago, type Preparado, type Proveedor,
} from '@/lib/cfdi'

type Modal = { isOpen: boolean; type: StatusModalType; title: string; message: string }
const th = 'py-1.5 pr-3 font-medium text-[11px] text-slate-500 text-left'
const num = 'tabular-nums text-right whitespace-nowrap'

function App() {
  const [theme, setTheme] = useTheme()
  const [org] = useState(() => new URLSearchParams(window.location.search).get('organization_id'))
  const [modal, setModal] = useState<Modal>({ isOpen: !org, type: 'error', title: 'Error de Inicialización', message: 'No se detectó la organización relacionada. Es necesario incluir el parámetro "organization_id" en la URL.' })
  const [prov, setProv] = useState<{ p: Proveedor | null; error: string }>({ p: null, error: '' })
  useEffect(() => { if (org) getProveedor(org).then(p => setProv({ p, error: '' })).catch(e => setProv({ p: null, error: e instanceof Error ? e.message : 'No se pudo consultar el proveedor.' })) }, [org])
  const puedeTimbrar = prov.p?.proveedor === 'aptus' && prov.p.activo && prov.p.api?.configurada !== false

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

  const [sel, setSel] = useState<string | null>(null)
  const [prep, setPrep] = useState<{ data: Preparado | null; loading: boolean; error: string }>({ data: null, loading: false, error: '' })
  const [resultado, setResultado] = useState<Cfdi | null>(null)
  const detalleRef = useRef<HTMLDivElement>(null)
  const [opts, setOpts] = useState<OpcionesMoneda>({})
  const [confirmarTc, setConfirmarTc] = useState(false)
  const cargar = async (paymentId: string, o: OpcionesMoneda) => {
    if (!org) return
    setPrep(x => ({ data: x.data, loading: true, error: '' }))
    try { setPrep({ data: await prepararComplemento(org, paymentId, o), loading: false, error: '' }) }
    catch (e) { setPrep({ data: null, loading: false, error: e instanceof Error ? e.message : 'No se pudo preparar el complemento.' }) }
  }
  const elegir = async (p: Pago) => {
    setSel(p.payment_id); setResultado(null); setOpts({}); setConfirmarTc(false); setPrep({ data: null, loading: true, error: '' })
    setTimeout(() => detalleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
    await cargar(p.payment_id, {})
  }
  const cambiarTc = (o: OpcionesMoneda) => { const limpio = { tc_fuente: o.tc_fuente, tipo_cambio: o.tipo_cambio }; setOpts(limpio); setConfirmarTc(false); if (sel) void cargar(sel, limpio) }

  const [timbrando, setTimbrando] = useState(false)
  const busy = useRef(false)
  const pago = data?.pagos.find(p => p.payment_id === sel)
  const timbrar = async () => {
    const d = prep.data
    if (!org || !sel || !d?.puede_timbrar || busy.current) return
    if (d.requiere_confirmar_tipo_cambio && !confirmarTc) return
    if (!window.confirm(`¿Timbrar el complemento de pago ${pago?.payment_number ?? ''} por ${formatMoney(d.monto ?? pago?.monto, d.moneda)}?\n\nFacturas: ${(d.documentos ?? []).map(x => x.invoice_number).join(', ')}\n\nModo prueba: no existe ante el SAT.`)) return
    busy.current = true; setTimbrando(true)
    try {
      const t = await timbrarComplemento(org, sel, opts, confirmarTc)
      const c = await esperarTrabajo(org, t.cfdi_id)
      setResultado(c)
      if (c.estado === 'vigente') toast.success(`Complemento timbrado: ${c.uuid}`)
      else if (c.estado === 'timbrando') setModal({ isOpen: true, type: 'warning', title: 'Sigue timbrando', message: 'El servicio sigue trabajando. Revisa en unos minutos en "CFDI emitidos"; no lo vuelvas a timbrar.' })
      else setModal({ isOpen: true, type: 'error', title: 'No se timbró', message: c.error || 'El servicio no pudo timbrar el complemento.' })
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
          acciones={<Button variant="outline" onClick={() => void load()} disabled={loading} className="flex-1 lg:flex-none h-11 px-4 rounded-lg border-slate-200 text-slate-700 gap-2"><RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />Actualizar</Button>} />
        <NavCfdi actual="pagos" />
        <AvisoProveedor p={prov.p} error={prov.error} />
        {prov.p?.proveedor === 'aptus' && prov.p.momento === 'al_pagar' && (
          <p className="relative z-10 mb-4 text-xs rounded-lg border border-slate-200 bg-slate-50 p-2 text-slate-600">El despacho timbra al cobrar (PUE): solo las facturas que se timbraron como PPD llevan complemento.</p>
        )}

        <div className="relative z-10 grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-4 items-start" inert={timbrando}>
          <div className="space-y-4 min-w-0">
            <section className="border border-slate-200 rounded-xl bg-white p-3 sm:p-4">
              <EncabezadoImpresion titulo="Complementos de pago" />
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h2 className="text-sm font-semibold text-slate-800">Pagos por complementar{data ? ` (${data.pagos.length})` : ''}</h2>
                <div className="flex gap-2">
                  <BotonCsv nombre={`Pagos por complementar ${new Date().toISOString().slice(0, 10)}`} csv={() => pagosCsv(data?.pagos ?? [])} disabled={!data?.pagos.length} />
                  <BotonPdf titulo={`Complementos de pago ${new Date().toISOString().slice(0, 10)}`} disabled={!data} />
                </div>
              </div>
              {error && <p role="alert" className="text-xs text-red-700 mb-2">{error}</p>}
              {loading && !data ? <p className="text-xs text-slate-500">Cargando…</p> : !data?.pagos.length ? (
                <p className="text-sm text-emerald-700 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" />No hay pagos pendientes de complemento{data ? ` (${data.ppd} CFDI PPD vigente${data.ppd === 1 ? '' : 's'})` : ''}.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-xs">
                    <thead><tr className="border-b border-slate-200"><th className={th}>Pago</th><th className={th}>Cliente</th><th className={th}>Facturas</th><th className={cn(th, 'text-right')}>Monto</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.pagos.map(p => (
                        <tr key={p.payment_id} onClick={() => void elegir(p)} className={cn('cursor-pointer align-top hover:bg-theme-light/50', sel === p.payment_id && 'bg-theme-light')}>
                          <td className="py-2 pr-3 whitespace-nowrap"><span className="font-semibold">#{p.payment_number}</span><span className="block text-[10px] text-slate-500">{formatFecha(p.fecha)} · forma {p.forma_pago || '—'}</span></td>
                          <td className="py-2 pr-3">{p.cliente_nombre}{p.error_ultimo_intento && <span className="block text-[10px] text-red-600">{p.error_ultimo_intento}</span>}</td>
                          <td className="py-2 pr-3">{p.documentos.map(x => x.invoice_number).join(', ')}</td>
                          <td className={cn(num, 'py-2')}>{formatMoney(p.monto, p.moneda)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            {!!data?.hechos.length && (
              <section className="border border-slate-200 rounded-xl bg-white p-3 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <h2 className="text-sm font-semibold text-slate-800">Complementos timbrados ({data.hechos.length})</h2>
                  <BotonCsv nombre={`Complementos timbrados ${new Date().toISOString().slice(0, 10)}`} csv={() => cfdisCsv(data.hechos)} />
                </div>
                <ul className="divide-y divide-slate-100 text-xs">
                  {data.hechos.map((c, i) => (
                    <li key={c.id} className={cn('py-1.5 flex flex-wrap items-center justify-between gap-2', i >= 10 && 'hidden print:flex')}>
                      <a href={urlEmitido(c)} className="font-semibold hover:underline">{serieFolio(c)}</a>
                      <span className="text-slate-500">{(c.documentos ?? []).map(x => x.invoice_number).join(', ') || c.invoice_number}</span>
                      <span className="text-slate-500">{formatFecha(c.fecha_timbrado)}</span>
                      <EstadoBadge e={c.estado} prueba={c.prueba} />
                    </li>
                  ))}
                </ul>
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
                    <div className="text-right"><p className="text-[11px] text-slate-500">Monto</p><p className="text-xl font-bold tabular-nums">{formatMoney(d.monto ?? pago?.monto, d.moneda)}</p></div>
                  </div>
                  {resultado?.estado === 'vigente' && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 space-y-2">
                      <p className="text-sm text-emerald-800 flex items-center gap-1.5"><FileCheck2 className="w-4 h-4" />Timbrado: <b>{serieFolio(resultado)}</b> · <span className="font-mono text-xs">{resultado.uuid}</span></p>
                      {org && <Archivos org={org} c={resultado} />}
                      <a href={urlEmitido(resultado)} className="inline-flex items-center gap-1 text-xs text-theme-text underline"><ExternalLink className="w-3 h-3" />Ver en CFDI emitidos</a>
                    </div>
                  )}
                  {!!d.bloqueantes.length && (
                    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-700">
                      <p className="font-semibold flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" />No se puede timbrar todavía:</p>
                      <ul className="list-disc pl-5">{d.bloqueantes.map(b => <li key={b}>{b}</li>)}</ul>
                    </div>
                  )}
                  {(() => { const avisos = d.avisos.filter(a => !(d.requiere_confirmar_tipo_cambio && /REVISA EL TIPO DE CAMBIO/i.test(a))); return !!avisos.length && <ul className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900 list-disc pl-6">{avisos.map(a => <li key={a}>{a}</li>)}</ul> })()}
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
                        {(d.documentos ?? []).map(x => (
                          <tr key={x.invoice_id} className="align-top"><td className="py-1.5 pr-3">{x.invoice_number}{x.moneda_dr && <span className="ml-1 text-[10px] text-slate-500">{x.moneda_dr}{x.equivalencia && x.equivalencia !== 1 ? ` · equivalencia ${x.equivalencia}` : ''}</span>}<span className="block font-mono text-[10px] text-slate-500">{x.uuid || 'sin CFDI'}</span></td>
                            <td className={cn(num, 'pr-3')}>{x.num_parcialidad ?? '—'}</td><td className={cn(num, 'pr-3')}>{formatMoney(x.saldo_anterior)}</td><td className={cn(num, 'pr-3')}>{formatMoney(x.importe_pagado ?? x.aplicado)}</td><td className={num}>{formatMoney(x.saldo_insoluto)}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {d.receptor && <p className="text-xs text-slate-600">Receptor: {d.receptor.nombre} · {d.receptor.rfc || <span className="text-red-600">sin RFC</span>} · régimen {d.receptor.regimen_fiscal || '—'} · CP {d.receptor.cp || '—'}</p>}
                  <div className="flex justify-end border-t border-slate-100 pt-3">
                    <Button className={cn('h-10 gap-1.5 border-0', gradientBtnCls)} disabled={!d.puede_timbrar || !puedeTimbrar || timbrando || prep.loading || resultado?.estado === 'vigente' || (!!d.requiere_confirmar_tipo_cambio && !confirmarTc)} onClick={() => void timbrar()}>
                      {timbrando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Stamp className="w-4 h-4" />}Timbrar complemento
                    </Button>
                  </div>
                  {timbrando && <p role="status" className="text-xs text-slate-600 text-right">Timbrando… puede tardar hasta 2 minutos; no cierres esta pantalla.</p>}
                </div>
              )}
          </section>
        </div>
        <p className="mt-4 text-[11px] text-slate-500 relative z-10">El complemento acredita el pago de facturas timbradas como PPD. Desde aquí no se escribe en Books.</p>
      </Card>
      <StatusModal isOpen={modal.isOpen} onClose={!org ? undefined : () => setModal(m => ({ ...m, isOpen: false }))} type={modal.type} title={modal.title} message={modal.message} />
    </div>
  )
}

export default App
