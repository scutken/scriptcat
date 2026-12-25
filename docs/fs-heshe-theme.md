# 纷享合社主题

基于 [@heshe/theme](https://github.com/scutken/he-theme) 色谱体系，为纷享销客 Web 端提供明暗主题、质感切换、节气/节令配色与字体适配。

## 适用范围

- 页面：`https://*.fxiaoke.com/XV/UI/Home*`、`https://*.sharecrm.com/XV/UI/Home*`、`https://crm.ceshi112.com/XV/UI/Home*`
- 覆盖模块：企信、待办（含 BPM 审批列表）、CRM（首页图表、列表、详情抽屉）、工作台

## 主要功能

- **明暗与跟随系统**：支持浅色、深色、跟随系统三种模式；**Shift + 点击**顶栏主题按钮可快速切换明暗。
- **三境质感**：宣笺（Paper）、瓷釉（Porcelain）、墨印（Seal），同步调整底色层次、纸纹和边框对比度。
- **配色体系**：
  - 传统八色与二十四节气色谱
  - 四时流转：按当前日期自动切换节气主题，并在传统节令期间（除夕至初七岁朝、上元、端午、中秋）自动切换到对应节日色
  - 支持隐藏秘色等预设
- **细节开关**：
  - 合社气泡风格 / 原生气泡风格
  - 暗色模式大表情浅雾垫层、暗色模式截图降亮护眼
  - 字体栈接管：正文可选霞鹜文楷（LXGW WenKai）、思源黑体/宋体、原生或自定义；代码等宽可选 Maple Mono NF CN、JetBrains Mono、Cascadia、原生或自定义（需本机已安装对应字体）
  - 可隐藏左侧「企信」标题栏（36px）以增加会话列表可视高度
  - 顶栏设置入口开关

## 使用方式

1. 安装脚本后打开纷享销客主页。
2. 点击右上角顶栏的主题按钮打开设置面板，按需切换明暗、质感、配色和字体；也可以通过脚本猫扩展菜单打开面板。
3. 所有配置保存在脚本本地存储中，跨标签页同步生效。

## 反馈与源码

- 仓库：[scutken/scriptcat](https://github.com/scutken/scriptcat)
- 问题反馈：[Issues](https://github.com/scutken/scriptcat/issues)
- 协议：MIT
