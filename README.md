# FlClash 鸿蒙个人优化版 · Fo zza personally

本项目为基于 FlClash 的非官方个人优化版本（Unofficial Personal Optimized Build），主要面向 HarmonyOS / OpenHarmony。感谢原作者及鸿蒙移植项目的贡献；本项目不代表上游官方，也不由上游维护。

- 原始项目：[chen08209/FlClash](https://github.com/chen08209/FlClash)
- 直接上游（鸿蒙移植）：[Kepler16f/FlClash-ohos](https://github.com/Kepler16f/FlClash-ohos)
- 基于上游提交：[178e263](https://github.com/Kepler16f/FlClash-ohos/tree/178e263dd23200ca2ebd667a0f850e8867f6650f)
- 许可证：[GNU GPL-3.0](LICENSE)，保留原始版权及各第三方组件的许可证声明。

本仓库维护个人修改补丁、构建流程及验证记录，问题请在本仓库反馈；非官方版本的问题请勿直接归责于上游。

[下载个人版 HAP 和完整源码](https://github.com/manboow/flclash-ohos-build/releases/tag/v0.9.7-zza.1) · [第 7 次构建](https://github.com/manboow/flclash-ohos-build/actions/runs/51628042272) · [验证记录](docs/verification.txt)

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

## 功能和验证

- 鸿蒙 VPN 启停串行处理，合并短时间内的网络变化。应用返回前台时按运行意图尝试恢复断开的核心。
- AI-Guard 对两个静态代理节点的 fallback 组执行故障计数。连续失败三轮且备用可用才接管。常规回切要求在备用驻留至少 120 秒、主力连续成功六轮。原有流式连接仍可能需要重新发起。
- 节点订阅、规则和地理数据更新保持原行为。个人版不主动检查应用更新。
- [源码审查](docs/review.md) 和 [离线真机验收表](docs/acceptance.html) 说明限制与测试方法。验收表下载后用浏览器打开。锁屏、切网、实际线路表现及签装须在目标手机验证。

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
