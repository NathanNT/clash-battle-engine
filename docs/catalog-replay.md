# Replay an attack on a catalog layout

Start the full local Playground from the [quickstart](../README.md#run-locally).
The example uses a Town Hall 7 defense, eight level 1 Dragons and a deployment
each second from second 1 through second 8.

From the engine checkout, clone the public catalog next to it and export the
example layout. Use Python 3.11 or later.

```sh
git clone https://github.com/NathanNT/clash-layout-db.git ../clash-layout-db
python3 ../clash-layout-db/tools/catalog.py show th7-0482fd0344714c78 --output village.json
python3 examples/catalog_replay.py village.json --output attack-replay.json
```

If you already exported `village.json` from the catalog checkout, pass
its path to the example. Use `--server http://127.0.0.1:8789` if your
Playground uses a different port.

The script sends the layout and orders to `POST /api/inference`, then
calls `POST /api/replay` to check the saved stars, destruction and final
tick. In Clash Playground, click **Open replay file**, select
`attack-replay.json` and choose a playback speed to watch the attack.
