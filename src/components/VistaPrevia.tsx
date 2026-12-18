import { useState } from 'react'
import { ExternalLink, FileCode2, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { abrirVistaPrevia, type FormatoBorrador } from '@/lib/cfdi'

// "Vista previa PDF" y "XML" del complemento: el borrador sellado sin timbrar, en otra pestaña. Nunca timbra.
export function BotonesVistaPrevia({ obtener, nombre, disabled, title }: {
  obtener: (formato: FormatoBorrador) => Promise<Blob>; nombre: (formato: FormatoBorrador) => string; disabled?: boolean; title?: string
}) {
  const [cargando, setCargando] = useState<FormatoBorrador | null>(null)
  const [error, setError] = useState('')
  const ver = async (f: FormatoBorrador) => {
    setCargando(f); setError('')
    try { await abrirVistaPrevia(() => obtener(f), nombre(f)) }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo generar la vista previa.') }
    finally { setCargando(null) }
  }
  const off = disabled || !!cargando
  return (
    <>
      {error && <p role="alert" data-error-vista-previa className="text-xs text-red-700 mr-auto max-w-md">{error}</p>}
      <Button variant="outline" className="h-10 gap-1.5 border-slate-200" disabled={off} onClick={() => void ver('pdf')} title={title ?? 'PDF de cómo quedaría, sin timbrar'}>
        {cargando === 'pdf' ? <Loader2 className="w-4 h-4 animate-spin" /> : <ExternalLink className="w-4 h-4" />}Vista previa PDF
      </Button>
      <Button variant="outline" className="h-10 gap-1.5 border-slate-200" disabled={off} onClick={() => void ver('xml')} title={title ?? 'XML de cómo quedaría, sin timbrar (sin sello del SAT)'}>
        {cargando === 'xml' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileCode2 className="w-4 h-4" />}Vista previa XML
      </Button>
    </>
  )
}
