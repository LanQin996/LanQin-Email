# React 主题管理

进入 **系统管理 → 系统设置 → 外观 → 主题中心**。前台和后台可以独立选择构建中包含的主题。选中卡片后可先预览，保存只修改对应区域。两侧选中同一兼容主题时，可以一次保存。没有设置修改权限的账号只能预览。

- **经典**：前台可调宽度的分栏和后台侧栏，也是其他主题缺省组件的来源。
- **工作台**：前台常用文件夹上移，后台采用顶部导航。
- **极简收件箱**：仅前台。图标导航、首字头像、手机底部操作栏。
- **墨笺**：原生 React 示例，覆盖登录框架、阅读分栏、邮件行和后台概览，其余使用经典组件。

预览只显示合成数据，不会启用主题。保存后重新进入相应区域或刷新页面生效；已经打开的页面保留所选主题，避免打断编辑。站点品牌、邮件模板和用户的深浅色偏好仍然独立。

如果当前主题无法使用，可以打开 `/admin?section=settings&tab=appearance&layout=classic`。该地址仅临时切换经典布局，不会写入设置，也不会跳过登录或权限检查。保存经典后重新打开页面。构建中不存在的主题或不支持该区域的主题会回退经典。遇到模块导入或全局样式故障时，应回退到经过验证的 Web 构建。

## 浏览器内部接口

- GET /api/public/settings：仅公开前台主题 ID frontLayoutId，不返回后台配置、源码或下载地址。
- GET /api/me/site-layout：向具有管理访问权限的已登录账号提供 adminLayoutId。
- GET /api/admin/settings/layouts：要求 admin.settings.view，返回两侧 ID。
- POST /api/admin/settings/layouts：要求 admin.settings.update，提交 frontLayoutId、adminLayoutId 中至少一项。未提供的一侧保持不变。使用 system_settings 的 appearance.react-layouts 记录，没有新表或迁移。
- 站点标题与图标继续使用独立的 branding 和 favicon 接口。

服务端只保存合法格式的标识符，客户端只查询静态注册表。更新时一起发布 API 和 Web，不存在运行时主题下载、文件上传、版本回滚接口。需要新增原生主题，请参阅 [React Theme SDK](themes.md)。
