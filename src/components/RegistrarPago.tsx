import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, Circle, Eye, Landmark, Loader2, RefreshCw, RotateCcw, Stamp, Trash2, User, X, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SearchSelect } from '@/components/SearchSelect'
import { Mensajes } from '@/components/Comun'
import { ResultadoCfdis } from '@/components/Fase3'
import { BotonesVistaPrevia } from '@/components/VistaPrevia'
import { cn } from '@/lib/utils'
import { gradientBtnCls, inputCls } from '@/lib/ui'
import { esperarTrabajo, formatFecha, formatMoney, getCfdi, nuevaSolicitud, type Cfdi } from '@/lib/cfdi'
import {
  accionOperacion, borradorPagoNuevo, esperarOperacion, ETAPA_LABEL, getTipoCambioPago, monedaDe, pideTipoCambio, tcTexto, getClientesPago, getOperacion, getOperaciones, getOpcionesPago, hoyIso, OPERACION_TERMINADA, pagoCreado, prepararPago, registrarPago, validarFormPago,
  type ClientePago, type FacturaSaldo, type FormPago, type OperacionPago, type OpcionesPago, type PagoPreparado, type TipoCambioPago,
} from '@/lib/registrarPago'

const th = 'py-1.5 pr-3 font-medium text-[11px] text-slate-500 text-left'
const num = 'tabular-nums text-right whitespace-nowrap'
const vacio = (o?: OpcionesPago | null): FormPago => ({
  customer_id: '', fecha: o?.fecha_hoy || hoyIso(), modo_pago: o?.modo_omision ?? '', cuenta_deposito_id: o?.cuenta_omision ?? '', tipo_cambio: '', referencia: '', descripcion: '', importes: {},
})
const mensaje = (e: unknown, def: string) => e instanceof Error ? e.message : def

// Captura un pago, lo registra en Books y timbra su complemento en un solo paso (ReportesSandbox hace ambas cosas).
export function RegistrarPago({ org, motivoSinTimbrar, produccion = false, onCerrar, onCambio }: {
  org: string
  motivoSinTimbrar: string | null // por qué esta instancia no puede timbrar desde aquí (proveedor), o null
  onCerrar?: () => void // sin él (en su propia pestaña) no hay botón de cerrar
  onCambio: () => void // se creó o cambió un pago: recargar las listas
  produccion?: boolean // proveedor.modo === 'produccion': el complemento es real ante el SAT
}) {
  const [ops, setOps] = useState<{ o: OpcionesPago | null; clientes: ClientePago[]; loading: boolean; error: string }>({ o: null, clientes: [], loading: true, error: '' })
  const [facs, setFacs] = useState<{ l: FacturaSaldo[]; loading: boolean; error: string }>({ l: [], loading: false, error: '' })
  const [f, setF] = useState<FormPago>(() => vacio())
  const [recientes, setRecientes] = useState<OperacionPago[]>([])
  const cargarRecientes = () => getOperaciones(org).then(setRecientes).catch(() => {})
  useEffect(() => {
    Promise.all([getOpcionesPago(org), getClientesPago(org)])
      .then(([o, clientes]) => { setOps({ o, clientes, loading: false, error: '' }); setF(vacio(o)) })
      .catch(e => setOps({ o: null, clientes: [], loading: false, error: mensaje(e, 'No se pudieron cargar las opciones del pago.') }))
    void cargarRecientes()
  }, [org]) // eslint-disable-line react-hooks/exhaustive-deps
  const elegirCliente = (id: string) => {
    setF(x => ({ ...x, customer_id: id, importes: {}, tipo_cambio: '' })); setTcAuto(true)
    if (!id) { setFacs({ l: [], loading: false, error: '' }); return }
    setFacs({ l: [], loading: true, error: '' })
    getOpcionesPago(org, id).then(o => setFacs({ l: o.facturas, loading: false, error: '' }))
      .catch(e => setFacs({ l: [], loading: false, error: mensaje(e, 'No se pudieron cargar las facturas.') }))
  }

  // Tipo de cambio sugerido (FIX de Banxico) para la fecha y la moneda del pago; se llena solo mientras no lo cambies a mano.
  const monedaPago = monedaDe(facs.l, f.importes)
  const claveTc = f.customer_id && Object.keys(f.importes).length && /^\d{4}-\d{2}-\d{2}$/.test(f.fecha) ? `${f.fecha}|${monedaPago}` : ''
  const [tc, setTc] = useState<{ clave: string; d: TipoCambioPago | null; loading: boolean; error: string }>({ clave: '', d: null, loading: false, error: '' })
  const [tcAuto, setTcAuto] = useState(true)
  useEffect(() => {
    if (!claveTc) return
    let vivo = true
    setTc({ clave: claveTc, d: null, loading: true, error: '' })
    getTipoCambioPago(org, f.fecha, monedaPago)
      .then(d => { if (vivo) setTc({ clave: claveTc, d, loading: false, error: '' }) })
      .catch(e => { if (vivo) setTc({ clave: claveTc, d: null, loading: false, error: mensaje(e, 'No se pudo consultar el tipo de cambio.') }) })
    return () => { vivo = false }
  }, [org, claveTc]) // eslint-disable-line react-hooks/exhaustive-deps
  const tcVigente = tc.clave === claveTc ? tc.d : null
  const tcSugerido = tcVigente?.requiere && tcVigente.valor ? tcTexto(tcVigente.valor) : ''
  useEffect(() => { if (tcAuto && tcSugerido) setF(v => (v.tipo_cambio === tcSugerido ? v : { ...v, tipo_cambio: tcSugerido })) }, [tcAuto, tcSugerido])
  // La moneda base de Books llega en opciones, con el tipo de cambio sugerido o en la primera vista previa (pago_propuesto.moneda_base).
  const [baseVista, setBaseVista] = useState<string | null>(null)
  const monedaBase = ops.o?.moneda_base ?? tcVigente?.moneda_base ?? baseVista
  const val = useMemo(() => validarFormPago(f, facs.l, undefined, monedaBase), [f, facs.l, monedaBase])
  const clave = val.cuerpo ? JSON.stringify(val.cuerpo) : ''
  // Vista previa de exactamente este cuerpo; cualquier cambio la invalida y pide una nueva clave de idempotencia.
  const [prev, setPrev] = useState<{ clave: string; d: PagoPreparado | null; loading: boolean; error: string; idem: string }>({ clave: '', d: null, loading: false, error: '', idem: '' })
  useEffect(() => { if (prev.d?.pago.moneda_base) setBaseVista(prev.d.pago.moneda_base) }, [prev.d])
  const vigente = prev.clave === clave && !!prev.d
  const [confirmarTc, setConfirmarTc] = useState(false)
  const [compVer, setCompVer] = useState(1)
  useEffect(() => { setConfirmarTc(false); setCompVer(1) }, [clave])
  const verPrevia = async () => {
    if (!val.cuerpo) return
    const k = clave
    setPrev({ clave: k, d: null, loading: true, error: '', idem: '' })
    try { const d = await prepararPago(org, val.cuerpo); setPrev({ clave: k, d, loading: false, error: '', idem: nuevaSolicitud() }) }
    catch (e) { setPrev({ clave: k, d: null, loading: false, error: mensaje(e, 'No se pudo armar la vista previa.'), idem: '' }) }
  }

  const [op, setOp] = useState<OperacionPago | null>(null)
  const [trabajando, setTrabajando] = useState(false)
  const [errorEnvio, setErrorEnvio] = useState<{ mensaje: string; incierto: boolean } | null>(null)
  const [cfdis, setCfdis] = useState<Cfdi[]>([])
  const busy = useRef(false)
  const bloqueado = trabajando || !!op
  const d = vigente ? prev.d : null
  const comp = d?.complemento ?? null
  const requiereTc = !!comp?.requiere_confirmar_tipo_cambio
  const motivoBoton = motivoSinTimbrar || (ops.o && !ops.o.activo ? ops.o.motivo || 'Registrar pagos desde aquí no está activo en esta instancia.' : null)
  const puedeRegistrar = !!d && d.se_puede_registrar && !d.bloqueantes.length && !motivoBoton && !(requiereTc && !confirmarTc)
  const cliente = ops.clientes.find(c => c.customer_id === f.customer_id)

  // Sigue una operación hasta el final; si el complemento quedó en marcha, sigue sus CFDI.
  const seguir = async (inicial: OperacionPago) => {
    setOp(inicial); setCfdis([])
    let o = OPERACION_TERMINADA.includes(inicial.estado) ? inicial : await esperarOperacion(org, inicial.operacion_id, { onTick: setOp })
    setOp(o)
    if (o.cfdi_ids.length) {
      const res: Cfdi[] = []
      const finales = await Promise.all(o.cfdi_ids.map((id, i) => esperarTrabajo(org, id, { onTick: c => { res[i] = c; setCfdis(res.filter(Boolean)) } }).catch(() => getCfdi(org, id).catch(() => null))))
      setCfdis(finales.filter((c): c is Cfdi => !!c))
      if (!OPERACION_TERMINADA.includes(o.estado)) { o = await getOperacion(org, o.operacion_id).catch(() => o); setOp(o) }
    }
    if (pagoCreado(o)) onCambio()
    void cargarRecientes()
  }
  const ejecutar = async (accion: () => Promise<void>) => {
    if (busy.current) return
    busy.current = true; setTrabajando(true); setErrorEnvio(null)
    try { await accion() }
    catch (e) { setErrorEnvio({ mensaje: mensaje(e, 'No se pudo completar la operación.'), incierto: !!(e as { uncertain?: boolean })?.uncertain }) }
    finally { busy.current = false; setTrabajando(false) }
  }
  const registrar = (reintento = false) => {
    if (!val.cuerpo || !d) return
    const facturas = val.cuerpo.facturas.map(x => `${facs.l.find(y => y.invoice_id === x.invoice_id)?.invoice_number ?? x.invoice_id} ${formatMoney(x.importe, val.moneda)}`).join(', ')
    if (!reintento && !window.confirm(`¿Registrar en Books el pago de ${cliente?.nombre ?? 'este cliente'} por ${formatMoney(val.total, val.moneda)} y timbrar su complemento?\n\nFacturas: ${facturas}\n\n`
      + 'El pago queda en Books y marca las facturas como pagadas. ' + (produccion ? 'El complemento se timbra en PRODUCCIÓN: es real ante el SAT.' : 'El complemento se timbra en modo prueba.'))) return
    const cuerpo = { ...val.cuerpo, ...(confirmarTc ? { confirmar_tipo_cambio: true } : {}) }
    void ejecutar(async () => seguir(await registrarPago(org, cuerpo, prev.idem)))
  }
  const accion = (o: OperacionPago, a: 'reintentar' | 'descartar') => {
    if (a === 'descartar' && !window.confirm(`¿Descartar la operación ${o.folio ?? o.operacion_id}? No se creó ningún pago en Books; después puedes capturarlo de nuevo.`)) return
    if (a === 'reintentar' && !window.confirm(`¿Reintentar la operación ${o.folio ?? o.operacion_id}? ${pagoCreado(o) ? 'El pago ya está en Books; solo se vuelve a timbrar el complemento.' : 'Se vuelve a intentar crear el pago en Books.'}`)) return
    void ejecutar(async () => seguir(await accionOperacion(org, o.operacion_id, a)))
  }
  // Corregir tras un pago no creado (descartado): mismo formulario, nueva vista previa y nueva clave.
  const corregir = () => { setOp(null); setCfdis([]); setErrorEnvio(null); setPrev({ clave: '', d: null, loading: false, error: '', idem: '' }) }
  const otro = () => { corregir(); setF(vacio(ops.o)); setFacs({ l: [], loading: false, error: '' }) }

  const marcar = (x: FacturaSaldo, si: boolean) => setF(v => {
    const importes = { ...v.importes }
    if (si) importes[x.invoice_id] = x.saldo.toFixed(2); else delete importes[x.invoice_id]
    return { ...v, importes }
  })
  // Todas las cuentas (Fondo fijo, Fondos sin depositar… suelen estar en la moneda base); primero las de la moneda del pago.
  const cuentas = [...(ops.o?.cuentas ?? [])].sort((a, b) => Number(b.moneda?.toUpperCase() === val.moneda) - Number(a.moneda?.toUpperCase() === val.moneda))
  const sel = 'w-full px-2 border h-9 text-sm ' + inputCls
  const docs = comp ? (comp.separado && comp.complementos?.length ? comp.complementos.flatMap(k => k.documentos) : comp.documentos ?? []) : []

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div><h2 className="text-lg font-bold">Registrar pago y timbrar complemento</h2><p className="text-xs text-slate-500">Se crea el pago en Books y se timbra su complemento en un solo paso.</p></div>
        {onCerrar && <button type="button" onClick={onCerrar} disabled={trabajando} aria-label="Cerrar" className="p-1 rounded hover:bg-slate-100 text-slate-500"><X className="w-4 h-4" /></button>}
      </div>
      <p className="text-xs rounded-lg border border-amber-200 bg-amber-50 p-2 text-amber-800">El pago es real en Books: marca las facturas como pagadas. {produccion ? <> El complemento se timbra en <b>PRODUCCIÓN</b>: es real ante el SAT.</> : ' El complemento se timbra en modo prueba.'}</p>
      {motivoBoton && <p data-motivo-sin-registrar className="text-xs rounded-lg border border-slate-200 bg-slate-50 p-2 text-slate-600">{motivoBoton}</p>}
      {ops.loading ? <p role="status" className="text-sm text-slate-600 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />Cargando clientes, modos de pago y cuentas…</p>
        : ops.error ? <p role="alert" className="text-sm text-red-700">{ops.error}</p>
        : (
          <div className="space-y-4" inert={bloqueado}>
            <SearchSelect label="Cliente" icon={<User className="w-4 h-4" />} value={f.customer_id} onChange={elegirCliente} placeholder="Elige el cliente" searchPlaceholder="Buscar cliente" emptyText="Ningún cliente"
              options={ops.clientes.map(c => ({ ID: c.customer_id, display: c.nombre }))} />

            {f.customer_id && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="text-xs font-semibold text-slate-700">Facturas con saldo</p>
                  {facs.l.length > 1 && <button type="button" className="text-xs underline text-theme-text" onClick={() => setF(v => ({ ...v, importes: Object.fromEntries(facs.l.filter(x => x.moneda === facs.l[0].moneda).map(x => [x.invoice_id, x.saldo.toFixed(2)])) }))}>Pagar todo el saldo</button>}
                </div>
                {facs.loading ? <p className="text-xs text-slate-500 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" />Cargando facturas…</p>
                  : facs.error ? <p role="alert" className="text-xs text-red-700">{facs.error}</p>
                  : !facs.l.length ? <p className="text-xs text-slate-500">Este cliente no tiene facturas con saldo.</p>
                  : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[480px] text-xs">
                        <thead><tr className="border-b border-slate-200"><th className={th}></th><th className={th}>Factura</th><th className={cn(th, 'text-right')}>Saldo</th><th className={cn(th, 'text-right')}>Monto a pagar</th></tr></thead>
                        <tbody className="divide-y divide-slate-100">
                          {facs.l.map(x => {
                            const elegida = x.invoice_id in f.importes
                            return (
                              <tr key={x.invoice_id} className="align-top">
                                <td className="py-1.5 pr-2"><input type="checkbox" aria-label={`Pagar ${x.invoice_number}`} checked={elegida} onChange={e => marcar(x, e.target.checked)} /></td>
                                <td className="py-1.5 pr-3"><b>{x.invoice_number}</b> <span className="text-[10px] text-slate-500">{formatFecha(x.fecha)}</span>
                                  {!x.lleva_complemento && <span className="block text-[10px] text-amber-700">Sin complemento{x.nota ? `: ${x.nota}` : ''}</span>}
                                  {x.lleva_complemento && x.nota && <span className="block text-[10px] text-slate-500">{x.nota}</span>}</td>
                                <td className={cn(num, 'py-1.5 pr-3')}>{formatMoney(x.saldo, x.moneda)}</td>
                                <td className="py-1.5">{elegida && <Input inputMode="decimal" aria-label={`Monto a ${x.invoice_number}`} className={cn(inputCls, 'h-7 w-28 text-right ml-auto')}
                                  value={f.importes[x.invoice_id]} onChange={e => { const v = e.target.value; setF(s => ({ ...s, importes: { ...s.importes, [x.invoice_id]: v } })) }} />}</td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs text-slate-600 space-y-1"><span>Fecha del pago</span>
                <Input type="date" className={inputCls} max={ops.o?.fecha_hoy || hoyIso()} value={f.fecha} onChange={e => setF(v => ({ ...v, fecha: e.target.value }))} /></label>
              <label className="text-xs text-slate-600 space-y-1"><span>Modo de pago</span>
                <select className={sel} value={f.modo_pago} onChange={e => setF(v => ({ ...v, modo_pago: e.target.value }))}>
                  <option value="">Elige el modo de pago</option>
                  {(ops.o?.modos ?? []).map(m => <option key={m.modo} value={m.modo}>{m.nombre}{m.forma_sat ? ` · forma SAT ${m.forma_sat}` : ''}</option>)}
                </select></label>
              <label className="text-xs text-slate-600 space-y-1"><span className="flex items-center gap-1"><Landmark className="w-3.5 h-3.5" />Cuenta de depósito</span>
                <select className={sel} value={f.cuenta_deposito_id} onChange={e => setF(v => ({ ...v, cuenta_deposito_id: e.target.value }))}>
                  <option value="">{cuentas.length ? 'Elige la cuenta' : 'Sin cuentas de depósito'}</option>
                  {cuentas.map(c => <option key={c.id} value={c.id}>{c.nombre}{c.moneda ? ` (${c.moneda})` : ''}</option>)}
                </select></label>
              {(
                <label className="text-xs text-slate-600 space-y-1"><span>{pideTipoCambio(val.moneda, monedaBase) ? `Tipo de cambio del pago (${val.moneda} → ${monedaBase || 'MXN'})` : 'Tipo de cambio (opcional)'}</span>
                  <Input inputMode="decimal" className={inputCls} placeholder={monedaBase && monedaBase !== 'MXN' && val.moneda === 'MXN' ? monedaBase + ' por 1 MXN, p. ej. 0.0581' : 'MXN por 1 ' + val.moneda + ', p. ej. 17.2530'} value={f.tipo_cambio} onChange={e => { setTcAuto(false); setF(v => ({ ...v, tipo_cambio: e.target.value })) }} />
                  {tc.loading && tc.clave === claveTc && <span data-tc-nota className="block text-[11px] text-slate-500">Consultando el FIX de Banxico…</span>}
                  {tcVigente?.requiere && tcVigente.valor && (
                    <span data-tc-nota className="block text-[11px] text-slate-500">
                      {tcVigente.fix ? <>FIX de Banxico{tcVigente.fecha_fix ? ` del ${formatFecha(tcVigente.fecha_fix)}` : ''}: {tcVigente.fix} MXN por USD → </> : 'Sugerido: '}
                      <b>{tcSugerido}</b> {tcVigente.moneda_base} por 1 {tcVigente.moneda}.
                      {tcVigente.formula && <span className="block text-slate-400">{tcVigente.formula}</span>}
                      {f.tipo_cambio !== tcSugerido && <> Lo cambiaste a mano. <button type="button" className="underline text-theme-text" onClick={() => { setTcAuto(true); setF(v => ({ ...v, tipo_cambio: tcSugerido })) }}>Usar el de Banxico</button></>}
                    </span>
                  )}
                  {tcVigente?.requiere && !tcVigente.valor && <span data-tc-nota className="block text-[11px] text-amber-700">Banxico no dio el tipo de cambio{tcVigente.error ? ` (${tcVigente.error})` : ''}: escríbelo a mano.</span>}
                  {tc.error && tc.clave === claveTc && <span data-tc-nota className="block text-[11px] text-slate-500">No se pudo traer el tipo de cambio de Banxico: escríbelo a mano.</span>}
                </label>
              )}
              <label className="text-xs text-slate-600 space-y-1"><span>Referencia (opcional)</span>
                <Input className={inputCls} maxLength={100} placeholder="Folio de la transferencia, cheque…" value={f.referencia} onChange={e => setF(v => ({ ...v, referencia: e.target.value }))} /></label>
              <label className="text-xs text-slate-600 space-y-1 sm:col-span-2"><span>Descripción (opcional)</span>
                <Input className={inputCls} maxLength={500} value={f.descripcion} onChange={e => setF(v => ({ ...v, descripcion: e.target.value }))} /></label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <p className="text-sm">Total del pago: <b className="tabular-nums">{formatMoney(val.total, val.moneda)}</b></p>
              <Button variant="outline" className="h-9 gap-1.5 border-slate-200" disabled={!val.cuerpo || prev.loading || vigente} onClick={() => void verPrevia()}>
                {prev.loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}Vista previa del complemento
              </Button>
            </div>
            {f.customer_id && val.error && Object.keys(f.importes).length > 0 && <p role="alert" className="text-xs text-red-700">{val.error}</p>}
          </div>
        )}

      {prev.clave === clave && prev.error && <p role="alert" className="text-sm text-red-700">{prev.error}</p>}
      {prev.d && !vigente && !op && <p className="text-xs text-slate-500">Cambiaste el pago: vuelve a generar la vista previa.</p>}
      {d && (
        <div className="space-y-3 rounded-lg border border-slate-200 p-3" inert={bloqueado}>
          <Mensajes bloqueantes={d.bloqueantes} avisos={d.avisos} titulo="No se puede registrar todavía:" />
          <p className="text-xs text-slate-600">Pago {d.pago.folio ? <><b>{d.pago.folio}</b> <span className="text-slate-400">(folio provisional)</span> · </> : ''}{formatMoney(d.pago.monto ?? val.total, d.pago.moneda ?? val.moneda)} · {formatFecha(d.pago.fecha ?? f.fecha)}
            {d.pago.modo_pago ? ` · ${ops.o?.modos.find(m => m.modo === d.pago.modo_pago)?.nombre ?? d.pago.modo_pago}` : ''}{d.pago.forma_pago ? ` (forma ${d.pago.forma_pago})` : ''}{d.pago.cuenta || d.pago.cuenta_id ? ` · ${d.pago.cuenta ?? ops.o?.cuentas.find(c => c.id === d.pago.cuenta_id)?.nombre ?? d.pago.cuenta_id}` : ''}{d.pago.tipo_cambio ? ` · TC ${d.pago.tipo_cambio}` : ''}</p>
          {!comp && <p className="text-xs text-amber-700">Este pago no lleva complemento: solo se registra en Books.</p>}
          {!!docs.length && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-xs">
                <thead><tr className="border-b border-slate-200"><th className={th}>Factura (CFDI PPD)</th><th className={cn(th, 'text-right')}>Parcialidad</th><th className={cn(th, 'text-right')}>Saldo anterior</th><th className={cn(th, 'text-right')}>Pagado</th><th className={cn(th, 'text-right')}>Saldo</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {docs.map(x => (
                    <tr key={`${x.cfdi_id ?? x.invoice_id}`}><td className="py-1.5 pr-3">{x.invoice_number}<span className="block font-mono text-[10px] text-slate-500">{x.uuid || 'sin CFDI'}</span></td>
                      <td className={cn(num, 'pr-3')}>{x.num_parcialidad ?? '—'}</td><td className={cn(num, 'pr-3')}>{formatMoney(x.saldo_anterior)}</td><td className={cn(num, 'pr-3')}>{formatMoney(x.importe_pagado ?? x.aplicado)}</td><td className={num}>{formatMoney(x.saldo_insoluto)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!!comp?.sin_complemento?.length && <p className="text-xs text-amber-700">Sin complemento (el pago sí se registra): {comp.sin_complemento.map(x => `${x.invoice_number} (${x.motivo})`).join(', ')}</p>}
          {(comp?.complementos?.length ?? 0) > 1 && <p className="text-xs text-slate-600">Se timbran {comp!.complementos!.length} complementos, uno por receptor.</p>}
          {comp?.receptor && !comp.separado && <p className="text-xs text-slate-600">Receptor: {comp.receptor.nombre} · {comp.receptor.rfc || <span className="text-red-600">sin RFC</span>} · régimen {comp.receptor.regimen_fiscal || '—'} · CP {comp.receptor.cp || '—'}</p>}
          {requiereTc && (
            <label className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800">
              <input type="checkbox" className="mt-0.5" checked={confirmarTc} onChange={e => setConfirmarTc(e.target.checked)} />
              Confirmo el tipo de cambio {comp?.tipo_cambio_info?.valor} aunque se aleja {comp?.tipo_cambio_info?.desviacion_vs_fix_pct}% del FIX de Banxico.
            </label>
          )}
          {comp && vigente && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {(comp.complementos?.length ?? 0) > 1 && (
                <select aria-label="Complemento para la vista previa" className={cn(inputCls, 'px-2 border h-9 text-xs')} value={compVer} onChange={e => setCompVer(Number(e.target.value))}>
                  {comp.complementos!.map((k, i) => <option key={i} value={i + 1}>Complemento {i + 1}{k.receptor?.rfc ? ` · ${k.receptor.rfc}` : ''}</option>)}
                </select>
              )}
              <BotonesVistaPrevia key={`${clave}|${compVer}`} disabled={!val.cuerpo || d.bloqueantes.length > 0 || trabajando} title={d.bloqueantes.length ? 'Resuelve lo que impide registrar para ver el complemento.' : undefined}
                obtener={fmt => borradorPagoNuevo(org, val.cuerpo!, compVer, fmt)} nombre={fmt => `Borrador-complemento-pago-nuevo${compVer > 1 ? `-${compVer}` : ''}.${fmt}`} />
            </div>
          )}
          {!op && (
            <div className="flex justify-end">
              <Button className={cn('h-10 gap-1.5 border-0', gradientBtnCls)} disabled={!puedeRegistrar || trabajando} title={motivoBoton ?? undefined} onClick={() => registrar()}>
                {trabajando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Stamp className="w-4 h-4" />}Registrar pago y timbrar complemento
              </Button>
            </div>
          )}
        </div>
      )}

      {errorEnvio && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800 space-y-2">
          <p>{errorEnvio.mensaje}</p>
          {errorEnvio.incierto && !op && <Button variant="outline" size="sm" className="h-8 gap-1.5 border-red-200" disabled={trabajando} onClick={() => registrar(true)}><RotateCcw className="w-3.5 h-3.5" />Reintentar (no duplica el pago)</Button>}
        </div>
      )}
      {op && <Avance op={op} />}
      <ResultadoCfdis org={org} cfdis={cfdis} />
      {op && !trabajando && (
        <div className="flex flex-wrap justify-end gap-2">
          {(op.reintentar || op.estado === 'error_complemento') && <Button variant="outline" className="h-9 gap-1.5 border-slate-200" onClick={() => accion(op, 'reintentar')}><RotateCcw className="w-4 h-4" />Reintentar</Button>}
          {op.estado === 'error_pago' && <Button variant="outline" className="h-9 gap-1.5 border-slate-200" onClick={() => accion(op, 'descartar')}><Trash2 className="w-4 h-4" />Descartar</Button>}
          {op.estado === 'descartada' && <Button variant="outline" className="h-9 border-slate-200" onClick={corregir}>Corregir y volver a intentar</Button>}
          <Button variant="outline" className="h-9 border-slate-200" onClick={otro}>Registrar otro pago</Button>
        </div>
      )}

      <Recientes lista={recientes} actual={op?.operacion_id} ocupado={trabajando} onRecargar={() => void cargarRecientes()}
        onSeguir={o => void ejecutar(() => seguir(o))} onAccion={accion} />
    </div>
  )
}

// Dos pasos: el pago en Books y el complemento. Si el timbrado falla, el pago queda y se reintenta.
function Avance({ op }: { op: OperacionPago }) {
  const creado = pagoCreado(op)
  const paso = (estado: 'hecho' | 'en_curso' | 'error' | 'pendiente', texto: string) => (
    <li className="flex items-center gap-2">
      {estado === 'hecho' ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : estado === 'en_curso' ? <Loader2 className="w-4 h-4 animate-spin text-theme-text" /> : estado === 'error' ? <XCircle className="w-4 h-4 text-red-600" /> : <Circle className="w-4 h-4 text-slate-300" />}
      <span>{texto}</span>
    </li>
  )
  const comp = op.estado === 'completada' ? 'hecho' : op.estado === 'error_complemento' ? 'error' : ['pago_creado', 'timbrando', 'complemento_iniciado'].includes(op.estado) ? 'en_curso' : 'pendiente'
  return (
    <div role="status" className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm space-y-2">
      <p className="font-semibold">{ETAPA_LABEL[op.estado] ?? op.estado}{op.folio ? <span className="font-normal text-xs text-slate-500"> · operación {op.folio}</span> : null}</p>
      <ul className="space-y-1 text-xs">
        {paso(op.estado === 'error_pago' || op.estado === 'descartada' ? 'error' : creado ? 'hecho' : 'en_curso', creado ? `Pago ${op.payment_number ? `${op.payment_number} ` : ''}creado en Books` : 'Crear el pago en Books')}
        {op.estado !== 'descartada' && op.estado !== 'error_pago' && paso(comp, 'Timbrar el complemento de pago')}
      </ul>
      {op.error && <p className="text-xs text-red-700">{op.error}</p>}
      {op.estado === 'error_complemento' && <p className="text-xs text-slate-600">El pago ya está en Books: no lo vuelvas a capturar. Usa "Reintentar" para timbrar su complemento.</p>}
      {op.estado === 'error_pago' && <p className="text-xs text-slate-600">No se creó nada en Books. Reintenta o descarta la operación para corregir el pago.</p>}
      {!!op.avisos.length && <ul className="text-xs text-amber-700 list-disc pl-4">{op.avisos.map(a => <li key={a}>{a}</li>)}</ul>}
    </div>
  )
}

// Últimas operaciones: para retomar una que quedó a medias (p. ej. si se cerró la pantalla).
function Recientes({ lista, actual, ocupado, onRecargar, onSeguir, onAccion }: {
  lista: OperacionPago[]; actual?: string; ocupado: boolean; onRecargar: () => void
  onSeguir: (o: OperacionPago) => void; onAccion: (o: OperacionPago, a: 'reintentar' | 'descartar') => void
}) {
  if (!lista.length) return null
  const color = (e: string) => e === 'completada' ? 'text-emerald-700' : e.startsWith('error') ? 'text-red-700' : e === 'descartada' ? 'text-slate-400' : 'text-amber-700'
  return (
    <div className="border-t border-slate-100 pt-3">
      <div className="flex items-center justify-between mb-1">
        <p className="text-xs font-semibold text-slate-700">Operaciones recientes</p>
        <button type="button" onClick={onRecargar} className="text-slate-500 hover:text-slate-700" aria-label="Actualizar operaciones"><RefreshCw className="w-3.5 h-3.5" /></button>
      </div>
      <table className="w-full text-xs">
        <tbody className="divide-y divide-slate-100">
          {lista.slice(0, 10).map(o => (
            <tr key={o.operacion_id} className={cn('align-top', o.operacion_id === actual && 'bg-theme-light/50')}>
              <td className="py-1.5 pr-2 whitespace-nowrap"><b>{o.folio ?? o.operacion_id}</b><span className="block text-[10px] text-slate-500">{formatFecha(o.fecha)}</span></td>
              <td className="py-1.5 pr-2">{o.cliente ?? '—'}{o.payment_number && <span className="block text-[10px] text-slate-500">pago {o.payment_number}</span>}</td>
              <td className={cn(num, 'py-1.5 pr-2')}>{o.monto !== null ? formatMoney(o.monto, o.moneda) : ''}</td>
              <td className={cn('py-1.5 pr-2', color(o.estado))}>{ETAPA_LABEL[o.estado] ?? o.estado}</td>
              <td className="py-1.5 text-right whitespace-nowrap space-x-2">
                {o.operacion_id === actual ? <span className="text-[10px] text-slate-500">arriba</span> : <>
                {!OPERACION_TERMINADA.includes(o.estado) && <button type="button" disabled={ocupado} className="underline text-theme-text disabled:opacity-50" onClick={() => onSeguir(o)}>Seguir</button>}
                {(o.reintentar || o.estado === 'error_complemento') && <button type="button" disabled={ocupado} className="underline text-theme-text disabled:opacity-50" onClick={() => onAccion(o, 'reintentar')}>Reintentar</button>}
                {o.estado === 'error_pago' && <button type="button" disabled={ocupado} className="underline text-red-700 disabled:opacity-50" onClick={() => onAccion(o, 'descartar')}>Descartar</button>}
                </>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
