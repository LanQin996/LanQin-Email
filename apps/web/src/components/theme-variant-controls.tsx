import { useId } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { ThemePackageAppearance } from "@/lib/api-types"
import { uiText, useLanguage } from "@/lib/language"
import { choices, frontManifest, type FrontVariants } from "@/themes/front-variants"

const labels = {
  navigation: "桌面导航",
  messageList: "列表样式",
  avatars: "发件人头像",
  density: "列表密度",
  mobileNavigation: "手机导航",
} satisfies Record<keyof FrontVariants, string>

const optionLabels = {
  sidebar: "左侧栏",
  top: "顶部栏",
  rail: "图标栏",
  cards: "卡片式",
  divided: "分隔行",
  initials: "首字头像",
  none: "无头像",
  compact: "紧凑",
  comfortable: "宽松",
  header: "顶部栏",
  dock: "底部栏",
} satisfies Record<NonNullable<FrontVariants[keyof FrontVariants]>, string>

type Props = {
  layout: string
  appearance?: ThemePackageAppearance
  value: FrontVariants
  onChange: (next: FrontVariants, key?: keyof FrontVariants) => void
}

export function ThemeVariantControls({ layout, appearance, value, onChange }: Props) {
  useLanguage()
  const prefix = useId()
  const json = JSON.stringify(frontManifest(layout, value, appearance), null, 2)
  return (
    <div className="min-w-0 space-y-3 rounded-lg border p-3" data-lanqin-i18n-ignore>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {(Object.keys(choices) as (keyof FrontVariants)[]).map((key) => (
          <div key={key} className="min-w-0 space-y-2">
            <Label htmlFor={prefix + key}>{uiText(labels[key])}</Label>
            <Select
              value={value[key] ?? "default"}
              onValueChange={(selected) => {
                const next = { ...value }
                if (selected === "default") delete next[key]
                else if ((choices[key] as readonly string[]).includes(selected)) {
                  onChange({ ...next, [key]: selected }, key)
                  return
                }
                onChange(next, key)
              }}
            >
              <SelectTrigger id={prefix + key}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent data-lanqin-i18n-ignore>
                <SelectItem value="default">{uiText("模板默认")}</SelectItem>
                {choices[key].map((option) => (
                  <SelectItem key={option} value={option}>
                    {uiText(optionLabels[option])}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" asChild className="h-auto whitespace-normal">
          <a
            download="theme.json"
            href={`data:application/json;charset=utf-8,${encodeURIComponent(json)}`}
          >
            {uiText("下载前台配置")}
          </a>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => onChange(appearance?.variants ?? {})}
        >
          {uiText("恢复原配置")}
        </Button>
      </div>
    </div>
  )
}
