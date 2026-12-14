import { FileSpreadsheet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { nombreSeguro } from '@/components/Exportar'
import { cn } from '@/lib/utils'
import { libroXlsx, XLSX_MIME, type Hoja } from '@/lib/xlsx'

// Botón "Excel": arma el .xlsx al hacer clic con las filas que ya están en pantalla (tabla completa, con
// los filtros aplicados). Este archivo es el mismo en las tres pantallas de CFDI.
// `nombre` sin extensión: se agrega .xlsx.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function BotonExcel({ nombre, hojas, disabled, className }: { nombre: string; hojas: () => Hoja<any>[]; disabled?: boolean; className?: string }) {
  const descargar = () => {
    const bytes = libroXlsx(hojas())
    const href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: XLSX_MIME }))
    const a = document.createElement('a')
    a.href = href; a.download = nombreSeguro(`${nombre}.xlsx`)
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(href), 1000)
  }
  return (
    <Button type="button" variant="outline" size="sm" className={cn('h-8 gap-1.5 border-slate-200 print:hidden', className)} disabled={disabled} onClick={descargar} title="Descargar la tabla completa en Excel">
      <FileSpreadsheet className="w-3.5 h-3.5" />Excel
    </Button>
  )
}

// Encabezado del libro: título, filtros y fecha de generación.
export const encabezadoLibro = (titulo: string, filtros?: string) =>
  [titulo, filtros || 'Sin filtros', `Generado el ${new Date().toLocaleString('es-MX', { dateStyle: 'long', timeStyle: 'short' })}`]
export const hoy = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
