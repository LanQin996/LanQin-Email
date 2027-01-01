import DOMPurify from "dompurify"
import { translateUiText, type Language } from "@/lib/language"

export type ComposerValue = { text: string; html: string }

export function withPrefix(subject: string, prefix: "Re:" | "Fwd:") {
  const pattern =
    prefix === "Re:"
      ? /^(?:(?:re|回复|答复|回覆)\s*[:：]\s*)+/i
      : /^(?:(?:fwd?|转发|轉寄|轉發)\s*[:：]\s*)+/i
  return `${prefix} ${subject.trim().replace(pattern, "")}`
}

export function quotedComposerValue(headers: string, body: string): ComposerValue {
  const quote = body
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n")
  return {
    text: `\n\n${headers}\n\n${quote}`,
    html: `<p><br></p><blockquote>${plainTextToHtml(headers)}${plainTextToHtml(body)}</blockquote>`,
  }
}

export function plainTextComposerValue(value: string): ComposerValue {
  return { text: value, html: plainTextToHtml(value) }
}

export function htmlComposerValue(value: string): ComposerValue {
  const html = sanitizeComposerHtml(value || "")
  const text = stripHtml(html)
  return { text, html: html || plainTextToHtml(text) }
}

export function plainTextToHtml(value: string) {
  const normalized = value.replace(/\r\n/g, "\n")
  if (!normalized.trim()) return ""
  return sanitizeComposerHtml(
    normalized
      .split(/\n{2,}/)
      .map((paragraph) => `<p>${plainTextToHtmlFragment(paragraph) || "<br>"}</p>`)
      .join("")
  )
}

export function plainTextToHtmlFragment(value: string) {
  return value
    .split("\n")
    .map((line) => escapeHtml(line))
    .join("<br>")
}

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

export function blockRemoteMailContent(message: {
  folder: string
  spamFolder?: boolean
  spamScore?: number
}) {
  return message.folder === "Spam" || !!message.spamFolder || (message.spamScore ?? 0) >= 4
}

// Parse in a document with no browsing context: even detached <img> nodes in
// the live document can start requests before the sanitizer sees the URL.
function prepareMailImages(html: string) {
  const sources: string[] = []
  if (!/<(?:img|source)\b/i.test(html)) return { html, sources }
  const doc = document.implementation.createHTMLDocument("")
  doc.documentElement.innerHTML = html
  doc.querySelectorAll("[data-mail-image], [srcset]").forEach((element) => {
    element.removeAttribute("data-mail-image")
    if (/(?:^|[\s,])http:/i.test(element.getAttribute("srcset") || ""))
      element.removeAttribute("srcset")
  })
  const indices = new Map<string, number>()
  for (const image of Array.from(doc.images)) {
    const src = image.getAttribute("src")?.trim() || ""
    if (src.startsWith("//")) {
      image.setAttribute("src", "https:" + src)
    } else if (/^http:/i.test(src.replace(/[\t\r\n]/g, ""))) {
      image.removeAttribute("srcset")
      image.removeAttribute("src")
      if (!indices.has(src)) {
        indices.set(src, sources.length)
        sources.push(src)
      }
      image.setAttribute("data-mail-image", String(indices.get(src)))
    }
  }
  return {
    html:
      /<(?:html|body|head)[\s>]/i.test(html) || doc.head.childElementCount
        ? doc.documentElement.outerHTML
        : doc.body.innerHTML,
    sources,
  }
}

// Parse suspicious HTML in a detached, inert document. No resource URL may
// reach DOMPurify's parser, the translation heuristic or the visible frame.
export function withoutRemoteContent(html: string, sources?: string[]) {
  const doc = document.implementation.createHTMLDocument("")
  doc.body.innerHTML = html
  doc.body
    .querySelectorAll(
      "style,script,link,meta,base,svg,math,iframe,object,embed,video,audio,source,template,noscript"
    )
    .forEach((node) => node.remove())
  const indices = new Map<string, number>()
  for (const node of Array.from(doc.body.querySelectorAll("*"))) {
    const src = node.tagName === "IMG" ? node.getAttribute("src")?.trim() : undefined
    for (const attr of Array.from(node.attributes)) {
      if (attr.name === "href" && node.tagName === "A") continue
      if (!["alt", "title", "dir", "lang", "colspan", "rowspan"].includes(attr.name)) {
        node.removeAttribute(attr.name)
      }
    }
    // Only the reader needs placeholders. Translation and quotes never get
    // image sources, and the sender cannot choose a placeholder index.
    if (sources && src && /^(?:https?:)?\/\//i.test(src)) {
      if (!indices.has(src)) {
        indices.set(src, sources.length)
        sources.push(src)
      }
      node.setAttribute("data-mail-image", String(indices.get(src)))
    }
  }
  return doc.body.innerHTML
}

export function buildMailFrameSrcDoc(
  bodyHtml: string,
  bodyText: string,
  language: Language = "zh-CN",
  sources?: string[],
  blockRemote = false
) {
  let rawBody: string
  if (!bodyHtml.trim()) {
    rawBody = `<pre>${escapeHtml(bodyText || "")}</pre>`
  } else if (blockRemote) {
    rawBody = withoutRemoteContent(bodyHtml, sources)
  } else {
    const prepared = prepareMailImages(bodyHtml)
    sources?.push(...prepared.sources)
    rawBody = prepared.html
  }
  const sanitized = foldMailQuotes(
    DOMPurify.sanitize(rawBody, {
      ADD_ATTR: [
        "style",
        "type",
        "align",
        "valign",
        "bgcolor",
        "border",
        "cellpadding",
        "cellspacing",
        "width",
        "height",
      ],
      ADD_TAGS: ["html", "head", "body", "style", "center", "font"],
      WHOLE_DOCUMENT: /<html[\s>]/i.test(rawBody) || /<body[\s>]/i.test(rawBody),
    }),
    language
  )
  const policy = blockRemote
    ? `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'none'">`
    : ""
  if (!blockRemote && (/<html[\s>]/i.test(sanitized) || /<body[\s>]/i.test(sanitized))) {
    const hasHead = /<head[\s>]/i.test(sanitized)
    const withBase = hasHead
      ? sanitized.replace(
          /<head([^>]*)>/i,
          `<head$1><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><base target="_blank">${mailFrameBaseStyle()}`
        )
      : sanitized.replace(
          /<html([^>]*)>/i,
          `<html$1><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><base target="_blank">${mailFrameBaseStyle()}</head>`
        )
    return /<!doctype/i.test(withBase) ? withBase : `<!doctype html>${withBase}`
  }
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
${policy}
<meta name="viewport" content="width=device-width, initial-scale=1">
<base target="_blank">
${mailFrameBaseStyle(!bodyHtml.trim())}
</head>
<body>${sanitized}</body>
</html>`
}

const replyDivider =
  /^[-_]{3,}\s*(?:原始邮件|原始郵件|original message|forwarded message)\s*[-_]{3,}$/i
const replyHeaderField =
  /^(from|发件人|寄件者|寄件人|to|收件人|date|sent|发送时间|傳送時間|发送日期|寄件日期|日期|subject|主题|主旨)\s*[:：]\s*\S/i
const replyAttribution = /^(?:on .{5,400} wrote:|.{5,400}(?:写道|寫道)[:：])$/i

function replyFieldKind(value: string) {
  if (/^(from|发件人|寄件者|寄件人)$/i.test(value)) return "from"
  if (/^(to|收件人)$/i.test(value)) return "to"
  if (/^(subject|主题|主旨)$/i.test(value)) return "subject"
  return "date"
}

// Neither an ordinary blockquote nor a separator alone identifies old mail.
function completeReplyHeader(lines: string[], index: number) {
  const first = lines[index]?.trim() || ""
  const divider = replyDivider.test(first)
  const field = first.match(replyHeaderField)
  if (!divider && (!field || replyFieldKind(field[1]) !== "from")) return -1
  const start = index + (divider ? 1 : 0)
  const seen = new Set<string>()
  for (let i = start; i < lines.length && i < start + 12; i++) {
    const line = lines[i].trim()
    if (!line) continue
    const match = line.match(replyHeaderField)
    if (!match) break
    seen.add(replyFieldKind(match[1]))
    if (seen.size === 4) return i
  }
  return -1
}

function foldMailQuotes(html: string, language: Language) {
  const wholeDocument = /<html[\s>]|<body[\s>]/i.test(html)
  const doc = document.implementation.createHTMLDocument("")
  if (wholeDocument) doc.documentElement.innerHTML = html
  else doc.body.innerHTML = html

  const historyText = (node: Element) => {
    const clone = node.cloneNode(true) as Element
    clone.querySelectorAll("br").forEach((br) => br.replaceWith("\n"))
    clone
      .querySelectorAll("p, div, blockquote, pre, li, tr, h1, h2, h3, h4, h5, h6")
      .forEach((child) => child.append("\n"))
    return clone.textContent || ""
  }
  const hasContent = (node: Node) =>
    Boolean(node.textContent?.trim()) ||
    (node instanceof Element &&
      (node.matches("img,table,hr") || Boolean(node.querySelector("img,table,hr"))))
  const hasBefore = (node: Node) => {
    let current: Node | null = node
    while (current && current !== doc.body) {
      for (let sibling = current.previousSibling; sibling; sibling = sibling.previousSibling) {
        if (hasContent(sibling)) return true
      }
      current = current.parentNode
    }
    return false
  }
  const wrap = (nodes: Node[], open = false) => {
    if (!nodes.length) return
    const details = doc.createElement("details")
    details.className = "mail-quoted-history"
    details.open = open
    const summary = doc.createElement("summary")
    summary.textContent = translateUiText("显示 / 隐藏原邮件", language)
    nodes[0].parentNode?.insertBefore(details, nodes[0])
    details.append(summary, ...nodes)
  }

  // Structured Gmail and explicit reply blockquotes can be moved as-is so rich
  // formatting, inline images and nested quotation survive unchanged.
  for (const quote of Array.from(doc.body.querySelectorAll(".gmail_quote, blockquote"))) {
    if (quote.closest("details") || quote.parentElement?.closest("blockquote,.gmail_quote"))
      continue
    const lines = historyText(quote).trim().split(/\r?\n/)
    const gmail =
      quote.classList.contains("gmail_quote") &&
      Boolean(quote.querySelector(".gmail_attr")) &&
      Boolean(quote.querySelector("blockquote")) &&
      replyAttribution.test(historyText(quote.querySelector(".gmail_attr")!).trim())
    const known = completeReplyHeader(lines, 0) >= 0
    if (!known && !gmail) continue
    // A quote-only message must remain visible by default.
    wrap([quote], !hasBefore(quote))
  }

  // A number of clients emit plain reply headers in a single pre/paragraph,
  // followed by quoted lines or separate paragraphs. Only rebuild simple text
  // nodes here (rich DOM is handled by moving it, never serializing it to text).
  for (const element of Array.from(doc.body.querySelectorAll("p,pre"))) {
    if (element.closest("details,blockquote") || element.querySelector(":not(br)")) continue
    const text = historyText(element)
    const lines = text.split(/\r?\n/)
    for (let i = 0; i < lines.length; i++) {
      const end = completeReplyHeader(lines, i)
      const attribution = replyAttribution.test(lines[i].trim())
      if (end < 0 && !attribution) continue
      const prefix = lines.slice(0, i).join("\n").trimEnd()
      const tail = lines.slice(i).join("\n").trimEnd()
      const historyBody = lines.slice(attribution ? i + 1 : end + 1).filter((line) => line.trim())
      // For >-style replies, an unquoted later paragraph may be an inline
      // reply. Keep it visible rather than guessing where a quote ends.
      if (
        (attribution || historyBody.some((line) => line.trimStart().startsWith(">"))) &&
        historyBody.some((line) => !line.trimStart().startsWith(">"))
      )
        continue
      const siblings: Element[] = []
      let next = element.nextElementSibling
      while (
        next &&
        next.tagName === "P" &&
        !next.querySelector(":not(br)") &&
        /^(?:>[^\n]*(?:\n|$))+$/m.test(historyText(next).trim()) &&
        historyText(next)
          .trim()
          .split(/\r?\n/)
          .every((line) => !line.trim() || line.trimStart().startsWith(">"))
      ) {
        siblings.push(next)
        next = next.nextElementSibling
      }
      if (!historyBody.length && !siblings.length) continue
      const history = [tail, ...siblings.map((node) => historyText(node).trim())].join("\n\n")
      const quote = doc.createElement("blockquote")
      quote.innerHTML = plainTextToHtml(history.replace(/^> ?/gm, ""))
      const visibleReply = Boolean(prefix.trim()) || hasBefore(element)
      if (prefix.trim()) {
        element.innerHTML = plainTextToHtmlFragment(prefix)
        element.after(quote)
      } else {
        element.replaceWith(quote)
      }
      siblings.forEach((node) => node.remove())
      wrap([quote], !visibleReply)
      break
    }
  }

  // QQ/NetEase/Outlook frequently use several rich sibling blocks for the
  // original header and message. A complete header at a block boundary plus
  // a preceding reply identifies the historical suffix; move the nodes to
  // retain markup. Do not infer a quote just from a horizontal rule.
  const containers = [doc.body, ...Array.from(doc.body.querySelectorAll("div,section"))]
  for (const container of containers) {
    if (container.closest("details,blockquote,.gmail_quote")) continue
    const children = Array.from(container.children)
    for (let i = 0; i < children.length; i++) {
      const child = children[i]
      if (child.matches("details") || !hasBefore(child)) continue
      const firstLines = historyText(child).trim().split(/\r?\n/)
      const first = firstLines[0]?.trim() || ""
      if (!replyDivider.test(first) && !first.match(/^(?:from|发件人|寄件者|寄件人)\s*[:：]/i))
        continue
      const nodes = Array.from(container.childNodes)
      const tail = nodes.slice(nodes.indexOf(child))
      const combined = tail
        .map((node) => (node instanceof Element ? historyText(node) : node.textContent || ""))
        .join("\n")
        .trim()
        .split(/\r?\n/)
      if (completeReplyHeader(combined, 0) < 0) continue
      // Preserve the entire suffix, including headers, nested rich content
      // and original nodes; do not fold when explicit > markers indicate that
      // later unquoted text might be an interleaved reply.
      const end = completeReplyHeader(combined, 0)
      const quoteLines = combined.slice(end + 1).filter((line) => line.trim())
      if (
        !quoteLines.length ||
        (quoteLines.some((line) => line.trimStart().startsWith(">")) &&
          quoteLines.some((line) => !line.trimStart().startsWith(">")))
      )
        continue
      wrap(tail)
      break
    }
  }
  return wholeDocument ? doc.documentElement.outerHTML : doc.body.innerHTML
}

function mailFrameBaseStyle(plainText = false) {
  return `<style>
  html, body { margin: 0; padding: 0; background: ${plainText ? "transparent" : "#fff"}; color: #111827; }
  body {
    box-sizing: border-box;
    overflow-wrap: anywhere;
    -webkit-text-size-adjust: 100%;
    font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
    font-size: 14px;
    line-height: 1.5;
  }
  *, *::before, *::after { box-sizing: border-box; }
  img { max-width: 100%; height: auto; }
  table { max-width: 100%; }
  pre { white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
  a { color: #2563eb; }
  blockquote { margin: 16px 0; padding-left: 16px; border-left: 3px solid #d1d5db; color: #6b7280; }
  .mail-quoted-history { margin-top: 20px; }
  .mail-quoted-history > summary { cursor: pointer; color: ${plainText ? "inherit" : "#6b7280"}; font-size: 13px; }
</style>`
}

export function sanitizeComposerHtml(value: string) {
  return DOMPurify.sanitize(value || "")
}

export function htmlContainsMeaningfulContent(html: string) {
  return (
    /<(img|hr|table|ul|ol|li|blockquote|pre|div)[\s>]/i.test(html) ||
    stripHtml(html).trim().length > 0
  )
}

export function stripHtml(html: string) {
  const div = document.implementation.createHTMLDocument("").body
  div.innerHTML = DOMPurify.sanitize(prepareMailImages(html).html)
  div.querySelectorAll("br").forEach((node) => node.replaceWith("\n"))
  div
    .querySelectorAll("p, div, blockquote, pre, li, tr, h1, h2, h3, h4, h5, h6")
    .forEach((node) => {
      node.append("\n")
    })
  return (div.textContent || "").trim()
}
