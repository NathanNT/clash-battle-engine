# Replay an attack on a catalog layout

[Français](catalog-replay.fr.md) · [简体中文](catalog-replay.zh-CN.md)

Start the full local Playground from the [quickstart](../README.md#run-locally).
The example uses a Town Hall 7 defense, eight level 1 Dragons and a deployment
each second from second 1 through second 8.

From the engine checkout, use the included village and Python 3.11 or later.

```sh
python3 examples/catalog_replay.py examples/villages/th7-0482fd0344714c78.json --output attack-replay.json
```

You can pass the path to another [bundled village](../examples/villages/).
Use `--server http://127.0.0.1:8789` if your
Playground uses a different port.

The script sends the layout and orders to `POST /api/inference`, then
calls `POST /api/replay` to check the saved stars, destruction and final
tick. In Clash Playground, click **Open replay file**, select
`attack-replay.json` and choose a playback speed to watch the attack.
