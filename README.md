# Clash Battle Engine · Village Workshop

Run Clash of Clans battle scenarios offline to compare strategies. The current prototype reuses the native combat engine and advances battles one tick at a time.

The web app loads a village layout from the catalogue or a JSON file, fills in building levels from the selected profile, and accepts a custom army composition. During a replay, it displays scheduled deployments and native building health, then shows stars and destruction in the side panel.

Both screenshots show the starting layout of Town Hall 18 Defense #1 alongside the replay score.

![Isometric view of the starting village for Town Hall 18 Defense #1](docs/images/village-workshop-isometric.png)

![Top-down view of the starting village for Town Hall 18 Defense #1](docs/images/village-workshop-top-down.png)

## Project status

The local prototype runs the Android x86-64 19.32.4 engine in an offline VM, without the game APK or a phone. Resident workers share the same engine interface and maintain independent battle states. The simulation API can load a scenario, advance it to a chosen tick, queue a deployment, read the current state and reset the battle. This supports interactive replays and reinforcement learning experiments. The resident library is kept locally as a `.so`.

| Workload | Median request latency | Throughput with 4 workers |
| --- | ---: | ---: |
| Reference replay, result only | 3.19 ms | 971 simulations/s |
| Full Town Hall 19 village, four snapshots | 35.86 ms | 97 simulations/s |

These are warm measurements from a four-vCPU VM. The reference replay spent 1.75 ms in the native engine. The full-village workload had 447 buildings and 49 traps. Exact comparison with the recorded ARM64 outcome covers the reference battle and its no-deployment control.

## Public replay runner

The runner in this repository uses the Android ARM64 19.32.4 client and an existing Frida Gadget connection. Android 18.600.5 has a separate build profile.

Start the client offline with airplane mode on and Wi-Fi off, and forward its Gadget port to `127.0.0.1:27043` over USB. Build the bridge with Android NDK r30 and use a Python environment with the Frida client matching your Gadget (16.5.9 for the verified setup).

```powershell
.\tools\clash-replay\build.ps1 -NdkRoot $ndkPath -ClientBuild '19.32.4'
py tools/clash-replay/inspect_document.py examples/reference-19.32.4/attack.json `
  --build 19.32.4 --run --pid $gamePid --serial $deviceSerial --adb $adbPath `
  --reference examples/reference-19.32.4/result.json
```

Use `--at-tick` to include a building-health snapshot. The build profile must match the game and replay files.

## Legacy C++ simulator

We started with a deterministic C++ simulator. Each new unit or building required reconstructing, implementing and validating its rules. A small difference in timing or targeting could change the rest of the battle. The [archive branch](https://github.com/NathanNT/clash-battle-engine/tree/archive) preserves the C++ engine and viewer for anyone who wants to continue that work.

## Related projects

| Project | Access | Role |
| --- | --- | --- |
| Clash Battle Engine | Public | Offline battle experiments and strategy testing. |
| [Clash Layout Resolver](https://github.com/NathanNT/clash-layout-resolver) | Private | Exports village layouts in a structured format. |
| [Clash of Clans](https://github.com/NathanNT/clash-of-clans) | Private | Research and versioned reference data for mechanics, game data and file formats. |
| [Clash Layout DB](https://github.com/NathanNT/clash-layout-db) | Public | Catalogues public village layouts and in-game copy links. |

This project and its screenshots are unofficial and have no endorsement from Supercell. [Supercell Fan Content Policy](https://supercell.com/en/fan-content-policy/)

[EN](README.md) · [FR](README.fr.md)
