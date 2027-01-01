<h1 align="center">
  <img src="../tools/village-viewer/web/playground-logo.svg" width="56" height="56" align="absmiddle" alt="">
  Clash Battle Engine
</h1>

<p align="center">
  <picture>
    <source media="(max-width: 720px)" srcset="images/clash-playground-attack-mobile.gif">
    <img src="images/clash-playground-attack.gif" width="100%" alt="Clash Playground 回放一场对阵 17 级大本营的三星进攻，采用飞盾战神前戏配合树根骑士的打法">
  </picture>
</p>

<p align="center">
  <a href="media/clash-playground-v1-demo.gif"><strong>完整演示（GIF）</strong></a>
  · <a href="media/clash-playground-v1-en.mp4" title="英文有声演示，1 分钟，21 MB">1080p MP4</a>
  · <a href="#在本地运行">快速开始</a>
  · <a href="#参与贡献">参与贡献</a>
  · <a href="../README.md">English</a>
  · <a href="README.fr.md">Français</a>
</p>

在 **Clash Playground** 的[村庄编辑器](../tools/village-viewer/README.zh-CN.md#创建和测试村庄)中设计阵型，实时指挥进攻或提前编排部署顺序，再通过[战斗动画回放](../tools/village-viewer/README.zh-CN.md#战斗动画)查看部队从哪里突破了防线。三种模式均通过更新后的 19.32.4 桥接层调用游戏原生引擎，该桥接层也支持 19.32.21 游戏库。[建筑大师基地](../tools/village-viewer/README.zh-CN.md#建筑大师基地)和[部落都城](../tools/village-viewer/README.zh-CN.md#部落都城)仍处于实验阶段。

**一个神经网络正在用这个引擎学习进攻**：先模仿，再从自己的战斗中学习。论文、结果和测评工具见 [AI play Clash](https://github.com/NathanNT/AI-play-clash)（英文）。

## 在本地运行

本文档使用简体中文。应用界面目前支持英语和法语，默认显示英语。点击齿轮图标即可在 **Settings**（设置）中切换语言。

### 离线预览

在仓库根目录下使用 Python 3.11 或更高版本启动预览。Windows 用户请将 `python3` 替换为 `py -3`。

```sh
python3 tools/village-viewer/preview.py
```

服务启动后，可打开[17 本部落战阵型 #132（等距视图）](http://127.0.0.1:8788/?layout=th17-76f4e8ad7e7993e8)或[19 本防御阵型 #10（俯视图）](http://127.0.0.1:8788/?layout=th19-2f03efe41b696c5f&view=plan)。点击建筑即可查看详情。将页面加入书签，下次就能直接回到同一个村庄和视图。

[预览模式](../tools/village-viewer/README.zh-CN.md#浏览村庄)用几何图形标记建筑等对象，内置 15 个家乡村庄，涵盖 7 至 19 级大本营。[完整演示](media/clash-playground-v1-demo.gif)展示了加载可选本地美术资源后的战斗效果。

### 编辑阵型和模拟战斗

1. 选择[运行环境](../tools/village-viewer/README.zh-CN.md#启动完整应用)，确认 APK 版本受支持。在 Linux 或 WSL2 上，可使用 Docker 和本地 Android 用户空间归档包。也可以通过 ADB 连接离线的 Android x86-64 虚拟机。
2. 按照[引擎快速入门](../tools/clash-replay/README.zh-CN.md#首次模拟战斗)的步骤，使用 Android NDK r30 编译桥接层并准备游戏数据库。连续运行三次[基准战斗](../examples/reference-19.32.4/result.json)，每次的预期结果都是 **3 星、摧毁率 100%、战斗在第 1316 个逻辑帧结束**。
3. 如果预览服务还在运行，请按 `Ctrl+C` 停止服务，释放端口 8788。

**只使用编辑器**。准备好数据库后，请在同一个 Python 环境中依次运行以下两条命令。

```sh
python3 -m pip install jsonschema==4.25.1
python3 tools/village-viewer/serve.py
```

**使用编辑器并模拟战斗**。请使用下方的 Linux 命令之一，或参阅 [Windows 运行说明](../tools/village-viewer/README.zh-CN.md#android-x86-64-虚拟机)。如果缺少 `jsonschema`，Linux 启动器会自动安装。

```sh
# 在 Linux x86-64 或 WSL2 上使用 Docker 和本地 Android 用户空间归档包
bash tools/village-viewer/run_linux.sh --resident-runtime /path/to/android-api34-x86_64.tar

# 通过 ADB 在离线的 Android x86-64 虚拟机中运行工作进程
bash tools/village-viewer/run_linux.sh --android-serial emulator-5554
```

打开 [Clash Playground](http://127.0.0.1:8788/)。离线阵型库含 [15 个家乡村庄](../examples/villages/)、15 个建筑大师基地和 30 个部落都城阵型，覆盖全部 9 个都城区。可按都城区和等级筛选阵型。建筑大师基地和部落都城的阵型根据公开图片重建，地形、陷阱、城墙和建筑等级均为估计值。游戏资源和提取的数据表都保存在本机。

## 模拟与回放

家乡模式的工作进程只需加载一次原生战斗引擎，之后便可逐个逻辑帧推进每场战斗。实时指挥和预先编排的进攻共用同一套模拟代码。战斗结束后，可以导出记录，查看村庄状态并重放操作。Python 和 C 接口还支持无界面批量模拟、单步推进和按需采集状态，便于开展策略搜索和强化学习实验。详见[常驻模拟引擎指南](../tools/clash-replay/README.zh-CN.md)。

仓库提供桥接层源码和工作进程可执行文件。完整运行环境还需要你在本地提供 `libclash_sim.so`、`libg.so`、Android 系统库及配套的游戏数据。

[示例：通过 API 模拟进攻并打开回放](catalog-replay.zh-CN.md)。[性能基准测试](performance.zh-CN.md)列出了冷启动耗时、预热后的请求延迟、吞吐量和工作进程内存占用，并说明如何复现测试。

<details>
<summary>内部项目与开发历程</summary>

| 项目 | 用途 |
| --- | --- |
| [AI play Clash](https://github.com/NathanNT/AI-play-clash) | 我们利用模拟战斗训练强化学习模型，探索 AI 辅助教学。论文、结果和测评工具已公开（英文）。完整的训练流程和模型权重暂未公开。 |
| 进攻策略脚本 | 脚本仅用于离线模拟。我们正在为约 80 种配兵方案开发策略，测试下兵位置和法术施放时机。可以从[等距视角](images/clash-playground-attack.gif)或[俯视视角](images/clash-playground-top-down.png)观看飞盾战神配合树根骑士进攻 17 本阵型。 |
| video-to-sim | 早期研究。我们利用计算机视觉，把录制的进攻视频还原到离线模拟器中，包括阵型、配兵和下兵顺序。该工具从不连接游戏。 |
| Clash of Clans | 研究项目记录战斗机制、文件格式和游戏资源。我们为研究过的每个客户端版本保留参考数据。 |
| Clash Layout DB | 阵型库收录约 5,000 个阵型，按大本营等级和阵型类型分类。Clash Playground 自带的 [15 个家乡阵型](../examples/villages/)选自该库。 |
| Visual Layout Resolver | 我们利用计算机视觉从截图重建阵型，无需连接游戏。[15 个建筑大师基地和 30 个部落都城阵型](../tools/village-viewer/web/public-plans.json)就是用这种方式制作的。 |
| Clash Layout Resolver | 这个内部工具通过已登录的游戏会话获取分享链接中的阵型数据。联网解析工具与模拟器相互独立。本仓库只包含[处理已保存阵型的离线工具](../tools/share-link-resolver/)。 |

项目最初使用自行开发的确定性 C++ 模拟器。每增加一种兵种或防御设施，就要重新实现并验证相应规则。即使时序只有细微差异，也可能改变战斗结果。早期的 C++ 引擎、查看器和截图保存在 [archive 分支](https://github.com/NathanNT/clash-battle-engine/tree/archive)。

</details>

## 参与贡献

欢迎反馈问题、贡献翻译、修正文档，或改进模拟器和 Clash Playground。

1. **反馈问题或提出建议。** 先查看[已有的议题](https://github.com/NathanNT/clash-battle-engine/issues)，也可以[新建议题](https://github.com/NathanNT/clash-battle-engine/issues/new)。报告问题时，请注明操作系统、使用的模式、复现步骤、预期结果和实际结果。
2. **提交改动。** [将仓库派生到你的账号](https://github.com/NathanNT/clash-battle-engine/fork)（Fork），在自己的仓库中新建分支并将改动推送到该分支。在 GitHub 上点击 **Compare & pull request**，将目标设为 `NathanNT/clash-battle-engine:main`。请说明改动内容，并附上相关议题的链接（如有）。
3. **说明验证方式。** 修改文档后，请检查所改语言版本中的链接。修改代码后，请按需运行 [Playground 测试](../tools/village-viewer/README.zh-CN.md#测试)或[基准战斗](../tools/clash-replay/README.zh-CN.md#首次模拟战斗)，并注明未能测试的部分。

请勿在议题或拉取请求中上传 APK、游戏专有库、提取的游戏资源或个人信息。反馈模拟结果差异时，建议使用[内置村庄](../examples/villages/)提供最小复现示例。

---

本项目为非官方项目，未获 Supercell 认可。详情请参阅 [Supercell 粉丝内容政策](https://supercell.com/en/fan-content-policy/)。

[完整免责声明](DISCLAIMER.zh-CN.md) · [原创代码的 MIT 许可证](../LICENSE)
