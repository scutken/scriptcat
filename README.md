# scutken/scriptcat

个人自用的 ScriptCat / 油猴用户脚本集合，包含通用网页批注工具「朱批」，以及三个针对纷享网页端的**非官方**增强脚本。

> 免责声明：仓库内涉及「纷享」的脚本均为非官方个人工具，与相关官方不存在隶属、合作或背书关系。

## 脚本一览

| 脚本 | 当前版本 | 作用范围 | 脚本站 | 直接安装（GitHub Raw） |
| --- | --- | --- | --- | --- |
| [朱批 · 网页批注](docs/zhupi.md) | `1.1.3` | 任意网页（`*://*/*`） | [ScriptCat #9859](https://scriptcat.org/zh-CN/script-show-page/9859) | [zhupi.user.js](https://raw.githubusercontent.com/scutken/scriptcat/main/zhupi.user.js) |
| [纷享合社主题](docs/fs-heshe-theme.md) | `1.1.5` | `/XV/UI/Home*` | [ScriptCat #9858](https://scriptcat.org/zh-CN/script-show-page/9858) | [fs-heshe-theme.user.js](https://raw.githubusercontent.com/scutken/scriptcat/main/fs-heshe-theme.user.js) |
| [纷享开发者助手](docs/fs-dev.md) | `1.2.2` | `/XV/UI/Home*` | [ScriptCat #7138](https://scriptcat.org/zh-CN/script-show-page/7138) | [fs-dev.user.js](https://raw.githubusercontent.com/scutken/scriptcat/main/fs-dev.user.js) |
| [纷享iPaaS助手](docs/fs-ipaas.md) | `1.0.3` | `/XV/UI/manage*` | [ScriptCat #7137](https://scriptcat.org/zh-CN/script-show-page/7137) | [fs-ipaas.user.js](https://raw.githubusercontent.com/scutken/scriptcat/main/fs-ipaas.user.js) |

推荐从 ScriptCat 脚本站安装，便于自动接收更新与查看完整说明。

## 本地构建

环境要求：Node.js >= 18。

```bash
npm install
npm run build
```

单独构建某一个脚本：

```bash
npm run build:theme   # 生成 fs-heshe-theme.user.js
npm run build:dev     # 生成 fs-dev.user.js
npm run build:ipaas   # 生成 fs-ipaas.user.js
npm run build:zhupi   # 从 zhupi/ 构建并复制 zhupi.user.js（需先在 zhupi/ 安装依赖）
```

`build-heshe-theme.mjs` 默认按以下顺序查找 `@heshe/theme` 源码：

1. 环境变量 `HE_THEME_SRC`
2. 相邻目录 `../he-theme/src`
3. `node_modules/@heshe/theme/src`（由 `npm install` 从 `scutken/he-theme#v0.3.0` 拉取）

## 目录结构

- `zhupi/`：朱批源码（同一套 TypeScript 源码可构建用户脚本和 Chrome/Edge 扩展）
- `src/fs-heshe-theme/`：合社主题入口与样式（`qixin.css`、`workspace.css`）
- `src/fs-dev/`：开发者助手各功能模块
- `src/fs-ipaas/`：iPaaS 助手各功能模块
- `scripts/`：构建脚本
- `docs/`：同步到脚本猫脚本站的说明文档
- `*.user.js`：构建产物

## 协议

MIT
