# LanQin 官方 React 组件库

在开发包运行 `pnpm dev`，点击右上角「官方组件库」。选择一个位置，例如 `front.reader`，点击「复制示例」，用复制的代码替换 `src/themes/ink/index.tsx` 即可预览。基础控件示例只导出一个普通组件，须自行放在主题视图中。提交到邮箱仓库前，把组件和注册入口拆成两个文件，如下例所示，避免违反 React Fast Refresh 检查。

导入路径为 `@lanqin/theme-ui`，是项目内置的源码模块，不需要从 npm 下载。主题作者不必重新连接 API，也不应该读取凭据。

## 组合桌面外壳、阅读分栏和邮件详情

**`src/themes/ink/views.tsx`**：桌面由侧栏和主内容组成。进入分栏阅读后，列表在左、阅读区在右；打开邮件后，正文与附件由宿主提供。

```tsx
import {
  AttachmentList,
  MailboxContent,
  MailSidebar,
  MailToolbar,
  MessageBody,
  MessageList,
  MessageReader,
  SearchBar,
} from "@lanqin/theme-ui"

export function Desktop() {
  return (
    <div className="flex h-full w-full">
      <MailSidebar className="w-56 shrink-0" />
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b p-3">
          <MailToolbar />
          <SearchBar />
        </header>
        <MailboxContent />
      </section>
    </div>
  )
}

export function Reader() {
  return (
    <section className="grid min-h-0 flex-1 grid-cols-[36%_minmax(0,1fr)] gap-3">
      <MessageList className="min-h-0 overflow-hidden" />
      <MessageReader className="min-h-0 overflow-hidden rounded-lg border" />
    </section>
  )
}

export function Detail() {
  return (
    <article>
      <MessageBody />
      <AttachmentList />
    </article>
  )
}
```

**`src/themes/ink/index.tsx`**：把组件引用注册到对应位置。本例是独立的前台主题，不需要额外样式。

```tsx
import { defineTheme } from "@lanqin/theme-sdk"
import { Desktop, Detail, Reader } from "./views"

const desk = defineTheme({
  id: "my-desk",
  name: "My Desk",
  version: "1.0.0",
  front: { desktop: Desktop, reader: Reader, messageDetail: Detail },
})

export default desk
```

**为什么不能在 desktop 里直接放 MessageList？** 宿主先根据权限、当前视图和个人偏好决定显示收件箱、个人中心、发送队列或其他内容，MailboxContent 承接这个结果。只有进入分栏阅读模式才调用 reader。每个业务组件只能访问最近一层视图的插槽，放错位置会触发错误边界。普通 React props 的写法也保留；不要同时渲染一个插槽的组件和原始 props。

除另有说明外，业务组件不传 className 时直接渲染宿主节点，传入 className 时增加一层 div，不修改宿主节点。没有内容或无权操作时不生成空容器。组件不是授权机制，数据和操作权限仍由服务端判定。

## 业务组件速查

| 注册位置 | 可用组件 | 说明 |
| --- | --- | --- |
| front.desktop | MailSidebar、MailToolbar、SearchBar、MailboxContent | 完整侧栏、工具条、搜索框和主内容。个人中心复用 desktop，此时不会提供邮箱搜索等操作。 |
| front.desktop | MailIdentity、PrimaryFolders、MailNavigation | 分拆式导航。MailIdentity 含用户菜单、邮箱切换等；PrimaryFolders 是常用文件夹，MailNavigation 包含其余入口，在个人中心包含个人设置导航和退出。 |
| front.desktop | UserMenu、MailboxSwitcher、ComposeButton、ThemeToggle、NavigationMenu | 单独取用用户菜单、邮箱切换、写信入口、深浅色切换、导航抽屉。UserMenu 已含语言和深浅色控制，通常不需要再放 ThemeToggle。写信编辑器由宿主打开，不能用主题自行绕过发送权限。 |
| front.desktop | FolderList、ExternalAccounts、LabelList | 完整文件夹组、外部邮箱组、标签组。替代已有组合时保留外部/共享邮箱及个人中心入口，注意独立滚动区域。 |
| front.reader | MessageList、MessageReader | 桌面分栏列表和阅读区，包含原有分页、选择和阅读交互。 |
| front.messageItem | MessageItemContent | 单行原始内容及操作。可从 props 读取 active、compact、unread，保留行的选择、星标和上下文菜单。 |
| front.messageDetail | MessageBody、AttachmentList | 桌面、紧凑视图和手机共用。正文复用沙箱与翻译逻辑，附件复用原有预览、下载和无权提示。没有附件时不显示列表。 |
| front.login | LoginBrand、LoginForm、LoginFooter | 登录品牌、宿主登录表单和页脚。保留整份表单，不替换输入或截获提交。 |
| front.register | RegisterBrand、RegisterForm、RegisterFooter | 注册品牌、宿主注册表单或关闭注册提示、页脚。 |
| front.mobileDock | MobileMenu、MobileFolders、MobileCompose | 导航抽屉、常用文件夹和写信按钮。进入邮件详情时宿主隐藏底栏。 |
| admin.Shell | AdminBrand、AdminAccount、AdminLanguage、AdminSignOut、AdminNavigation、AdminContent | 品牌、账户、语言、退出、过滤后的路由和页面。AdminNavigation 自带 nav 和路由链接，className 作用于 nav。 |
| admin.Overview | AdminMetrics、AdminStatus、AdminSetup、AdminDomains、AdminRuntime | 指标、服务状态、配置引导、域名和运行信息，使用宿主提供的内容。 |

`front.senderAvatar` 单独接收 `name` 和 `unread`，不包含业务组件；用本地首字符等信息生成头像，不向外部服务发送用户数据。`front.iconNavigation` 是布尔选项，不是组件。启用图标导航时请保留 `quickCompose` 和窄屏的 `navigationMenu`。

ThemeToggle 的 className 作用于按钮；在预览中不可点击。业务组件真实行为需在集成后的测试实例验证。独立开发包只使用合成样本，不访问真实邮件服务。

## 通用 UI

- 表单：Button、Input、Label、Checkbox、Textarea、Switch、LanguageSelector。
- 结构：Card、CardHeader、CardTitle、CardContent、CardFooter、Separator、ScrollArea。
- 信息：Badge、Avatar、AvatarFallback、Skeleton。
- 选择器：Select、SelectTrigger、SelectValue、SelectContent、SelectItem。
- 下拉菜单：DropdownMenu、DropdownMenuTrigger、DropdownMenuContent、DropdownMenuItem、DropdownMenuSeparator。
- 提示：TooltipProvider、Tooltip、TooltipTrigger、TooltipContent。

另有 cn 合并样式类。请用 @lanqin/theme-sdk 的 useTheme、useThemeText 读取当前主题环境与翻译；不要把邮件主题、正文、文件名或地址当成界面词条翻译。
