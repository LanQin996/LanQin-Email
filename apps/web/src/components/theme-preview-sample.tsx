import * as React from "react"
import type { ImperativePanelHandle } from "react-resizable-panels"
import {
  Archive,
  FileText,
  Inbox,
  PanelLeft,
  PencilLine,
  RefreshCcw,
  Send,
  SlidersHorizontal,
  Star,
} from "lucide-react"
import { BrandMark } from "@/components/site-brand"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Card } from "@/components/ui/card"
import { SidebarProvider } from "@/components/ui/sidebar"
import { uiText, useLanguage } from "@/lib/language"
import { nativeThemes } from "@/themes/native"
import { FrontAuthLayout } from "@/themes/layouts/front/front-auth-layout"
import { cn } from "@/lib/utils"
import { themeName, type LayoutSurface } from "@/themes/layouts/catalog"

type Sample = {
  registry?: typeof nativeThemes
  id: string
  surface: LayoutSurface
  page: string
  mobile: boolean
}

const address = "demo@example.test"
const brand = (
  <strong className="flex items-center gap-2">
    <BrandMark />
    LanQin Email
  </strong>
)

export function ThemePreviewSample(props: Sample) {
  if (props.surface === "admin") return <AdminSample {...props} />
  if (props.page === "login" || props.page === "register") {
    return (
      <FrontAuthLayout
        page={props.page}
        layoutId={props.id}
        brand={brand}
        template={props.registry?.front(props.id)}
      >
        <div className="space-y-5">
          <strong className="text-xl">{uiText(props.page === "login" ? "登录" : "注册")}</strong>
          <Fields />
          <Button className="w-full">{uiText(props.page === "login" ? "登录" : "注册")}</Button>
        </div>
      </FrontAuthLayout>
    )
  }
  return <FrontSample {...props} />
}

function Fields() {
  return (
    <div className="space-y-4">
      <div>
        {uiText("邮箱")}
        <div className="mt-2 rounded-md border border-input p-2">{address}</div>
      </div>
      <div>
        {uiText("密码")}
        <div className="mt-2 rounded-md border border-input p-2">{"•".repeat(8)}</div>
      </div>
    </div>
  )
}

// This preview is also shipped in the standalone studio, without the mail API.
function SampleAvatar({ name, unread }: { name: string; unread: boolean }) {
  return (
    <span className="relative shrink-0" aria-hidden data-lanqin-i18n-ignore>
      <Avatar className="size-8">
        <AvatarFallback className="text-sm font-semibold">{name[0]}</AvatarFallback>
      </Avatar>
      {unread && (
        <span className="absolute -right-0.5 top-0 size-2.5 rounded-full border-2 border-background bg-primary" />
      )}
    </span>
  )
}

function FrontSample({ id, mobile, page, registry = nativeThemes }: Sample) {
  const ref = React.useRef<ImperativePanelHandle>(null)
  const template = registry.front(id)
  const {
    desktop: Desktop,
    reader: Reader,
    mobileDock: MobileDock,
    iconNavigation,
    senderAvatar: SenderAvatar = SampleAvatar,
    messageItem: Item,
    messageDetail: Detail,
  } = template
  const profile = page === "profile"
  const identity = (
    <>
      <span className="rounded-full bg-primary p-2 text-primary-foreground">
        {address[0].toUpperCase()}
      </span>
      {address}
    </>
  )
  const compose = (
    <Button>
      <PencilLine />
      {uiText("写邮件")}
    </Button>
  )
  const search = (
    <div className="w-full max-w-72 rounded-md border border-input bg-background px-3 py-2 text-sm text-muted-foreground">
      {uiText("搜索邮件")}
    </div>
  )
  const primary = ["收件箱", "已发送", "草稿箱", "归档"].map((title, i) => (
    <Button key={title} variant={i ? "ghost" : "secondary"} className="justify-start">
      {!i && <Inbox />}
      {uiText(title)}
    </Button>
  ))
  const shortcuts = (
    <div className={mobile ? "flex flex-1 justify-around" : "flex flex-col gap-3"}>
      {[Inbox, Send, FileText, Archive].map((Icon, i) => (
        <Button
          key={i}
          variant={i ? "ghost" : "secondary"}
          className="size-10 rounded-full"
          size="icon"
        >
          <Icon />
        </Button>
      ))}
    </div>
  )
  const quickCompose = (
    <Button size="icon" className="size-10 rounded-full">
      <PencilLine />
    </Button>
  )
  const navigation = (
    <div className="flex flex-col gap-2 p-3 text-sm">
      <div className="flex items-center gap-2 py-2">
        <Star className="size-4" />
        {uiText("星标邮件")}
      </div>
      <div>{uiText("回收站")}</div>
    </div>
  )
  const details = (
    <Card className="m-5 max-w-lg space-y-6 p-6">
      <strong>{uiText("个人中心")}</strong>
      <Fields />
    </Card>
  )
  const list = (
    <div className="text-sm">
      <div className="flex h-14 items-center gap-2 border-b px-5 font-semibold">
        <Inbox className="size-4" />
        {uiText("收件箱")}
      </div>
      {["例会时间确认", "本周进展", "项目计划", "示例邮件"].map((title, i) => (
        <Item key={title} active={i === 0 && !mobile} compact={mobile} unread={i < 2}>
          <div
            className={cn(
              "flex gap-3 border-b",
              mobile ? "p-3" : "p-4",
              !i && !mobile && "bg-accent"
            )}
          >
            <SenderAvatar name={["Alex", "Morgan", "Kai", "Sam"][i]} unread={i < 2} />
            <div className="min-w-0 flex-1">
              <div className="flex justify-between">
                <strong>{["Alex", "Morgan", "Kai", "Sam"][i]}</strong>
                <span className="text-xs text-muted-foreground">{10 - i}:30</span>
              </div>
              <div className="mt-2 font-medium">{uiText(title)}</div>
              <div className="mt-1 truncate text-xs text-muted-foreground">
                {uiText(i ? "示例邮件" : "下周的例会安排在周三上午十点。")}
              </div>
            </div>
          </div>
        </Item>
      ))}
    </div>
  )
  const body = <p>{uiText("下周的例会安排在周三上午十点。")}</p>
  const attachments = (
    <div className="rounded-lg border p-3 text-sm">
      {uiText("附件")} · {"agenda.pdf"}
    </div>
  )
  const reader = (
    <div className="space-y-6 p-6">
      <strong className="text-xl">{uiText("例会时间确认")}</strong>
      <div className="flex items-center gap-3 rounded-lg border bg-muted/30 p-4">
        {"Alex · alex@example.test"}
      </div>
      {Detail ? (
        <Detail body={body} attachments={attachments} />
      ) : (
        <>
          {body}
          {attachments}
        </>
      )}
    </div>
  )
  if (mobile && MobileDock && !profile) {
    return (
      <div className="flex h-svh flex-col">
        <div className="border-b p-3">{search}</div>
        <div className="min-h-0 flex-1 overflow-hidden">{list}</div>
        <MobileDock menu={<PanelLeft />} folders={shortcuts} compose={quickCompose} />
      </div>
    )
  }
  if (mobile)
    return profile ? (
      details
    ) : (
      <>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3">
          <PanelLeft />
          {uiText("收件箱")}
          {compose}
          {search}
        </div>
        {list}
      </>
    )
  return (
    <SidebarProvider previewMobile={false} className="h-svh">
      <Desktop
        preview
        sidebarPanelRef={ref}
        onSidebarToggle={() => {}}
        identity={
          <>
            {identity}
            {!profile && !iconNavigation && compose}
          </>
        }
        userMenu={identity}
        mailboxSwitcher={!profile && <Badge variant="outline">{address}</Badge>}
        composeButton={!profile && compose}
        folderList={
          !profile && (
            <div className="flex flex-col">
              {primary}
              {navigation}
            </div>
          )
        }
        externalAccounts={!profile && <div className="p-2">{uiText("外部邮箱")}</div>}
        labelList={!profile && <div className="p-2">{uiText("标签")}</div>}
        navigationMenu={!profile && <PanelLeft />}
        primaryNavigation={
          profile ? undefined : iconNavigation ? (
            shortcuts
          ) : (
            <div className="flex gap-1">{primary}</div>
          )
        }
        quickCompose={quickCompose}
        navigation={navigation}
        sidebar={
          <div className="flex h-full flex-col gap-2 bg-sidebar p-3 text-sm text-sidebar-foreground">
            <div className="flex flex-wrap items-center gap-2">{identity}</div>
            {!profile && (
              <>
                {compose}
                {primary}
              </>
            )}
            {navigation}
          </div>
        }
        toolbar={
          profile ? (
            <strong>{uiText("个人中心")}</strong>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="icon" variant="ghost" aria-label={uiText("刷新邮件")}>
                <RefreshCcw />
              </Button>
              <Button size="sm" variant="outline">
                <SlidersHorizontal />
                {uiText("全部邮件")}
              </Button>
            </div>
          )
        }
        search={!profile && search}
        content={profile ? details : <Reader preview list={list} reader={reader} />}
      />
    </SidebarProvider>
  )
}

function AdminSample({ id, page, mobile, registry = nativeThemes }: Sample) {
  const [language] = useLanguage()
  const name = registry.catalog.find((theme) => theme.id === id)?.name ?? "经典主题"
  const { Shell, Overview } = registry.admin(id)
  const links = ["概览", "用户", "域名", "邮箱账号", "系统设置"].map((label, i) => ({
    key: String(i),
    href: "#",
    label: uiText(label),
    icon: <PanelLeft className="size-4" />,
  }))
  const activeKey = page === "overview" ? "0" : "4"
  const metrics = ["用户", "域名", "邮箱账号", "示例邮件"].map((label, i) => (
    <Card key={label} className="p-5">
      {uiText(label)}
      <div className="mt-3 text-2xl font-bold">{[12, 3, 24, 168][i]}</div>
    </Card>
  ))
  const panel = (label: string) => (
    <Card className="space-y-4 p-5">
      <strong>{uiText(label)}</strong>
      {["example.test", "example.org", "example.net"].map((text) => (
        <div className="border-t pt-3" key={text}>
          {text}
        </div>
      ))}
    </Card>
  )
  return (
    <Shell
      previewMobile={mobile}
      brand={brand}
      brandLabel="LanQin Email"
      account={address}
      accountLabel={address}
      compactLanguage={<span>{language}</span>}
      sidebarLanguage={<span>{language}</span>}
      signOut={<Button variant="outline">{uiText("退出登录")}</Button>}
      navigationLabel={uiText("系统设置")}
      openNavigationLabel={uiText("打开导航")}
      currentLabel={links[Number(activeKey)].label}
      activeKey={activeKey}
      links={links}
    >
      <div className="space-y-6 p-6">
        <strong className="text-2xl">{links[Number(activeKey)].label}</strong>
        {page === "overview" ? (
          <Overview
            metrics={metrics}
            status={panel("域名")}
            setup={panel("邮箱账号")}
            domains={null}
            runtime={null}
          />
        ) : (
          <Card className="space-y-4 p-6">
            <strong>{uiText("主题中心")}</strong>
            {["用户前台", "管理后台"].map((label) => (
              <div className="rounded-md border p-5" key={label}>
                {uiText(label)} ·{" "}
                {label === "管理后台" ? themeName(name, language) : uiText("经典主题")}
              </div>
            ))}
            <Button>{uiText("应用主题")}</Button>
          </Card>
        )}
      </div>
    </Shell>
  )
}
