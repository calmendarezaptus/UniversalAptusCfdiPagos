import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, Circle, Eye, Landmark, Loader2, RotateCcw, Stamp, User, X, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SearchSelect } from '@/components/SearchSelect'
import { Mensajes } from '@/components/Comun'
import { ResultadoCfdis } from '@/components/Fase3'
import { cn } from '@/lib/utils'
import { gradientBtnCls, inputCls } from '@/lib/ui'
import { formatFecha, formatMoney, getCfdi, nuevaSolicitud, type Cfdi } from '@/lib/cfdi'
import {
  esperarOperacion, ETAPA_LABEL, formasPago, getOpcionesPago, hoyIso, prepararPago, registrarPago, validarFormPago,
  type FacturaSaldo, type FormPago, type OperacionPago, type OpcionesPago, type PagoPreparado,
} from '@/lib/registrarPago'

const th = 'py-1.5 pr-3 font-medium text-[11px] text-slate-500 text-left'
const num = 'tabular-nums text-right whitespace-nowrap'
const vacio = (): FormPago => ({ cliente_id: '', fecha: hoyIso(), forma_pago: '03', cuenta_id: '', moneda: 'MXN', tipo_cambio: '', referencia: '', importes: {} })

// Captura un pago, lo registra en Books y timbra su complemento en un solo paso (ReportesSandbox hace ambas cosas).
export function RegistrarPago({ org, motivoSinTimbrar, onCerrar, onCambio }: {
  org: string
  motivoSinTimbrar: string | null // por qué esta instancia no puede timbrar desde aquí (proveedor), o null
  onCerrar: () => void
  onCambio: () => void // se registró un pago: recargar las listas
}) {
  const [ops, setOps] = useState<{ o: OpcionesPago | null; loading: boolean; error: string }>({ o: null, loading: true, error: '' })
  const [facs, setFacs] = useState<{ l: FacturaSaldo[]; loading: boolean; error: string }>({ l: [], loading: false, error: '' })
  const [f, setF] = useState<FormPago>(vacio)
  useEffect(() => {
    getOpcionesPago(org).then(o => setOps({ o, loading: false, error: '' })).catch(e => setOps({ o: null, loading: false, error: e instanceof Error ? e.message : 'No se pudieron cargar las opciones del pago.' }))
  }, [org])
  const elegirCliente = (id: string) => {
    const c = ops.o?.clientes?.find(x => x.cliente_id === id)
    setF(x => ({ ...x, cliente_id: id, importes: {}, moneda: (c?.moneda || 'MXN').toUpperCase(), tipo_cambio: '', cuenta_id: '' }))
    if (!id) { setFacs({ l: [], loading: false, error: '' }); return }
    setFacs({ l: [], loading: true, error: '' })
    getOpcionesPago(org, id).then(o => setFacs({ l: o.facturas ?? [], loading: false, error: '' }))
      .catch(e => setFacs({ l: [], loading: false, error: e instanceof Error ? e.message : 'No se pudieron cargar las facturas.' }))
  }

  const val = useMemo(() => validarFormPago(f, facs.l), [f, facs.l])
  const clave = val.cuerpo ? JSON.stringify(val.cuerpo) : ''
  // Vista previa de exactamente este cuerpo; cualquier cambio la invalida y pide una nueva llave de solicitud.
  const [prev, setPrev] = useState<{ clave: string; d: PagoPreparado | null; loading: boolean; error: string; solicitud: string }>({ clave: '', d: null, loading: false, error: '', solicitud: '' })
  const vigente = prev.clave === clave && !!prev.d
  const [confirmarTc, setConfirmarTc] = useState(false)
  useEffect(() => { setConfirmarTc(false) }, [clave])
  const verPrevia = async () => {
    if (!val.cuerpo) return
    const k = clave
    setPrev({ clave: k, d: null, loading: true, error: '', solicitud: '' })
    try { const d = await prepararPago(org, val.cuerpo); setPrev({ clave: k, d, loading: false, error: '', solicitud: nuevaSolicitud() }) }
    catch (e) { setPrev({ clave: k, d: null, loading: false, error: e instanceof Error ? e.message : 'No se pudo armar la vista previa.', solicitud: '' }) }
  }

  const [op, setOp] = useState<OperacionPago | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [errorEnvio, setErrorEnvio] = useState<{ mensaje: string; incierto: boolean } | null>(null)
  const [cfdis, setCfdis] = useState<Cfdi[]>([])
  const busy = useRef(false)
  const bloqueado = enviando || !!op
  const d = vigente ? prev.d : null
  const puedeRegistrar = !!d && d.puede_registrar && !d.bloqueantes.length && !motivoSinTimbrar && ops.o?.puede_registrar !== false
    && !(d.requiere_confirmar_tipo_cambio && !confirmarTc)
  const cliente = ops.o?.clientes?.find(c => c.cliente_id === f.cliente_id)

  const registrar = async (reintento = false) => {
    if (!val.cuerpo || !d || busy.current) return
    if (!reintento && !window.confirm(`¿Registrar en Books el pago de ${cliente?.nombre ?? 'este cliente'} por ${formatMoney(val.total, f.moneda)} y timbrar su complemento?\n\n`
      + `Facturas: ${val.cuerpo.facturas.map(x => `${facs.l.find(y => y.invoice_id === x.invoice_id)?.invoice_number ?? x.invoice_id} ${formatMoney(x.importe, f.moneda)}`).join(', ')}\n\n`
      + 'El pago queda en Books y marca las facturas como pagadas. El complemento se timbra en modo prueba.')) return
    busy.current = true; setEnviando(true); setErrorEnvio(null)
    try {
      const inicial = await registrarPago(org, val.cuerpo, prev.solicitud, confirmarTc)
      setOp(inicial)
      const final = await esperarOperacion(org, inicial.operacion_id, { onTick: setOp })
      setOp(final)
      if (final.cfdi_ids?.length) setCfdis((await Promise.all(final.cfdi_ids.map(id => getCfdi(org, id).catch(() => null)))).filter((c): c is Cfdi => !!c))
      if (final.payment_id) onCambio()
    } catch (e) {
      setErrorEnvio({ mensaje: e instanceof Error ? e.message : 'No se pudo registrar el pago.', incierto: !!(e as { uncertain?: boolean })?.uncertain })
    } finally { busy.current = false; setEnviando(false) }
  }
  // No se creó nada en Books: se puede corregir el mismo formulario (nueva vista previa = nueva llave).
  const corregir = () => { setOp(null); setErrorEnvio(null); setPrev({ clave: '', d: null, loading: false, error: '', solicitud: '' }) }
  const otro = () => { setOp(null); setCfdis([]); setErrorEnvio(null); setPrev({ clave: '', d: null, loading: false, error: '', solicitud: '' }); setF(vacio()); setFacs({ l: [], loading: false, error: '' }) }

  const marcar = (x: FacturaSaldo, si: boolean) => setF(v => {
    const importes = { ...v.importes }
    if (si) importes[x.invoice_id] = x.saldo.toFixed(2); else delete importes[x.invoice_id]
    return { ...v, importes }
  })
  const cuentas = (ops.o?.cuentas ?? []).filter(c => !c.moneda || c.moneda.toUpperCase() === f.moneda)
  const sel = 'w-full px-2 border h-9 text-sm ' + inputCls
  const motivoBoton = motivoSinTimbrar || (ops.o?.puede_registrar === false ? ops.o.motivo || 'Esta instancia todavía no puede registrar pagos desde aquí.' : null)

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div><h2 className="text-lg font-bold">Registrar pago</h2><p className="text-xs text-slate-500">Se crea en Books y se timbra su complemento en un solo paso.</p></div>
        <button type="button" onClick={onCerrar} disabled={enviando} aria-label="Cerrar" className="p-1 rounded hover:bg-slate-100 text-slate-500"><X className="w-4 h-4" /></button>
      </div>
      <p className="text-xs rounded-lg border border-amber-200 bg-amber-50 p-2 text-amber-800">El pago es real en Books: marca las facturas como pagadas. El complemento se timbra en modo prueba.</p>
      {motivoBoton && <p data-motivo-sin-registrar className="text-xs rounded-lg border border-slate-200 bg-slate-50 p-2 text-slate-600">{motivoBoton}</p>}
      {ops.loading ? <p role="status" className="text-sm text-slate-600 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />Cargando clientes y cuentas…</p>
        : ops.error ? <p role="alert" className="text-sm text-red-700">{ops.error}</p>
        : (
          <div className="space-y-4" inert={bloqueado}>
            <SearchSelect label="Cliente" icon={<User className="w-4 h-4" />} value={f.cliente_id} onChange={elegirCliente} placeholder="Elige el cliente" searchPlaceholder="Buscar cliente o RFC" emptyText="Ningún cliente"
              options={(ops.o?.clientes ?? []).map(c => ({ ID: c.cliente_id, display: c.nombre, secondary: [c.rfc, c.moneda].filter(Boolean).join(' · ') }))} />

            {f.cliente_id && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="text-xs font-semibold text-slate-700">Facturas con saldo</p>
                  {facs.l.length > 1 && <button type="button" className="text-xs underline text-theme-text" onClick={() => setF(v => ({ ...v, importes: Object.fromEntries(facs.l.map(x => [x.invoice_id, x.saldo.toFixed(2)])) }))}>Pagar todo el saldo</button>}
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
                                <td className="py-1.5 pr-3"><b>{x.invoice_number}</b> <span className="text-[10px] text-slate-500">{formatFecha(x.fecha)}{x.metodo_pago ? ` · ${x.metodo_pago}` : ''}</span>
                                  {x.puede_complementar === false && <span className="block text-[10px] text-amber-700">Sin complemento: {x.motivo || 'no es PPD timbrada'}</span>}</td>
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
                <Input type="date" className={inputCls} max={hoyIso()} value={f.fecha} onChange={e => setF(v => ({ ...v, fecha: e.target.value }))} /></label>
              <label className="text-xs text-slate-600 space-y-1"><span>Forma de pago</span>
                <select className={sel} value={f.forma_pago} onChange={e => setF(v => ({ ...v, forma_pago: e.target.value }))}>
                  {formasPago(ops.o).map(o => <option key={o.v} value={o.v}>{o.label}</option>)}
                </select></label>
              <label className="text-xs text-slate-600 space-y-1"><span>Moneda</span>
                <select className={sel} value={f.moneda} onChange={e => setF(v => ({ ...v, moneda: e.target.value, tipo_cambio: e.target.value === 'MXN' ? '' : v.tipo_cambio, cuenta_id: '' }))}>
                  {['MXN', 'USD', 'EUR'].map(m => <option key={m} value={m}>{m}</option>)}
                </select></label>
              {f.moneda !== 'MXN' && (
                <label className="text-xs text-slate-600 space-y-1"><span>Tipo de cambio del pago</span>
                  <Input inputMode="decimal" className={inputCls} placeholder="p. ej. 17.2530" value={f.tipo_cambio} onChange={e => setF(v => ({ ...v, tipo_cambio: e.target.value }))} /></label>
              )}
              <label className="text-xs text-slate-600 space-y-1"><span className="flex items-center gap-1"><Landmark className="w-3.5 h-3.5" />Cuenta de depósito</span>
                <select className={sel} value={f.cuenta_id} onChange={e => setF(v => ({ ...v, cuenta_id: e.target.value }))}>
                  <option value="">{cuentas.length ? 'Elige la cuenta' : `Sin cuentas en ${f.moneda}`}</option>
                  {cuentas.map(c => <option key={c.cuenta_id} value={c.cuenta_id}>{c.nombre}{c.moneda ? ` (${c.moneda})` : ''}</option>)}
                </select></label>
              <label className="text-xs text-slate-600 space-y-1"><span>Referencia (opcional)</span>
                <Input className={inputCls} maxLength={100} placeholder="Folio de la transferencia, cheque…" value={f.referencia} onChange={e => setF(v => ({ ...v, referencia: e.target.value }))} /></label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <p className="text-sm">Total del pago: <b className="tabular-nums">{formatMoney(val.total, f.moneda)}</b></p>
              <Button variant="outline" className="h-9 gap-1.5 border-slate-200" disabled={!val.cuerpo || prev.loading || (vigente && !prev.error)} onClick={() => void verPrevia()}>
                {prev.loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}Vista previa del complemento
              </Button>
            </div>
            {f.cliente_id && val.error && Object.keys(f.importes).length > 0 && <p role="alert" className="text-xs text-red-700">{val.error}</p>}
          </div>
        )}

      {prev.clave === clave && prev.error && <p role="alert" className="text-sm text-red-700">{prev.error}</p>}
      {prev.d && !vigente && !op && <p className="text-xs text-slate-500">Cambiaste el pago: vuelve a generar la vista previa.</p>}
      {d && (
        <div className="space-y-3 rounded-lg border border-slate-200 p-3" inert={bloqueado}>
          <Mensajes bloqueantes={d.bloqueantes} avisos={d.avisos} titulo="No se puede registrar todavía:" />
          {d.pago && <p className="text-xs text-slate-600">Pago {formatMoney(d.pago.monto, d.pago.moneda)} · {formatFecha(d.pago.fecha)} · forma {d.pago.forma_pago}{d.pago.cuenta ? ` · ${d.pago.cuenta}` : ''}{d.pago.tipo_cambio ? ` · TC ${d.pago.tipo_cambio}` : ''}</p>}
          {!!(d.separado && d.complementos?.length ? d.complementos.flatMap(k => k.documentos) : d.documentos ?? []).length && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-xs">
                <thead><tr className="border-b border-slate-200"><th className={th}>Factura (CFDI PPD)</th><th className={cn(th, 'text-right')}>Parcialidad</th><th className={cn(th, 'text-right')}>Saldo anterior</th><th className={cn(th, 'text-right')}>Pagado</th><th className={cn(th, 'text-right')}>Saldo</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {(d.separado && d.complementos?.length ? d.complementos.flatMap(k => k.documentos) : d.documentos ?? []).map(x => (
                    <tr key={`${x.cfdi_id ?? x.invoice_id}`}><td className="py-1.5 pr-3">{x.invoice_number}<span className="block font-mono text-[10px] text-slate-500">{x.uuid || 'sin CFDI'}</span></td>
                      <td className={cn(num, 'pr-3')}>{x.num_parcialidad ?? '—'}</td><td className={cn(num, 'pr-3')}>{formatMoney(x.saldo_anterior)}</td><td className={cn(num, 'pr-3')}>{formatMoney(x.importe_pagado ?? x.aplicado)}</td><td className={num}>{formatMoney(x.saldo_insoluto)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!!d.sin_complemento?.length && <p className="text-xs text-amber-700">Sin complemento (el pago sí se registra): {d.sin_complemento.map(x => `${x.invoice_number} (${x.motivo})`).join(', ')}</p>}
          {(d.complementos?.length ?? 0) > 1 && <p className="text-xs text-slate-600">Se timbran {d.complementos!.length} complementos, uno por receptor.</p>}
          {d.receptor && !d.separado && <p className="text-xs text-slate-600">Receptor: {d.receptor.nombre} · {d.receptor.rfc || <span className="text-red-600">sin RFC</span>} · régimen {d.receptor.regimen_fiscal || '—'} · CP {d.receptor.cp || '—'}</p>}
          {d.requiere_confirmar_tipo_cambio && (
            <label className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800">
              <input type="checkbox" className="mt-0.5" checked={confirmarTc} onChange={e => setConfirmarTc(e.target.checked)} />
              Confirmo el tipo de cambio {d.tipo_cambio_info?.valor} aunque se aleja {d.tipo_cambio_info?.desviacion_vs_fix_pct}% del FIX de Banxico.
            </label>
          )}
          {!op && (
            <div className="flex justify-end">
              <Button className={cn('h-10 gap-1.5 border-0', gradientBtnCls)} disabled={!puedeRegistrar || enviando} title={motivoBoton ?? undefined} onClick={() => void registrar()}>
                {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Stamp className="w-4 h-4" />}Registrar pago y timbrar complemento
              </Button>
            </div>
          )}
        </div>
      )}

      {errorEnvio && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800 space-y-2">
          <p>{errorEnvio.mensaje}</p>
          {errorEnvio.incierto && <Button variant="outline" size="sm" className="h-8 gap-1.5 border-red-200" disabled={enviando} onClick={() => void registrar(true)}><RotateCcw className="w-3.5 h-3.5" />Reintentar (no duplica el pago)</Button>}
        </div>
      )}
      {op && <Avance op={op} />}
      <ResultadoCfdis org={org} cfdis={cfdis} />
      {op && !enviando && (
        <div className="flex justify-end gap-2">
          {op.estado === 'error_pago' && <Button variant="outline" className="h-9 border-slate-200" onClick={corregir}>Corregir y volver a intentar</Button>}
          <Button variant="outline" className="h-9 border-slate-200" onClick={otro}>Registrar otro pago</Button>
        </div>
      )}
    </div>
  )
}

// Dos pasos: el pago en Books y el complemento. Si el timbrado falla, el pago queda y se reintenta desde la lista.
function Avance({ op }: { op: OperacionPago }) {
  const pagoOk = !!op.payment_id || ['pago_registrado', 'timbrando', 'completada', 'error_timbrado'].includes(op.estado)
  const paso = (estado: 'hecho' | 'en_curso' | 'error' | 'pendiente', texto: string) => (
    <li className="flex items-center gap-2">
      {estado === 'hecho' ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : estado === 'en_curso' ? <Loader2 className="w-4 h-4 animate-spin text-theme-text" /> : estado === 'error' ? <XCircle className="w-4 h-4 text-red-600" /> : <Circle className="w-4 h-4 text-slate-300" />}
      <span>{texto}</span>
    </li>
  )
  return (
    <div role="status" className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm space-y-2">
      <p className="font-semibold">{ETAPA_LABEL[op.estado] ?? op.estado}</p>
      <ul className="space-y-1 text-xs">
        {paso(op.estado === 'error_pago' ? 'error' : pagoOk ? 'hecho' : 'en_curso', pagoOk ? `Pago ${op.payment_number ? `#${op.payment_number} ` : ''}registrado en Books` : 'Registrar el pago en Books')}
        {paso(op.estado === 'completada' ? 'hecho' : op.estado === 'error_timbrado' ? 'error' : op.estado === 'timbrando' || op.estado === 'pago_registrado' ? 'en_curso' : 'pendiente', 'Timbrar el complemento de pago')}
      </ul>
      {op.error && <p className="text-xs text-red-700">{op.error}</p>}
      {op.estado === 'error_timbrado' && <p className="text-xs text-slate-600">El pago ya está en Books: no lo vuelvas a capturar. Aparece en "Pagos por complementar" para timbrar su complemento.</p>}
      {op.estado === 'error_pago' && <p className="text-xs text-slate-600">No se creó nada en Books. Revisa el mensaje y vuelve a intentarlo.</p>}
      {!!op.avisos?.length && <ul className="text-xs text-amber-700 list-disc pl-4">{op.avisos.map(a => <li key={a}>{a}</li>)}</ul>}
    </div>
  )
}
