# 常驻模拟引擎性能

[English](performance.md) · [Français](performance.fr.md) · [项目简介](README.zh-CN.md)

测试使用 Intel Core i5-14600K，在 WSL2 中运行 Ubuntu 24.04，系统可用的逻辑处理器为 15 个。Docker 版本为 29.1.3，每个容器运行一个离线 Android x86-64 工作进程。游戏运行包在本地使用 Android NDK r30 生成。

| 工作进程数 | 进程池启动耗时（ms） | 预热后请求 p50（ms） | 预热后请求 p95（ms） | 原生引擎 p50（ms） | 并行模拟（场/秒） | 工作进程总 RSS（MiB） |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1,593.0 | 2.510 | 3.123 | 1.366 | 377.1 | 138.0 |
| 2 | 1,565.7 | 2.946 | 3.788 | 1.617 | 702.2 | 276.0 |
| 4 | 1,874.5 | 3.441 | 3.914 | 1.982 | 1,042.1 | 552.1 |

进程池启动耗时包括创建容器和初始化工作进程，此时 Docker 镜像已缓存，游戏运行包也已准备好。预热后的请求延迟包括 Python 处理和进程间通信的耗时。原生引擎耗时包括解析输入、初始化战场和逐帧推进战斗。总 RSS 是加载完成后各工作进程的常驻内存之和。p50 表示中位数，p95 表示第 95 百分位数。

预热后的延迟测试使用[持续 1,316 个逻辑帧的基准进攻](../examples/reference-19.32.4/attack.json)。吞吐量测试交替运行这场进攻和不部署部队的对照场景。测试会检查多次运行的得分是否一致，全程不采集状态快照。

这些数据仅代表该小型场景。村庄规模、战斗时长和是否采集状态都会影响耗时。

## 复现测试

请先完成[引擎快速入门](../tools/clash-replay/README.zh-CN.md#首次模拟战斗)，然后在仓库根目录下运行以下命令。使用与快速入门相同的 Android 用户空间归档包。

```sh
python3 -B tools/clash-replay/benchmark.py \
  --resident-runtime /path/to/android-api34-x86_64.tar \
  --bundle .tools/game-runtime/19.32.4 \
  --workers 1 2 4 --samples 128 --warmup 24 --stress 512 \
  --output .tools/benchmark-docker.json
```

输出的 JSON 还包含延迟百分位数、原生引擎各阶段耗时、交互式会话的重置和单步推进耗时、并行请求延迟、CPU 时间以及每个工作进程的 RSS。添加 `--frames` 可测量采集 4 次建筑状态快照的开销。
