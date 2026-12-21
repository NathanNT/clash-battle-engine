# 在阵型库的村庄上模拟进攻并回放

[English](catalog-replay.md) · [Français](catalog-replay.fr.md) · [项目简介](README.zh-CN.md)

请先按照[快速开始](README.zh-CN.md#在本地运行)的说明，在本地启动完整版 Clash Playground。本例使用一个 7 级大本营防守阵型，进攻方有 8 条 1 级飞龙。从第 1 秒到第 8 秒，每秒部署一条飞龙。

在仓库根目录下使用 Python 3.11 或更高版本运行以下命令，载入项目自带的村庄。

```sh
python3 examples/catalog_replay.py examples/villages/th7-0482fd0344714c78.json --output attack-replay.json
```

也可以将文件路径换成[其他内置村庄](../examples/villages/)的路径。如果 Playground 使用了其他端口，请指定服务器地址，例如 `--server http://127.0.0.1:8789`。

脚本将阵型和进攻指令发送到 `POST /api/inference`，再调用 `POST /api/replay`，核对保存的星数、摧毁率和战斗结束时的逻辑帧编号。

在 Clash Playground 中点击 **Open replay file**（打开回放文件），选择 `attack-replay.json`，然后选择播放速度即可观看战斗。
