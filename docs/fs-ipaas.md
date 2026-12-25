# 纷享iPaaS助手

面向纷享销客 iPaaS 管理后台的增强脚本，每项功能均可独立开关。

## 适用范围

- 页面：`https://*.fxiaoke.com/XV/UI/manage*`、`https://*.sharecrm.com/XV/UI/manage*`、`https://crm.ceshi112.com/XV/UI/manage*`

## 主要功能与默认状态

| 功能 | 默认状态 | 说明 |
| --- | --- | --- |
| 显示集成流 apiName | 开启 | 在工作流 / 集成流列表中直接展示 `apiName` |
| 点击复制 apiName | 开启 | 点击展示的 `apiName` 即可复制到剪贴板 |
| 新标签页打开编辑 | 开启 | 支持在新标签页中打开编辑页，保留原列表上下文 |
| 同步编辑页标题 | 开启 | 在编辑页自动更新标签页标题，便于多开区分 |
| 列表快捷刷新按钮 | 开启 | 在列表页添加便捷刷新入口 |
| 批量删除 | 开启 | 支持勾选多条记录后批量执行删除操作 |
| 流程调试变量查看器 | 关闭 | 在流程调试时查看并复制变量路径与值，支持角标 / 自动弹窗两种模式及默认展开层级设置 |

## 使用方式

1. 安装后打开纷享销客管理后台（`/XV/UI/manage`）。
2. 通过脚本猫扩展菜单打开设置面板，按需启用或关闭各项功能（例如需要调试流程时开启「流程调试变量查看器」）。
3. 批量删除属于不可逆操作，执行前请核对勾选列表。

## 反馈与源码

- 仓库：[scutken/scriptcat](https://github.com/scutken/scriptcat)
- 问题反馈：[Issues](https://github.com/scutken/scriptcat/issues)
- 协议：MIT
