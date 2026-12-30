#ifndef CLASH_WINDOWS
#include <dlfcn.h>
#endif
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#if !defined(__x86_64__) || (!defined(__ANDROID__) && !defined(CLASH_WINDOWS))
#error This replay binding targets Android x86-64.
#endif

// Use the same document, command and simulation code as the in-client adapter.
#define COC_CLIENT_BUILD 190032005
#define CLASH_DISTRICT_REPLAY 1
#include "replay_document.c"

static const unsigned char *engine;

// Addresses inside libg.so for each supported client build. A table is chosen at
// load time by the signature check below; 19.32.4 and 19.32.21 share every
// structure layout used here and differ only in these offsets and in the two
// result score offsets.
struct ClientVersion {
    const char *name;
    size_t allocate, construct_root, publish_root, describe_tables, parse_csv, register_table, lookup_table;
    size_t upgrade_task_groups, link_table, finalize_table, finish_registry;
    size_t string_from_bytes, string_from_cstr, destroy_string, parse_object;
    size_t allocate_object, free_object, allocate_array, free_array, serialize_node;
    size_t construct_village, destroy_village, set_level, set_calendar, set_globals, construct_avatar;
    size_t create_command, resolve_data_row, construct_district_packet, init_district, set_direct_attack;
    size_t construct_context, destroy_context, load_replay, step_context, get_score_stars;
    size_t get_object, get_number, get_array, get_boolean;
    size_t enqueue, read_command, get_slots;
    size_t seed_loaded, seed_latch, seed_check;
    unsigned char seed_bytes[40];
    int32_t score_destruction;
    int32_t score_finalized;
};

static const struct ClientVersion CLIENT_VERSIONS[] = {
    {
        .name = "19.32.4",
        .allocate = 0x1920b20,
        .construct_root = 0xfefd70,
        .publish_root = 0x1284d80,
        .describe_tables = 0xfc7580,
        .parse_csv = 0x1282100,
        .register_table = 0xf957e0,
        .lookup_table = 0xf95850,
        .upgrade_task_groups = 0xf96290,
        .link_table = 0xf95a30,
        .finalize_table = 0xf95a50,
        .finish_registry = 0xf95a70,
        .string_from_bytes = 0x1432580,
        .string_from_cstr = 0x14325c0,
        .destroy_string = 0x1432480,
        .parse_object = 0x128c440,
        .allocate_object = 0x1920b20,
        .free_object = 0x1920b00,
        .allocate_array = 0x1920d10,
        .free_array = 0x1920ce0,
        .serialize_node = 0x128c370,
        .construct_village = 0x10bab70,
        .destroy_village = 0x10babe0,
        .set_level = 0x10bacf0,
        .set_calendar = 0x10bad20,
        .set_globals = 0x10bad50,
        .construct_avatar = 0xe68370,
        .create_command = 0xf08f90,
        .resolve_data_row = 0xf95910,
        .construct_district_packet = 0x1113860,
        .init_district = 0x1109850,
        .set_direct_attack = 0x10de250,
        .construct_context = 0x115b920,
        .destroy_context = 0x115ba30,
        .load_replay = 0x115ef30,
        .step_context = 0x115caa0,
        .get_score_stars = 0xe8d670,
        .get_object = 0x12899c0,
        .get_number = 0x12898d0,
        .get_array = 0x1289970,
        .get_boolean = 0x1289920,
        .enqueue = 0xf0c9f0,
        .read_command = 0xf0d470,
        .get_slots = 0x1039fc0,
        .seed_loaded = 0x1ab8700, .seed_latch = 0x1ab8708, .seed_check = 0x128cf4f,
        // mov rax, [latch]; test; jne; call time; mov [latch], rax; sub rax, [loaded]; cmp rax, 16; sbb ebx, -1
        .seed_bytes = {0x48, 0x8b, 0x05, 0xb2, 0xb7, 0x82, 0x00, 0x48, 0x85, 0xc0, 0x75, 0x0e, 0x31, 0xff, 0xe8, 0xee,
                       0x3b, 0x69, 0x00, 0x48, 0x89, 0x05, 0x9f, 0xb7, 0x82, 0x00, 0x48, 0x2b, 0x05, 0x90, 0xb7, 0x82,
                       0x00, 0x48, 0x83, 0xf8, 0x10, 0x83, 0xdb, 0xff},
        .score_destruction = 0x1f8, .score_finalized = 0x1e2,
    },
    {
        .name = "19.32.21",
        .allocate = 0x192ad60,
        .construct_root = 0xff80a0,
        .publish_root = 0x128e480,
        .describe_tables = 0xfcf8b0,
        .parse_csv = 0x128b800,
        .register_table = 0xf9db10,
        .lookup_table = 0xf9db80,
        .upgrade_task_groups = 0xf9e5c0,
        .link_table = 0xf9dd60,
        .finalize_table = 0xf9dd80,
        .finish_registry = 0xf9dda0,
        .string_from_bytes = 0x143b750,
        .string_from_cstr = 0x143b790,
        .destroy_string = 0x143b650,
        .parse_object = 0x1295b40,
        .allocate_object = 0x192ad60,
        .free_object = 0x192ad40,
        .allocate_array = 0x192af50,
        .free_array = 0x192af20,
        .serialize_node = 0x1295a70,
        .construct_village = 0x10c3490,
        .destroy_village = 0x10c3500,
        .set_level = 0x10c3610,
        .set_calendar = 0x10c3640,
        .set_globals = 0x10c3670,
        .construct_avatar = 0xe709a0,
        .create_command = 0xf117f0,
        .resolve_data_row = 0xf9dc40,
        .construct_district_packet = 0x111c930,
        .init_district = 0x1112920,
        .set_direct_attack = 0x10e6fa0,
        .construct_context = 0x11649f0,
        .destroy_context = 0x1164b00,
        .load_replay = 0x1167fd0,
        .step_context = 0x1165b70,
        .get_score_stars = 0xe95d00,
        .get_object = 0x12930c0,
        .get_number = 0x1292fd0,
        .get_array = 0x1293070,
        .get_boolean = 0x1293020,
        .enqueue = 0xf15250,
        .read_command = 0xf15cd0,
        .get_slots = 0x1042430,
        .seed_loaded = 0x1ac2cd0, .seed_latch = 0x1ac2cd8, .seed_check = 0x129664f,
        .seed_bytes = {0x48, 0x8b, 0x05, 0x82, 0xc6, 0x82, 0x00, 0x48, 0x85, 0xc0, 0x75, 0x0e, 0x31, 0xff, 0xe8, 0x2e,
                       0x47, 0x69, 0x00, 0x48, 0x89, 0x05, 0x6f, 0xc6, 0x82, 0x00, 0x48, 0x2b, 0x05, 0x60, 0xc6, 0x82,
                       0x00, 0x48, 0x83, 0xf8, 0x10, 0x83, 0xdb, 0xff},
        .score_destruction = 0x200, .score_finalized = 0x1ea,
    },
};

static const struct ClientVersion *client;

struct NativeString {
    int32_t hash;
    int32_t length;
    union {
        char bytes[8];
        const char *heap;
    } data;
};

struct TableDescriptor {
    void *reserved;
    struct NativeString path;
    int32_t slot;
    int32_t kind;
};

struct TableDescriptors {
    struct TableDescriptor **items;
    int32_t capacity;
    int32_t count;
};

static const char *native_chars(const struct NativeString *string) {
    return string->length < 8 ? string->data.bytes : string->data.heap;
}

static void *read_field(const GameObject *object, const GameString *key, int32_t flag, size_t offset) {
    struct NativeString name;
    memcpy(&name, key, sizeof(name));
    void *(COC_ABI *lookup)(const GameObject *, const char *, size_t, int32_t) = (void *)(engine + offset);
    return lookup(object, native_chars(&name), (size_t)name.length, flag);
}

static GameObject *read_object(const GameObject *object, const GameString *key, int32_t flag) {
    return read_field(object, key, flag, client->get_object);
}

static GameNumber *read_number(const GameObject *object, const GameString *key, int32_t flag) {
    return read_field(object, key, flag, client->get_number);
}

static GameArray *read_array(const GameObject *object, const GameString *key, int32_t flag) {
    return read_field(object, key, flag, client->get_array);
}

static void *read_boolean(const GameObject *object, const GameString *key, int32_t flag) {
    return read_field(object, key, flag, client->get_boolean);
}

static void load_avatar_json(void *avatar, const GameObject *node) {
    void (COC_ABI *read_json)(void *, const GameObject *) = vtable(avatar)[0xd8 / sizeof(void *)];
    read_json(avatar, node);
}

static int32_t read_clock(int32_t clock_id, GameTime *output) {
#ifdef CLASH_WINDOWS
    *output = (GameTime){0};
    clock_id = CLOCK_MONOTONIC;
#endif
    struct timespec timestamp;
    int status = clock_gettime(clock_id, &timestamp);
    if (status == 0) {
        output->seconds = timestamp.tv_sec;
        output->nanoseconds = timestamp.tv_nsec;
    }
    return status;
}

static char *read_local_file(const char *path, int32_t *length) {
    FILE *file = fopen(path, "rb");
    if (!file) {
        return NULL;
    }
    long size = fseek(file, 0, SEEK_END) == 0 ? ftell(file) : -1;
    if (size <= 0 || size > 16 * 1024 * 1024 || fseek(file, 0, SEEK_SET) != 0) {
        fclose(file);
        return NULL;
    }
    char *bytes = calloc((size_t)size + 1, 1);
    if (!bytes || fread(bytes, 1, size, file) != (size_t)size) {
        free(bytes);
        fclose(file);
        return NULL;
    }
    fclose(file);
    *length = (int32_t)size;
    return bytes;
}

static int initialize_tables(const char *asset_root) {
    void *(COC_ABI *allocate)(size_t) = (void *)(engine + client->allocate);
    void (COC_ABI *construct_root)(void *) = (void *)(engine + client->construct_root);
    void (COC_ABI *publish_root)(void *) = (void *)(engine + client->publish_root);
    struct TableDescriptors *(COC_ABI *describe_tables)(void) = (void *)(engine + client->describe_tables);
    void (COC_ABI *parse_csv)(void *, const char *, int32_t, const struct NativeString *) = (void *)(engine + client->parse_csv);
    void (COC_ABI *register_table)(void *, int32_t) = (void *)(engine + client->register_table);
    const void *(COC_ABI *lookup_table)(int32_t) = (void *)(engine + client->lookup_table);
    const void *(COC_ABI *upgrade_task_groups)(void) = (void *)(engine + client->upgrade_task_groups);
    void (COC_ABI *link_table)(int32_t, int32_t) = (void *)(engine + client->link_table);
    void (COC_ABI *finalize_table)(int32_t, int32_t) = (void *)(engine + client->finalize_table);
    void (COC_ABI *finish_registry)(int32_t) = (void *)(engine + client->finish_registry);

    void *root = allocate(0x10);
    construct_root(root);
    publish_root(root);

    const struct TableDescriptors *descriptors = describe_tables();
    int loaded = 0;
    for (int32_t index = 0; index < descriptors->count; index++) {
        const struct TableDescriptor *entry = descriptors->items[index];
        const char *name = native_chars(&entry->path);
        if (entry->kind != 0 || (strncmp(name, "logic/", 6) != 0 && strncmp(name, "csv/", 4) != 0)) {
            continue;
        }

        char path[4096];
        int written = snprintf(path, sizeof(path), "%s/%s", asset_root, name);
        if (written < 0 || written >= (int)sizeof(path)) {
            return EXIT_FAILURE;
        }
        int32_t length;
        char *data = read_local_file(path, &length);
        if (!data) {
            continue;
        }

        // Keep the source buffer and parsed asset alive with the registered native table.
        void *csv = allocate(0x68);
        parse_csv(csv, data, length, &entry->path);
        if (!read_pointer(csv, 0) && (entry->slot != 54 || !read_pointer(csv, 8))) {
            continue;
        }
        register_table(csv, entry->slot);
        if (entry->slot == 54 ? !upgrade_task_groups() : !lookup_table(entry->slot)) {
            fprintf(stderr, "Native registry did not publish %s.\n", name);
            return EXIT_FAILURE;
        }
        loaded++;
    }
    const int32_t required[] = {0, 3, 9, 11, 13, 16, 17};
    for (size_t index = 0; index < sizeof(required) / sizeof(*required); index++) {
        if (!lookup_table(required[index])) {
            fprintf(stderr, "Required native table %d is missing.\n", required[index]);
            return EXIT_FAILURE;
        }
    }
    fprintf(stderr, "Native registry populated with %d local tables.\n", loaded);
    for (int32_t slot = 0; slot < 127; slot++) {
        if (slot != 32) {
            link_table(slot, 0);
        }
    }
    fprintf(stderr, "Native table references linked.\n");
    // Derive character roles from their production buildings before loading any army.
    finalize_table(3, 0);
    // Building variants resolve their building, required troop and special abilities
    // during finalization. Linking alone leaves even a valid TH19 selection inert.
    if (lookup_table(118)) {
        finalize_table(118, 0);
    }
    finish_registry(0);
    fprintf(stderr, "Native registry ready for replay.\n");
    return EXIT_SUCCESS;
}

static GameJsonApi json_api(void) {
    GameJsonApi json = {
        .string_from_bytes = (void *)(engine + client->string_from_bytes),
        .string_from_cstr = (void *)(engine + client->string_from_cstr),
        .destroy_string = (void *)(engine + client->destroy_string),
        .parse_object = (void *)(engine + client->parse_object),
        .get_object = read_object,
        .get_number = read_number,
        .get_array = read_array,
    };
    return json;
}

static GameReplayApi replay_api(void) {
    GameReplayApi api = {
        .json = json_api(),
        .allocate_object = (void *)(engine + client->allocate_object),
        .free_object = (void *)(engine + client->free_object),
        .allocate_array = (void *)(engine + client->allocate_array),
        .free_array = (void *)(engine + client->free_array),
        .serialize_node = (void *)(engine + client->serialize_node),
        .construct_village = (void *)(engine + client->construct_village),
        .destroy_village = (void *)(engine + client->destroy_village),
        .set_level = (void *)(engine + client->set_level),
        .set_calendar = (void *)(engine + client->set_calendar),
        .set_globals = (void *)(engine + client->set_globals),
        .construct_avatar = (void *)(engine + client->construct_avatar),
        .load_avatar = load_avatar_json,
        .create_command = (void *)(engine + client->create_command),
        .resolve_data_row = (void *)(engine + client->resolve_data_row),
        .construct_district_packet = (void *)(engine + client->construct_district_packet),
        .init_district = (void *)(engine + client->init_district),
        .get_boolean = read_boolean,
        .set_direct_attack = (void *)(engine + client->set_direct_attack),
        .construct_context = (void *)(engine + client->construct_context),
        .destroy_context = (void *)(engine + client->destroy_context),
        .load_replay = (void *)(engine + client->load_replay),
        .step_context = (void *)(engine + client->step_context),
        .get_score_stars = (void *)(engine + client->get_score_stars),
        .clock_gettime = read_clock,
    };
    return api;
}

// The battle seed setter latches time(NULL) on its first call and stores seed + 1
// instead of seed when that call comes 16 s or more after a static initializer
// recorded time(NULL) at library load. A worker idle for 16 s before its first
// battle would replay every later battle with shifted seeds.
static int matches_engine(const struct ClientVersion *version) {
    return memcmp(engine + version->string_from_bytes, "\xb8\xff\xff\xff\xff\x48\x89\x07\x48\xc7\x47\x08", 12) == 0
        && memcmp(engine + version->parse_object, "\x48\x85\xff\x74\x62\x83\x7f\x04\x00\x74\x5c\x41", 12) == 0
        && memcmp(engine + version->get_object + 0x31, "\x83\xf8\x02\x74\x02\x31\xdb", 7) == 0
        && memcmp(engine + version->seed_check, version->seed_bytes, sizeof(version->seed_bytes)) == 0;
}

static int pin_seed_clock(void) {
    const int64_t *loaded = (const int64_t *)(engine + client->seed_loaded);
    int64_t *latch = (int64_t *)(engine + client->seed_latch);
    if (*loaded <= 0) {
        return 0;
    }
    // Latch as if the first seed came at load time: every worker keeps the unshifted seed.
    *latch = *loaded;
    return 1;
}

static void select_version(const struct ClientVersion *version) {
    client = version;
    score_destruction_offset = version->score_destruction;
    score_finalized_offset = version->score_finalized;
}

static void *load_engine(const char *path) {
#ifdef CLASH_WINDOWS
    extern unsigned char combat_image[];
    extern int windows_combat_init(void);
    engine = combat_image;
    select_version(&CLIENT_VERSIONS[0]);
    if (strcmp(path, "19.32.4") || !matches_engine(client) || !windows_combat_init()) return NULL;
    return combat_image;
#else
    void *library = dlopen(path, RTLD_NOW | RTLD_LOCAL);
    if (!library) {
        fprintf(stderr, "dlopen failed: %s\n", dlerror());
        return NULL;
    }
    Dl_info info;
    void *symbol = dlsym(library, "JNI_OnLoad");
    if (symbol && dladdr(symbol, &info) && info.dli_fbase) {
        engine = info.dli_fbase;
        for (size_t index = 0; index < sizeof(CLIENT_VERSIONS) / sizeof(*CLIENT_VERSIONS); index++) {
            if (matches_engine(&CLIENT_VERSIONS[index])) {
                select_version(&CLIENT_VERSIONS[index]);
                return library;
            }
        }
    }
    fprintf(stderr, "Unexpected x86-64 replay library for %s.\n", path);
    dlclose(library);
    return NULL;
#endif
}

enum { SIM_NOT_READY = 20, SIM_INVALID_STEP, SIM_INVALID_DEPLOYMENT, SIM_BUSY, SIM_OUT_OF_MEMORY };
enum { PLACE_HERO = 0x1e33, CAST_SPELL = 0x1d47, HERO_ABILITY = 0x1b94, SIEGE_RELEASE = 0x1eaf };
// The Clan Castle card: one command places the castle at (x, y) and its troops walk out (data 16000000).
enum { CASTLE_PORTAL = 0x1ea0, CASTLE_PORTAL_DATA = 16000000 };

struct ClashSession {
    GameObject *scenario;
    ReplayContext context;
    ReplayResult result;
};

static GameReplayApi runtime;
static int initialized;
static ClashSession *active_session;

#ifdef CLASH_FAST_TICKS
#include "fast_ticks.h"
#endif

int clash_initialize(const char *library, const char *assets) {
    if (initialized) {
        return SIM_BUSY;
    }
    initialized = -1;
    if (!load_engine(library) || !pin_seed_clock() || initialize_tables(assets) != EXIT_SUCCESS) {
        return SIM_NOT_READY;
    }
#if defined(CLASH_FAST_TICKS) && !defined(CLASH_WINDOWS)
    if (!install_fast_ticks()) return SIM_NOT_READY;
#endif
    runtime = replay_api();
    initialized = 1;
    return REPLAY_DOCUMENT_OK;
}

static void copy_result(const ReplayResult *from, ClashResult *to, int32_t pending) {
    *to = (ClashResult){
        .end_tick = from->document.end_tick, .tick = from->final_tick,
        .command_count = from->document.command_count, .stars = from->stars,
        .destruction = from->destruction, .context_finished = from->context_finished,
        .score_finalized = from->score_finalized, .pending_commands = pending,
        .preparation_us = from->preparation_microseconds, .load_us = from->load_microseconds,
        .simulation_us = from->simulation_microseconds,
    };
}

int clash_run(const char *document, int32_t length, ClashFrame *frames, int32_t count, ClashResult *result) {
    return clash_run_actors(document, length, frames, count, NULL, 0, 0, result);
}

int clash_run_actors(const char *document, int32_t length, ClashFrame *frames, int32_t count,
                     ClashActorFrame *actors, int32_t actor_count, int include_health, ClashResult *result) {
    return clash_run_capture(document, length, frames, count, actors, actor_count, include_health, result, NULL);
}

int clash_run_capture(const char *document, int32_t length, ClashFrame *frames, int32_t count,
                      ClashActorFrame *actors, int32_t actor_count, int include_health, ClashResult *result,
                      ClashProjectileCapture *projectiles) {
    return clash_run_observed(document, length, frames, count, actors, actor_count, include_health, result, projectiles, NULL);
}

int clash_run_observed(const char *document, int32_t length, ClashFrame *frames, int32_t count,
                       ClashActorFrame *actors, int32_t actor_count, int include_health, ClashResult *result,
                       ClashProjectileCapture *projectiles, ClashDefenseCapture *defenses) {
    return clash_run_visual(document, length, frames, count, actors, actor_count, include_health,
                            result, projectiles, defenses, NULL);
}

int clash_run_visual(const char *document, int32_t length, ClashFrame *frames, int32_t count,
                     ClashActorFrame *actors, int32_t actor_count, int include_health, ClashResult *result,
                     ClashProjectileCapture *projectiles, ClashDefenseCapture *defenses, ClashActorVisual **visuals) {
    if (initialized != 1 || active_session || !result) {
        return SIM_NOT_READY;
    }
    if (count < 0 || count > CLASH_VISUAL_SAMPLES || (count > 0 && !frames) ||
        actor_count < 0 || actor_count > CLASH_VISUAL_SAMPLES || (actor_count > 0 && !actors)) {
        return REPLAY_DOCUMENT_INVALID_SNAPSHOT_TICK;
    }
    if (count > CLASH_MAX_FRAMES || actor_count > CLASH_MAX_FRAMES) {
        if (!visuals || (count && count != actor_count)) return REPLAY_DOCUMENT_INVALID_SNAPSHOT_TICK;
        for (int32_t i = 0; i < count; i++) {
            if (frames[i].tick != actors[i].tick) return REPLAY_DOCUMENT_INVALID_SNAPSHOT_TICK;
        }
    }
    ReplayResult native = {0};
    ReplayCapture capture = {.buildings = frames, .building_count = count, .actors = actors,
                             .actor_count = actor_count, .actor_health = include_health, .projectiles = projectiles,
                             .defenses = defenses, .actor_visuals = visuals};
    int status = run_replay_capture(&runtime, document, length, &native, capture);
    copy_result(&native, result, 0);
    return status;
}

void clash_release_actor_frames(ClashActorFrame *frames, int32_t count) {
    for (int32_t index = 0; index < count; index++) {
        if (frames[index].actors) {
            runtime.free_array(frames[index].actors);
            frames[index].actors = NULL;
        }
    }
}

void clash_release_beam_frames(ClashBeamFrame *frames, int32_t count) {
    for (int32_t index = 0; index < count; index++) {
        if (frames[index].links) {
            runtime.free_array(frames[index].links);
            frames[index].links = NULL;
        }
    }
}

void clash_release_spell_frames(ClashSpellFrame *frames, int32_t count) {
    for (int32_t index = 0; index < count; index++) {
        if (frames[index].zones) {
            runtime.free_array(frames[index].zones);
            frames[index].zones = NULL;
        }
    }
}

void clash_release_defense_frames(ClashDefenseFrame *frames, int32_t count) {
    for (int32_t index = 0; index < count; index++) {
        if (frames[index].states) {
            runtime.free_array(frames[index].states);
            frames[index].states = NULL;
        }
    }
}

int clash_reset(ClashSession *session) {
    if (!session || active_session != session) {
        return SIM_NOT_READY;
    }
    if (session->context.world) {
        runtime.destroy_context(session->context.storage);
    }
    session->context = (ReplayContext){0};
    session->result = (ReplayResult){0};
    GameTime begin;
    read_clock(MONOTONIC_CLOCK, &begin);
    ReplayInput input = {0};
    ReplayResult *result = &session->result;
    enum ReplayDocumentStatus status = read_info(&runtime.json, session->scenario, &result->document);
    if (status == REPLAY_DOCUMENT_OK) {
        status = prepare_input(&runtime, session->scenario, &input, result);
    }
    if (status == REPLAY_DOCUMENT_OK) {
        status = load_context(&runtime, &input, result, begin, &session->context, 1);
    }
    free_input(&runtime, &input);
    return status;
}

int clash_load(const char *document, int32_t length, ClashSession **out) {
    if (!out) {
        return SIM_NOT_READY;
    }
    *out = NULL;
    if (initialized != 1 || active_session) {
        return SIM_BUSY;
    }
    if (!document || length <= 0) {
        return REPLAY_DOCUMENT_EMPTY;
    }
    ClashSession *session = calloc(1, sizeof(*session));
    if (!session) {
        return SIM_OUT_OF_MEMORY;
    }
    session->scenario = parse_document(&runtime.json, document, length);
    if (!session->scenario) {
        free(session);
        return REPLAY_DOCUMENT_PARSE_ERROR;
    }
    active_session = session;
    int status = clash_reset(session);
    if (status != REPLAY_DOCUMENT_OK) {
        clash_close(session);
        return status;
    }
    *out = session;
    return REPLAY_DOCUMENT_OK;
}

static int observe_session(ClashSession *session, ClashFrame *frame, ClashActorFrame *actors,
                           int include_actor_health, ClashResult *result, ClashActorVisual **visuals) {
    if (!session || active_session != session || !session->context.world || !result) {
        return SIM_NOT_READY;
    }
    if (!read_context_result(&runtime, &session->context, &session->result)) {
        return REPLAY_DOCUMENT_STEP_FAILED;
    }
    const void *queue = read_pointer(session->context.storage, 0x20);
    copy_result(&session->result, result, read_integer(queue, 0xc));
    if (frame) {
        *frame = (ClashFrame){.tick = result->tick, .count = -1};
        snapshot_buildings(&runtime, session->context.world, frame);
    }
    if (actors) {
        *actors = (ClashActorFrame){.tick = result->tick, .count = -1};
        snapshot_actors(&runtime, session->context.world, actors, include_actor_health, 1, visuals);
    }
    return (frame && frame->count < 0) || (actors && actors->count < 0)
        ? REPLAY_DOCUMENT_STEP_FAILED : REPLAY_DOCUMENT_OK;
}

int clash_state(ClashSession *session, ClashFrame *frame, ClashResult *result) {
    return frame ? observe_session(session, frame, NULL, 0, result, NULL) : SIM_NOT_READY;
}

static int enqueue_command(ClashSession *session, void **command) {
    void *queue = read_pointer(session->context.storage, 0x20);
    int32_t size = read_integer(queue, 0xc);
    void (COC_ABI *enqueue)(void *, void **) = (void *)(engine + client->enqueue);
    enqueue(queue, command);
    if (read_integer(queue, 0xc) != size + 1) {
        return SIM_INVALID_DEPLOYMENT;
    }
    session->result.document.command_count++;
    return REPLAY_DOCUMENT_OK;
}

static int queue_deployment(ClashSession *session, const ClashDeployment *action, int32_t tick) {
    if (action->source_id < 4000000 || action->source_id >= 5000000 ||
        action->x < 0 || action->x >= 50 * 512 || action->y < 0 || action->y >= 50 * 512 ||
        !runtime.resolve_data_row(action->source_id)) {
        return SIM_INVALID_DEPLOYMENT;
    }
    char json[192];
    int length = snprintf(json, sizeof(json),
                          "{\"ct\":%d,\"c\":{\"base\":{\"t\":%d},\"d\":%d,\"x\":%d,\"y\":%d,\"a\":false,\"s\":0}}",
                          PLACE_ATTACKER, tick, action->source_id, action->x, action->y);
    if (length <= 0 || length >= (int)sizeof(json)) {
        return SIM_INVALID_DEPLOYMENT;
    }
    GameObject *entry = parse_document(&runtime.json, json, length);
    if (!entry) {
        return SIM_INVALID_DEPLOYMENT;
    }
    void (COC_ABI *read_command)(void **, GameObject *) = (void *)(engine + client->read_command);
    void *command = NULL;
    read_command(&command, entry);
    delete_object(entry);
    return enqueue_command(session, &command);
}

static int context_finished(const ReplayContext *context) {
    return ((const uint8_t *)context->storage)[0xc] != 0;
}

static int advance_session(ClashSession *session, int32_t tick, int32_t target_tick, int stop_at_finish,
                           ClashProjectileCapture *projectiles) {
    GameTime begin, end;
    read_clock(MONOTONIC_CLOCK, &begin);
    ReplayContext *context = &session->context;
    while (tick < target_tick && read_integer(context->storage, 0) == 5 &&
           !(stop_at_finish && context_finished(context))) {
        runtime.step_context(context->storage);
        int32_t next = read_integer(context->world, 0x60);
        if (next <= tick) {
            if (stop_at_finish && context_finished(context)) {
                break;
            }
            return REPLAY_DOCUMENT_STEP_FAILED;
        }
        tick = next;
        capture_projectiles(&runtime, context->world, projectiles, tick);
    }
    read_clock(MONOTONIC_CLOCK, &end);
    session->result.simulation_microseconds += microseconds_between(begin, end);
    return tick == target_tick || (stop_at_finish && context_finished(context))
        ? REPLAY_DOCUMENT_OK : REPLAY_DOCUMENT_STEP_FAILED;
}

int clash_step(ClashSession *session, int32_t target_tick, const ClashDeployment *action) {
    if (!session || active_session != session || !session->context.world) {
        return SIM_NOT_READY;
    }
    ReplayContext *context = &session->context;
    int32_t tick = read_integer(context->world, 0x60);
    if (target_tick < tick || target_tick > session->result.document.end_tick || (action && target_tick == tick)) {
        return SIM_INVALID_STEP;
    }
    if (action) {
        if (read_integer(context->storage, 0) != 5 || context_finished(context)) {
            return SIM_INVALID_STEP;
        }
        int status = queue_deployment(session, action, tick);
        if (status != REPLAY_DOCUMENT_OK) {
            return status;
        }
    }
    return advance_session(session, tick, target_tick, 0, NULL);
}

static int32_t live_field(const GameObject *object, const char *name) {
    const GameNumber *number = get_number(&runtime.json, object, name);
    return number && !number->uses_float ? number->integer_value : -1;
}

static const CommandVector *recall_group_slots(ClashSession *session, int donated) {
    void *world = session->context.world;
    void *manager = active_objects(world);
    const CommandVector *(COC_ABI *get_slots)(void *, int) = (void *)(engine + client->get_slots);
    return manager ? get_slots(manager, donated) : NULL;
}

static int32_t recall_vector_count(const CommandVector *vector) {
    return vector && vector->items && vector->count > 0 && vector->count <= vector->capacity &&
           vector->count <= CLASH_RECALL_GROUP_LIMIT ? vector->count : 0;
}

int32_t clash_recalled_groups(ClashSession *session, ClashRecallGroup *groups, int32_t capacity) {
    if (!session || session != active_session || !session->context.world) {
        return 0;
    }
    int32_t total = 0;
    for (int donated = 0; donated <= 1; donated++) {
        const CommandVector *slots = recall_group_slots(session, donated);
        int32_t count = recall_vector_count(slots);
        for (int32_t index = 0; index < count && total < capacity; index++) {
            const CommandVector *group = slots->items[index];
            int32_t members = recall_vector_count(group);
            if (!members) {
                continue;
            }
            int ready = 1;
            for (int32_t member = 0; member < members; member++) {
                const uint8_t *actor = group->items[member];
                // Match the native redeployment guard during the recall transition.
                if (!actor || !actor_awaits_redeployment(actor)) {
                    ready = 0;
                    break;
                }
            }
            groups[total++] = (ClashRecallGroup){.index = index, .count = members, .donated = donated, .ready = ready};
        }
    }
    return total;
}

static int valid_live_command(GameObject *entry, int32_t current_tick) {
    if (!entry || ((int32_t (COC_ABI *)(void *))vtable(entry)[2])(entry) != 2) {
        return 0;
    }
    int32_t type = live_field(entry, "ct");
    GameObject *payload = get_object(&runtime.json, entry, "c");
    if (!payload) {
        return 0;
    }
    if (type == REDEPLOY_RECALL) {
        return valid_recall_payload(&runtime, payload) &&
               live_field(get_object(&runtime.json, payload, "base"), "t") == current_tick;
    }
    int32_t group;
    switch (type) {
        case PLACE_ATTACKER: case SIEGE_RELEASE: group = 4; break;
        case CAST_SPELL: group = 26; break;
        case PLACE_HERO: case HERO_ABILITY: group = 28; break;
        case CASTLE_PORTAL: group = 16; break;
        default: return 0;
    }
    GameObject *base = type == SIEGE_RELEASE ? payload : get_object(&runtime.json, payload, "base");
    int32_t data = live_field(payload, "d");
    if (!base || live_field(base, "t") != current_tick || data < group * 1000000 ||
        data >= (group + 1) * 1000000 || !runtime.resolve_data_row(data)) {
        return 0;
    }
    if (type == HERO_ABILITY || type == SIEGE_RELEASE) {
        return 1;
    }
    int32_t x = live_field(payload, "x");
    int32_t y = live_field(payload, "y");
    return 0 <= x && x < 50 * 512 && 0 <= y && y < 50 * 512;
}

typedef struct {
    int32_t type, data, x, y;
    int32_t recall_index;
    int recall_donated;
} LiveCommand;

static int32_t recalled_count(ClashSession *session, const LiveCommand *command) {
    const CommandVector *slots = recall_group_slots(session, command->recall_donated);
    return command->recall_index < recall_vector_count(slots) ?
           recall_vector_count(slots->items[command->recall_index]) : 0;
}

static int queue_live_commands(ClashSession *session, int32_t tick, const char *json, int32_t length,
                               ClashCommandReceipts *receipts, LiveCommand *single) {
    GameObject *root = parse_document(&runtime.json, json, length);
    if (!root) {
        return REPLAY_DOCUMENT_PARSE_ERROR;
    }
    GameArray *nodes = get_array(&runtime.json, root, "cmd");
    int status = REPLAY_DOCUMENT_INVALID_COMMANDS;
    ReplayInput input = {0};
    if (!nodes || nodes->count < 1 || nodes->count > CLASH_LIVE_MAX_COMMANDS) {
        goto dispose;
    }
    for (int32_t index = 0; index < nodes->count; index++) {
        if (!valid_live_command(nodes->items[index], tick)) {
            goto dispose;
        }
    }
    status = build_commands(&runtime, nodes, &input);
    if (status == REPLAY_DOCUMENT_OK) {
        CommandVector *commands = input.commands;
        for (int32_t index = 0; index < commands->count; index++) {
            status = enqueue_command(session, &commands->items[index]);
            if (status != REPLAY_DOCUMENT_OK) {
                break;
            }
            commands->items[index] = NULL;
        }
        if (receipts) {
            receipts->count = commands->count;
            memset(receipts->applied, -1, (size_t)commands->count);
            if (commands->count == 1) {
                GameObject *entry = nodes->items[0];
                GameObject *payload = get_object(&runtime.json, entry, "c");
                *single = (LiveCommand){.type = live_field(entry, "ct"), .data = live_field(payload, "d"),
                                        .x = live_field(payload, "x"), .y = live_field(payload, "y")};
                if (single->type == REDEPLOY_RECALL) {
                    const uint8_t *donated = recall_donation_field(&runtime, payload);
                    single->recall_donated = donated[8] != 0;
                    single->recall_index = live_field(payload, "i");
                }
            }
        }
    }
dispose:
    free_input(&runtime, &input);
    delete_object(root);
    return status;
}

static int32_t avatar_item(ClashSession *session, size_t offset, const void *definition, int32_t missing) {
    void *avatar = read_pointer(session->context.world, 0x50);
    if (!avatar) {
        return INT32_MIN;
    }
    void *vector = read_pointer(avatar, offset);
    if (!vector) {
        return missing;
    }
    int32_t count = read_integer(vector, 0xc);
    if (count < 0 || count > 4096 || count > read_integer(vector, 8)) {
        return INT32_MIN;
    }
    void **items = read_pointer(vector, 0);
    if (count && !items) {
        return INT32_MIN;
    }
    for (int32_t index = 0; index < count; index++) {
        void *item = items[index];
        if (item && read_pointer(item, 0) == definition) {
            return read_integer(item, 8);
        }
    }
    return missing;
}

static int32_t deployment_quantity(ClashSession *session, const LiveCommand *command) {
    void *definition = runtime.resolve_data_row(command->data);
    if (command->type == CAST_SPELL) {
        return avatar_item(session, 0x48, definition, 0);
    }
    // Troops and siege machines share the placement command but have separate inventory vectors.
    int32_t units = avatar_item(session, 0x40, definition, 0);
    int32_t sieges = avatar_item(session, 0x58, definition, 0);
    return units < 0 || units > 4096 || sieges < 0 || sieges > 4096 ? INT32_MIN : units + sieges;
}

static int hero_spawned(const LiveCommand *command, const ClashActorFrame *before, const ClashActorFrame *after) {
    if (before->count < 0 || after->count < 0) {
        return -1;
    }
    for (int32_t index = 0; index < after->count; index++) {
        const ClashActor *actor = &after->actors[index];
        if (actor->data_id != command->data || actor->x != command->x || actor->y != command->y) {
            continue;
        }
        int32_t previous = 0;
        while (previous < before->count && before->actors[previous].id != actor->id) {
            previous++;
        }
        if (previous == before->count) {
            return 1;
        }
    }
    return 0;
}

static int siege_opened(const LiveCommand *command, const ClashActorFrame *before, const ClashActorFrame *after) {
    if (before->count < 0 || after->count < 0) {
        return -1;
    }
    const ClashActor *siege = NULL;
    for (int32_t index = 0; index < before->count; index++) {
        const ClashActor *actor = &before->actors[index];
        if (actor->data_id == command->data && actor->current_health > 0) {
            if (siege) {
                return -1;
            }
            siege = actor;
        }
    }
    if (!siege) {
        return 0;
    }
    for (int32_t index = 0; index < after->count; index++) {
        const ClashActor *actor = &after->actors[index];
        if (actor->id == siege->id && actor->current_health >= 0) {
            return actor->current_health == 0;
        }
    }
    return -1;
}

static int advance_with_receipt(ClashSession *session, int32_t tick, const LiveCommand *command, int8_t *applied,
                                ClashProjectileCapture *projectiles) {
    int deployment = command->type == PLACE_ATTACKER || command->type == CAST_SPELL;
    int hero_power = command->type == HERO_ABILITY;
    int siege_release = command->type == SIEGE_RELEASE;
    int read_actors = command->type == PLACE_HERO || siege_release;
    int32_t before = -1;
    const void *definition = hero_power ? runtime.resolve_data_row(command->data) : NULL;
    if (deployment) {
        before = deployment_quantity(session, command);
    } else if (command->type == REDEPLOY_RECALL) {
        before = recalled_count(session, command);
    } else if (hero_power) {
        // The native attacker records the hero's first power use in this vector.
        before = avatar_item(session, 0x8, definition, -1);
    }
    ClashActorFrame before_actors = {.count = -1};
    if (read_actors) {
        snapshot_actors(&runtime, session->context.world, &before_actors, siege_release, 0, NULL);
    }
    int status = advance_session(session, tick, tick + 1, 1, projectiles);
    if (status == REPLAY_DOCUMENT_OK) {
        if (deployment) {
            int32_t after = deployment_quantity(session, command);
            if (before >= 0 && after >= 0 && after <= before) {
                *applied = after < before;
            }
        } else if (command->type == REDEPLOY_RECALL) {
            *applied = before > 0 && recalled_count(session, command) == 0;
        } else if (hero_power) {
            int32_t after = avatar_item(session, 0x8, definition, -1);
            // Equipment can activate without updating this marker in the command tick.
            if (before != INT32_MIN && after >= 0 && after != before) {
                *applied = 1;
            }
        } else if (read_actors) {
            ClashActorFrame after_actors = {.count = -1};
            snapshot_actors(&runtime, session->context.world, &after_actors, siege_release, 0, NULL);
            *applied = siege_release ? siege_opened(command, &before_actors, &after_actors)
                                     : hero_spawned(command, &before_actors, &after_actors);
            clash_release_actor_frames(&after_actors, 1);
        }
    }
    clash_release_actor_frames(&before_actors, 1);
    return status;
}

int clash_live_step(ClashSession *session, int32_t target_tick, const char *commands, int32_t length,
                    ClashFrame *frame, ClashActorFrame *actors, int include_actor_health, ClashResult *result,
                    ClashCommandReceipts *receipts) {
    return clash_live_capture(session, target_tick, commands, length, frame, actors, include_actor_health,
                              result, receipts, NULL);
}

int clash_live_capture(ClashSession *session, int32_t target_tick, const char *commands, int32_t length,
                       ClashFrame *frame, ClashActorFrame *actors, int include_actor_health, ClashResult *result,
                       ClashCommandReceipts *receipts, ClashProjectileCapture *projectiles) {
    return clash_live_observed(session, target_tick, commands, length, frame, actors, include_actor_health,
                               result, receipts, projectiles, NULL);
}

int clash_live_observed(ClashSession *session, int32_t target_tick, const char *commands, int32_t length,
                        ClashFrame *frame, ClashActorFrame *actors, int include_actor_health, ClashResult *result,
                        ClashCommandReceipts *receipts, ClashProjectileCapture *projectiles, ClashDefenseCapture *defenses) {
    return clash_live_visual(session, target_tick, commands, length, frame, actors, include_actor_health, result,
                             receipts, projectiles, defenses, NULL);
}

int clash_live_visual(ClashSession *session, int32_t target_tick, const char *commands, int32_t length,
                      ClashFrame *frame, ClashActorFrame *actors, int include_actor_health, ClashResult *result,
                      ClashCommandReceipts *receipts, ClashProjectileCapture *projectiles, ClashDefenseCapture *defenses,
                      ClashActorVisual **visuals) {
    if (!session || active_session != session || !session->context.world || !result) {
        return SIM_NOT_READY;
    }
    ReplayContext *context = &session->context;
    int32_t tick = read_integer(context->world, 0x60);
    if (target_tick < tick || target_tick > session->result.document.end_tick ||
        (length && (target_tick == tick || read_integer(context->storage, 0) != 5 || context_finished(context)))) {
        return SIM_INVALID_STEP;
    }
    if (length < 0 || length > CLASH_LIVE_MAX_BYTES || (length && !commands)) {
        return REPLAY_DOCUMENT_INVALID_COMMANDS;
    }
    if (receipts) {
        receipts->count = 0;
    }
    if (length) {
        LiveCommand single = {0};
        int status = queue_live_commands(session, tick, commands, length, receipts, &single);
        if (status != REPLAY_DOCUMENT_OK) {
            return status;
        }
        if (single.type) {
            status = advance_with_receipt(session, tick, &single, &receipts->applied[0], projectiles);
            if (status != REPLAY_DOCUMENT_OK) {
                return status;
            }
            tick = read_integer(context->world, 0x60);
        }
    }
    int status = advance_session(session, tick, target_tick, 1, projectiles);
    if (status == REPLAY_DOCUMENT_OK && defenses) {
        capture_defenses(&runtime, context->world, defenses, read_integer(context->world, 0x60));
    }
    return status == REPLAY_DOCUMENT_OK
        ? observe_session(session, frame, actors, include_actor_health, result, visuals) : status;
}

void clash_release_frames(ClashFrame *frames, int32_t count) {
    for (int32_t index = 0; index < count; index++) {
        if (frames[index].buildings) {
            runtime.free_array(frames[index].buildings);
            frames[index].buildings = NULL;
        }
    }
}

void clash_close(ClashSession *session) {
    if (!session || active_session != session) {
        return;
    }
    if (session->context.world) {
        runtime.destroy_context(session->context.storage);
    }
    delete_object(session->scenario);
    active_session = NULL;
    free(session);
}

#ifndef CLASH_SIM_LIBRARY
static int inspect_local_document(const char *document, int32_t length) {
    GameJsonApi json = json_api();
    ReplayDocumentInfo info = {0};
    int status = inspect_replay_document(&json, document, length, &info);
    if (status != REPLAY_DOCUMENT_OK) {
        fprintf(stderr, "Native document inspection failed (%d).\n", status);
        return EXIT_FAILURE;
    }

    printf("{\"endTick\":%d,\"timestamp\":%d,\"commandCount\":%d}\n",
           info.end_tick, info.timestamp, info.command_count);
    return EXIT_SUCCESS;
}

static int run_local_document(const char *document, int32_t length) {
    GameReplayApi api = runtime;
    ReplayDocumentInfo info = {0};
    if (inspect_replay_document(&api.json, document, length, &info) != REPLAY_DOCUMENT_OK) {
        fputs("Unable to read the replay duration.\n", stderr);
        return EXIT_FAILURE;
    }

    // Sample the same ticks as the archived native reference, in one pass.
    ReplaySnapshot snapshots[4] = {{.tick = 0}};
    int32_t count = 1;
    if (info.command_count > 0 && info.end_tick > 800) {
        snapshots[count++].tick = 800;
    }
    if (info.command_count > 0 && info.end_tick > 2500) {
        snapshots[count++].tick = 2500;
    }
    if (info.end_tick > 0) {
        snapshots[count++].tick = info.end_tick;
    }

    ReplayResult result = {0};
    int status = run_replay_timeline(&api, document, length, &result, snapshots, count);
    int valid = status == REPLAY_DOCUMENT_OK;
    for (int32_t index = 0; index < count; index++) {
        if (snapshots[index].count < 0) {
            valid = 0;
        }
    }
    if (!valid) {
        fprintf(stderr, "Native replay status %d, stage %d, tick %d.\n",
                status, result.stage, result.final_tick);
    } else {
        printf("{\"endTick\":%d,\"finalTick\":%d,\"commandCount\":%d,\"stars\":%d,"
               "\"destruction\":%d,\"contextFinished\":%s,\"scoreFinalized\":%s,\"frames\":[",
               result.document.end_tick, result.final_tick, result.document.command_count,
               result.stars, result.destruction, result.context_finished ? "true" : "false",
               result.score_finalized ? "true" : "false");
        for (int32_t index = 0; index < count; index++) {
            const ReplaySnapshot *snapshot = &snapshots[index];
            printf("%s{\"tick\":%d,\"buildings\":[", index ? "," : "", snapshot->tick);
            for (int32_t building = 0; building < snapshot->count; building++) {
                const BuildingHealth *row = &snapshot->buildings[building];
                printf("%s{\"id\":%d,\"dataId\":%d,\"levelIndex\":%d,\"hp\":%.2f,\"maxHp\":%.2f}",
                       building ? "," : "", row->id, row->data_id, row->level_index,
                       row->current_health / 100.0, row->maximum_health / 100.0);
            }
            fputs("]}", stdout);
        }
        puts("]}");
    }
    for (int32_t index = 0; index < count; index++) {
        if (snapshots[index].buildings) {
            api.free_array(snapshots[index].buildings);
        }
    }
    return valid ? EXIT_SUCCESS : EXIT_FAILURE;
}

int main(int argc, char **argv) {
    int inspect_only = argc == 4 && strcmp(argv[1], "--inspect") == 0;
    int run = argc == 5 && strcmp(argv[1], "--run") == 0;
    if (!inspect_only && !run) {
        fprintf(stderr, "Usage: %s --run libg.so replay.json assets | --inspect libg.so replay.json\n", argv[0]);
        return EXIT_FAILURE;
    }
    int32_t length = 0;
    char *document = read_local_file(argv[3], &length);
    if (!document) {
        fputs("Unable to read the replay file.\n", stderr);
        return EXIT_FAILURE;
    }

    int status = EXIT_FAILURE;
    if (inspect_only) {
        void *library = load_engine(argv[2]);
        if (library) {
            status = inspect_local_document(document, length);
            dlclose(library);
        }
    } else if (clash_initialize(argv[2], argv[4]) == REPLAY_DOCUMENT_OK) {
        status = run_local_document(document, length);
    }
    free(document);
    return status;
}
#endif
