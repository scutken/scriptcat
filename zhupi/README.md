# 朱批（Zhupi）

纯本地、无框架的网页视觉批注工具：在浏览器里直接圈点页面元素或框选区域，分类记录后一键导出结构化中文 Markdown，方便交给 Claude Code、Cursor、Codex、Antigravity 等 AI 编程助手定位修改。

零服务器通信、零遥测统计、零广告推广。同一套 TypeScript 源码同时构建出 **Chrome / Edge 独立扩展** 与 **ScriptCat / Tampermonkey 单文件纯 JS 脚本**（不打包任何前端框架运行时）。

## 核心功能

- **零打扰开启**：
  - **扩展版**：点击浏览器右上角「朱批」图标或按 `Alt+Shift+A` 开启/关闭。
  - **脚本版**：默认隐藏右下角「批」印章，通过 ScriptCat 扩展菜单「开启 / 关闭朱批模式」或按 `Alt+Shift+A` 唤起（如习惯角落图标，可在菜单或设置里按需开启）。
- **按住 Alt 选元素或框选**：
  - 开启后不拦截正常滚动与点击。
  - 按住 `Alt` 单击：选中单个 DOM 元素（悬停时可用 `↑ / ↓` 微调父/子元素层级）。
  - 按住 `Alt` 拖拽：拉框选择一片区域，自动采集框内命中的关键子元素。
  - 点击工具栏状态条可切换「锁定拾取」，连续标注时可免按 `Alt`。
- **批注分类与管理**：
  - 内置 5 个分类：缺陷、样式、需求、优化、疑问，支持在设置里新增或移除自定义分类。
  - 侧边抽屉支持按分类与状态（待处理 / 已解决）筛选，点击「定位」平滑滚动并闪烁提示原位置。
- **语义上下文与源码定位**：自动生成过滤了 Tailwind 工具类的唯一 CSS 选择器、XPath、表格表头列名与行号、所在区块标题，开发态下自动探测 React / Vue / Svelte 组件与源码路径（自动过滤线上压缩的单字母混淆名）。
- **结构化导出**：支持「精简 / 标准 / 详尽」三档 Markdown，可按分类分组，一键复制或下载 `.md`；扩展版额外支持截取带标点的页面 PNG。
- **页面持久化**：按站点路径保存在本地，刷新页面重新打开后标点自动归位。

## 安装与使用

### 方式一：ScriptCat / Tampermonkey 用户脚本

1. 打开 ScriptCat（或 Tampermonkey）管理面板，导入 `dist/userscript/zhupi.user.js`。
2. 刷新目标网页，按 `Alt+Shift+A` 或在 ScriptCat 菜单点击「开启 / 关闭朱批模式」。

### 方式二：Chrome / Edge 独立扩展（带原生截图）

1. 打开 `chrome://extensions`（Edge 打开 `edge://extensions`），开启「开发者模式」。
2. 点击「加载已解压的扩展程序」，选择 `dist/extension`。
3. 点击扩展栏图标或按 `Alt+Shift+A` 开启。

## 快捷键

| 操作 | 说明 |
| --- | --- |
| `Alt + Shift + A` | 开启 / 关闭朱批模式 |
| 按住 `Alt` + 单击 | 选择单个元素并批注 |
| 按住 `Alt` + 拖拽 | 框选区域并批注 |
| `Alt` 悬停时 `↑ / ↓` | 向上选父元素 / 向下退回子元素 |
| 弹窗内 `Alt + 1~5` | 快速切换批注分类 |
| 弹窗内 `Ctrl + Enter` | 保存当前批注 |
| `Esc` | 逐层关闭弹窗、抽屉或退出朱批模式 |

## 依赖与构建

- 运行环境：Node.js 20+、pnpm
- 技术栈：零运行时框架，纯 TypeScript + 原生 Shadow DOM + Vite 打包

```bash
pnpm install      # 安装开发依赖
pnpm typecheck    # TypeScript 类型检查
pnpm test         # 运行核心与 UI 交互测试
pnpm build        # 同时构建扩展与纯 JS 用户脚本
```

## 构建输出

- `dist/extension/`：可直接加载的 Chrome / Edge Manifest V3 扩展。
- `dist/userscript/zhupi.user.js`：无框架、未混淆、直接可读的单文件 ScriptCat / Tampermonkey 脚本。
