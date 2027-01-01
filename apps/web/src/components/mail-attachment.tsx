import * as React from "react"
import { Download, Eye, Paperclip } from "lucide-react"
import { Button } from "@/components/ui/button"
import { translateUiText, useLanguage } from "@/lib/language"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { PdfPreview } from "@/components/pdf-preview"

const MAX_PREVIEW_BYTES = 25 * 1024 * 1024
const tooLargeMessage = "附件超过 25 MB，请下载后查看。"
const imageError = "图片无法预览，请下载后查看。"

async function readPreview(response: Response) {
  if (Number(response.headers.get("Content-Length")) > MAX_PREVIEW_BYTES) {
    await response.body?.cancel()
    throw new Error(tooLargeMessage)
  }
  if (!response.body) throw new Error()
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_PREVIEW_BYTES) {
        await reader.cancel()
        throw new Error(tooLargeMessage)
      }
      chunks.push(value)
    }
    return new Blob(chunks)
  } finally {
    reader.releaseLock()
  }
}

function isImageCandidate(mime: string, filename: string) {
  if (/^image\/(png|x-png|jpe?g|pjpeg|gif|webp|bmp)$/.test(mime)) return true
  // Both local mail and IMAP can report an unspecified type as octet-stream.
  const generic = !mime || mime === "application/octet-stream" || mime === "binary/octet-stream"
  return generic && /\.(png|jpe?g|gif|webp|bmp)$/i.test(filename.trimEnd())
}

async function detectImageMime(blob: Blob) {
  const header = String.fromCharCode(...new Uint8Array(await blob.slice(0, 12).arrayBuffer()))
  if (header.startsWith("\x89PNG\r\n\x1a\n")) return "image/png"
  if (header.startsWith("\xff\xd8\xff")) return "image/jpeg"
  if (header.startsWith("GIF87a") || header.startsWith("GIF89a")) return "image/gif"
  if (header.startsWith("RIFF") && header.slice(8) === "WEBP") return "image/webp"
  if (header.startsWith("BM")) return "image/bmp"
  return ""
}

interface MailAttachmentProps {
  filename: string
  contentType: string
  sizeBytes: number
  sizeLabel: string
  href: string
  allowed: boolean
}

const PreviewContext = React.createContext<((href: string) => void) | null>(null)

// The reader switches between separate mobile and desktop trees on rotation.
// Keep only the selection here and recheck it against the current message.
export function AttachmentPreviewScope({
  items,
  children,
}: {
  items: MailAttachmentProps[]
  children: React.ReactNode
}) {
  const [href, select] = React.useState("")
  const selected = href
    ? items.find(
        (item) =>
          item.href === href &&
          item.allowed &&
          !(item.sizeBytes > MAX_PREVIEW_BYTES) &&
          previewType(item)
      )
    : undefined
  React.useEffect(() => {
    if (!selected) select("")
  }, [selected])
  return (
    <PreviewContext.Provider value={select}>
      {children}
      {selected && (
        <PreviewDialog key={href + selected.contentType} {...selected} close={() => select("")} />
      )}
    </PreviewContext.Provider>
  )
}

export function MailAttachment(props: MailAttachmentProps) {
  const select = React.useContext(PreviewContext)
  if (!select)
    return (
      <AttachmentPreviewScope items={[props]}>
        <AttachmentRow {...props} />
      </AttachmentPreviewScope>
    )
  return <AttachmentRow {...props} />
}

function previewType({ contentType = "", filename }: MailAttachmentProps) {
  const mime = contentType.split(";")[0].trim().toLowerCase()
  const isPdf =
    mime === "application/pdf" ||
    ((!mime || mime === "application/octet-stream" || mime === "binary/octet-stream") &&
      /\.pdf$/i.test(filename.trimEnd()))
  return isPdf ? "pdf" : isImageCandidate(mime, filename) ? "image" : null
}

function usePreview(href: string, isPdf: boolean) {
  const [url, setUrl] = React.useState("")
  const [pdf, setPdf] = React.useState<Blob>()
  const [error, setError] = React.useState("")
  React.useEffect(() => {
    const controller = new AbortController()
    let objectUrl = ""
    setUrl("")
    setError("")
    void (async () => {
      try {
        const response = await fetch(href, {
          credentials: "same-origin",
          mode: "same-origin",
          redirect: "error",
          signal: controller.signal,
        })
        if (!response.ok) throw new Error("附件加载失败，请检查访问权限或稍后重试。")
        const blob = await readPreview(response)
        if (isPdf) {
          if ((await blob.slice(0, 5).text()) !== "%PDF-")
            throw new Error("文件不是有效的 PDF，请下载后检查。")
          if (!controller.signal.aborted) setPdf(blob)
          return
        }
        const previewMime = await detectImageMime(blob)
        if (!previewMime) throw new Error(imageError)
        const { imageSize } = await import("image-size")
        const bytes = new Uint8Array(await blob.arrayBuffer())
        let dimensions
        try {
          dimensions = imageSize(bytes)
        } catch {
          throw new Error(imageError)
        }
        if (!dimensions.width || !dimensions.height) throw new Error(imageError)
        const { width, height } = dimensions
        if (width > 16384 || height > 16384 || width * height > 16_000_000)
          throw new Error("图片尺寸过大，请下载后查看。")
        if (controller.signal.aborted) return
        // Force an allow-listed MIME type; never render attachment HTML or SVG.
        objectUrl = URL.createObjectURL(new Blob([blob], { type: previewMime }))
        setUrl(objectUrl)
      } catch (cause) {
        if (!controller.signal.aborted) {
          const knownErrors = [
            "附件加载失败，请检查访问权限或稍后重试。",
            tooLargeMessage,
            "文件不是有效的 PDF，请下载后检查。",
            imageError,
            "图片尺寸过大，请下载后查看。",
          ]
          setError(
            cause instanceof Error && knownErrors.includes(cause.message)
              ? cause.message
              : "附件加载失败，请稍后重试。"
          )
        }
      }
    })()
    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [href, isPdf])
  return { url, pdf, error, setError }
}

function AttachmentRow(props: MailAttachmentProps) {
  const { filename, href, allowed, sizeBytes, sizeLabel } = props
  const select = React.useContext(PreviewContext)!
  const [language] = useLanguage()
  const t = (value: string) => translateUiText(value, language)
  const previewable = previewType(props)
  const tooLarge = sizeBytes > MAX_PREVIEW_BYTES

  return (
    <div
      data-lanqin-i18n-ignore
      className="flex flex-wrap items-center gap-3 rounded-md border p-3 text-sm"
    >
      <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        {allowed && previewable && !tooLarge ? (
          <Button
            type="button"
            variant="link"
            className="block h-auto max-w-full truncate p-0 text-left font-normal"
            title={filename}
            onClick={() => select(href)}
          >
            {filename}
          </Button>
        ) : (
          <div className="truncate" title={filename}>
            {filename}
          </div>
        )}
        <div className="text-xs text-muted-foreground">
          {sizeLabel}
          {" · "}
          {t(
            !allowed
              ? "无附件访问权限"
              : tooLarge
                ? "超过 25 MB，请下载查看"
                : !previewable
                  ? "此格式暂不支持在线预览"
                  : "支持预览"
          )}
        </div>
      </div>
      {allowed && (
        <div className="flex shrink-0 gap-2">
          {previewable && !tooLarge && (
            <Button variant="outline" size="sm" onClick={() => select(href)}>
              <Eye className="h-4 w-4" />
              {t("预览")}
            </Button>
          )}
          <Button variant="outline" size="sm" asChild>
            <a href={href} download={filename}>
              <Download className="h-4 w-4" />
              {t("下载")}
            </a>
          </Button>
        </div>
      )}
    </div>
  )
}

function PreviewDialog(props: MailAttachmentProps & { close: () => void }) {
  const { filename, href, close } = props
  const [language] = useLanguage()
  const t = (value: string) => translateUiText(value, language)
  const { url, pdf, error, setError } = usePreview(href, previewType(props) === "pdf")
  const opener = React.useRef(document.activeElement)
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        onCloseAutoFocus={(event) => {
          const target = opener.current
          if (target instanceof HTMLElement && target.isConnected) {
            event.preventDefault()
            target.focus()
          }
        }}
        data-lanqin-i18n-ignore
        aria-describedby={undefined}
        closeLabel={t("关闭")}
        className="flex h-[92dvh] w-[95vw] max-w-5xl flex-col gap-2 p-3 sm:gap-4 sm:p-5"
      >
        <DialogHeader className="min-w-0 pr-6">
          <DialogTitle className="truncate text-base" title={filename}>
            {filename}
          </DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-auto rounded-md border bg-muted/30">
          {error ? (
            <p role="alert" className="p-6 text-sm">
              {t(error)}
            </p>
          ) : pdf ? (
            <PdfPreview file={pdf} />
          ) : !url ? (
            <p role="status" className="p-6 text-sm text-muted-foreground">
              {t("正在加载附件…")}
            </p>
          ) : (
            <img
              src={url}
              alt={filename}
              className="mx-auto max-h-full max-w-full object-contain"
              onError={() => setError("图片无法预览，请下载后查看。")}
            />
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">
            {t("无法显示或浏览器不支持预览？可下载后查看。")}
          </p>
          <Button variant="outline" size="sm" asChild>
            <a href={href} download={filename}>
              {t("下载附件")}
            </a>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
