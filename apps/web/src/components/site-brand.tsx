import logo from "@/assets/lanqin.svg"
import { LanguageSelector } from "@/components/language-selector"
import { cn } from "@/lib/utils"

export function BrandMark({ className }: { className?: string }) {
  return <img src={logo} alt="" className={cn("size-8 shrink-0", className)} />
}

export function AuthBrand({ title }: { title?: string }) {
  return (
    <>
      <div className="flex justify-end">
        <LanguageSelector />
      </div>
      <h1 className="inline-flex max-w-full items-center gap-3 align-middle text-3xl font-semibold tracking-tight">
        <BrandMark className="size-11" />
        <span className="min-w-0 [overflow-wrap:anywhere]" data-lanqin-i18n-ignore>
          {title || "LanQin Email"}
        </span>
      </h1>
    </>
  )
}
