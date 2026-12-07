import { Download, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

// Exportar: PDF con el diálogo de impresión del navegador ("Guardar como PDF") y CSV para Excel.
// Este archivo es el mismo en las pantallas de Reportes (Cobranza, WIP, Ingresos) y de CFDI.

// Nombre de archivo seguro (sin / \ : * ? " < > |).
export const nombreSeguro = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120)

// El navegador propone el título de la pestaña como nombre del PDF; se restaura al cerrar el diálogo.
export function imprimir(titulo: string) {
  const antes = document.title
  const restaurar = () => { document.title = antes; window.removeEventListener('afterprint', restaurar) }
  window.addEventListener('afterprint', restaurar)
  document.title = nombreSeguro(titulo)
  window.print()
}

export function descargarTexto(nombre: string, contenido: string, tipo = 'text/csv;charset=utf-8') {
  const href = URL.createObjectURL(new Blob([contenido], { type: tipo }))
  const a = document.createElement('a')
  a.href = href; a.download = nombreSeguro(nombre)
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

const btn = 'h-8 gap-1.5 border-slate-200 print:hidden'

export function BotonPdf({ titulo, disabled, className }: { titulo: string; disabled?: boolean; className?: string }) {
  return (
    <Button type="button" variant="outline" size="sm" className={cn(btn, className)} disabled={disabled} onClick={() => imprimir(titulo)} title="Imprimir o guardar como PDF">
      <Printer className="w-3.5 h-3.5" />PDF
    </Button>
  )
}

// `nombre` sin extensión: se agrega .csv. `csv` se arma al hacer clic.
export function BotonCsv({ nombre, csv, disabled, className, children = 'CSV' }: { nombre: string; csv: () => string; disabled?: boolean; className?: string; children?: React.ReactNode }) {
  return (
    <Button type="button" variant="outline" size="sm" className={cn(btn, className)} disabled={disabled} onClick={() => descargarTexto(`${nombre}.csv`, csv())} title="Descargar CSV para Excel">
      <Download className="w-3.5 h-3.5" />{children}
    </Button>
  )
}

// Solo aparece en el PDF: qué reporte es, con qué filtros y cuándo se generó.
export function EncabezadoImpresion({ titulo, lineas = [] }: { titulo: string; lineas?: (string | false | null | undefined)[] }) {
  return (
    <div className="hidden print:block mb-2 pb-1.5 border-b border-slate-300">
      <p className="text-base font-bold text-slate-900">{titulo}</p>
      {lineas.filter((l): l is string => !!l).map(l => <p key={l} className="text-[11px] text-slate-600">{l}</p>)}
      <p className="text-[10px] text-slate-500">Generado el {new Date().toLocaleString('es-MX', { dateStyle: 'long', timeStyle: 'short' })}</p>
    </div>
  )
}
