# scutken/scriptcat

纷享销客（ShareCRM / Fxiaoke）ScriptCat 用户脚本集合，包含合社主题、开发者助手与 iPaaS 助手三个独立脚本。

## 脚本一览

| 脚本 | 当前版本 | 作用范围 | 脚本站 | 直接安装（GitHub Raw） |
| --- | --- | --- | --- | --- |
| [纷享合社主题](docs/fs-heshe-theme.md) | `1.1.4` | `/XV/UI/Home*` | [ScriptCat #9858](https://scriptcat.org/zh-CN/script-show-page/9858) | [fs-heshe-theme.user.js](https://raw.githubusercontent.com/scutken/scriptcat/main/fs-heshe-theme.user.js) |
| [纷享开发者助手](docs/fs-dev.md) | `1.2.1` | `/XV/UI/Home*` | [ScriptCat #7138](https://scriptcat.org/zh-CN/script-show-page/7138) | [fs-dev.user.js](https://raw.githubusercontent.com/scutken/scriptcat/main/fs-dev.user.js) |
| [纷享iPaaS助手](docs/fs-ipaas.md) | `1.0.2` | `/XV/UI/manage*` | [ScriptCat #7137](https://scriptcat.org/zh-CN/script-show-page/7137) | [fs-ipaas.user.js](https://raw.githubusercontent.com/scutken/scriptcat/main/fs-ipaas.user.js) |

三个脚本均匹配 `*.fxiaoke.com`、`*.sharecrm.com` 和 `crm.ceshi112.com`。推荐从 ScriptCat 脚本站安装，便于自动接收更新与查看说明文档。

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
```

`build-heshe-theme.mjs` 默认按以下顺序查找 `@heshe/theme` 源码：

1. 环境变量 `HE_THEME_SRC`
2. 相邻目录 `../he-theme/src`
3. `node_modules/@heshe/theme/src`（由 `npm install` 从 `scutken/he-theme#v0.3.0` 拉取）

## 目录结构

- `src/fs-heshe-theme/`：合社主题入口与样式（`qixin.css`、`workspace.css`）
- `src/fs-dev/`：开发者助手各功能模块
- `src/fs-ipaas/`：iPaaS 助手各功能模块
- `scripts/`：零依赖构建脚本
- `docs/`：同步到脚本猫脚本站的各脚本说明文档
- `*.user.js`：构建产物

## 协议

MIT
