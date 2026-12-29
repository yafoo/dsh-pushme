# 发布到 npm 与 dsh-market

> 更新于 2026-12-29。本文按公开的 [dsh-market README](https://github.com/dsh-market/dsh-market)、[awesome-dsh-plugin 投稿指南](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) 和 [DSH 打包文档](https://deepseek-harness.github.io/deepseek-harness/develop/basic/publish) 整理。dsh-market / awesome-dsh-plugin 是社区项目，不是 DeepSeek 官方审核或内置市场；规则可能变化，提交前请以对方仓库的最新说明为准。

## 1. 先分清三个渠道

- **GitHub**：`https://github.com/yafoo/dsh-pushme` 是源码、issue、版本标签和截图的公开来源。
- **npm**：发布后用户可用 `dsh plugin add dsh-pushme` 安装，也方便目录读取版本与 README。
- **dsh-market**：它从社区精选列表 `awesome-dsh-plugin` 生成目录。**不要向 dsh-market 仓库提交插件条目**；正确做法是向 `awesome-dsh-plugin` 提 PR。两者都不是 DSH 官方审核。

## 2. 发布前检查

在本仓库根目录运行：

```powershell
npm test
npm run pack:check
npm pack --dry-run --json
```

当前包没有运行时 npm 依赖，入口为 `lib/index.js`，`dsh.bundle.patch` 指向 `cordis.patch.yml`。`package.json` 的 `files` 白名单决定发布内容；测试、`.github`、`.gitignore` 和本机配置不应进入 tarball。

提交前确认：

- `package.json`、`cordis.patch.yml`、README、LICENSE、图标与全部运行时文件都在独立公开仓库根目录。
- Git 历史和工作区中没有 Push Key、登录态、个人配置、真实余额、`*.tgz` 或日志。
- README 的功能、验证记录和限制与代码一致；不要把本地假接收端验证写成「已向真实 PushMe 送达」。
- 仓库已添加 `dsh-plugin` topic，线上 About 的描述与包用途一致。

2026-12-28：`0.1.0` 已发布，但 DSH `0.4.0-rc.1` 因它的 `engines.dsh` 仍为 `^0.3.0-rc.5` 而拒绝安装；`0.1.1` 将兼容范围改为 `^0.4.0-rc.1`，在隔离的 DSH 0.4 Web profile 中实际安装并加载设置页，23 项自动化测试通过。`0.1.2` 新增自动汇总与日桶缓存、摘要后独立发送的今日柱状图、通用服务和模型工具，并固定设置页底部保存栏；38 项自动化测试通过。`0.1.3` 将今日柱状图标签改为两位日期 `DD`，并修正普通 Token/余额 SVG 中折线与时间文字的重叠，38 项自动化测试通过。`0.1.4` 新增 PushMe 消息分组（默认 `DSH`，可自定义或留空，保留调用方的分组标记），43 项自动化测试通过。`0.1.5` 将 Token 展示和文字摘要改为 M，PushMe 数据与图表数值使用不带单位的百万 Token 纯数字，44 项自动化测试通过。`0.1.6` 将全库统计收窄为仅本地今日并移除日桶缓存，默认每 60 秒检查、只发送一条数值不带单位的今日 `chart`，43 项自动化测试通过。`0.1.7` 的原始 Token 整数取整口径仅在本机验收且已废弃；`0.1.8` 修正为以百万 Token 为单位四舍五入取整，同时让通知优先显示真实会话标题、将两种 SVG 扩大为 1080×528、移除余额消息的更新时间，44 项自动化测试通过。2026-12-29：`0.1.9` 更新为官方风格图标并优化设置页与运行状态展示，46 项自动化测试通过；`0.1.10` 让今日用量支持可选消息格式、三个数据面板支持立即发送并调整数据卡顺序，50 项自动化测试通过；`0.1.11` 将界面收拢为纯数值、文字摘要、图表、SVG 卡片四种展示选择，为 Token、余额与今日用量增加折线 / 柱状 / 饼图，旧 `echarts` 配置继续兼容，关闭总开关会卸载 `pushme` 服务与 `pushme_send` 工具，54 项自动化测试通过；`0.1.12` 将“通知格式”设置从连接配置移入“会话事件”卡片；`0.1.13` 将会话事件的该选项统一命名为“展示方式”并移到通知勾选项下方，同时将三张数据卡的自动发送/自动检查开关单独成行，54 项自动化测试通过。`0.1.14` 修复应用访问、电脑操作等授权提醒被桌面回答器抢先处理而漏发的问题，将 `user-questions/request` 监听改为全局前置的被动旁听并始终交回回答器，55 项自动化测试通过。`0.1.14` 为当前发布版本；此前未单列的中间版本仅为在本机桌面版安装验收的过渡包。

## 3. 发布到 npm

```powershell
npm login
npm whoami
npm view dsh-pushme version
npm publish
npm view dsh-pushme version dist.tarball repository.url engines.dsh
```

- 首次发布版本为 `0.1.0`，后续为修复兼容性的 `0.1.1`；`0.1.2` 是自动汇总、通用服务、模型工具和固定底部保存栏的功能版本，`0.1.3` 修正图表标签和 SVG 排版，`0.1.4` 新增默认 `DSH` 分组和可配置分组，`0.1.5` 将 Token 展示和文字摘要改为 M，`0.1.6` 将全部会话汇总改为仅今日、无历史缓存、每 60 秒检查的单一不带单位 `chart` 数据消息，`0.1.8` 让今日柱图按 M 四舍五入为整数、通知显示真实会话标题、SVG 使用 1080×528 并移除余额更新时间；`0.1.9` 更新官方风格图标并优化设置页与运行状态展示；`0.1.10` 增加今日用量可选格式与立即发送；`0.1.11` 收拢展示选项、增加三种图表类型并让总开关真实卸载服务和工具；`0.1.12` 将通知格式设置移入会话事件卡片；`0.1.13` 将会话事件的通知格式统一为展示方式并移到通知勾选项下方，且将三张数据卡的自动开关改为独立一行；`0.1.14` 修复全局前置旁听缺失导致浏览器与电脑应用授权提醒漏发的问题。发布前核对 registry 的 `latest` 与工作树版本，发布后确认 tarball 和隔离安装结果。已发布版本不要覆盖重用；未发布过的本机过渡包也不要与正式发布版本混用同一版本号。
- 如需 2FA，按 npm 提示完成；不要把一次性验证码或发布 token 写入文件。
- 新版本发布后可能暂时查不到或被镜像滞后。确认 tarball 可下载、`latest` 是预期版本，并在干净、与 `engines.dsh` 一致的 DSH profile 中实际安装；`dsh plugin add` 可能跳过刚发布不足 24 小时的版本，此时显式指定 `包名@版本`。
- `package.json` 已声明公开访问、GitHub 仓库、主页和 issue 地址；npm 包页会据此关联 GitHub。`0.1.13` 的 registry 元数据已确认仓库地址指向本仓库。

本地未发布时仍可用 GitHub 仓库或打包文件验收：

```powershell
git clone https://github.com/yafoo/dsh-pushme.git
dsh plugin --profile web add ./dsh-pushme
```

桌面版使用实际的 `desktop` profile，并在安装前完全退出 DSH。安装后在「设置 → PushMe 推送」中完成配置、保存与测试。使用真实 Push Key 验证时不要把 Key 写入仓库或截图。

## 4. 向 awesome-dsh-plugin 投稿

在 `awesome-dsh-plugin/awesome-dsh-plugin` 中 fork，并只新增自己的一个条目文件：

```text
data/plugins/yafoo__dsh-pushme.yml
```

按当前模板填写，例如：

```yaml
url: https://github.com/yafoo/dsh-pushme
name: yafoo/dsh-pushme
category: notify
description:
  en: "Push DeepSeek Harness confirmations, task states, token usage and official account balance to PushMe, with configurable plain values, text summaries, charts and SVG cards."
  zh: "把 DeepSeek Harness 的确认、任务状态、Token 用量和官方账户余额推送到 PushMe，支持配置纯数值、文字摘要、图表和 SVG 卡片。"
```

投稿要点：

- 一个 PR 只新增插件，不改生成后的 README，不在 YAML 中写注释；描述必须与代码一致、简洁、单行英文以句号结尾，不夸大功能或宣称官方认证。
- 仓库必须是公开的、有真实可安装源码；当前规则要求仓库至少创建满 24 小时，并添加 `dsh-plugin` topic。
- 初次收录不一定需要 npm 或预构建 tarball；如果通过 npm 分发，发布后检查版本、tarball 和仓库关联是否正常。
- `icon.svg` 是 DSH 设置页图标；awesome 列表的 `icon:` 使用另一个 GitHub 托管的 256×256 PNG 位图 `docs/icon.png`。
- App Store 式截图放在**本仓库** `package.json` 旁边的 `screenshots.json`，其中只列出 `docs/screenshots/settings.png`。这张图已遮蔽真实用量和余额；不要向 awesome 仓库的公共截图文件添加自己的条目。
- 维护者会阅读源码并核对每项描述。分类可按维护者建议调整，`notify` 是适合本插件的候选分类。

**当前投稿（2026-12-29）**：[awesome-dsh-plugin PR #27796](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/27796)，标题 `Add yafoo/dsh-pushme`，来源分支 `yafoo:add-yafoo-dsh-pushme`（提交 `2c3ad2f6`）。PR 当前为 Open，等待维护者审核与合并；这表示已提交，不表示已收录或通过审核。

## 5. dsh-market 上架后的验证

`awesome-dsh-plugin` 的改动合并后，网站与 dsh-market 的目录会重新生成，通常无需另行向 dsh-market 提交。收录不等于安全审计、官方审核或性能背书。

1. 定期查看提交的 PR 和 CI；若被要求修改，在同一分支推送修复并留一条说明即可。
2. 合并后搜索 `yafoo/dsh-pushme` 或 `PushMe`，确认卡片、描述、仓库链接和版本正确。
3. 从市场安装后打开「设置 → PushMe 推送」，先用自己的测试配置验证保存、测试通知和开关。
4. 保留发布证据：npm 版本与 tarball、GitHub 提交、市场条目、实际收到的测试通知。证据中不要包含真实 Push Key 或账户隐私。

## 6. 后续更新

功能或兼容性变更后：先更新测试和 README → 提升 `package.json` 版本 → 提交并推送 GitHub → 发布 npm → 验证市场更新。若仅更换描述或修复链接，请按 awesome 指南更新自己的条目。不要声称已收录、已通过官方审核或已验证尚未实际测试过的功能。
