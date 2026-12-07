# Clash Battle Engine

Run Clash of Clans battle scenarios offline to compare strategies.

We started with a deterministic C++ simulator. Each new unit or building meant reverse-engineering its rules, implementing them, and checking them against the game. Even a simplified model needed extensive validation, since a small difference in timing or targeting can change the rest of a battle. We archived that implementation. The [archive branch](https://github.com/NathanNT/clash-battle-engine/tree/archive) preserves the work for anyone who wants to continue it.

The new approach reuses the game's native combat engine. It advances the same battle logic tick by tick, so we can focus on importing scenarios, speeding up repeated simulations, and building tools to compare or discover strategies.

## Related projects

| Project | Access | Role |
| --- | --- | --- |
| Clash Battle Engine | Public | Runs battles offline and provides tools for testing strategies. |
| [Clash Layout Resolver](https://github.com/NathanNT/clash-layout-resolver) | Private | Exports village data in a structured format for use in simulation tools. |
| [Clash of Clans](https://github.com/NathanNT/clash-of-clans) | Private | Research and versioned game data. It is the reference for combat mechanics, game data, and file formats across these projects. |
| [Clash Layout DB](https://github.com/NathanNT/clash-layout-db) | Public | Catalogues public village layouts and their in-game copy links for later reuse in simulations. |

## Current prototype

The launcher runs local replays offline with the native combat engine from the Android ARM64 19.32.4 client, which includes Town Hall 19. It returns stars, destruction, and the final tick, and can read building health at a chosen tick. Android 18.600.5 is also supported through its own build profile.

## Run a local replay

Use the Android ARM64 19.32.4 client with its local game data and an existing Frida Gadget connection. Start the client offline with airplane mode on and Wi-Fi off, and forward its Gadget port to `127.0.0.1:27043` over USB. The replay runner checks the game PID and offline state through ADB.

Build the bridge with Android NDK r30 and use a Python environment with the Frida client matching your Gadget (16.5.9 for the verified setup).

```powershell
.\tools\clash-replay\build.ps1 -NdkRoot $ndkPath -ClientBuild '19.32.4'
py tools/clash-replay/inspect_document.py examples/reference-19.32.4/attack.json `
  --build 19.32.4 --run --pid $gamePid --serial $deviceSerial --adb $adbPath `
  --reference examples/reference-19.32.4/result.json
```

Use `--at-tick` followed by a tick number to include a building-health snapshot in the result. The sample adapts the retained 18.600.5 reference's troop deployment ID to 19.32.4. The verified replay matches the earlier score and final tick. Use the build profile that matches the game and replay files.

## Custom battles

The next milestone is a packaged launcher that takes a village layout, an army composition, and deployment orders as editable inputs.

- **Village.** Create a layout or import one from Clash Layout Resolver, with the building levels needed for the simulation.
- **Army.** Choose troop types, levels, and quantities.
- **Deployments.** Specify which troops to deploy, where, and when.

The scenario tools will convert those inputs to the game's native format and verify the layout and army the engine actually loads. With that workflow in place, the focus is on running batches efficiently and comparing strategies across scenarios.
