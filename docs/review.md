# 从点击连接到故障接管

## 审查基线

| 组件 | 附件中核对的版本 |
|---|---|
| FlClash-ohos | `178e263dd23200ca2ebd667a0f850e8867f6650f`，`ohos/AppScope/app.json5` 为 0.9.7 / 2026122201 |
| Concord | `75f4014f32e149732979cf167485820199263400`，Rust，`concord/.agents/project.md` 与 `ohos/core/src/main/cpp/core.cpp`、`ConcordClient.ets` 可交叉核对 |
| prism_ui | `c661c8040033daac613f12e8bedae0f4d061e69f` |
| 鸿蒙 | `ohos/build-profile.json5` 的兼容版本 6.0.0(20)，目标 6.1.0(23)。工作流 SDK 为 26.0.0.821，仍须验证 HarmonyOS 7 设备行为 |

聚焦启动、后台、分应用、网络、DNS、探测、选路和构建链路。下文 `ETS/` 代表 `ohos/entry/src/main/ets/`，`G/` 代表 `concord/crates/group/src/`。行号按原包，函数名适用于定位补丁。未对整个依赖树做逐行审计。

## 1 · 连接、停止与进程恢复

| 文件、函数 | 原包的风险 | 处理与代价 |
|---|---|---|
| `lib/providers/actions/setup.dart` 的 `_listen`、`restoreService`、`_restoreStatus` | 启动后运行时间为 0 也会用当前时间显示启动，停止时没检查 `ohosStop()` 的布尔结果。恢复先读已有运行时间，没运行才看 `autoRun` | **10 已改**。要求启动回读正数，停止返回失败则交给原错误回滚。可能更早看到错误。`ServicePlugin.getRunTime` 查询失败仍可能返回缓存，时间戳不能证明真实出口可用 |
| `lib/providers/action.dart`、`lib/providers/actions/setup_ohos.dart`、`test/providers/setup_ohos_test.dart` | 启动、回读和回滚原先混在 `_listen` 中，单文件超过 800 行会被长度检查拦截 | **10 已改**。引入独立的 `startOhosRun`、`stopOhosRun`，启停失败时保留错误信息。测试覆盖正常启停、拒绝启动、零运行时间、通信错误、拒绝停止。只改变鸿蒙分支 |
| `ETS/plugins/ServicePlugin.ets` 的 `transition`；`ETS/utils/ConcordClient.ets` 的 `startTun`、`stopTun`、`updateNetwork` | 外层等待 15 秒，内层 TUN RPC 可等 30 秒，网络更新另有 3 秒。外层先超时会报告断开，晚到结果仍可能改变底层状态 | **10 已改**。单次过渡放宽至 45 秒，为常规启动留余量。通过回调身份和运行时间版本号丢弃过期结果。卡死时等待更长。排队、旧 TUN 清理、系统创建和调用总时长仍可能超过 45 秒。`EntryAbility.connectService` 的独立绑定超时仍为 15 秒 |
| `ETS/extensionAbility/VpnExtAbility.ets` 的 `handleStartService`、`handleStopService`、`teardownTun`、`onDestroy` | 启动失败后异步销毁未等待，停止能与创建交错。关闭 VPN 转到仅代理分支时只改布尔值 | **10 已改**。启动、停止、销毁串行，失败等待销毁，再通知上层。增加关闭标志，回调失败记录日志。系统强杀时不能保证异步清理执行完；`destroy` 出错仍是尽力清理 |
| `ETS/entryability/EntryAbility.ets` 的 `connectService.onDisconnect` → `ServicePlugin.initialize` → `lib/plugins/service.dart` 的 disconnected 分支 → `lib/core/lib.dart` 的 `_watchSession` → `lib/manager/core_manager.dart` 的 `_onCrash` | 意外断开会清会话、报告停止。`SetupAction.onCoreLost` 保留了恢复意图，但只有该调用不会立即重启 | **10 已改**。当鸿蒙会话丢失且已启用自动运行，在下一次应用变为可见时，复查仍想运行、未按需暂停、仍为 disconnected，再走现有 `restartCore` 一次。页面一直在前台时不会自动循环重启，可手动点连接。无持久重启守护 |
| `ETS/entryability/TempAbility.ets` 的 `connectService`、`handleQuickSetup`；`lib/providers/state/system.dart` 的 `sharedState` | 临时 Ability 依赖排除最近任务等条件。`connect(true)` 还要 `setupParams`，当前 Dart 构造未见该字段。快速设置发送请求返回不等于回调已验证成功 | 未启用这条路径作为主要恢复手段。不要为了保活打开隐藏最近任务。完整进程被杀后，由用户重新打开应用，自动运行会尝试恢复；若权限已撤销，应先重新授权 |

“自动运行”在 `lib/models/config.dart` 默认关。`lib/views/config/general.dart` 提供开关。它控制打开应用后的启动。**没有证据表明侧载版本可在进程被彻底杀死后自行唤醒。** 系统 VPN 被替换、撤销授权与异常断开有时共用同一断开回调，需核实设备上能否区分。在系统明确要求停止时不要反复授权或循环拉起。若需要长期主动关停，请在应用内停止并关闭自动运行。

## 2 · 长时任务与通知

`ohos/entry/src/main/module.json5` 给 EntryAbility、TempAbility 声明 `taskKeeping`，VpnExtAbility 的类型为 `vpn`。权限清单声明了 `KEEP_BACKGROUND_RUNNING` 与 `KEEP_BACKGROUND_RUNNING_SYSTEM`。声明是否获批取决于签名、设备和系统。

`lib/providers/actions/setup.dart::_listen` → `lib/plugins/app.dart::setBackgroundRunning` → `ETS/plugins/AppPlugin.ets::onMethodCall` 发布 SERVICE_START/STOP。`ETS/managers/NotificationManager.ets::subscribe` 使用 UIAbility 上下文申请 `TASK_KEEPING`，并非 VPN 扩展本身的存活证明。原版每次申请都加取消监听，取消后 1 秒重试只检查锁。停止后旧定时器仍可能触发。

**10 已改**。`NotificationManager.setRunning` 串行处理，重复启动只申请一次，解绑时收尾再让出锁，拒绝和取消有日志，取消后不无限重申请。代价是系统取消后需后续有效启动事件才能再次申请。通知存在也不代表流量通过，需同时测出口和业务。`AppPlugin` 的事件派发成功并不等待系统批准。

**第 5 和第 7 次构建日志**　`NotificationManager.ets:106` 的 SDK 提示是手机和平板在 API 21 以前无法使用 `TASK_KEEPING`。HAP 清单的最低 API 是 20，目标 API 是 23。顺利打包不能证明目标手机授予长时任务。编译器也提示部分 RPC 读写、获取 WantAgent 和移除取消监听可能抛异常。请重点复测反复停启、权限拒绝、系统撤销和解锁后的连接，出现异常时记录脱敏 HiLog。未新增系统权限。工作流选用的 SDK 工具包版本为 26.0.0.821，HAP 自身记录的 `compileSdkVersion` 为 26.0.0.105。

华为将 [TASK_KEEPING](https://developer.huawei.com/consumer/en/doc/harmonyos-references/js-apis-backgroundtaskmanager/) 标为特定设备生效的计算任务。**需核实** HarmonyOS 7 手机与侧载 Profile 是否支持、是否获相应权限以及取消原因枚举。检查本机 SDK 的 BackgroundTasksKit 声明、签名 Profile、HiLog 返回码及[长时任务指南](https://developer.huawei.com/consumer/en/doc/harmonyos-guides/continuous-task)。[VpnExtensionAbility 生命周期](https://developer.huawei.com/consumer/en/doc/harmonyos-references/js-apis-vpnextensionability/)没有提供本方案可据以承诺的强杀自动复活保证。未引入伪音频、伪定位或猜测的保活 API。

## 3 · 网络切换和 DNS

- `ETS/managers/NetworkManager.ets` 的 `seedExistingNetworks`、`bearerPriority`、`flushNetworkUpdate`、`subscribe` 排除 VPN。默认网本身是 VPN 时优先使用上一物理网，再按 Wi-Fi、以太网、蓝牙、蜂窝等排序。原来 available 立即刷新，lost 和属性变化等 200 ms，易放大短暂抖动。相同 DNS 加上空网过渡可能漏掉恢复。旧 RPC 未完成时能发送新值，失败回滚后没有独立重试。
- **10 已改**。统一尾随合并 500 ms，持续事件最多推迟到首个事件后约 1.5 秒再排队。按顺序执行，只在成功后提交 netId 与 DNS。稳定离线先报告空 DNS，恢复可用物理网才发明确接口变化。相同地址去重，IPv6 继续带方括号。更新失败依次等待 1、3、10 秒重试，新事件可提前刷新；`VpnExtAbility.watchNetwork` 注册失败也至多补试三次。销毁后旧回调失效。代价是切网新增约半秒，极端拥塞仍要等队列和 RPC。
- `ETS/utils/ConcordClient.ets::updateNetwork` → `concord/crates/api/src/control/network.rs::network_update` → `concord/crates/engine/src/engine.rs::reset_network` 会主动关全部连接、重置会话、触发链路变化。仅 DNS 更新走 `network_changed`，重置解析连接和缓存。故不把 DNS 顺序变化当成切网，也不在短抖动时重建整个 VPN。**仍需核实** 同一 netId 漫游、VPN 覆盖下两个物理网络都在线、Wi-Fi 有连接无互联网时系统回调是否足够。当前代码没有互联网可用性打分，详情对照 [NetworkKit](https://developer.huawei.com/consumer/en/doc/harmonyos-references/js-apis-net-connection/) 和真机事件。
- `VpnExtAbility.toVpnConfig` 给 VPN 设置 198.18.0.2 和可选 fdfe:dcba:9876::2，分路由时增加解析器主机路由。`handleStartService` 向内核传端口 53 通配匹配。`resolveMtu` 将未设或上游 9000 变为 1400，其他值限于 1280–1500。先用 1400，有大包卡顿证据再单独试 1360。应用自带 DoH、IPv6 和外部浏览器另测。
- `lib/common/recipe.dart::_dnsAndNtpEntries` 会在 DNS 未启用时替换默认段，按覆写键改值，`appendSystemDns` 可追加 `system://`。导入后查看生效配置，首轮不要叠加其他 DNS 覆写。模板选国内 DoH 是按常见接入环境设的起点，解析商会看到查询，不能据此保证 DNS 隐私或本地网络可达。

## 4 · SSID 和分应用代理

`ETS/plugins/WifiSsidPlugin.ets::onMethodCall` 读 `wifiManager.getLinkedInfoSync().ssid`，异常返回 null。权限查询与申请固定回 0，`lib/plugins/wifi_ssid.dart::_decode` 将 0 映射为 granted。`AppPlugin.emitNetworkState` 读取默认网络，VPN 场景可能看不到实际 Wi-Fi。`lib/manager/connectivity_manager.dart::_updateSsid` 只在有排除项且判断为 Wi-Fi 时读取，日志可能含真实 SSID。`lib/providers/state/system.dart::suspend` 对排除名单执行精确匹配。它适合主动暂停，不会改善节点可用性。**需核实** 真机授权、返回值及系统隐私限制，先保持排除列表为空。

`EntryAbility.handleGetPackages` 通过 `antifraudPicker.selectFraudApp` 获取所选包名，失败也返回空数组。`lib/providers/state/system.dart::vpnOptions` 把分应用设置传入 `VpnExtAbility.toVpnConfig`，允许列表强制包含自身，排除列表剔除自身。若空允许列表只剩 FlClash 自己，会出现应用内测速成功但浏览器未走 VPN。首次关闭分应用；之后优先少量排除，若使用允许列表，加入实际浏览器、AI 客户端、登录跳转所用应用，保存后主动断开重连。**需核实** 侧载 Profile 对应用选择器权限的授权结果。未擅改系统权限或绕过选择器。

## 5 · 为何需要可选内核补丁

原包 `G/health.rs::NodeHealth.record` 将指定 URL 的存活直接写成此次状态码是否匹配，`alive_for` 缺少该 URL 记录时会回看全局。`G/group.rs::pick_with_members` 中 fallback 首选有效手动固定项，否则取首个存活节点，全部失败时退到第一项。`G/tests/groups.rs::a_fallback_takes_the_first_alive_member` 也覆盖了单次测试失败就改选的情形。

`G/group.rs::dial_failed` 和 `G/outbounds.rs::note_dial_failed` 会根据短时间内拨号失败触发额外检测，拒绝连接可提前触发。fallback 此处统计 TCP 拨号，不能等同于对 HY2 外层 UDP 按固定次数判死。`G/check.rs::process` 先做首轮，随后定时或被唤醒；`Check.check` 合并进行中的轮次和短时间重复请求。`G/urltest.rs::probe` 用 HEAD。与 [Mihomo 的组参数](https://wiki.metacubex.one/config/proxy-groups/) 及 [fallback 文档](https://wiki.metacubex.one/config/proxy-groups/fallback/)一致，不能将 `max-failed-times` 当作恢复防抖参数。

| 20 号补丁涉及的文件 | 具体变化 |
|---|---|
| `G/group.rs` | `Group::new` 只对名为 `AI-Guard` 的 fallback、正间隔、无 provider、两个实际叶节点启用 `PairGuard`。`observe_pair` 核对本组计划、URL、节点身份和网络代次，`pick_with_members` 保留手动固定优先级 |
| `G/urltest.rs` | `run_round` 收齐两方结果才提交；无完整结果不计数。其他组或单次独立测速不直接推动计数。全部失败保持当前方向，不切 DIRECT |
| `G/tests/groups.rs` | 添加暂停时钟测试，覆盖抖动、双失败、回切等待、网络代次和备用失效。原版普通组测试保留。第 4 次云端构建中该测试通过，组测试共 350 项通过、3 项忽略 |
| `.github/workflows/build-ohos.yml` | **30 号补丁**在原有子模块补丁后应用 `.github/patches/ai-guard.patch`，增加 `cargo test --locked -p concord-group`，总时限调至 120 分钟。若测试失败，先修复再构建 |

**约束**　固定组名是本次定制开关，没有新增 YAML 字段。组名改动、转为 provider、多加节点、手动固定，都可能不再执行上述自动策略。其他同名且满足条件的配置也会启用它。更换内核版本需要重新审查。计数和驻留只存于内存，重新构建组或重启内核可能清空。当前补丁不会自动重放用户请求。

## 6 · 个人版身份与更新

| 文件和入口 | 个人版行为 |
|---|---|
| `ohos/AppScope/app.json5`、`ETS/widget/pages/WidgetCard.ets` | 保留系统数值版本，写入新包名。卡片调用 TempAbility 和启动 EntryAbility 均改为 `com.follow.clashzza`。分应用代理里取自身标识的地方由系统提供。Flutter 与 ArkTS 两端的 `com.follow.clash/…` 是进程内通道名，保持两端一致。 |
| `lib/common/app_update.dart` 的 `installedVersionLabel`、`appUpdatesEnabled` | 显示完整个人版名称 `v0.9.7 Fo zza personally`，保留上游 tag 的版本解析能力。鸿蒙环境或带有个人版编译参数时均关闭应用更新。 |
| `lib/bootstrap.dart::_initApp`、`lib/providers/config.dart` 的 `AppSetting.build`、`buildConfigOverrides`、`writeConfig` | 跳过启动时的应用更新操作，初始、加载与恢复设置均关闭自动检查。保留原始配置结构以兼容旧备份。 |
| `lib/views/about.dart`、`lib/views/developer.dart` | 收起检查按钮、自动检查开关、通道选择器及开发者下载测试。保留贡献者、许可和项目链接。 |
| `lib/providers/actions/update.dart`、`lib/common/request.dart` | `checkUpdate`、`testDownload`、`install` 在个人版直接返回。额外拦截版本请求、稳定版和预览版查询及新包下载。已有的节点订阅等资源更新逻辑不变。 |
| `test/widgets/personal_build_test.dart` 和原有的 `test/common/release_version_test.dart` | 覆盖版本标签、旧配置、关于页面、手动与自动触发、两个应用发布通道和更新下载。普通宿主与个人版参数分别验证。 |

个人版升级需要重新构建和手动重签，建议自行关注上游修复。关停应用更新只涉及 FlClash 的应用更新功能，不影响系统安装管理、用户主动打开项目网页、订阅刷新和规则下载。
