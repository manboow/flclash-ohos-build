# FlClash HarmonyOS v0.97-zps-1
## 不提供vpn服务，仅作为容器，不储存数据，不承担责任
个人版自本轮统一采用 `v0.97-zps-N` 命名，末位整数为独立迭代号。本版对应已发布的 `v0.9.7-zza.1`，原 Release 标签、HAP 文件、校验记录与应用内历史版本标识均保留；后续修复从 `v0.97-zps-2` 开始。

本项目为基于 FlClash 的非官方个人优化版本（Unofficial Personal Optimized Build），主要面向 HarmonyOS / OpenHarmony。感谢原作者及鸿蒙移植项目的贡献；本项目不代表上游官方，也不由上游维护。

- 原始项目：[chen08209/FlClash](https://github.com/chen08209/FlClash)
- 直接上游（鸿蒙移植）：[Kepler16f/FlClash-ohos](https://github.com/Kepler16f/FlClash-ohos)
- 基于上游提交：[178e263](https://github.com/Kepler16f/FlClash-ohos/tree/178e263dd23200ca2ebd667a0f850e8867f6650f)
- 许可证：[GNU GPL-3.0](LICENSE)，保留原始版权及各第三方组件的许可证声明。

本仓库维护个人修改补丁、构建流程及验证记录，问题请在本仓库反馈；非官方版本的问题请勿直接归责于上游。

[下载个人版 HAP 和完整源码](https://github.com/manboow/flclash-ohos-build/releases/tag/v0.9.7-zza.1) · [第 7 次构建](https://github.com/manboow/flclash-ohos-build/actions/runs/51628042272) · [验证记录](docs/verification.txt)

## 个人优化与适配方向

**适配重点：鸿蒙 ARM64 手机的稳定连接、后台运行、网络切换及 AI 长连接场景。** 保留上游主体功能，聚焦个人日常使用体验；HarmonyOS 7 真机表现属于后续验证方向。

### 本版本已实现的修改（v0.9.7-zza.1）

| 优化模块 | 主要修改 |
| --- | --- |
| VPN 连接 | 启停及 TUN 清理串行，处理超时、错误回滚和过期回调 |
| 后台与恢复 | 长时任务幂等管理；开启自动运行时回到前台尝试恢复异常断开的核心 |
| 网络适配 | Wi-Fi / 移动网络变化合并、DNS 去重、离线恢复、RPC 退避重试 |
| AI-Guard | 针对符合条件的双节点 fallback，连续失败 3 轮且备用可用后接管；正常回切需备用驻留 ≥120 秒且主力连续成功 6 轮；不保证原流式会话无损 |
| 个人版适配 | 独立鸿蒙包名、个人版本标识及桌面卡片入口，避免覆盖原版数据 |
| 更新策略 | 关闭应用自动与手动更新检查、更新通道和包下载；保留订阅、规则和地理数据更新 |
| 开源与构建 | 固定上游版本、应用及内核补丁、自动化构建与测试、完整源码及 SHA256 校验 |

### 后续适配与验证方向

- HarmonyOS 7 真机签装、权限、锁屏与后台稳定性。
- Wi-Fi / 蜂窝切换、弱网与离线恢复、DNS/IPv6 和 MTU 兼容性。
- AI 长连接故障接管、回切与误切抑制；原流恢复与新请求恢复分别验证。
- SSID 排除、分应用代理、桌面卡片、旧配置恢复及上游安全修复跟进。

以上为计划和待验证项目，并非已实现的性能保证。不承诺强杀后自动复活，也不提供代理节点或订阅服务。

**详细修改说明：** [个人优化适配说明](docs/personal-optimizations.md) · [应用补丁](patches/app.patch) · [AI-Guard 补丁](patches/ai-guard.patch) · [技术审查](docs/review.md)

## 安装

从 Release 下载 `FlClash-0.9.7-Fo-zza-personally-ohos-AI-Guard-arm64-unsigned.hap`。用 HoKit 和自己的开发者账号重签后安装。不要把证书、Profile、订阅地址或节点参数提交到仓库。

| 项目 | 版本信息 |
| --- | --- |
| 应用内显示 | v0.9.7 Fo zza personally |
| 鸿蒙身份 | com.follow.clashzza · 0.9.7 · 2026122201 |
| 构建 | HarmonyOS ARM64 Release，未签名 |
| 应用升级 | 自动和手动检查、通道、下载均关闭，后续版本手动签装 |
| 构建输入 | [ce9ebe8](https://github.com/manboow/flclash-ohos-build/commit/ce9ebe803266d25c3bb104095053ecf3926170ed) |

下载后、重签前先核对 SHA256。签后的整包哈希会变化。

```text
9e8e55ef07747e91d1aae8c73176b96ee8c8f58bb3a35b0e1cef09c576d7dbfc
```

PowerShell 7 可执行 `pwsh -File ./tools/check-hap.ps1 -Hap "文件路径.hap"` 对照本次构建的 13 个关键文件。此项不检查签名或设备授权。原版包名为 `com.follow.clash`，两个包的数据独立，旧配置要手动导入。

## 验证状态

已有构建记录显示：Concord 组测试 350 项通过（3 忽略）；Flutter 普通构建参数完整测试 6,853 项通过（86 跳过），个人版专项 5 项通过；ArkTS 模拟回归 17 项通过。ARM64 Release HAP 已成功构建并通过关键文件校验。

这些结果不等于实际设备上的稳定性保证。HAP 未签名，签装、锁屏、切网及实际线路表现仍需在目标手机验证。静态分析有 2 条 info 级提示。详见 [验证记录](docs/verification.txt) 和 [离线真机验收表](docs/acceptance.html)（下载后用浏览器打开）。

## 源码和重建

主分支保留已测试的两份补丁、构建工作流和复核工具。Release 附件 `FlClash-zza-0.9.7-source.tar.gz` 含应用、Concord、prism_ui 和鸿蒙适配，已应用补丁。GitHub 自动生成的 Source code 压缩包仅含本仓库文件。

- 在 [Actions](https://github.com/manboow/flclash-ohos-build/actions/workflows/flclash-ai-guard.yml) 选择 Run workflow 和 main 以全量构建。此方式重新编译内核，无需历史产物。旧工作流中以 `app: ` 开头的快捷提交依赖临时内核产物，过期后请用手动全量构建。
- 本地用 Bash、Git、Python 3 和 Node 24 还原带补丁源码。在仓库根目录执行下列命令。脚本只接受固定版本的干净源码副本。

```bash
git clone --no-checkout https://github.com/Kepler16f/FlClash-ohos.git source
git -C source checkout --detach 178e263dd23200ca2ebd667a0f850e8867f6650f
git -C source submodule update --init --recursive
bash tools/prepare-source.sh source
node tools/test-arkts.cjs source
```

Release 对应构建使用上游 [FlClash-ohos](https://github.com/Kepler16f/FlClash-ohos/tree/178e263dd23200ca2ebd667a0f850e8867f6650f) 的源码和子模块。请保留 [许可证](LICENSE) 与相关组件的原始声明。
