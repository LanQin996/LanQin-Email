# LanQin React Theme Starter

这是可运行的 React + TypeScript + Vite 主题工程，不是后台上传包。内置 SDK 和 UI 的源码别名，**不需要单独安装 @lanqin/theme-sdk 或 @lanqin/theme-ui**。不启动 Go、数据库或邮件服务；预览使用合成数据。请只运行自己编写或已经审查的源码。

## 启动

使用 Node.js 20.19.x 或 22.12+、pnpm 10.28.2 和系统 `tar`。进入包含 `package.json` 的独立工程目录执行：

```text
pnpm install
pnpm dev
```

打开终端显示的本地地址。在 **src/themes/ink/views.tsx** 编写 React 组件，在 **index.tsx** 注册，样式在同目录的 **ink.css**。保留目录名 ink，修改导出的 id、name、version 和 CSS 的 data-lanqin-theme 选择器。不同 id 不能重名。点击「经典主题」对照，切换手机、深浅色、语言和页面。预览中的表单与邮件不是可操作的真实账户。

## 编写组件

点击开发页右上角「官方组件库」，按注册位置查看可用的邮箱业务组件并复制 TSX 示例。完整示例与组件表见 [COMPONENTS.md](./COMPONENTS.md)。使用 MessageItemContent、LoginForm 等官方组件时，不要重复渲染对应的 children。

只需要覆盖想改的组件。下面演示直接接收插槽 props。将 `src/themes/ink/views.tsx` 的内容替换为：

```tsx
import type { FrontReaderSlots } from "@lanqin/theme-sdk"

export function Reader({ list, reader }: FrontReaderSlots) {
  return (
    <section className="grid min-h-0 flex-1 grid-cols-[36%_minmax(0,1fr)] gap-3 p-3">
      <div className="min-h-0 overflow-hidden">{list}</div>
      <div className="min-h-0 overflow-hidden rounded-lg border">{reader}</div>
    </section>
  )
}
```

将 `src/themes/ink/index.tsx` 的内容替换为：

```tsx
import { defineTheme } from "@lanqin/theme-sdk"
import { Reader } from "./views"

const desk = defineTheme({
  id: "my-desk",
  name: "My Desk",
  version: "1.0.0",
  front: { reader: Reader },
})

export default desk
```

保存后，标题应变为 My Desk，桌面邮箱显示 36% 宽的邮件列表。此例只声明前台，后台选项不再显示。它不导入示例样式，若要保留自定义配色，请在入口导入 `./ink.css` 并把样式作用域改为 `html[data-lanqin-theme="my-desk"]`。

- front: desktop、reader、login、register、messageItem、messageDetail、senderAvatar、mobileDock。图标导航用 iconNavigation 配合宿主的 primaryNavigation 与 quickCompose。登录注册必须保留宿主表单，不能读取凭据或接管提交。邮件行保留原有选择、星标和阅读动作。messageDetail 必须保留 MessageBody 和 AttachmentList，正文由宿主的 MailHtmlFrame 沙箱渲染。
- admin: Shell、Overview。只使用宿主已经过滤的 links 和业务插槽，不自行拼装管理入口。
- 只声明支持的区域，未声明的组件回退到经典实现。useTheme() 提供 id、surface、language、dark 和 preview；useThemeText() 接受简中、繁中和英文文案。详见 src/theme-sdk/contract.ts。
- 从 @lanqin/theme-ui 导入 Button、Badge、Card 等组件。主题只允许引用 SDK、UI、React 和主题目录中的相对路径。CSS 限定在 html[data-lanqin-theme="你的id"] 下，避免污染其他主题。

## 打包与集成

```text
pnpm run check
pnpm build
tar -tzf dist/react-theme-source.tar.gz
pnpm preview
```

构建使用系统 tar。dist/react-theme-source.tar.gz 只包含 src/themes/ink 内的 .ts、.tsx 和 .css 源码。dist 的其他文件仅供预览，不要部署为邮箱。产物供维护者进行代码审查，**不能直接上传到邮箱后台**。生产集成时，将审查过的源码放入邮箱项目 apps/web/src/themes/新目录，在 apps/web/src/themes/native.ts 静态导入默认导出并加入 createThemeRegistry 的第二个参数，检查、构建并发布前端。不要把开发工程里的 SDK 副本带入生产，以免产生两套 React 上下文。

请检查所有归档成员，未引用的源码也会被打包。要求根目录有 `index.tsx`；文件与子目录名以英文字母、数字或下划线开头，后续可包含点和短横线。不允许隐藏文件、符号链接、依赖目录和其他类型的资源。独立工程的 `check` 只覆盖组件规范和 TypeScript；集成后还要在邮箱仓库根目录执行 `pnpm --dir apps/web run check`。

所有原生主题都具备宿主代码权限，TypeScript、预览 iframe 和 React 错误边界均不是不可信脚本的安全边界。
