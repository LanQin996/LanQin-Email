import * as React from "react"
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist"
import { ChevronLeft, ChevronRight, LockKeyhole, Minus, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { PasswordInput } from "@/components/ui/password-input"
import { translateUiText, useLanguage } from "@/lib/language"

const maxPixels = 4_000_000
const maxSide = 4096
const renderError = "PDF 页面无法显示，请下载后查看。"

type PasswordRequest = {
  incorrect: boolean
  update: (password: string) => void
}

export function PdfPreview({ file }: { file: Blob }) {
  const [language] = useLanguage()
  const t = (text: string) => translateUiText(text, language)
  const [pdf, setPdf] = React.useState<PDFDocumentProxy>()
  const [page, setPage] = React.useState(1)
  const [zoom, setZoom] = React.useState(1)
  const [error, setError] = React.useState("")
  const [busy, setBusy] = React.useState(true)
  const [prompt, setPrompt] = React.useState<PasswordRequest>()
  const inputId = React.useId()
  const passwordInput = React.useRef<HTMLInputElement>(null)
  const container = React.useRef<HTMLDivElement>(null)
  const [width, setWidth] = React.useState(0)

  React.useEffect(() => {
    const box = container.current!
    const observer = new ResizeObserver(() => setWidth(box.clientWidth))
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  React.useEffect(() => {
    let disposed = false
    let task: PDFDocumentLoadingTask | undefined
    void (async () => {
      try {
        const lib = await import("pdfjs-dist/legacy/build/pdf.mjs")
        if (disposed) return
        const root = new URL(
          import.meta.env.DEV ? "/node_modules/pdfjs-dist/" : `/assets/pdf/${lib.version}/`,
          window.location.origin
        ).href
        lib.GlobalWorkerOptions.workerSrc =
          root + (import.meta.env.DEV ? "legacy/build/pdf.worker.min.mjs" : "worker.js")
        const data = await file.arrayBuffer()
        if (disposed) return
        task = lib.getDocument({
          data,
          cMapUrl: root + "cmaps/",
          standardFontDataUrl: root + "standard_fonts/",
          iccUrl: root + "iccs/",
          wasmUrl: root + "wasm/",
          useWasm: false,
          disableWorkerRendering: true,
          stopAtErrors: true,
          maxImageSize: 16_000_000,
          canvasMaxAreaInBytes: 16_000_000,
          enableXfa: false,
          verbosity: 0,
        })
        task.onPassword = (update: PasswordRequest["update"], reason: number) => {
          if (!disposed) {
            setPrompt({ update, incorrect: reason === lib.PasswordResponses.INCORRECT_PASSWORD })
          }
        }
        const doc = await task.promise
        if (!doc.numPages) throw new Error()
        if (!disposed) setPdf(doc)
      } catch {
        if (!disposed) {
          setPrompt(undefined)
          setError(renderError)
        }
      }
    })()
    return () => {
      disposed = true
      void task?.destroy().catch(() => {})
    }
  }, [file])

  React.useEffect(() => {
    if (prompt) passwordInput.current?.focus()
  }, [prompt])

  function unlock(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = passwordInput.current
    if (!input?.value || !prompt) return
    // Pass the exact value to the pending local worker, never to app state or an API.
    prompt.update(input.value)
    input.value = ""
    setPrompt(undefined)
  }

  React.useEffect(() => {
    const box = container.current
    if (!pdf || !box || !width) return
    let disposed = false
    let render: RenderTask | undefined
    let current: PDFPageProxy | undefined
    // Give each render its own canvas: cancellation of a previous render is asynchronous.
    const canvas = document.createElement("canvas")
    setBusy(true)
    setError("")
    box.scrollTo(0, 0)
    void (async () => {
      try {
        current = await pdf.getPage(page)
        if (disposed) return
        const natural = current.getViewport({ scale: 1 })
        const cssWidth = width * zoom
        const cssHeight = (cssWidth * natural.height) / natural.width
        if (!Number.isFinite(cssHeight) || cssHeight < 1 || cssHeight > 65536) throw new Error()
        const ratio = Math.min(
          window.devicePixelRatio || 1,
          2,
          maxSide / cssWidth,
          maxSide / cssHeight,
          Math.sqrt(maxPixels / (cssWidth * cssHeight))
        )
        const viewport = current.getViewport({ scale: (cssWidth * ratio) / natural.width })
        canvas.width = Math.max(1, Math.floor(viewport.width))
        canvas.height = Math.max(1, Math.floor(viewport.height))
        canvas.style.width = cssWidth + "px"
        canvas.style.maxWidth = "none"
        canvas.style.height = cssHeight + "px"
        render = current.render({ canvas, viewport })
        await render.promise
        if (!disposed) box.replaceChildren(canvas)
      } catch {
        if (!disposed) setError(renderError)
      } finally {
        current?.cleanup()
        if (!disposed) setBusy(false)
      }
    })()
    return () => {
      disposed = true
      render?.cancel()
      canvas.remove()
      canvas.width = canvas.height = 0
    }
  }, [pdf, page, width, zoom])

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      {pdf && (
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-1 border-b bg-background p-1 text-xs tabular-nums">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("上一页")}
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft />
          </Button>
          <span aria-live="polite">
            {page} / {pdf.numPages}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("下一页")}
            disabled={page === pdf.numPages}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("缩小")}
            disabled={zoom <= 1}
            onClick={() => setZoom(zoom - 0.25)}
          >
            <Minus />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={t("适合页宽")}
            onClick={() => setZoom(1)}
          >
            {Math.round(zoom * 100)}%
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("放大")}
            disabled={zoom >= 3}
            onClick={() => setZoom(zoom + 0.25)}
          >
            <Plus />
          </Button>
        </div>
      )}
      {prompt ? (
        <div className="absolute inset-0 flex overflow-auto p-4">
          <form autoComplete="off" onSubmit={unlock} className="m-auto grid w-full max-w-xs gap-3">
            <Label htmlFor={inputId} className="flex items-center gap-2">
              <LockKeyhole className="h-4 w-4" aria-hidden="true" />
              {t("PDF 打开密码")}
            </Label>
            <PasswordInput
              ref={passwordInput}
              id={inputId}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              aria-invalid={prompt.incorrect}
              aria-describedby={prompt.incorrect ? inputId + "-error" : undefined}
            />
            {prompt.incorrect && (
              <p id={inputId + "-error"} role="alert" className="text-sm text-destructive">
                {t("PDF 密码错误，请重试。")}
              </p>
            )}
            <Button type="submit">{t("打开 PDF")}</Button>
          </form>
        </div>
      ) : error ? (
        <p role="alert" className="p-4 text-sm">
          {t(error)}
        </p>
      ) : (
        busy && (
          <p role="status" className="absolute inset-x-0 top-1/2 text-center text-sm">
            {t("正在加载附件…")}
          </p>
        )
      )}
      <div
        ref={container}
        tabIndex={pdf ? 0 : -1}
        aria-hidden={!pdf}
        role="region"
        aria-label={t("PDF 预览")}
        className="min-h-0 flex-1 overflow-auto overscroll-contain"
      />
    </div>
  )
}
