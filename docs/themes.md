# LanQin React Theme SDK

主题是与 Web 一起编译的 React 源码模块。管理员只能在构建中登记的主题之间切换，不能上传脚本或指定远程模块。切换和恢复操作见[管理指南](layouts.md)。

## 创建独立开发项目

在仓库根目录执行，目标路径必须不存在，父目录必须已存在：

```sh
pnpm --dir apps/web run create:theme ../../../my-lanqin-theme
cd ../my-lanqin-theme
pnpm install
pnpm dev
```

路径相对于 apps/web 解析。脚手架复制必要的预览组件、SDK 类型和 UI 源码，不复制 API 客户端、账号、配置文件中的秘密或邮件数据。预览工程使用 React、TypeScript、Tailwind 和 Vite；不依赖 Go 服务。使用 pnpm 10.28.2 和项目支持的 Node 版本。

入口是 [src/themes/ink/index.tsx](../apps/web/src/themes/ink/index.tsx)，视图在 [views.tsx](../apps/web/src/themes/ink/views.tsx)，可直接修改 TSX 和同目录 CSS。保留开发工程的 ink 目录名，替换导出的 id、name、version 和 CSS 选择器。独立预览使用合成数据，支持经典对照、六个示例页面、手机尺寸、深浅色和三种界面语言。预览不验证真实表单、权限、附件或收发流程。

## 最小示例

在独立开发页点击「官方组件库」，按注册位置查看组件和可复制的 TSX 示例。详见[组件库与组合示例](../apps/web/scripts/theme-starter/COMPONENTS.md)。业务组件与同名宿主插槽二选一，不要重复渲染。

```tsx
import { defineTheme } from "@lanqin/theme-sdk"
import { MessageList, MessageReader } from "@lanqin/theme-ui"

function Reader() {
  return (
    <section className="grid min-h-0 flex-1 grid-cols-[35%_minmax(0,1fr)] gap-4">
      <MessageList className="min-h-0 overflow-hidden" />
      <MessageReader className="min-h-0 overflow-hidden rounded-lg border" />
    </section>
  )
}

export default defineTheme({
  id: "my-desk",
  name: "My Desk",
  version: "1.0.0",
  front: { reader: Reader },
})
```

此例只替换桌面分栏。其余前台组件继承经典主题，后台不会出现 My Desk 选项。id 应以小写字母开始，仅用小写字母、数字和分段连字符，最多 48 个字符。禁止重复注册。全局主题名可用稳定品牌名或三语名称。

## 接口

- [@lanqin/theme-sdk](../apps/web/src/theme-sdk/index.ts) 和 [@lanqin/theme-ui](../apps/web/src/theme-sdk/ui.ts) 是 Vite/TypeScript 本地模块别名，不是需要从 npm 下载的包。类型在 [contract.ts](../apps/web/src/theme-sdk/contract.ts)。useTheme() 提供 id、surface、language、dark、preview；useThemeText() 可读取项目词条或三语文本。业务文案同步维护简体、繁体和英文，邮件内容不翻译。
- front.desktop 接收邮箱或个人中心的宿主插槽。使用完整 sidebar，或同时保留 identity、primaryNavigation 和 navigation。自定义图标栏还需保留 navigationMenu 和 quickCompose。front.reader 接收 list 和 reader，不能重新解析正文或修改 MailHtmlFrame 隔离。
- front.login 和 front.register 分别包装宿主表单；必须渲染 children、brand 和可选的 footer。不得读取凭据、自行提交或绕过认证。front.messageItem 装饰原有邮件行，children 保留星标、选择、阅读等操作。front.senderAvatar 接收名称和未读状态，禁止向外部服务传递地址。front.mobileDock 接收菜单、文件夹和经过权限过滤的写信控件。
- admin.Shell 接收已过滤的导航、身份和业务页面 children；admin.Overview 接收指标、系统状态、引导、域名和运行信息。不要自行拼接受保护入口。
- CSS 使用 html[data-lanqin-theme="my-desk"] 和 html[data-lanqin-theme="my-desk"].dark 限定作用域；所有主题共享同一页面样式表。基础组件从 @lanqin/theme-ui 引入。不要自建通用按钮、输入框等控件。

## 审查和发布

1. 在独立工程运行 pnpm build。构建检查类型、基础控件规范，生成预览站点和 dist/react-theme-source.tar.gz（需要系统 tar）。归档只包含 src/themes/ink 中的 TS、TSX 和 CSS，供审查，不是安装包。
2. 审查源码、依赖和资源。只引入 SDK、UI、React 和经过审查的本地组件。原生主题和主应用有相同执行权限；错误边界、预览 iframe 与类型系统不是脚本沙箱。不要运行不可信工程的安装或构建脚本。
3. 将审查过的源码放到 apps/web/src/themes/my-desk/。在 [native.ts](../apps/web/src/themes/native.ts) 静态导入默认导出，将其加入 createThemeRegistry 的第二个参数。不要带入重复的 React、SDK 或开发服务器。
4. 在仓库根目录执行 pnpm --dir apps/web run check。在隔离实例上实测权限、前后台、桌面/手机、共享与外部邮箱，确认经典恢复可用再部署。移除主题前先切回经典。
