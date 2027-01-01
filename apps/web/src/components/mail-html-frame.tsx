import * as React from "react"
import { buildMailFrameSrcDoc } from "@/components/mail-content"
import { Button } from "@/components/ui/button"
import { translateUiText, useLanguage } from "@/lib/language"

/**
 * Renders untrusted mail HTML inside a sandboxed iframe.
 *
 * Both the webmail reader and the admin message viewer must use this. Sanitising
 * with DOMPurify alone is not enough: its default allow-list keeps `style`
 * attributes and `<style>` blocks, so a message could position an invisible overlay
 * over the surrounding application chrome. Rendering into an iframe without
 * `allow-scripts` confines both scripts and CSS to the frame.
 */
export function MailHtmlFrame({
  bodyHtml,
  bodyText,
  imageEndpoint,
  blockRemote = false,
  className,
  minHeight = 180,
}: {
  bodyHtml?: string
  bodyText?: string
  imageEndpoint?: string
  blockRemote?: boolean
  className?: string
  minHeight?: number
}) {
  const [language] = useLanguage()
  const plainText = !bodyHtml?.trim()
  const iframeRef = React.useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = React.useState(260)
  const t = (value: string) => translateUiText(value, language)
  const { srcDoc, sources } = React.useMemo(() => {
    const sources: string[] = []
    const srcDoc = buildMailFrameSrcDoc(
      bodyHtml || "",
      bodyText || "",
      language,
      sources,
      blockRemote
    )
    return { srcDoc, sources }
  }, [bodyHtml, bodyText, language, blockRemote])
  const [imageState, setImageState] = React.useState<"idle" | "loading" | "done" | "failed">("idle")
  const request = React.useRef<AbortController>()
  React.useLayoutEffect(() => {
    setImageState("idle")
    const frame = iframeRef.current
    return () => {
      request.current?.abort()
      // Different messages can produce identical srcdoc after URLs become indices.
      frame?.contentDocument?.querySelectorAll("img[data-mail-image]").forEach((img) => {
        img.removeAttribute("src")
      })
    }
  }, [imageEndpoint, srcDoc, sources])

  async function loadImages() {
    const doc = iframeRef.current?.contentDocument
    if (!imageEndpoint || !doc || !sources.length || imageState === "loading") return
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setImageState("loading")
    try {
      const res = await fetch(imageEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        mode: "same-origin",
        redirect: "error",
        credentials: "same-origin",
        signal: controller.signal,
        body: JSON.stringify({ sources: sources.slice(0, 20) }),
      })
      if (!res.ok) throw new Error()
      const data: string[] = await res.json()
      if (controller.signal.aborted) return
      if (doc !== iframeRef.current?.contentDocument) throw new Error()
      let failed = sources.length > data.length
      for (const img of Array.from(
        doc.querySelectorAll<HTMLImageElement>("img[data-mail-image]")
      )) {
        const url = data[Number(img.dataset.mailImage)]
        if (!/^data:image\/(?:png|jpeg|gif|bmp|webp);base64,/.test(url)) {
          failed = true
          continue
        }
        img.addEventListener(
          "error",
          () => {
            if (!controller.signal.aborted) setImageState("failed")
          },
          { once: true }
        )
        img.src = url
      }
      setImageState(failed ? "failed" : "done")
    } catch {
      if (!controller.signal.aborted) setImageState("failed")
    }
  }

  const resize = React.useCallback(() => {
    const frame = iframeRef.current
    const doc = frame?.contentDocument
    if (!frame || !doc) return
    const body = doc.body
    const html = doc.documentElement
    // Measure without the previous viewport height, so collapsing a quote can
    // shrink the frame again instead of leaving a large empty area.
    frame.style.height = "0px"
    const nextHeight = Math.max(
      minHeight,
      Math.ceil(
        Math.max(
          body?.scrollHeight || 0,
          body?.offsetHeight || 0,
          html?.scrollHeight || 0,
          html?.offsetHeight || 0
        )
      )
    )
    frame.style.height = `${nextHeight}px`
    setHeight(nextHeight)
  }, [minHeight])

  // A srcdoc frame does not inherit the app's chosen color scheme reliably.
  // Follow the reader without regenerating the document or touching HTML mail.
  React.useLayoutEffect(() => {
    const frame = iframeRef.current
    if (!frame || !plainText) return
    const sync = () => {
      const doc = frame.contentDocument
      if (!doc?.body) return
      const style = getComputedStyle(frame)
      doc.documentElement.style.colorScheme = style.colorScheme
      doc.body.style.color = style.color
    }
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, { attributeFilter: ["class", "data-lanqin-theme"] })
    frame.addEventListener("load", sync)
    sync()
    return () => {
      frame.removeEventListener("load", sync)
      observer.disconnect()
    }
  }, [plainText, imageEndpoint])

  React.useEffect(() => {
    setHeight(260)
    const frame = iframeRef.current
    if (!frame) return
    let observer: ResizeObserver | undefined
    let observedDocument: Document | null = null
    const timers = [
      window.setTimeout(resize, 0),
      window.setTimeout(resize, 120),
      window.setTimeout(resize, 600),
    ]
    const attach = () => {
      const doc = frame.contentDocument
      if (!doc) return
      observedDocument?.removeEventListener("toggle", resize, true)
      observedDocument = doc
      doc.addEventListener("toggle", resize, true)
      observer?.disconnect()
      // Links open outside the frame; without noreferrer the target would learn the
      // mailbox URL.
      doc.querySelectorAll("a[href]").forEach((link) => {
        link.setAttribute("target", "_blank")
        link.setAttribute("rel", "noopener noreferrer")
      })
      resize()
      if ("ResizeObserver" in window) {
        observer = new ResizeObserver(resize)
        observer.observe(doc.documentElement)
        if (doc.body) observer.observe(doc.body)
      }
      doc
        .querySelectorAll("img")
        .forEach((img) => img.addEventListener("load", resize, { once: true }))
    }
    frame.addEventListener("load", attach)
    // WebKit may have already finished parsing srcdoc before this effect.
    if (frame.contentDocument?.readyState === "complete") attach()
    return () => {
      frame.removeEventListener("load", attach)
      observer?.disconnect()
      observedDocument?.removeEventListener("toggle", resize, true)
      timers.forEach((timer) => window.clearTimeout(timer))
    }
  }, [resize, srcDoc, imageEndpoint, sources])

  return (
    <>
      {imageEndpoint && sources.length > 0 && imageState !== "done" && (
        <div
          data-lanqin-i18n-ignore
          className="flex flex-wrap items-center gap-2 border-b bg-muted/40 p-2 text-xs"
        >
          <span role="status" className="min-w-0 flex-1 basis-48">
            {t(
              imageState === "failed"
                ? "部分图片加载失败或超过限制。"
                : blockRemote
                  ? "通过服务器加载图片仍可能让发件人知道你已打开邮件。"
                  : "HTTP 图片未经加密，加载可能向发件人透露邮件已打开。"
            )}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadImages}
            disabled={imageState === "loading"}
          >
            {t(
              imageState === "loading"
                ? "正在加载图片…"
                : blockRemote
                  ? "仅本次显示图片"
                  : "加载 HTTP 图片"
            )}
          </Button>
        </div>
      )}
      <iframe
        key={imageEndpoint}
        ref={iframeRef}
        data-lanqin-i18n-ignore
        title={translateUiText("邮件正文", language)}
        className={
          className ||
          (plainText ? "block w-full border-0 bg-transparent" : "block w-full border-0 bg-white")
        }
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        srcDoc={srcDoc}
        style={{ height }}
      />
    </>
  )
}
