# Clash Playground

[English](README.md) · [Français](README.fr.md) · [项目简介](../../docs/README.zh-CN.md)

在浏览器中查看阵型、设计村庄并测试进攻策略。完整版支持家乡、建筑大师基地和部落都城。应用界面提供英语和法语，本文保留了英文版的按钮和菜单名称，方便对照操作。

## 浏览村庄

在仓库根目录下使用 Python 3.11 或更高版本启动预览。

```sh
python3 tools/village-viewer/preview.py
```

打开 [localhost:8788](http://127.0.0.1:8788/)。预览版与完整版使用同一个渲染器，内置 15 个阵型，用几何图形标记建筑等对象。可以切换 **Isometric**（等距视图）和 **Top-down**（俯视图），点击查看对象详情，拖动平移地图，用滚轮或缩放按钮调整比例。Windows 用户请将 `python3` 替换为 `py -3`。

点击齿轮图标打开 **Settings**（设置）。默认界面语言为英语，主题为 **Dark**（深色）。可以切换到法语，也可以选择 **Light**（浅色）、**Clash**（游戏风格）或 **Minimal**（极简）主题。浏览器会记住你的偏好。编辑阵型和模拟战斗需要启动完整版。

## 启动完整应用

请使用 Python 3.11 或更高版本和[通用 APK 19.32.4（190032005）](https://www.apkmirror.com/apk/supercell/clash-of-clans/clash-of-clans-19-32-4-release/clash-of-clans-19-32-4-2-android-apk-download/)。APK 文件的 SHA-256 校验值如下。

```text
99b5441d2a85602801d3eedb14f37240641716f6e295c1c8a8dac5809d210bb0
```

按照[引擎快速入门](../clash-replay/README.zh-CN.md#首次模拟战斗)编译桥接层，准备本地游戏数据库和运行包。如果已经单独编译了兼容的桥接层，请将它放在[工作进程目录](../clash-replay/bin/android-x86_64/)下，并通过 `--apk` 参数生成相同的缓存。

应用从本地磁盘读取 [15 个内置村庄](../../examples/villages/)。Docker 中的工作进程和 Android 虚拟机均离线运行。网页服务的默认地址是 [localhost:8788](http://127.0.0.1:8788/)。

### Linux x86-64 或 WSL2

安装 Docker 并启动其守护进程。如果已导出 Android 14 x86-64 Bionic 归档包，请在仓库根目录下运行以下命令。

```sh
bash tools/village-viewer/run_linux.sh --apk /path/to/Clash.apk --resident-runtime /path/to/android-api34-x86_64.tar
```

如果还没有归档包，请先启动 Android 14（API 34）Google APIs x86-64 的 userdebug 模拟器。让虚拟机进入飞行模式并保持 Wi-Fi 关闭。用 `adb devices` 确认序列号。导出工具通过虚拟机自带的 `su 0` shell 读取系统库。

这一步只需执行一次。归档包默认保存为 `.tools/game-runtime/android-api34-x86_64.tar`，启动器会自动识别。之后即使关闭虚拟机，也可以在 Linux 上启动应用。

```sh
python3 tools/clash-replay/export_bionic.py --android-serial emulator-5554
bash tools/village-viewer/run_linux.sh --apk /path/to/Clash.apk
```

### Android x86-64 虚拟机

使用同一台虚拟机，使其保持离线并关闭 Wi-Fi。宿主机运行网页服务，通过 ADB 将战斗操作发送给虚拟机内的工作进程。

```sh
bash tools/village-viewer/run_linux.sh --apk /path/to/Clash.apk --android-serial emulator-5554
```

如果使用 Windows 或其他兼容的宿主系统，请先安装 Python 和 Android 平台工具，再在仓库根目录下运行以下等效命令。

```sh
python -m pip install jsonschema==4.25.1
python tools/village-viewer/serve.py --apk /path/to/Clash.apk --android-serial emulator-5554
```

| 参数 | 用途 |
| --- | --- |
| `--prefetch-layouts` | 启动时读取并校验每个内置 JSON 文档。 |
| `--offline-layouts` | 使用内置阵型。首次运行时默认启用。 |
| `--no-public-layouts` 和 `--layouts` | 指定本地阵型目录。 |
| `--port 8789` | 更改网页服务端口。 |
| `--resident-workers 4` | 设置进程池大小。一场实时指挥的战斗会独占一个工作进程。 |
| `--replay-adb /path/to/adb` | 指定连接虚拟机时使用的 ADB 可执行文件。 |
| `--sprite-archive` 和 `--rendered-sprites` | 提供本地精灵图。缺少精灵图时，渲染器会用几何图形代替。 |
| `--resident-data` | 从兼容的已有强化学习工作区归档包恢复数据。 |

启动器也能复用已有的 Bionic 环境，或配套的旧版 `rootfs.tar` 和 `workspace.tar.gz`。有关文件结构和基准回放验证步骤，请参阅[运行环境指南](../clash-replay/README.zh-CN.md#本地运行环境)。

## 创建和测试村庄

1. 打开 **Village editor → New**（村庄编辑器 → 新建）。选择村庄类型，输入名称，再选 **Blank layout**（空白阵型）或 **Example layout**（示例阵型）。设置初始等级，点击 **Create and edit**（创建并编辑）。
2. 放置建筑和陷阱，拖动即可移动。选中建筑可调整等级。选择 **Walls**（城墙）后在地图上拖动，即可铺设一排城墙。用 **Undo**（撤销）和 **Redo**（重做）修正操作。
3. 点击 **Save**（保存），将阵型保存在当前浏览器的 **Play → My villages**（开始游戏 → 我的村庄）中。若要在其他设备上使用，点击 **Export JSON**（导出 JSON）。
4. 在 **Army editor**（军队编辑器）中选择相同的村庄类型并完成配兵。返回阵型页面，点击 **Test**（测试）。

点击阵型名称，可浏览 15 个家乡村庄、15 个建筑大师基地（建筑大师大本营 3 至 10 级）和 30 个部落都城阵型。都城列表的前 9 张卡片分别展示各都城区的一个阵型。按都城区和等级筛选，可查看 5 个都城之巅阵型（6 至 10 级），以及其余 8 个都城区的 25 个阵型。使用阶段切换控件在建筑大师基地的两张地图之间切换。**My villages** 仅显示你自己保存的阵型。

更新后的 19.32.4 桥接层通过 `libg.so` 运行这三种模式。已有安装的升级步骤见[引擎快速入门](../clash-replay/README.zh-CN.md#首次模拟战斗)。

如果只需要编辑器，请先准备好数据库，再按照[编辑器启动说明](../../docs/README.zh-CN.md#编辑阵型和模拟战斗)安装 `jsonschema` 并启动 `serve.py`。未启动工作进程时，两种实验模式都使用浏览器中的简化预览。

分享链接解析工具目前还无法恢复都城区或建筑大师基地的完整状态。这 [45 个阵型](web/public-plans.json)根据公开图片重建，文件中附有来源链接。将模拟结果与实际战斗比较前，请核对地形、等级、陷阱、城墙、朝向及此前战斗造成的损毁。

### 建筑大师基地

创建基地时设置 **Starting camps**（初始兵营）。选择 **Both villages**（两个村庄）可并排查看两个阶段，也可以用箭头在建筑大师村庄和奥仔哨站之间切换。

为每个阶段选择战争机器或战斗直升机。在 **Live**（实时指挥）模式下，选中已部署的卡片，点击 **Activate ability**（激活技能）。在 **Planned**（预先编排）模式下，设置时间后点击 **Schedule ability**（定时激活技能）。未设置时间的卡片保留原有的自动行为。被动技能无需操作。摧毁第一阶段的全部建筑后，选择 **To the outpost**（前往哨站），即可让幸存部队进入第二阶段。

### 战斗界面

三种模式均可在 **Settings → Troops below the village**（设置 → 在村庄下方显示部队）中，将部署卡片从默认侧栏移到地图下方的横向滚动栏。将鼠标悬停在卡片上、用键盘聚焦卡片或长按卡片即可查看详情。村庄选择器下方会显示摧毁率、星数和剩余时间。

### 推荐配兵

在进攻面板或军队编辑器中选择 **Featured armies**（推荐配兵）。编辑后的方案会保存为个人副本。模板采用本地阵型库中可用的最高等级。建筑大师基地的每套方案包含 6 个兵营，并配备战争机器或战斗直升机。都城突袭方案占用 240 至 250 格兵力空间和 6 至 7 格法术空间。

建筑大师基地的配兵参考了[皮卡配炸弹兵](https://coc.tools/attack?bh=10&s=pekka-spam)、[暗夜女巫配飞龙宝宝](https://coc.tools/attack?bh=10&s=night-witch-baby-dragon)、[飞龙宝宝配加农炮战车](https://coc.tools/attack?bh=10&s=baby-dragon-spam)、[骷髅气球配飞龙宝宝](https://coc.tools/attack?bh=9&s=baby-dragon-drop-ship)和[玩家分享的电火法师配兵](https://www.reddit.com/r/ClashOfClans/comments/15dtil2/)。最后一套在此搭配战争机器。

部落都城的模板参考了社区分享的[超级矿工](https://www.reddit.com/r/ClashOfClans/comments/1nr0gid/)、[高山戈仑石人](https://www.reddit.com/r/ClashOfClans/comments/1cufvw0/)、[超级电磁炮](https://www.reddit.com/r/ClashOfClans/comments/1jlqv0i/)、[野猪骑士](https://www.reddit.com/r/ClashOfClans/comments/1dvcz72/)和[攻城槌](https://www.reddit.com/r/ClashOfClans/comments/1984pun/)配兵方案。

### 部落都城

在编辑器中选择 **District**（都城区），根据地形布置阵型。河流和桥梁会影响地面部队的行进路线。突袭时打开 **Deployment**（部署区域），即可看到绿色部署区随着建筑被摧毁而扩大。如果本次进攻结束后都城区仍未被完全摧毁，选择 **Next wave**（下一波）即可保留此前造成的损毁并继续进攻。

### 战斗动画

三种模式均可切换到 **Isometric**（等距视图），并在地图工具栏中打开 **Animations**（动画），查看部队移动、防御设施开火、命中效果和建筑摧毁过程。此开关只影响战斗和回放的显示效果，不影响模拟结果。

本地场景和按钮纹理从 `extracts/derived/village-viewer/reference-sprites/landscapes/` 加载，动画图集从 `extracts/derived/village-viewer/battle-clips/` 加载。这两个文件夹均为可选项，Git 会忽略它们。缺少资源时，界面使用标准控件和彩色标记。

## 设置进攻

以下步骤适用于已启动原生工作进程的家乡模式。

1. 选择大本营等级和阵型库中的阵型，或导入已解析的 JSON、JCL 阵型或合成的 CJSON 阵型。指定大本营等级范围，并分别调整建筑和城墙的升级进度。从 18 级大本营起可使用超级充能。
2. 选中建筑查看详情。视建筑类型和可用设置而定，可以调整攻击目标、朝向、弹药、守方英雄、部落城堡援军或自制防御设施。打开 **Adjustable**（可调整），可高亮显示设置值来自估算、外部输入或手动编辑的建筑。
3. 打开 **Attack**（进攻）。导入配兵链接或 JSON，选择已保存的方案，或打开 **Army composition editor**（配兵编辑器）。格式 2 支持法术、英雄、装备、战宠和攻城机器内的援军。格式 1 只包含兵营中的部队。
4. 在 **Battle rules**（战斗规则）中选择规则修正项，或设置 **Army progression**（军队升级进度），调整部队、英雄、法术、英雄装备和攻城机器的等级。攻守双方的大本营等级可以不同。升级进度依据前一级和当前所选大本营对应的等级上限计算，攻城机器的等级还需满足攻城机器工坊的要求。

**阵型没有说明的内容。** 在英雄殿堂出现之前绘制的阵型会补上一座英雄殿堂，并为每个旧英雄祭坛放置一面英雄旗帜；17 本及以上缺少制造站的阵型会补上制造站。它们放在离中心最近的空位。空的制造站会随机装入一种赛季防御，你可以更改。否则村庄会比真实的更容易。18 本和 19 本的满级村庄默认没有超级充能。当超过一半的军队为飞行单位时，大守护者会飞行。

在 **Planned**（预先编排）模式下，选择卡片、部署时间（秒）和地图格子即可添加指令。部署英雄或攻城机器后，可以添加激活技能或释放援军的指令。建筑、部署指令、战场单位、投射物、法术和防御设施状态各有独立的显示图层。播放速度和画面刷新率可分别调整。只需计分时，关闭所有图层并使用 **Instant**（即时结算）。

每个服务器同一时间只能进行一场实时指挥的战斗。如果至少有两个工作进程，就能在实时战斗期间同时运行回放。

在 **Live**（实时指挥）模式下，选择 **Prepare attack**（准备进攻）。首次有效部署会启动战斗计时器。如果没有部署，30 秒侦察时间结束后也会自动开始计时。可以按 ×1、×2、×4 或自定义速度运行，随时暂停和继续。引擎会检查部署位置是否有效。使用回溯法术后，选择 **Recalled units**（已召回的部队）即可重新部署原来的一组单位。

战斗结束后，可将记录下载为 JSON 文件，再点击 **Open replay file**（打开回放文件）重新打开。回放使用记录中的村庄、军队和各条操作指令对应的逻辑帧。

### 回放工作室

在 **Attack** 面板中打开 **Replay Studio**（回放工作室）。家乡战斗结束后，也可从得分下方打开。先载入一场进攻，拖动时间轴浏览回放，或在 **Analysis**（分析）中选择事件跳转到相应时刻。选中指令即可修改执行时间或位置，也可以在当前轨道上撤销或重做修改。

在左侧点击 **+ Compare**（添加对比），载入另一份记录或复制第一份记录。两场进攻共用同一条时间轴。可以将修改后的进攻导出为 JSON，也可以将片段保存为 GIF 或 WebM。原始文件会保留。

回放工作室需要一个正在运行且支持战场单位可视化的工作进程。分享链接仅在同一台本地服务器上有效，最长有效期为 24 小时。服务器停止后，链接立即失效。

## API

本地 API 接收 JSON。使用 `Accept-Language: en` 或 `fr` 选择提示信息和阵型库标签的语言。

| 接口 | 用途 |
| --- | --- |
| `GET /api/layouts` | 读取已建立索引的阵型。 |
| `GET /api/village-catalogue` | 读取编辑器的可选组件和都城区地形。 |
| `GET /api/layout-preview?layout=…` | 获取当前阵型库中某个家乡村庄的缩略图布局数据。 |
| `GET /api/trial-engine` | 检查是否支持原生引擎（`libg`）、是否使用浏览器预览，或工作进程版本是否过旧。 |
| `POST /api/trial` | 使用兼容的原生工作进程模拟建筑大师基地或部落都城的进攻。 |
| `GET /api/landscapes` | 列出可选的本地场景和界面美术资源。 |
| `POST /api/scene` | 生成场景并获取其 `layoutRevision`。 |
| `GET /api/army-catalogue` | 读取军队相关实体、等级和兼容性数据。 |
| `GET`、`POST /api/army-library` | 列出和保存配兵方案。 |
| `POST /api/army` | 导入链接、校验配兵或预览军队升级进度。 |
| `POST /api/inference` | 编排指令并计算战斗回放。 |
| `POST /api/live` | 开始一场交互式战斗。 |
| `POST /api/live/{id}/step` | 读取状态、执行操作、调整速度或控制战斗进程。 |
| `GET /api/live/{id}/recording` | 下载已完成战斗的原生记录文档。 |
| `POST /api/studio` | 查看、编辑或对比临时回放版本，并导出记录。 |
| `POST /api/replay` | 导入并播放原生回放文档或 `clash-playground-replay` 格式的封装文件。 |

从阵型库发起进攻时，请传入与生成场景时一致的选择参数和 `layoutRevision`。在预先编排的进攻请求中设置 `"recording": true`，即可在返回结果中包含回放文件及预期星数、摧毁率和战斗结束时的逻辑帧编号。详见[阵型库回放示例](../../docs/catalog-replay.zh-CN.md)。

将以下设置加入预览、预先编排或实时进攻请求，即可生成可复现的进攻方等级配置。

```json
{"armyProgression":{"townHall":12,"method":"grouped","percent":50,"seed":24}}
```

可用方法包括 `uniform`（统一）、`random`（随机）和 `grouped`（分组）。只调整兵营部队的现有集成仍可使用 `troopProgression`。在 Python 中，可以调用 `troop_progression.py` 里的 `apply_army_progression`，再将返回的大本营等级传给 `build_replay(..., army_town_hall=town_hall)`。

## 测试

```sh
python3 -m pip install jsonschema==4.25.1
python3 -B -m unittest discover -s tools/village-viewer -p 'test_*.py'
node --test --test-isolation=none 'tools/village-viewer/test-*.mjs'
```

请使用 Node.js 24 或更高版本。首次检出仓库时，缺少所需本地数据的测试会自动跳过。基准回放的验证步骤见[原生引擎指南](../clash-replay/README.zh-CN.md)。本地提供的 Papicons 图标、Lucide 星形图标和字体的授权声明位于 [`web/`](web/) 目录中。
