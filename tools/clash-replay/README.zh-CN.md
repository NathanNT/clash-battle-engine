# 常驻模拟引擎

[English](README.md) · [Français](README.fr.md) · [项目简介](../../docs/README.zh-CN.md)

桥接层在本地常驻工作进程中运行指定版本的《部落冲突》战斗库（Android x86-64，19.32.4 或 19.32.21）。加载 `libg.so` 时会根据库自身的签名识别版本，因此同一个工作进程可同时支持这两个版本。每个进程只需加载一次数据表，同一时间只处理一场战斗。网页应用和 Python 客户端共用这些工作进程。请使用同一版本的游戏库和数据表；它们不包含在本仓库中，需来自你自己的游戏副本。

## 首次模拟战斗

准备 Python 3.11 或更高版本、Android NDK r30 以及[受支持的通用 APK](../village-viewer/README.zh-CN.md#启动完整应用)。如果使用 Linux x86-64 或 WSL2，还需在本地准备 Android 用户空间归档包并启动 Docker。参阅[导出用户空间的步骤](../village-viewer/README.zh-CN.md#linux-x86-64-或-wsl2)。

```sh
python3 -B tools/clash-replay/verify_reference.py \
  --apk /path/to/Clash.apk --ndk /path/to/android-ndk-r30 \
  --resident-runtime /path/to/android-api34-x86_64.tar
```

如果使用离线 Android x86-64 虚拟机，请将 `--resident-runtime` 及其参数值替换为 `--android-serial emulator-5554`。在 Windows 上，请使用 `py -3` 启动 Python，并将文件路径改为 Windows 格式。必要时可用 `--adb /path/to/adb` 指定 ADB 的路径。

首次运行时，脚本会编译工作进程和桥接层，从 APK 准备游戏数据表，并将二进制文件放入 `.tools/game-runtime/`。随后脚本会运行三次基准战斗，并额外运行一次不部署部队的对照测试。

升级已有运行环境时，请先停止服务，再带上 `--ndk` 参数重新运行上述命令。脚本会重新编译工作进程和桥接层，保留本地数据表。省略 `--ndk` 时，启动器会复用已准备好的文件。

## 19 级大本营的建筑变体

对于家乡的默认阵型（槽位 `0`），若使用弓箭手大本营（Archer Town Hall），请在 `level.buildings` 中将大本营条目设为 `"lvl": 18` 和 `"building_variant": {"0": 119000001}`。原生加载器要求变体按阵型存储为对象，单独的数字 ID 会被忽略。保存回放时请保留各阵型对应的键。

防守方也必须满足解锁该变体的条件。手动构造回放时，村庄中应有 17 级实验室（`data: 1000007`、`lvl: 16`），并在 `defender.unit_upgrades` 中加入 15 级弓箭手（`{"id": 4000001, "cnt": 14}`）。符合条件的进攻单位进入射程时，原生引擎会生成弓箭手。

使用上方第一条命令重新构建缓存的桥接层，确保同时传入 `--apk` 和 `--ndk`。验证脚本会分别在启用和未启用变体的情况下检查 19 本回放。已有运行环境的用户可以在运行 `verify_reference.py` 时，在常用参数后加上 `--check-variants` 重复此项检查。

## 建筑大师基地与部落都城

要了解地图、军队和指令如何传入模拟器，请先看 [native_trial.py](../village-viewer/native_trial.py) 中的 `simulate`。[replay_document.c](replay_document.c) 负责将这些状态加载到引擎中。兼容的工作进程会声明 `districtReplayVersion: 1`。

完成设置后，可测试阵型库中的 45 个阵型。在 Linux 上将 `CLASH_TRIAL_RUNTIME` 设为 Android 用户空间归档包路径，或将 `CLASH_TRIAL_SERIAL` 设为离线 Android 虚拟机的序列号。然后运行 `python3 -B -m unittest discover -s tools/village-viewer -p test_native_trial.py`。

## 本地运行环境

仓库将工作进程可执行文件放在 [`bin/android-x86_64/`](bin/android-x86_64/) 中。请将本地配套的 `libclash_sim.so` 放入同一目录。[Playground 启动器](../village-viewer/README.zh-CN.md#启动完整应用)使用该桥接层和指定版本的通用 APK 准备运行环境和游戏数据表。

```sh
python3 tools/clash-replay/prepare_game.py --apk /path/to/Clash.apk
python3 tools/clash-replay/verify_reference.py --android-serial emulator-5554
```

Linux 用户请使用启动指南中介绍的本地 Android 用户空间归档包。

```sh
python3 tools/clash-replay/verify_reference.py --resident-runtime /path/to/android-api34-x86_64.tar
```

启动器也兼容早期强化学习（RL）实验使用的归档包。

- `rootfs.tar` 提供 Android x86-64 的 Bionic 链接器和系统库。配套的游戏库位于 `/data/local/tmp/clash-bundle/lib/libg.so`，其原生依赖库位于同一目录。战斗数据表位于 `/data/local/tmp/clash-bundle/assets/`。
- `workspace.tar.gz` 提供下表所列的文件。路径均相对于归档包的根目录。启动器只恢复允许列表中的数据。

| 路径 | 内容 |
| --- | --- |
| `extracts/derived/game-data-19.32.4/game_database/` 和 `release.json` | 游戏实体和构建版本信息。 |
| `extracts/derived/game-data-19.32.4/decoded/` | 已解码的游戏数据表，供查看器的配置和升级进度工具使用。 |
| `extracts/derived/offline-replay-19.32.4/th19-yeti9-local.json` | 同一构建版本的原生模板，用于构造进攻。 |
| `extracts/derived/layout-resolution-catalog/layouts/` | 阵型库中已解析的村庄。逐个导入阵型时可选。 |
| `extracts/derived/clash-layout-db/data/` | 可选的阵型库元数据。 |
| `extracts/derived/village-viewer/compositions/` | 可选的已保存配兵方案。 |

请使用 19.32.4 版的 x86-64 游戏库及配套数据。提供已准备好的运行包时，Docker 使用包内的工作进程和桥接层。对于旧版归档包和运行包，Docker 也可以使用当前仓库中的兼容工作进程和桥接层。如需使用全部现有功能，请使用当前代码构建的运行包。安装好本地资源和 Python 依赖包后，Python 进程和容器均可离线运行。

## 验证归档中的运行环境

```sh
python3 -B tools/clash-replay/verify_reference.py --resident-runtime /path/to/rootfs.tar
```

该命令在一个常驻工作进程上连续运行三次仓库中的原生回放，逐次核对星数、摧毁率和战斗结束时的逻辑帧编号。它还会移除所有部署指令，重新运行该场景并检查得分。

## Python 接口

将 `tools/clash-replay/` 加入 Python 模块搜索路径。运行命令会加载 Bionic 环境，或使用 Docker 运行指定的镜像。

```python
import json
from pathlib import Path

from clash_sim import ReplayPool
from linux_runtime import linux_worker_command

command = linux_worker_command(archive=Path("/path/to/rootfs.tar"))
document = json.loads(Path("examples/reference-19.32.4/attack.json").read_bytes())
first_tick = document["cmd"][0]["c"]["base"]["t"]

with ReplayPool(2, worker_command=command) as pool:
    score = pool.run(document)
    batch = pool.run_many([document, {**document, "cmd": []}])
    with pool.session({**document, "cmd": []}) as battle:
        battle.live_step(first_tick, buildings=False, actors=False)
        observation = battle.live_step(first_tick + 1, document["cmd"], actor_health=True)
        battle.reset()
```

`run` 和 `run_many` 接受原生回放文档或其 UTF-8 字节序列。`ticks` 和 `actor_ticks` 分别指定在哪些绝对逻辑帧采集建筑和战场单位的状态。每个参数最多接受 512 个按升序排列且不重复的帧编号。如果工作进程支持，还可以用 `actor_health`、`projectiles`、`spells` 和 `defenses` 获取单位生命值、投射物、法术和防御设施的状态。

每个会话会独占一个工作进程。`step_to` 将会话推进到指定帧，也可部署一个兵营单位。`live_step` 在当前帧将原生指令加入队列，再向目标帧推进。`commandApplied` 表示单条指令的执行情况。如果无法立即确认，返回值为 `null`。在兼容的工作进程中，可以用 `recalls=True` 查看回溯法术召回的单位组。

一个逻辑帧（tick）为 16 毫秒。地图上每格对应 512 个原生坐标单位。只需测试计分速度时，请关闭可视化状态采集。重置会在同一工作进程中重新加载场景，游戏数据表仍保留在内存中。`pool.memory()` 返回工作进程的常驻内存（RSS）和 CPU 时间。

## 编译桥接层

使用 Android NDK r30 可从仓库中的源码编译发行版提供的两个二进制文件。

```sh
python3 -B tools/clash-replay/clash_sim.py \
  --worker-dir tools/clash-replay/bin/android-x86_64 --ndk /path/to/android-ndk-r30
```

C 接口在 [`clash_sim.h`](clash_sim.h) 中声明。调用 `clash_initialize` 时传入游戏库和数据路径。用 `clash_run` 运行完整回放，或用 `clash_load`、`clash_live_step`、`clash_state` 和 `clash_close` 控制会话。使用完状态采集缓冲区后，请调用对应的释放函数。

早期借助 ARM64 客户端运行基准战斗的工具仍然可用，其专用构建配置见 [`build.ps1`](build.ps1) 和 [`inspect_document.py`](inspect_document.py)。

## 性能测试和训练示例

启动器恢复配套数据后，即可运行性能测试或训练示例。

```sh
python3 -B tools/clash-replay/benchmark.py --resident-runtime /path/to/rootfs.tar --workers 1 2 4
python3 -B tools/clash-replay/rl_example.py --resident-runtime /path/to/rootfs.tar
```

性能测试会检查多次运行的结果是否一致，并记录冷启动耗时、常驻进程的 p50/p95/p99 延迟、并行吞吐量和内存占用。使用单独准备的运行包和 Android 用户空间归档包时，请参考[已公布的性能测试数据](../../docs/performance.zh-CN.md)中的命令。

[训练示例](rl_example.py)运行两个原生环境，根据建筑生命值和星数计算奖励。
