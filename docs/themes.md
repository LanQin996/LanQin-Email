# LanQin React 主题开发指南

[English](themes.en.md) · [切换和恢复主题](layouts.md) · [官方组件速查](../apps/web/scripts/theme-starter/COMPONENTS.md) · [类型定义](../apps/web/src/theme-sdk/contract.ts)

本指南用一个可运行的 **My Desk** 主题走完开发流程：桌面使用 36% 宽的邮件列表，手机显示底部导航，后台重排概览。其余视图继承经典主题。主程序继续负责登录、权限、数据请求、收发、附件和正文隔离。

可将审查后的 React 源码内置到 Web 构建，也可生成签名 ZIP。站点默认与个人选择互相独立，安装、切换与恢复见[管理指南](layouts.md)。

## 1. 启动独立开发工程

**社区投稿优先用 [GitHub 模板](https://github.com/LanQin996/LanQin-Email-Theme-Starter/generate)**。在自己的仓库编辑 `src/theme/` 和 `release.json`，按[模板中文说明](https://github.com/LanQin996/LanQin-Email-Theme-Starter/blob/main/README.zh-CN.md)运行预览，并配置发布者签名密钥。正式标签工作流上传 ZIP、公钥和 `manifest.json` 后，向[主题市场](https://github.com/LanQin996/LanQin-Email-Themes)提交 [Issue](https://github.com/LanQin996/LanQin-Email-Themes/issues/new?template=submit-theme.yml) 或 PR。维护者按版本审核，合并不等于上架；新版需重新投稿。模拟发布的清单不能投稿。下面教程使用主仓脚手架的 `src/themes/ink/`，不要混用两个工程的路径和发布命令。

准备 Node.js 24 LTS、pnpm 10.34.10。打包源码时需要系统命令 `tar`。无需启动 Go、数据库或邮件服务。请使用与目标站点匹配的版本。

**从 Release 开始**：下载 `LanQin-React-Theme-Starter-<tag>.zip`（例如 `LanQin-React-Theme-Starter-v1.5.0.zip`），解压后进入含 `package.json` 和 `pnpm-lock.yaml` 的目录。保留随包提供的锁文件，只执行下面最后两条命令。开发包不能上传到主题中心。

**从仓库创建**：在仓库根目录执行。目标目录必须不存在，父目录必须已经存在。

```sh
pnpm --dir apps/web run create:theme ../../../my-lanqin-theme
cd ../my-lanqin-theme
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm --dir apps/web` 让脚手架从 `apps/web` 解析相对路径，所以上面两个路径指向同一处：仓库的同级目录。也可传入带引号的绝对路径。不要在邮箱仓库根目录直接运行 `pnpm dev`。

打开终端输出的本机地址。默认加载**墨笺**示例。点击「官方组件库」查看每个位置能用的组件及 TSX 示例。点「经典主题」作对照；用「手机尺寸」「深色预览」和语言菜单切换环境。开发页只显示主题声明支持的区域。

![独立开发页中的组件库、可复制的阅读区代码与合成收件箱](screenshots/theme-studio.png)

| 独立工程中的位置 | 用途 |
| --- | --- |
| `src/themes/ink/index.tsx` | 唯一入口，默认导出 `defineTheme(...)` 的返回值 |
| `src/themes/ink/views.tsx` | React 视图。可以继续拆分同目录下的 TS、TSX 文件 |
| `src/themes/ink/ink.css` | 示例样式，由入口导入 |
| `src/theme-sdk/` | SDK、类型和 UI 组件入口；属于宿主，不随主题交付 |
| `src/studio.tsx`、`src/component-library.tsx` | 预览和示例选择器，不是邮箱业务页面 |

保留开发工程中的 `ink` **目录名**。预览入口和打包脚本都引用它。主题在站点中的身份由 **`id`** 决定，集成到邮箱项目时才换为自己的目录名。

## 2. 跑通第一个主题

在刚生成的独立工程中替换以下三个文件。不要覆盖邮箱仓库中的墨笺示例。也可以只实现其中一个视图，例如只保留 `front.reader`，同时删除没有使用的导入和整个 `admin` 字段。

### `src/themes/ink/index.tsx`

```tsx
import { defineTheme } from "@lanqin/theme-sdk"
import { DeskDock, DeskOverview, DeskReader } from "./views"
import "./ink.css"

const desk = defineTheme({
  id: "my-desk",
  name: "My Desk",
  version: "1.0.0",
  front: { reader: DeskReader, mobileDock: DeskDock },
  admin: { Overview: DeskOverview },
})

export default desk
```

### `src/themes/ink/views.tsx`

```tsx
import { useTheme, useThemeText } from "@lanqin/theme-sdk"
import {
  AdminDomains,
  AdminMetrics,
  AdminRuntime,
  AdminSetup,
  AdminStatus,
  Badge,
  MessageList,
  MessageReader,
  MobileCompose,
  MobileFolders,
  MobileMenu,
} from "@lanqin/theme-ui"

export function DeskReader() {
  const { dark } = useTheme()
  return (
    <section
      className="grid min-h-0 flex-1 grid-cols-[36%_minmax(0,1fr)] gap-3 p-3"
      data-desk-mode={dark ? "dark" : "light"}
    >
      <MessageList className="min-h-0 overflow-hidden rounded-lg border" />
      <MessageReader className="min-h-0 overflow-hidden rounded-lg border bg-card text-card-foreground" />
    </section>
  )
}

export function DeskDock() {
  return (
    <footer className="flex shrink-0 items-center gap-2 border-t px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <MobileMenu />
      <MobileFolders />
      <MobileCompose />
    </footer>
  )
}

export function DeskOverview() {
  const title = useThemeText("运行概览")
  return (
    <div className="space-y-4">
      <Badge data-lanqin-i18n-ignore>{title}</Badge>
      <AdminMetrics className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" />
      <AdminStatus />
      <AdminSetup />
      <AdminDomains />
      <AdminRuntime />
    </div>
  )
}
```

### `src/themes/ink/ink.css`

```css
html[data-lanqin-theme="my-desk"]:not(.dark) {
  --primary: 152 26% 22%;
  --primary-foreground: 0 0% 100%;
  --radius: 0.75rem;
}

html[data-lanqin-theme="my-desk"].dark {
  --primary: 145 24% 78%;
  --primary-foreground: 150 10% 12%;
  --radius: 0.75rem;
}
```

**验收这个例子**：开发页标题应为 `My Desk · 1.0.0`。在「邮箱」看左右分栏，切换手机后看底栏；点「概览」看指标和状态。切换深色和语言，确认主色、文字和「运行概览」同步变化。登录、注册仍应使用经典结构。独立预览使用合成数据和不可操作的示例页面，不会发信，也不能证明生产权限已正确实现。

## 3. 理解 SDK 的边界

`@lanqin/theme-sdk` 与 `@lanqin/theme-ui` 是 Vite 和 TypeScript 的**本地源码别名**，不是要另行安装的 npm 包。前者提供注册函数、Hooks 和类型，后者提供宿主业务组件、通用控件和 `cn`。不要额外打包一份 React 或复制开发工程的 SDK 到邮箱项目。

### 注册与继承

| 字段 | 约束与行为 |
| --- | --- |
| `id` | 全局唯一，最多 48 个字符，匹配 `^[a-z][a-z0-9]*(-[a-z0-9]+)*$`。不要与 `classic`、`workbench`、`minimal`、`ink` 或其他已注册主题重名 |
| `name` | 非空字符串，或同时给出 `zh-CN`、`zh-TW`、`en` 的名称对象。稳定的品牌名可直接用字符串 |
| `version` | 非空字符串，建议使用语义化版本。主题中心显示它；站点保存的是 ID，不按版本下载代码 |
| `front` / `admin` | 至少声明一侧。声明的区域不能为空。键名区分大小写，值为组件引用而不是 JSX 实例；`iconNavigation` 是布尔值 |

`defineTheme` 检查元数据和插槽。宿主在启动或加载签名包时通过 `createThemeRegistry` 注册，按区域将局部实现覆盖到经典实现上，主题作者不必调用它。没有声明的区域不会出现对应卡片。缺少可选插槽时沿用宿主默认行为，不会凭空生成头像或手机底栏。

### 从视图选择组件

业务组件消费**最近一层注册视图**提供的内容。例如 `front.desktop` 放 `MailboxContent`，由宿主根据权限和阅读模式选择内容；只有 `front.reader` 中才能使用 `MessageList` 和 `MessageReader`。把 `MessageList` 直接放在 desktop 中会触发位置错误。也可以接收类型化的 props，**不要把同一份 props 和对应组件渲染两次**。

| 注册键 | Props 类型 | 关键约定 |
| --- | --- | --- |
| `front.desktop` | `FrontDesktopSlots` | 桌面邮箱与个人中心共用。保留完整侧栏，或组合身份、常用文件夹、其余导航、工具栏、搜索和内容。个人中心不一定有邮箱控件 |
| `front.reader` | `FrontReaderSlots` | 分栏模式的列表与阅读区；不是手机或紧凑模式的入口 |
| `front.messageItem` | `MessageItemProps` | 用 `active`、`unread`、`compact` 设置外观，保留 `MessageItemContent` 中的选择、星标和上下文操作 |
| `front.messageDetail` | `MessageDetailSlots` | 分栏、紧凑和手机共用。保留 `MessageBody` 与 `AttachmentList`，不要重写正文或下载 URL |
| `front.senderAvatar` | `SenderAvatarProps` | 使用 `name`、`unread` 生成本地头像，不外传发件人信息 |
| `front.mobileDock` | `DockSlots` | 使用宿主的菜单、文件夹和写信入口；阅读时隐藏。没有发信权限时 `MobileCompose` 可能为空 |
| `front.login` / `front.register` | `AuthProps` | 分别使用 Login 或 Register 的 Brand、Form、Footer 组件，保留宿主表单和品牌语言控件 |
| `admin.Shell` | `AdminShellSlots` | 保留账号、退出、语言、导航和 `AdminContent`。用过滤后的 `links` 或 `AdminNavigation`，不能自己拼受保护路由 |
| `admin.Overview` | `AdminOverviewSlots` | 指标、状态、引导、域名和运行信息按权限提供；允许缺项 |

`front.iconNavigation` 只改变桌面导航控件的呈现，不注册新布局。自定义图标栏时保留 `primaryNavigation`、`navigation`、`navigationMenu` 和 `quickCompose`，并检查窄屏是否仍能访问外部邮箱和标签。参考[极简布局](../apps/web/src/themes/layouts/front/minimal.tsx)。

大部分业务组件不传 `className` 时直接返回宿主节点，传入后增加一个 `div` 包装层；无内容时不产生空壳。`AdminNavigation` 和 `ThemeToggle` 直接作用在导航和按钮上。完整名称与组合方式见[官方组件库](../apps/web/scripts/theme-starter/COMPONENTS.md)及 [UI 导出](../apps/web/src/theme-sdk/ui.ts)。

## 4. 样式、语言与安全

- `useTheme()` 返回 `id`、`surface`（front/admin）、`language`、`dark`、`preview`。预览 iframe 有独立尺寸和配色，使用 Hook 和 CSS 媒体查询，别从父窗口猜测。不要在预览中触发写入、请求或统计上报。
- `useThemeText()` 接收现有词条或三语对象。示例复用「运行概览」。新词条须与维护者一起登记到宿主的 [ui-translations.json](../apps/web/src/lib/ui-translations.json)，并在开发副本同步；归档不包含该字典。仓库多语言检查还会扫描 TSX 中的中文常量。显式翻译的内容按需加 `data-lanqin-i18n-ignore`。不翻译文件名、地址、邮件主题或正文。
- 所有主题共享样式表。CSS 选择器必须限定到当前主题 ID；优先使用 [经典配色变量](../apps/web/src/themes/classic/styles.css) 和 Tailwind 语义色。颜色变量是 HSL 通道，不带 `hsl()`。使用完整的工具类字符串，不动态拼接。检查浅深色、键盘焦点、长标题与滚动；分栏常需 `min-h-0` 和 `min-w-0`。
- 使用 [shadcn 规范](../apps/web/SHADCN_RULES.md)要求的组件，保留可访问名称、表单标签和键盘操作。主题控件不代表授权。不要访问凭据、原始邮件 HTML、附件内容或浏览器会话，不要接管登录提交、绕过邮件沙箱、外传数据或加载远程脚本。
- **审查后才能运行**。原生主题与主应用同权限，静态导入的模块即使未被选中也可能执行顶层代码。类型、预览 iframe 和错误边界都不是不可信插件沙箱。不要直接运行陌生工程的安装或构建脚本。

## 5. 检查、打包、交付

### 主题市场

在「系统设置 → 外观与主题 → 主题中心 → 主题市场」可找到纸序（Folio，`folio`，前后台）和青屿（Grove，`grove`，仅前台），均为 1.0.0。两款官方包由 API 随附并校验。设置查看者可离线预览，超级管理员可离线安装。新旧版本可并存，升级和回退都需手动应用，个人选择按版本单独开放。

- **官方更新**：「检查官方更新」只比较主仓最新正式版的附件文件名，不执行远端代码。发现新版时先升级 API，再安装随附的新包。
- **社区上架**：[申请收录](https://github.com/LanQin996/LanQin-Email-Themes/issues/new?template=submit-theme.yml)后，维护者按版本审核并签发索引。[首版市场索引 market-1798461019](https://github.com/LanQin996/LanQin-Email-Themes/releases/tag/market-1798461019) 与邮箱发版独立。只有超级管理员点击「同步社区目录」才拉取索引。核对审核提交和版本后再安装；社区包须先下载安装并验签才能预览。签名不提供沙箱隔离。
- **信任范围**：API 的 `LANQIN_THEME_CATALOG_PUBLIC_KEY` 未设置或留空时使用内置官方市场公钥。可用单个 Ed25519 公钥（SPKI DER 的 Base64）覆盖；格式错误不回退，也不改变官方市场仓库地址。`off` 禁用社区目录及已安装社区模块。手动安装使用独立的 `LANQIN_THEME_PUBLIC_KEYS`。
- **暂停联网**：超级管理员可在主题中心切换「允许主题市场和 GitHub 联网」。`LANQIN_THEME_MARKET_ENABLED` 默认 `true`，`false` 或非法值强制关闭。关闭后不能同步、检查官方更新、下载社区包或查询及安装 GitHub 附件；已验签缓存、已安装主题、官方离线安装及手动 ZIP 上传仍可用。关闭不是撤销，恢复联网后请主动同步。详见[市场公钥与撤销](layouts.md#community-catalog)和[接口权限](layouts.md#主题市场接口)。

### 签名 ZIP

在独立工程根目录执行。首次生成 Ed25519 密钥，以后只运行第二条。私钥保存在工程外，不要提交、上传或交给站点。

```sh
pnpm run theme:keygen ../publisher.pem
pnpm run theme:zip ../publisher.pem
```

将 `dist/<id>.zip`（最大 1 MiB）交给超级管理员，或作为公开 GitHub Release 的附件发布。不要使用 GitHub 自动生成的源码 ZIP。另行核对公钥，将首条命令输出的 `LANQIN_THEME_PUBLIC_KEYS` 配到 API 环境（Base64 SPKI，多个用逗号分隔），重启或重建 API 容器。留空禁用第三方 ZIP，不影响官方市场。

超级管理员可在主题中心上传，或输入 `owner/repo` 和标签（留空取最新正式版），查询并安装指定附件。**签名只验证来源和完整性，预览也会执行主题代码。** 仅预览已审查的主题。

### 从 GitHub Release 试装墨笺

- 安装示例 `LanQin-Theme-Ink-<tag>.zip` 与内置墨笺同款，无需替换内置源码。配套的 `LanQin-Theme-Ink-<tag>.pub` 是仅用于该版本示例的 Ed25519 公钥（Base64 SPKI），不自动信任，也不是长期官方公钥。
- 在隔离实例中，通过独立可信渠道核对公钥后，将其内容追加到 `LANQIN_THEME_PUBLIC_KEYS` 并重启 API 或重建容器。同一 Release 的两个附件不能互相证明可信。无法核验时不要安装。
- 查询本项目的 GitHub 仓库和确切标签，选择墨笺签名 ZIP。试装和清理见[管理指南](layouts.md)。仅想使用墨笺时选择内置版即可。

### 站点默认与个人选择

安装不会自动应用或开放。有 `admin.settings.update` 权限可分区应用站点默认；只有超级管理员能为签名前台包逐个开启或关闭「允许用户选择」。后台专属包不能开放。卸载前先切换使用该包的站点默认；卸载会清理开放许可。

在「个人中心 → 账户资料 → 界面设置 → 邮箱主题」选择跟随站点默认、任一内置主题或已开放的前台包。点击「保存主题」后，下次重载生效，只影响当前账号登录后的邮箱和个人中心，不影响登录、注册和后台。包不可用时跟随站点默认。

个人选择使用 `GET /api/me/themes` 中的安装 ID（`zip-` 开头），不是代码里的 `id`。客户端另列 `classic`、`workbench`、`minimal`、`ink`。个人模块由 `GET /api/me/themes/{id}` 提供，不能用后台的 `/api/me/react-themes/{id}` 替代。偏好读写与管理员许可接口见[管理指南](layouts.md)，主题组件不应自行请求。

### 源码交付

在独立工程根目录运行：

```sh
pnpm run check
pnpm build
tar -tzf dist/react-theme-source.tar.gz
pnpm preview
```

`pnpm run check` 检查组件规范和 TypeScript；`pnpm build` 会重复检查、构建 Studio，并用系统 tar 生成 **`dist/react-theme-source.tar.gz`**。`pnpm preview` 只预览构建结果，停止服务用 Ctrl+C。不要把 Studio 的 `dist` 部署为邮箱。

归档根目录应直接包含 `index.tsx`、`views.tsx`、`ink.css`。只打包 `src/themes/ink/` 下的 `.ts`、`.tsx` 和 `.css` 文件。文件和子目录名必须以英文字母、数字或下划线开头，后续允许这些字符及点和短横线；不支持符号链接、隐藏文件、图片、字体、JSON 或其他扩展名。主题目录内未使用的源码也会进入归档，交付前检查清单。

提交给维护者：源码或源码归档、主题 ID 与版本、所支持区域、目标仓库提交、需要新增的词条、使用合成数据的截图和验证结果。不要附带依赖目录、账号、真实邮件或密钥。

## 6. 内置主题集成与验收

1. 在隔离目录检查文件列表、路径、导入、模块顶层副作用、网络请求和 CSS 作用域。拒绝未知脚本、任意路径和不必要的依赖。只复制审查过的主题源码。
2. 在**邮箱仓库**创建 `apps/web/src/themes/my-desk/`，将上述三个文件直接放进去。不要覆盖已有 `ink` 目录。保留入口里的相对导入。
3. 修改 [apps/web/src/themes/native.ts](../apps/web/src/themes/native.ts)。将 import 放在导入区，更新现有注册调用，不要再创建一份注册表：

```diff
+import desk from "./my-desk"

-const builtIn = createThemeRegistry(classic, [workbench, minimal, ink])
+const builtIn = createThemeRegistry(classic, [workbench, minimal, ink, desk])
```

4. 回到仓库根目录执行：

```sh
pnpm install --frozen-lockfile --filter lanqin-email-web...
pnpm --dir apps/web run check
```

完整检查包括 shadcn、三语言检查与测试、ESLint、Prettier、主题测试、TypeScript 和 Vite。只运行 `pnpm --dir apps/web run check:themes` 不能替代完整检查。

5. 在隔离实例部署包含该主题的 **Web 构建**，与匹配版本的 API 一起验证。主题中心不会扫描服务器目录。打开「系统设置 → 外观与主题 → 主题中心」，先预览，再选中 My Desk，点击「应用主题」。分别应用前后台，或两侧都选中后点击「同时应用到前后台」。新开页面或刷新查看效果。

| 验收场景 | 至少检查 |
| --- | --- |
| 登录、注册、个人中心 | 保存个人选择并重载，从邮箱齿轮进入 `/profile`，切换设置标签；确认登录、注册仍跟随站点，撤销开放后个人选择回到站点默认 |
| 本地、外部、共享邮箱 | 文件夹和账户切换、搜索、写信、星标；只读共享不能获得发送或整理权限 |
| 桌面、紧凑、手机 | 分栏、长标题、单列阅读、底栏、返回、键盘焦点、三种语言和深浅色 |
| 正文与附件 | HTML 仍在隔离 iframe 中；分别验证预览内容和下载结果、拒绝访问、失败与关闭 |
| 管理与恢复 | 只读管理员能预览但不能保存；导航按权限过滤；已打开的编辑页面不因远端更改重挂载 |

## 7. 故障排查和回退

| 现象 | 先检查 |
| --- | --- |
| 创建时报 `EEXIST` 或 `ENOENT` | 换一个不存在的目标目录，确认父目录已存在、路径从 apps/web 解析。不要覆盖已有工程 |
| 找不到 `@lanqin/theme-ui` | 使用生成工程的 tsconfig 与 Vite 别名，确认当前目录正确；不要去 npm 安装同名包 |
| 预览正常，主项目检查失败 | 检查三语词条、ESLint 和 Prettier；独立工程的检查范围更小。把组件和注册入口拆到不同文件 |
| 只有前台或只有后台选项 | 检查 `front`、`admin` 是否声明、注册键的大小写和部署版本；开发页也只展示支持的区域 |
| 组件报位置错误或视图回退 | 核对最近的注册视图。例如正文属于 `messageDetail`，不是 `reader`。不要手动调用注册组件或嵌套相同内容 |
| 页面未变化或样式串到别处 | 检查静态导入、ID、CSS 作用域、当前阅读模式和浏览器加载的构建；先保存草稿再刷新 |
| 找不到 tar 或无法打包 | 确认终端可执行 `tar --version`，检查源目录名、文件类型、符号链接和 `index.tsx` |

- 临时恢复：个人中心打开 `/profile?layout=classic`，后台打开 `/admin?section=settings&tab=appearance&layout=classic`。参数不改偏好，也不跳过授权。移除内置主题前先恢复站点默认，再删除注册项、导入和源码并重新构建。
- v1.5.0 改为静态导入个人中心，修复切换主题后进入 `/profile` 时独立 `profile-*.js` 加载失败。旧标签页请先保存草稿再重载。自定义代理需让 `index.html` 重新验证缓存、缺失的 `/assets/` 返回 404、页面路由仍回退到入口页。
- 升级前备份数据库与配置。降级前将两侧默认改为目标版本支持的内置主题，撤销已开放的 ZIP。按匹配版本一起回退 Web、API 和代理配置，保留数据卷。详见[管理与恢复](layouts.md)。
