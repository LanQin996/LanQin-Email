import { Button } from "@/components/ui/button"
import { uiText, useLanguage } from "@/lib/language"

// Keep recovery in the entry bundle. Do not display raw errors, import URLs
// or stack traces, and never force a reload of a page with unsaved work.
export function RouteFailure() {
  useLanguage()
  const classic = new URL(window.location.href)
  classic.searchParams.set("layout", "classic")
  return (
    <main className="grid min-h-svh place-items-center bg-background p-6" data-lanqin-i18n-ignore>
      <div className="space-y-5 text-center">
        <h1 role="alert" className="text-xl font-semibold">
          {uiText("页面加载失败")}
        </h1>
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => window.location.reload()}>{uiText("重新加载")}</Button>
          <Button variant="outline" asChild>
            <a href={classic.href}>{uiText("使用经典主题打开")}</a>
          </Button>
          <Button variant="ghost" asChild>
            <a href="/">{uiText("返回首页")}</a>
          </Button>
        </div>
      </div>
    </main>
  )
}
