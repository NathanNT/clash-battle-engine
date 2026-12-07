function bindReplayApi(runReplay, build) {
    if (Process.arch !== "arm64") {
        throw new Error("The replay reader targets Android ARM64.");
    }

    const image = Process.getModuleByName("libg.so");
    const entries = build === "19.32.4" ? [
        [0x1355e2c, "e0e5002f1f0400f9000000fdc0ffff17fd7bbda9f65701a9f44f02a9fd030091"],
        [0x1355e3c, "fd7bbda9f65701a9f44f02a9fd030091e0e5002ff30300aaf60300aaf40301aa"],
        [0x1355d1c, "080440b91f2100718b000054000440f9400000b440651214c0035fd6fd7bbca9"],
        [0x11d1168, "800400b4080440b928040034fd7bbda9f50b00f9f44f02a9fd030091f40301aa"],
        [0x11ce300, "fd7bbea9f30b00f9fd030091006000917dc6d397200100b4131040f9f30000b4"],
        [0x11ce21c, "fd7bbea9f30b00f9fd03009100600091b6c6d397200100b4131040f9f30000b4"],
        [0x11ce2b4, "fd7bbea9f30b00f9fd0300910060009190c6d397200100b4131040f9f30000b4"],
    ] : [
        [0x11860fc, "e0e5002f1f0400f9000000fdc4ffff17fd7bbda9f65701a9f44f02a9fd030091"],
        [0x118610c, "fd7bbda9f65701a9f44f02a9fd030091e0e5002ff30300aaf60300aaf40301aa"],
        [0x1185ffc, "080440b91f2100718b000054000440f9400000b420ad1214c0035fd6fd7bbca9"],
        [0x101c8a8, "800400b4080440b928040034fd7bbda9f50b00f9f44f02a9fd030091f40301aa"],
        [0x1019c0c, "fd7bbea9f30b00f9fd03009100600091447fd897200100b4131040f9f30000b4"],
        [0x1019b28, "fd7bbea9f30b00f9fd030091006000917d7fd897200100b4131040f9f30000b4"],
        [0x1019bc0, "fd7bbea9f30b00f9fd03009100600091577fd897200100b4131040f9f30000b4"],
    ];
    if (runReplay) {
        entries.push(...(build === "19.32.4" ? [
            [0x17ef070, "b00600f0110645f91022289120021fd6b00600f0110a45f9"],
            [0x17ef050, "b00600f011fe44f910e2279120021fd6b00600f0110245f9"],
            [0x17ef260, "b00600f0118245f910022c9120021fd6b00600f0118645f9"],
            [0x17ef230, "b00600f0117645f910a22b9120021fd6b00600f0117a45f9"],
            [0x11d1084, "ffc300d1fd7b01a9f31300f9fd430091f30300aae0030091"],
            [0x1015358, "fd7bbea9f44f01a9fd030091f30300aa00e00091785a0394"],
            [0x10153c8, "fd7bbea9f44f01a9fd030091f30300aa003840f9a00000b4"],
            [0x10154b8, "fd7bbda9f50b00f9f44f02a9fd030091151040f9f30300aa"],
            [0x10154fc, "00e00091295a031400e000913d5a0314004001913b5a0314"],
            [0x1015514, "fd7bbea9f44f01a9fd030091f30300aa003840f9f40301aa"],
            [0xdc5378, "fd7bbea9f44f01a9fd030091e1031f2af30300aa68a2ff97"],
            [0xdce6ec, "fd7bbaa9fc6f01a9fa6702a9f85f03a9f65704a9f44f05a9"],
            [0xe64540, "ffc300d1fd7b01a9f44f02a9fd430091f30308aae8230091"],
            [0xef32e0, "fd7bbea9f44f01a9fd030091a002003468d09b52f303002a"],
            [0x11ce268, "fd7bbea9f30b00f9fd03009100600091a3c6d397200100b4"],
            [0x1037004, "fd7bbda9f50b00f9f44f02a9fd030091159044b9f403012a"],
            [0x10b0d60, "fd7bbda9f50b00f9f44f02a9fd030091e1e5002fe003679e"],
            [0x10b0e58, "fd7bbca9f85f01a9f65702a9f44f03a9fd030091f50300aa"],
            [0x10b3dcc, "ff4302d1fd7b03a9fc6f04a9fa6705a9f85f06a9f65707a9"],
            [0x10b1958, "fd7bbea9f30b00f9fd030091080040b9f30300aa1f090071"],
            [0xdea24c, "09f841b9480080523fc50071ead79f1a3f91017109844739"],
        ] : [
            [0x1631340, "500600d011fa45f910c22f9120021fd6500600d011fe45f9"],
            [0x1631320, "500600d011f245f910822f9120021fd6500600d011f645f9"],
            [0x16314c0, "500600d0115a46f910c2329120021fd6500600d0115e46f9"],
            [0x1631490, "500600d0114e46f91062329120021fd6500600d0115246f9"],
            [0x101c7c4, "ffc300d1fd7b01a9f31300f9fd430091f30300aae0030091"],
            [0xe86588, "fd7bbea9f44f01a9fd030091f30300aa00e00091fc3b0394"],
            [0xe865f8, "fd7bbea9f44f01a9fd030091f30300aa003840f9a00000b4"],
            [0xe866e8, "fd7bbda9f50b00f9f44f02a9fd030091151040f9f30300aa"],
            [0xe8672c, "00e00091ad3b031400e00091c13b031400400191bf3b0314"],
            [0xe86744, "fd7bbea9f44f01a9fd030091f30300aa003840f9f40301aa"],
            [0xc5eb60, "fd7bbea9f30b00f9fd030091e1031f2af30300aa17a8ff97"],
            [0xc67234, "ffc301d1fd7b01a9fc6f02a9fa6703a9f85f04a9f65705a9"],
            [0xcf9cd8, "ffc300d1fd7b01a9f44f02a9fd430091f30308aae8230091"],
            [0xd803bc, "fd7bbea9f44f01a9fd030091a002003468d09b52f303002a"],
            [0x1019b74, "fd7bbea9f30b00f9fd030091006000916a7fd897200100b4"],
            [0xea6f00, "fd7bbda9f50b00f9f44f02a9fd030091152044b9f403012a"],
            [0xf1caa8, "fd7bbda9f50b00f9f44f02a9fd030091e1e5002fe003679e"],
            [0xf1cb8c, "fd7bbca9f70b00f9f65702a9f44f03a9fd030091f30300aa"],
            [0xf1f8b8, "ff4302d1fd7b03a9fc6f04a9fa6705a9f85f06a9f65707a9"],
            [0xf1d5d8, "fd7bbea9f30b00f9fd030091080040b9f30300aa1f090071"],
            [0xc802f4, "09d041b9480080523fc50071ead79f1a3f91017109e44639"],
        ]));
    }

    const api = Memory.alloc((entries.length + (runReplay ? 1 : 0)) * Process.pointerSize);
    for (let index = 0; index < entries.length; index++) {
        const [offset, signature] = entries[index];
        const address = image.base.add(offset);
        const bytes = new Uint8Array(address.readByteArray(signature.length / 2));
        const actual = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
        if (actual !== signature) {
            throw new Error("Unexpected native bytes at libg+" + offset.toString(16));
        }
        api.add(index * Process.pointerSize).writePointer(address);
    }
    if (runReplay) {
        api.add(entries.length * Process.pointerSize)
            .writePointer(Module.getExportByName(null, "clock_gettime"));

        const manager = image.base.add(build === "19.32.4" ? 0x197d568 : 0x17b1b88).readPointer();
        if (!manager.isNull()) {
            throw new Error("Open the offline client at its startup screen before running a local replay.");
        }
        const root = image.base.add(build === "19.32.4" ? 0x1989b30 : 0x17bd248).readPointer();
        if (root.isNull()) {
            throw new Error("The client has not initialized its logic tables.");
        }
        const tables = root.add(8).readPointer().add(8).readPointer().readPointer();
        for (const slot of [0, 11, 13, 16, 17]) {
            if (tables.add(slot * Process.pointerSize).readPointer().isNull()) {
                throw new Error("The logic table at slot " + slot + " is unavailable.");
            }
        }
    }
    return api;
}

function withCompiledReader(moduleBytes, exportName, run, snapshot = false, clientVersionCode = null) {
    const open = new NativeFunction(Module.getExportByName(null, "dlopen"), "pointer", ["pointer", "int"]);
    const symbol = new NativeFunction(Module.getExportByName(null, "dlsym"), "pointer", ["pointer", "pointer"]);
    const close = new NativeFunction(Module.getExportByName(null, "dlclose"), "int", ["pointer"]);
    const linkError = new NativeFunction(Module.getExportByName(null, "dlerror"), "pointer", []);

    return Java.performNow(() => {
        const application = Java.use("android.app.ActivityThread").currentApplication();
        const directory = application.getCodeCacheDir();
        const temporary = Java.use("java.io.File").createTempFile("coc-replay-document-", ".so", directory);
        const path = temporary.getAbsolutePath();
        try {
            const file = new File(path, "wb");
            try {
                file.write(Uint8Array.from(moduleBytes).buffer);
            } finally {
                file.close();
            }

            const handle = open(Memory.allocUtf8String(path), 2);
            if (handle.isNull()) {
                const error = linkError();
                throw new Error(error.isNull() ? "dlopen failed" : error.readCString());
            }

            try {
                if (clientVersionCode !== null) {
                    const version = symbol(handle, Memory.allocUtf8String("replay_client_build"));
                    const code = version.isNull() ? 180600006 : new NativeFunction(version, "int", [])();
                    if (code !== clientVersionCode) {
                        throw new Error("The replay module and game build differ.");
                    }
                }
                const inspect = symbol(handle, Memory.allocUtf8String(exportName));
                if (inspect.isNull()) {
                    throw new Error(exportName + " was not exported");
                }
                const parameters = ["pointer", "pointer", "int", "pointer"];
                if (snapshot) {
                    parameters.push("pointer");
                }
                return run(new NativeFunction(inspect, "int", parameters));
            } finally {
                close(handle);
            }
        } finally {
            temporary.delete();
        }
    });
}

function readInput(moduleBytes, documentBytes, exportName, runReplay, atTick = null, build = "18.600.5") {
    const api = bindReplayApi(runReplay, build);
    return withCompiledReader(moduleBytes, exportName, invoke => {
        const length = documentBytes.length;
        const input = Memory.alloc(length + 1);
        input.writeByteArray(Uint8Array.from(documentBytes));
        const output = Memory.alloc(runReplay ? 64 : 12);
        const snapshot = atTick === null ? null : Memory.alloc(16);
        const argumentsForReader = [api, input, length, output];
        if (snapshot !== null) {
            snapshot.writeS32(atTick);
            argumentsForReader.push(snapshot);
        }
        let status;
        let village;
        try {
            status = invoke(...argumentsForReader);
            if (snapshot !== null && status === 0) {
                const count = snapshot.add(4).readS32();
                if (count < 0) {
                    throw new Error("The requested village snapshot tick was not reached.");
                }
                const rows = snapshot.add(8).readPointer();
                const buildings = [];
                for (let index = 0; index < count; index++) {
                    const row = rows.add(index * 20);
                    const health = row.add(12).readS32();
                    const maximum = row.add(16).readS32();
                    buildings.push({id: row.readS32(), dataId: row.add(4).readS32(),
                                    levelIndex: row.add(8).readS32(), hp: health < 0 ? null : health / 100,
                                    maxHp: maximum < 0 ? null : maximum / 100});
                }
                village = {tick: atTick, buildings};
            }
        } catch (error) {
            if (runReplay) {
                throw new Error("Native replay stage " + output.add(36).readS32() + " failed. " + error.message);
            }
            throw error;
        } finally {
            if (snapshot !== null) {
                const rows = snapshot.add(8).readPointer();
                if (!rows.isNull()) {
                    const freeArray = new NativeFunction(api.add(10 * 8).readPointer(), "void", ["pointer"]);
                    freeArray(rows);
                }
            }
        }
        if (status !== 0) {
            return {status};
        }
        const result = {
            status,
            endTick: output.readS32(),
            timestamp: output.add(4).readS32(),
            commandCount: output.add(8).readS32(),
        };
        if (runReplay) {
            Object.assign(result, {
                tickAfterLoad: output.add(12).readS32(),
                finalTick: output.add(16).readS32(),
                destruction: output.add(20).readS32(),
                stars: output.add(24).readS32(),
                contextFinished: output.add(28).readS32() !== 0,
                scoreFinalized: output.add(32).readS32() !== 0,
                loadMicroseconds: output.add(40).readS64().toNumber(),
                simulationMicroseconds: output.add(48).readS64().toNumber(),
                preparationMicroseconds: output.add(56).readS64().toNumber(),
            });
        }
        if (village !== undefined) {
            result.village = village;
        }
        return result;
    }, atTick !== null, runReplay ? (build === "19.32.4" ? 190032005 : 180600006) : null);
}

rpc.exports = {
    inspectDocument(moduleBytes, documentBytes, build) {
        return readInput(moduleBytes, documentBytes, "inspect_replay_document", false, null, build);
    },
    runDocument(moduleBytes, documentBytes, build) {
        return readInput(moduleBytes, documentBytes, "run_replay_document", true, null, build);
    },
    snapshotDocument(moduleBytes, documentBytes, tick, build) {
        return readInput(moduleBytes, documentBytes, "run_replay_snapshot", true, tick, build);
    },
};
