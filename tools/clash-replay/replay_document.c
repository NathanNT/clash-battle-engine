#include <stddef.h>
#include <stdint.h>
#include "clash_sim.h"

// Android function pointers keep the System V ABI in a Windows x64 host.
// Calls into the local adapter itself use the C compiler's default ABI.
#ifdef CLASH_WINDOWS
#define COC_ABI __attribute__((sysv_abi))
#else
#define COC_ABI
#endif

enum { MONOTONIC_CLOCK = 1 };

#ifndef COC_CLIENT_BUILD
#define COC_CLIENT_BUILD 180600006
#endif

#if COC_CLIENT_BUILD == 190032005
enum { AVATAR_SIZE = 0x4c0, CONTEXT_SIZE = 0xa8, CONTEXT_WORLD = 0x18,
       SCORE_DESTRUCTION = 0x1f8, SCORE_FINALIZED = 0x1e2, PLACE_ATTACKER = 0x1f1a,
       BUILDING_LEVEL = 0x158, REDEPLOY_RECALL = 0x1e50 };
#elif COC_CLIENT_BUILD == 180600006
enum { AVATAR_SIZE = 0x488, CONTEXT_SIZE = 0x98, CONTEXT_WORLD = 0x10,
       SCORE_DESTRUCTION = 0x1d0, SCORE_FINALIZED = 0x1ba, PLACE_ATTACKER = 0x1ecd,
       BUILDING_LEVEL = 0x150 };
#else
#error Unsupported replay client build
#endif

// 19.32.21 uses the 19.32.4 layout constants above; its score object moved a
// little. The resident bridge overwrites these two offsets from its client
// version table (standalone_replay.c) after the library signature check.
static int32_t score_destruction_offset = SCORE_DESTRUCTION;
static int32_t score_finalized_offset = SCORE_FINALIZED;

__attribute__((visibility("default")))
int replay_client_build(void) {
    return COC_CLIENT_BUILD;
}

typedef struct {
    uint64_t storage[2];
} GameString;

typedef struct {
    const void *vtable;
    uint8_t uses_float;
    uint8_t padding[3];
    float float_value;
    int32_t integer_value;
} GameNumber;

typedef struct {
    const void *vtable;
    void **items;
    int32_t capacity;
    int32_t count;
} GameArray;

typedef struct {
    void (COC_ABI *reserved)(void *);
    void (COC_ABI *delete_value)(void *);
} GameValueVtable;

typedef struct {
    const GameValueVtable *vtable;
} GameObject;

typedef struct {
    void (COC_ABI *string_from_bytes)(GameString *, const char *, int32_t);
    void (COC_ABI *string_from_cstr)(GameString *, const char *);
    void (COC_ABI *destroy_string)(GameString *);
    GameObject *(COC_ABI *parse_object)(const GameString *, void *, int32_t);
    GameObject *(*get_object)(const GameObject *, const GameString *, int32_t);
    GameNumber *(*get_number)(const GameObject *, const GameString *, int32_t);
    GameArray *(*get_array)(const GameObject *, const GameString *, int32_t);
} GameJsonApi;

_Static_assert(sizeof(GameString) == 0x10, "target game string size");
_Static_assert(offsetof(GameValueVtable, delete_value) == 0x8, "target JSON destructor slot");
_Static_assert(offsetof(GameNumber, integer_value) == 0x10, "target JSON number layout");
_Static_assert(offsetof(GameArray, count) == 0x14, "target JSON array layout");

typedef struct {
    int32_t end_tick;
    int32_t timestamp;
    int32_t command_count;
} ReplayDocumentInfo;

enum ReplayDocumentStatus {
    REPLAY_DOCUMENT_OK = 0,
    REPLAY_DOCUMENT_EMPTY,
    REPLAY_DOCUMENT_PARSE_ERROR,
    REPLAY_DOCUMENT_MISSING_STATE,
    REPLAY_DOCUMENT_INVALID_END_TICK,
    REPLAY_DOCUMENT_INVALID_COMMANDS,
    REPLAY_DOCUMENT_PREPARATION_FAILED,
    REPLAY_DOCUMENT_LOAD_FAILED,
    REPLAY_DOCUMENT_STEP_FAILED,
    REPLAY_DOCUMENT_INVALID_GLOBALS,
    REPLAY_DOCUMENT_INVALID_SNAPSHOT_TICK
};

static GameObject *get_object(const GameJsonApi *api, const GameObject *object, const char *name) {
    GameString key;
    api->string_from_cstr(&key, name);
    GameObject *value = api->get_object(object, &key, 1);
    api->destroy_string(&key);
    return value;
}

static GameNumber *get_number(const GameJsonApi *api, const GameObject *object, const char *name) {
    GameString key;
    api->string_from_cstr(&key, name);
    GameNumber *value = api->get_number(object, &key, 1);
    api->destroy_string(&key);
    return value;
}

static GameArray *get_array(const GameJsonApi *api, const GameObject *object, const char *name) {
    GameString key;
    api->string_from_cstr(&key, name);
    GameArray *value = api->get_array(object, &key, 1);
    api->destroy_string(&key);
    return value;
}

static int32_t get_integer(const GameNumber *number, int32_t fallback) {
    if (number == NULL) {
        return fallback;
    }
    if (!number->uses_float) {
        return number->integer_value;
    }
    float value = number->float_value;
    if (value >= -2147483648.0f && value < 2147483648.0f) {
        return (int32_t)value;
    }
    return fallback;
}

static enum ReplayDocumentStatus read_info(
    const GameJsonApi *api, const GameObject *root, ReplayDocumentInfo *info
) {
    if (!get_object(api, root, "level") ||
        !get_object(api, root, "defender") ||
        !get_object(api, root, "attacker") ||
        !get_object(api, root, "calendar") ||
        !get_object(api, root, "globals")) {
        return REPLAY_DOCUMENT_MISSING_STATE;
    }

    int32_t end_tick = get_integer(get_number(api, root, "end_tick"), -1);
    if (end_tick < 0) {
        return REPLAY_DOCUMENT_INVALID_END_TICK;
    }

    GameArray *commands = get_array(api, root, "cmd");
    if (commands == NULL || commands->count < 0) {
        return REPLAY_DOCUMENT_INVALID_COMMANDS;
    }

    info->end_tick = end_tick;
    info->timestamp = get_integer(get_number(api, root, "timestamp"), -1);
    info->command_count = commands->count;
    return REPLAY_DOCUMENT_OK;
}

static GameObject *parse_document(const GameJsonApi *api, const char *bytes, int32_t length) {
    GameString document;
    api->string_from_bytes(&document, bytes, length);
    GameObject *root = api->parse_object(&document, NULL, 100);
    api->destroy_string(&document);
    return root;
}

__attribute__((visibility("default")))
int inspect_replay_document(
    const GameJsonApi *api, const char *bytes, int32_t length, ReplayDocumentInfo *info
) {
    if (bytes == NULL || length <= 0) {
        return REPLAY_DOCUMENT_EMPTY;
    }

    GameObject *root = parse_document(api, bytes, length);
    if (root == NULL) {
        return REPLAY_DOCUMENT_PARSE_ERROR;
    }

    enum ReplayDocumentStatus status = read_info(api, root, info);
    root->vtable->delete_value(root);
    return status;
}

typedef struct {
    void **items;
    int32_t capacity;
    int32_t count;
} CommandVector;

typedef struct {
    int64_t seconds;
    int64_t nanoseconds;
} GameTime;

typedef struct {
    GameJsonApi json;
    void *(COC_ABI *allocate_object)(size_t);
    void (COC_ABI *free_object)(void *);
    void *(COC_ABI *allocate_array)(size_t);
    void (COC_ABI *free_array)(void *);
    GameString *(COC_ABI *serialize_node)(const GameObject *, int32_t);
    void (COC_ABI *construct_village)(void *);
    void (COC_ABI *destroy_village)(void *);
    void (COC_ABI *set_level)(void *, GameString *);
    void (COC_ABI *set_calendar)(void *, GameString *);
    void (COC_ABI *set_globals)(void *, void *);
    void (COC_ABI *construct_avatar)(void *);
    void (*load_avatar)(void *, const GameObject *);
    void *create_command;
    void *(COC_ABI *resolve_data_row)(int32_t);
    void *(*get_boolean)(const GameObject *, const GameString *, int32_t);
    void (COC_ABI *set_direct_attack)(void *, int32_t);
    void (COC_ABI *construct_context)(void *);
    void (COC_ABI *destroy_context)(void *);
    void (COC_ABI *load_replay)(void *, void *, void *, void *, CommandVector **,
                        int32_t, int32_t, int32_t, void **, void *, uint32_t, uint32_t);
    uint8_t (COC_ABI *step_context)(void *);
    int32_t (COC_ABI *get_score_stars)(void *);
    int32_t (*clock_gettime)(int32_t, GameTime *);
#ifdef CLASH_DISTRICT_REPLAY
    void (COC_ABI *construct_district_packet)(void *);
    void (COC_ABI *init_district)(void **, void *);
#endif
} GameReplayApi;

typedef struct {
    ReplayDocumentInfo document;
    int32_t first_tick;
    int32_t final_tick;
    int32_t destruction;
    int32_t stars;
    int32_t context_finished;
    int32_t score_finalized;
    int32_t stage;
    int64_t load_microseconds;
    int64_t simulation_microseconds;
    int64_t preparation_microseconds;
} ReplayResult;

_Static_assert(offsetof(ReplayResult, load_microseconds) == 40, "result timing layout");

typedef ClashBuilding BuildingHealth;
typedef ClashFrame ReplaySnapshot;

typedef struct {
    ReplaySnapshot *buildings;
    int32_t building_count;
    ClashActorFrame *actors;
    int32_t actor_count;
    int actor_health;
    ClashActorVisual **actor_visuals;
    ClashProjectileCapture *projectiles;
    ClashDefenseCapture *defenses;
} ReplayCapture;

enum ReplayStage {
    REPLAY_PARSE = 1,
    REPLAY_BUILD_VILLAGE,
    REPLAY_BUILD_DEFENDER,
    REPLAY_BUILD_ATTACKER,
    REPLAY_BUILD_COMMANDS,
    REPLAY_CREATE_CONTEXT,
    REPLAY_LOAD,
    REPLAY_STEP,
    REPLAY_DISPOSE,
    REPLAY_COMPLETE
};

typedef struct {
    void *village;
    void *defender;
    void *attacker;
    CommandVector *commands;
    void *modifier;
    int direct_attack;
    void *district;
    const GameArray *district_health;
    const GameArray *survivors;
} ReplayInput;

typedef struct {
    _Alignas(16) uint64_t storage[CONTEXT_SIZE / sizeof(uint64_t)];
    void *world;
} ReplayContext;

static void **vtable(void *object) {
    return *(void ***)object;
}

static void *read_pointer(void *object, size_t offset) {
    return *(void **)((char *)object + offset);
}

static int32_t read_integer(const void *object, size_t offset) {
    return *(const int32_t *)((const char *)object + offset);
}

static void delete_object(void *object) {
    if (object) {
        ((void (COC_ABI *)(void *))vtable(object)[1])(object);
    }
}

static void delete_command(void *command) {
    if (command) {
        ((void (COC_ABI *)(void *))vtable(command)[0])(command);
        ((void (COC_ABI *)(void *))vtable(command)[2])(command);
    }
}

static void free_input(const GameReplayApi *api, ReplayInput *input) {
    if (input->commands) {
        for (int32_t index = 0; index < input->commands->count; index++) {
            delete_command(input->commands->items[index]);
        }
        api->free_array(input->commands->items);
        api->free_object(input->commands);
    }
    delete_object(input->attacker);
    delete_object(input->defender);
    if (input->village) {
        api->destroy_village(input->village);
        api->free_object(input->village);
    }
}

static void *build_avatar(const GameReplayApi *api, const GameObject *node) {
    void *avatar = api->allocate_object(AVATAR_SIZE);
    api->construct_avatar(avatar);
    api->load_avatar(avatar, node);
    return avatar;
}

#if defined(__aarch64__)
// The game's command factory returns through the ARM64 indirect-result register.
__attribute__((naked, noinline))
static void make_command(
    int32_t type __attribute__((unused)),
    void **out __attribute__((unused)),
    void *factory __attribute__((unused))
) {
    __asm__ volatile ("mov x8, x1\n\tbr x2");
}
#elif defined(__x86_64__)
static void make_command(int32_t type, void **out, void *factory) {
    // The System V AMD64 implicit result pointer precedes the explicit argument.
    ((void (COC_ABI *)(void **, int32_t))factory)(out, type);
}
#else
#error Unsupported replay architecture
#endif

static void *load_command(const GameReplayApi *api, int32_t type, const GameObject *payload) {
    void *command = NULL;
    make_command(type, &command, api->create_command);
    if (command) {
        ((void (COC_ABI *)(void *, const GameObject *))vtable(command)[8])(command, payload);
    }
    return command;
}

#if COC_CLIENT_BUILD == 190032005
static const void *recall_donation_field(const GameReplayApi *api, const GameObject *payload) {
    GameString key;
    api->json.string_from_cstr(&key, "a");
    const void *value = api->get_boolean(payload, &key, 1);
    api->json.destroy_string(&key);
    return value;
}

static int valid_recall_payload(const GameReplayApi *api, const GameObject *payload) {
    const GameObject *base = get_object(&api->json, payload, "base");
    if (!base || !recall_donation_field(api, payload)) {
        return 0;
    }
    const GameNumber *tick = get_number(&api->json, base, "t");
    const GameNumber *group = get_number(&api->json, payload, "i");
    const GameNumber *x = get_number(&api->json, payload, "x");
    const GameNumber *y = get_number(&api->json, payload, "y");
    return tick && !tick->uses_float && tick->integer_value >= 0 &&
           group && !group->uses_float && group->integer_value >= 0 && group->integer_value < CLASH_RECALL_GROUP_LIMIT &&
           x && !x->uses_float && x->integer_value >= 0 && x->integer_value < 50 * 512 &&
           y && !y->uses_float && y->integer_value >= 0 && y->integer_value < 50 * 512;
}
#endif

static enum ReplayDocumentStatus build_commands(
    const GameReplayApi *api, const GameArray *nodes, ReplayInput *input
) {
    CommandVector *commands = api->allocate_object(sizeof(*commands));
    commands->items = api->allocate_array((size_t)nodes->count * sizeof(void *));
    commands->capacity = nodes->count;
    commands->count = 0;
    input->commands = commands;

    for (int32_t index = 0; index < nodes->count; index++) {
        GameObject *entry = nodes->items[index];
        if (!entry || ((int32_t (COC_ABI *)(void *))vtable(entry)[2])(entry) != 2) {
            return REPLAY_DOCUMENT_INVALID_COMMANDS;
        }
        int32_t type = get_integer(get_number(&api->json, entry, "ct"), -1);
        GameObject *payload = get_object(&api->json, entry, "c");
        if (type < 0 || !payload) {
            return REPLAY_DOCUMENT_INVALID_COMMANDS;
        }
#if COC_CLIENT_BUILD == 190032005
        if (type == REDEPLOY_RECALL && !valid_recall_payload(api, payload)) {
            return REPLAY_DOCUMENT_INVALID_COMMANDS;
        }
#endif
        if (type == PLACE_ATTACKER) {
            GameObject *base = get_object(&api->json, payload, "base");
            if (!base || !get_number(&api->json, base, "t") ||
                !get_number(&api->json, payload, "d") || !get_number(&api->json, payload, "x") ||
                !get_number(&api->json, payload, "y")) {
                return REPLAY_DOCUMENT_INVALID_COMMANDS;
            }
        }
        void *command = load_command(api, type, payload);
        if (!command) {
            return REPLAY_DOCUMENT_INVALID_COMMANDS;
        }
        commands->items[commands->count++] = command;
    }
    return REPLAY_DOCUMENT_OK;
}

static int can_load_globals(const GameJsonApi *api, const GameObject *globals) {
    GameObject *home = get_object(api, globals, "Village1");
    GameObject *builder = get_object(api, globals, "Village2");
    GameObject *region = get_object(api, globals, "RegionalRules");
    GameObject *version = get_object(api, globals, "MinVersion");
    if (!home || !builder || !region || !version ||
        !get_object(api, globals, "KillSwitches") || !get_object(api, globals, "Globals")) {
        return 0;
    }

    GameArray *trophy_change = get_array(api, home, "LegendLeagueTrophyChange");
    return trophy_change && trophy_change->count == 4 &&
           get_array(api, home, "LegendLeagueDailyAttacks") &&
           get_array(api, builder, "ScoreChangeForLosing") &&
           get_array(api, builder, "StrengthRangeForScore") &&
           get_array(api, region, "AgeRestrictions") &&
           get_array(api, region, "ParentalConsent") &&
           get_array(api, version, "PlatformMinimumVersions");
}

static enum ReplayDocumentStatus prepare_input(
    const GameReplayApi *api, GameObject *root, ReplayInput *input, ReplayResult *result
) {
    GameObject *level = get_object(&api->json, root, "level");
    GameObject *calendar = get_object(&api->json, root, "calendar");
    GameObject *globals = get_object(&api->json, root, "globals");

    if (!can_load_globals(&api->json, globals)) {
        return REPLAY_DOCUMENT_INVALID_GLOBALS;
    }

    result->stage = REPLAY_BUILD_VILLAGE;
    input->village = api->allocate_object(0x78);
    api->construct_village(input->village);
    api->set_level(input->village, api->serialize_node(level, 0x4000));
    api->set_calendar(input->village, api->serialize_node(calendar, 0x4000));
    void *globals_copy = ((void *(COC_ABI *)(void *))vtable(globals)[5])(globals);
    if (!globals_copy) {
        return REPLAY_DOCUMENT_PREPARATION_FAILED;
    }
    api->set_globals(input->village, globals_copy);
    result->stage = REPLAY_BUILD_DEFENDER;
    input->defender = build_avatar(api, get_object(&api->json, root, "defender"));
    result->stage = REPLAY_BUILD_ATTACKER;
    input->attacker = build_avatar(api, get_object(&api->json, root, "attacker"));

    GameNumber *modifier = get_number(&api->json, root, "battleModifier");
    if (modifier) {
        input->modifier = api->resolve_data_row(get_integer(modifier, -1));
    }

    GameString direct_key;
    api->json.string_from_cstr(&direct_key, "direct2");
    input->direct_attack = api->get_boolean(level, &direct_key, 1) != NULL;
    api->json.destroy_string(&direct_key);

    input->district = NULL;
    input->district_health = NULL;
    input->survivors = input->direct_attack ? get_array(&api->json, root, "outpostSurvivors") : NULL;
    const GameNumber *district = get_number(&api->json, level, "capital_district");
    if (district) {
#ifdef CLASH_DISTRICT_REPLAY
        // Only the nine district rows shipped with the pinned 19.32.4 tables.
        int32_t id = get_integer(district, -1);
        if (input->direct_attack || id < 70000000 || id > 70000008) {
            return REPLAY_DOCUMENT_PREPARATION_FAILED;
        }
        input->district = api->resolve_data_row(id);
        if (!input->district || read_integer(input->district, 0x18) != id) {
            return REPLAY_DOCUMENT_PREPARATION_FAILED;
        }
        input->district_health = get_array(&api->json, root, "districtHealth");
#else
        return REPLAY_DOCUMENT_PREPARATION_FAILED;
#endif
    }

    result->stage = REPLAY_BUILD_COMMANDS;
    return build_commands(api, get_array(&api->json, root, "cmd"), input);
}

static int64_t microseconds_between(GameTime start, GameTime end) {
    return ((end.seconds - start.seconds) * 1000000000
            + end.nanoseconds - start.nanoseconds) / 1000;
}

static void *active_objects(void *world) {
#if COC_CLIENT_BUILD == 190032005
    int32_t side = read_integer(world, 0x490);
    if (side < 0 || side > 1) return NULL;
    return read_pointer(world, 0x68 + 8 * (size_t)side);
#else
    return read_pointer(world, 0x68);
#endif
}

// Restore the native HP component before the first tick of another raid.
// The list refers to editor IDs, never to the iteration order of the board.
// Destroyed objects are absent from this wave's initial village.
static int restore_district_health(const GameReplayApi *api, void *world, const GameArray *rows) {
    if (!rows || !rows->count) return 1;
    if (rows->count < 0 || rows->count > 2500) return 0;
    void *manager = active_objects(world);
    void *vector = manager ? read_pointer(manager, 0) : NULL;
    if (!vector) return 0;
    int32_t count = read_integer(vector, 0xc);
    if (count < rows->count || count > read_integer(vector, 8)) return 0;
    void **items = read_pointer(vector, 0);
    int32_t last = -1;
    for (int32_t i = 0; i < rows->count; i++) {
        GameObject *row = rows->items[i];
        if (!row || ((int32_t (COC_ABI *)(void *))vtable(row)[2])(row) != 2) return 0;
        int32_t id = get_integer(get_number(&api->json, row, "id"), -1);
        int32_t hp = get_integer(get_number(&api->json, row, "hp"), -1);
        if (id <= last || hp <= 0) return 0;
        last = id;
        void *health = NULL;
        for (int32_t j = 0; j < count; j++) {
            if (read_integer(items[j], 0x30) == id) {
                health = read_pointer(items[j], 0x48);
                break;
            }
        }
        if (!health || hp > read_integer(health, 0x1c)) return 0;
        // Same hundredths of an HP as snapshot_buildings.
        *(int32_t *)((char *)health + 0x20) = hp;
    }
    return 1;
}

static void snapshot_buildings(const GameReplayApi *api, void *world, ReplaySnapshot *snapshot) {
    void *home_objects = active_objects(world);
    void *buildings = home_objects ? read_pointer(home_objects, 0) : NULL;
    if (!buildings) {
        return;
    }
    int32_t count = read_integer(buildings, 0xc);
    if (count < 0 || count > read_integer(buildings, 0x8)) {
        return;
    }
    snapshot->count = count;
    if (count <= 0) {
        return;
    }

    void **items = read_pointer(buildings, 0);
    snapshot->buildings = api->allocate_array((size_t)count * sizeof(BuildingHealth));
    for (int32_t index = 0; index < count; index++) {
        void *building = items[index];
        void *data = read_pointer(building, 0x18);
        void *health = read_pointer(building, 0x48);
        BuildingHealth *row = &snapshot->buildings[index];
        row->id = read_integer(building, 0x30);
        row->data_id = read_integer(data, 0x18);
        row->level_index = read_integer(building, BUILDING_LEVEL);
        row->current_health = health ? read_integer(health, 0x20) : -1;
        row->maximum_health = health ? read_integer(health, 0x1c) : -1;
    }
}

#if COC_CLIENT_BUILD == 190032005
static int actor_awaits_redeployment(const uint8_t *actor) {
    return actor[0x194] && !actor[0x195];
}
#endif

static int32_t visible_vector(void *vector);

#if COC_CLIENT_BUILD == 190032005
/* Only resolve an action target through the current world's validated
 * building/actor lists. Never dereference a stale or unrelated lock. */
static int32_t action_target_id(void *object, void **buildings, int32_t building_count,
                                void **actors, int32_t actor_count) {
    void *attack = read_pointer(object, 0x40);
    void *target = attack ? read_pointer(attack, 0x28) : NULL;
    if (!target) return -1;
    for (int32_t i = 0; i < actor_count; i++)
        if (target == actors[i]) return read_integer(actors[i], 0x30);
    for (int32_t i = 0; i < building_count; i++)
        if (target == buildings[i]) return read_integer(buildings[i], 0x30);
    return -1;
}
#endif

#ifdef CLASH_SIM_LIBRARY
static _Thread_local ClashExitObserver exit_observer;
void clash_watch_actor_exits(ClashExitObserver observer) {
    exit_observer = observer;
}
#endif

static void snapshot_mobile(const GameReplayApi *api, void *world, ClashActorFrame *frame, size_t offset,
                            int include_health, int only_alive, int32_t limit, int32_t *omitted,
                            ClashActorVisual **visuals) {
    if (visuals) *visuals = NULL;
    void *home = active_objects(world);
    void *vector = home ? read_pointer(home, offset) : NULL;
    if (!vector) {
        frame->count = 0;
        return;
    }
    int32_t count = read_integer(vector, 0xc);
    if (count < 0 || count > read_integer(vector, 8) || count > 4096) {
        return;
    }
    if (count > limit) {
        if (omitted) *omitted += count - limit;
        count = limit;
    }
    if (count == 0) {
        frame->count = 0;
        return;
    }
    void **items = read_pointer(vector, 0);
    if (!items) {
        return;
    }
    /* A single owner preserves the original actor ABI and release path. */
    frame->actors = api->allocate_array((size_t)count * (sizeof(*frame->actors) +
                                        (visuals ? sizeof(ClashActorVisual) : 0)));
    if (!frame->actors) {
        return;
    }
#if COC_CLIENT_BUILD == 190032005
    void *building_vector = visuals ? read_pointer(home, 0) : NULL;
    int32_t building_count = visuals ? visible_vector(building_vector) : 0;
    void **buildings = building_count ? read_pointer(building_vector, 0) : NULL;
    if (visuals) *visuals = (ClashActorVisual *)(frame->actors + count);
#endif
    int32_t used = 0;
    for (int32_t index = 0; index < count; index++) {
        void *object = items[index];
        void *data = object ? read_pointer(object, 0x18) : NULL;
        if (!data) {
            continue;
        }
#if COC_CLIENT_BUILD == 190032005
        if (offset == 8 && only_alive && actor_awaits_redeployment(object)) {
#ifdef CLASH_SIM_LIBRARY
            if (visuals && exit_observer) exit_observer(frame->tick, read_integer(object, 0x30), CLASH_RECALLED);
#endif
            continue;
        }
#endif
        void *health = include_health || only_alive || visuals ? read_pointer(object, 0x48) : NULL;
        int32_t hp = health ? read_integer(health, 0x20) : -1;
        if (only_alive && hp == 0 && read_integer(health, 0x1c) > 0) {
#ifdef CLASH_SIM_LIBRARY
            if (visuals && exit_observer) exit_observer(frame->tick, read_integer(object, 0x30), CLASH_ZERO_HEALTH);
#endif
            continue;
        }
#if COC_CLIENT_BUILD == 190032005
        if (visuals) {
            int32_t team = health ? read_integer(health, 0x14) : -1;
            int32_t level = read_integer(object, 0x140);
            uint8_t flying = ((const uint8_t *)object)[0x190];
            (*visuals)[used] = (ClashActorVisual){
                .team = team == 0 || team == 1 ? team : -1,
                .level = level >= 0 && level < INT32_MAX ? level + 1 : -1,
                .target_id = action_target_id(object, buildings, building_count, items, count),
                .flags = flying <= 1 ? flying : -1,
            };
        }
#endif
        frame->actors[used++] = (ClashActor){
            .id = read_integer(object, 0x30), .data_id = read_integer(data, 0x18),
            .x = read_integer(object, 0x20), .y = read_integer(object, 0x24),
            .current_health = include_health ? hp : -1,
            .maximum_health = include_health && health ? read_integer(health, 0x1c) : -1,
        };
    }
    frame->count = used;
}

static void snapshot_actors(const GameReplayApi *api, void *world, ClashActorFrame *frame,
                           int include_health, int only_alive, ClashActorVisual **visuals) {
    snapshot_mobile(api, world, frame, 8, include_health, only_alive, 4096, NULL, visuals);
}

enum {
    TESLA_DATA = 1000019, INFERNO_TOWER_DATA = 1000027,
    BB_TESLA = 1000043, BB_MEGA_TESLA = 1000052, BB_CRUSHER = 1000055,
    CAPITAL_WIZARD = 63000031, CAPITAL_CRUSHER = 63000034, CAPITAL_TESLA = 63000035,
    CAPITAL_INFERNO = 63000038, BEAM_SAMPLE_LIMIT = 64
};

static int32_t visible_vector(void *vector) {
    if (!vector || !read_pointer(vector, 0)) return 0;
    int32_t count = read_integer(vector, 0xc);
    return count > 0 && count <= 4096 && count <= read_integer(vector, 8) ? count : 0;
}

static int is_live_character(void *candidate, void **actors, int32_t count) {
    for (int32_t index = 0; index < count; index++) {
        if (actors[index] != candidate) continue;
        const void *health = read_pointer(candidate, 0x48);
        return health && read_integer(health, 0x20) > 0;
    }
    return 0;
}

static void snapshot_beams(const GameReplayApi *api, void *world, ClashBeamFrame *frame) {
    *frame = (ClashBeamFrame){0};
    void *home = active_objects(world);
    if (!home) return;
    void *building_vector = read_pointer(home, 0);
    void *actor_vector = read_pointer(home, 8);
    int32_t building_count = visible_vector(building_vector);
    int32_t actor_count = visible_vector(actor_vector);
    if (!building_count || !actor_count) return;

    void **buildings = read_pointer(building_vector, 0);
    void **actors = read_pointer(actor_vector, 0);
    ClashBeam sample[BEAM_SAMPLE_LIMIT];
    int32_t used = 0;
    for (int32_t index = 0; index < building_count && used < BEAM_SAMPLE_LIMIT; index++) {
        void *building = buildings[index];
        void *data = building ? read_pointer(building, 0x18) : NULL;
        int32_t kind = data ? read_integer(data, 0x18) : 0;
        const int continuous = kind == INFERNO_TOWER_DATA || kind == CAPITAL_INFERNO;
        if (!continuous && kind != TESLA_DATA && kind != BB_TESLA && kind != BB_MEGA_TESLA &&
            kind != CAPITAL_TESLA && kind != CAPITAL_WIZARD &&
            kind != BB_CRUSHER && kind != CAPITAL_CRUSHER) continue;
        const void *health = read_pointer(building, 0x48);
        void *attack = read_pointer(building, 0x40);
        if (!attack || !health || read_integer(health, 0x20) <= 0) continue;
        // Direct attacks keep a target between shots. Observe the pulse separately
        // from a continuous Inferno lock. Crushers use the pulse only for recoil.
        if (!continuous && read_integer(attack, 0xac) != 100) continue;

        // The native attack component holds current mono/multi locks in these slots.
        size_t last_slot = kind == INFERNO_TOWER_DATA ? 0x48 : 0x28;
        for (size_t slot = 0x28; slot <= last_slot && used < BEAM_SAMPLE_LIMIT; slot += 8) {
            void *target = read_pointer(attack, slot);
            if (!target || !is_live_character(target, actors, actor_count)) continue;
            sample[used++] = (ClashBeam){
                .source_id = read_integer(building, 0x30), .target_id = read_integer(target, 0x30),
                .target_x = read_integer(target, 0x20), .target_y = read_integer(target, 0x24),
                .source_x = read_integer(building, 0x20), .source_y = read_integer(building, 0x24),
                .source_data = kind,
            };
        }
    }
    if (used) {
        frame->links = api->allocate_array((size_t)used * sizeof(*sample));
        if (frame->links) {
            memcpy(frame->links, sample, (size_t)used * sizeof(*sample));
            frame->count = used;
        }
    }
}

static void capture_spells(const GameReplayApi *api, void *world, ClashSpellCapture *capture, int32_t tick) {
    if (!capture || tick < capture->first_tick || capture->count >= capture->capacity) return;
    void *home = active_objects(world);
    void *vector = home ? read_pointer(home, 0x38) : NULL;
    int32_t count = visible_vector(vector);
    void **objects = count ? read_pointer(vector, 0) : NULL;
    ClashSpellZone sample[64];
    int32_t used = 0;
    for (int32_t index = 0; index < count && used < 64; index++) {
        void *object = objects[index];
        void *data = object ? read_pointer(object, 0x18) : NULL;
        if (!data) continue;
        int32_t type = read_integer(data, 0x18);
        if (type / 1000000 != 26 && type / 1000000 != 77) continue;
        int32_t level = read_integer(object, 0x130);
        int32_t levels = read_integer(data, 0xb4);
        const int32_t *radii = read_pointer(data, 0x170);
        if (!radii || levels > 256 || level < 0 || level >= levels) continue;
        int32_t radius = radii[level];
        if (radius <= 0 || radius > 50 * 512) continue;
        sample[used++] = (ClashSpellZone){
            .id = read_integer(object, 0x30), .data_id = type, .radius = radius,
            .x = read_integer(object, 0x20), .y = read_integer(object, 0x24),
            .applied = read_integer(object, 0x148) > 0,
        };
    }
    const ClashSpellFrame *previous = capture->count ? &capture->frames[capture->count - 1] : NULL;
    size_t size = (size_t)used * sizeof(*sample);
    if (previous && previous->count == used && (!size || !memcmp(previous->zones, sample, size))) return;
    ClashSpellZone *zones = size ? api->allocate_array(size) : NULL;
    if (size && !zones) return;
    if (size) memcpy(zones, sample, size);
    capture->frames[capture->count++] = (ClashSpellFrame){.tick = tick, .count = used, .zones = zones};
}

static int building_frozen(void *building) {
    // Overgrowth shares the attack-disable modifier and also has its own countdown.
    void *effects = read_pointer(building, 0x108);
    if (!effects || read_integer(effects, 0xc) <= 0 || read_integer(building, 0x110) > 0) return 0;
    const void *strengths = read_pointer(effects, 0);
    return strengths && read_integer(strengths, 0) == 100;
}

static void capture_defenses(const GameReplayApi *api, void *world, ClashDefenseCapture *capture, int32_t tick) {
    if (!capture || tick < capture->first_tick || capture->count >= capture->capacity) return;
    void *home = active_objects(world);
    if (!home) return;
    void *building_vector = read_pointer(home, 0);
    void *trap_vector = read_pointer(home, 0x20);
    int32_t building_count = visible_vector(building_vector);
    int32_t trap_count = visible_vector(trap_vector);
    void **buildings = building_count ? read_pointer(building_vector, 0) : NULL;
    void **traps = trap_count ? read_pointer(trap_vector, 0) : NULL;
    ClashDefenseState sample[512];
    int32_t used = 0;
    int32_t destroyed = 0;
    int32_t revenge = -1;
    for (int32_t index = 0; index < building_count && used < 512; index++) {
        void *building = buildings[index];
        const void *data = building ? read_pointer(building, 0x18) : NULL;
        const void *health = building ? read_pointer(building, 0x48) : NULL;
        if (!data || !health) continue;
        int32_t type = read_integer(data, 0x18);
        if (read_integer(health, 0x20) <= 0) {
            if (type != 1000010 && read_integer(health, 0x1c) > 0) destroyed++;
            continue;
        }
        int32_t angle = -1;
        if (type == 1000028 || type == 1000089 || type == 1000086) {
            int32_t heading = read_integer(building, 0x15c);
            if (heading >= 0 && heading < 360000) angle = heading / 1000;
        }
        int frozen = building_frozen(building);
        if (frozen || angle >= 0 || type == 1000086) {
            if (type == 1000086) revenge = used;
            sample[used++] = (ClashDefenseState){
                .id = read_integer(building, 0x30), .frozen = frozen, .angle = angle,
            };
        }
    }
    // DebrisTowerTier1–4 use the native destroyed-building count with thresholds 5, 25 and 50.
    if (revenge >= 0) sample[revenge].tier = 1 + (destroyed >= 5) + (destroyed >= 25) + (destroyed >= 50);
    for (int32_t index = 0; index < trap_count && used < 512; index++) {
        const void *trap = traps[index];
        if (!trap || read_integer(trap, 0x13c) != 1) continue;
        sample[used++] = (ClashDefenseState){.id = read_integer(trap, 0x30), .spent = 1, .angle = -1};
    }
    const ClashDefenseFrame *previous = capture->count ? &capture->frames[capture->count - 1] : NULL;
    size_t size = (size_t)used * sizeof(*sample);
    if (previous && previous->count == used && (!size || !memcmp(previous->states, sample, size))) return;
    ClashDefenseState *states = size ? api->allocate_array(size) : NULL;
    if (size && !states) return;
    if (size) memcpy(states, sample, size);
    capture->frames[capture->count++] = (ClashDefenseFrame){.tick = tick, .count = used, .states = states};
}

static void capture_projectiles(const GameReplayApi *api, void *world, ClashProjectileCapture *capture, int32_t tick) {
    if (!capture) return;
    capture_spells(api, world, capture->spells, tick);
    if (!capture->frames || tick < capture->first_tick || tick % CLASH_PROJECTILE_INTERVAL) {
        return;
    }
    if (capture->count == capture->capacity) {
        capture->omitted++;
        return;
    }
    int32_t index = capture->count++;
    ClashActorFrame *frame = &capture->frames[index];
    *frame = (ClashActorFrame){.tick = tick, .count = -1};
    snapshot_mobile(api, world, frame, 0x10, 0, 0, 64, &capture->omitted, NULL);
    if (frame->count < 0) {
        frame->count = 0;
        capture->omitted++;
    }
    if (capture->beams) snapshot_beams(api, world, &capture->beams[index]);
}

static enum ReplayDocumentStatus load_context(
    const GameReplayApi *api, ReplayInput *input, ReplayResult *result, GameTime preparing,
    ReplayContext *replay, int manual_steps
) {
    void *context = replay->storage;
    result->stage = REPLAY_CREATE_CONTEXT;
    api->construct_context(context);
    void *world = read_pointer(context, CONTEXT_WORLD);
    if (input->direct_attack) {
        api->set_direct_attack(world, 1);
    }

    // The ordinary recorded Home Village route supplies an empty auxiliary record.
    void *auxiliary[2] = {NULL, NULL};
#ifdef CLASH_DISTRICT_REPLAY
    // The district is part of this replay's initial state. Never share it
    // between workers, consecutive attacks or resets of a session.
    if (input->district) {
        void **packet = api->allocate_object(3 * sizeof(void *));
        if (!packet) {
            api->destroy_context(context);
            return REPLAY_DOCUMENT_PREPARATION_FAILED;
        }
        api->construct_district_packet(packet);
        packet[0] = input->district;
        api->init_district(&packet[1], input->district);
        if (!packet[1]) {
            api->free_object(packet);
            api->destroy_context(context);
            return REPLAY_DOCUMENT_PREPARATION_FAILED;
        }
        auxiliary[0] = packet;
    }
#endif
    GameTime start;
    GameTime loaded;
    api->clock_gettime(MONOTONIC_CLOCK, &start);
    result->stage = REPLAY_LOAD;
    api->load_replay(context, input->village, input->defender, input->attacker,
                     &input->commands, result->document.end_tick, result->document.timestamp,
                     1, auxiliary, input->modifier, 0, manual_steps);
    api->clock_gettime(MONOTONIC_CLOCK, &loaded);

    if (read_pointer(world, 0x30) == input->village) {
        input->village = NULL;
    }
    if (read_pointer(world, 0x48) == input->defender) {
        input->defender = NULL;
    }
    if (read_pointer(world, 0x50) == input->attacker) {
        input->attacker = NULL;
    }
    if (read_integer(context, 0) != 5 || input->village || input->defender || input->attacker ||
        (input->district && (read_integer(world, 0x270) != 13 ||
                            read_pointer(world, 0x608) != input->district ||
                            !restore_district_health(api, world, input->district_health)))) {
        api->destroy_context(context);
        return REPLAY_DOCUMENT_LOAD_FAILED;
    }

    result->preparation_microseconds = microseconds_between(preparing, start);
    result->load_microseconds = microseconds_between(start, loaded);
    result->first_tick = read_integer(world, 0x60);
    replay->world = world;
    return REPLAY_DOCUMENT_OK;
}

static int32_t read_context_result(const GameReplayApi *api, ReplayContext *replay, ReplayResult *result) {
    result->final_tick = read_integer(replay->world, 0x60);
    result->context_finished = ((const uint8_t *)replay->storage)[0x0c];
    void *score = read_pointer(replay->world, 0x40);
    if (score) {
        result->destruction = read_integer(score, score_destruction_offset);
        result->stars = api->get_score_stars(score);
        result->score_finalized = ((const uint8_t *)score)[score_finalized_offset];
    }
    return score != NULL;
}

// Outpost orders deploy surviving troops one at a time. Match a new allied
// actor of the right type on its spawn tick, never an existing actor of that
// type or a defending unit. An invalid drop spawns nothing.
static int32_t newest_attacker(void *world, int32_t type, void **component) {
    void *board = active_objects(world);
    void *actors = board ? read_pointer(board, 8) : NULL;
    int32_t count = actors ? read_integer(actors, 0xc) : 0;
    if (count < 1 || count > 4096 || count > read_integer(actors, 8)) return -1;
    void **items = read_pointer(actors, 0);
    int32_t last = -1;
    for (int32_t i = 0; items && i < count; ++i) {
        void *unit = items[i];
        void *data = unit ? read_pointer(unit, 0x18) : NULL;
        if (!data || read_integer(data, 0x18) != type) continue;
        void *health = read_pointer(unit, 0x48);
        if (!health || read_integer(health, 0x14) != 0) continue;
        int32_t id = read_integer(unit, 0x30);
        if (id > last) {
            last = id;
            if (component) *component = health;
        }
    }
    return last;
}

static enum ReplayDocumentStatus simulate(
    const GameReplayApi *api, ReplayInput *input, ReplayResult *result, GameTime preparing,
    ReplayCapture capture
) {
    ReplayContext replay = {0};
    enum ReplayDocumentStatus status = load_context(api, input, result, preparing, &replay,
                                                    capture.building_count > 0 || capture.actor_count > 0 ||
                                                    capture.projectiles || capture.defenses);
    if (status != REPLAY_DOCUMENT_OK) {
        return status;
    }
    GameTime loaded;
    GameTime finished;
    api->clock_gettime(MONOTONIC_CLOCK, &loaded);
    int32_t tick = result->first_tick;
    result->stage = REPLAY_STEP;
    int32_t building_index = 0;
    int32_t actor_index = 0;
    int32_t survivor_index = 0;
    const GameArray *survivors = input->survivors;
    int32_t restore_at = -1, restore_type = 0, restore_hp = 0;
    for (;;) {
        if (building_index < capture.building_count && capture.buildings[building_index].tick == tick) {
            snapshot_buildings(api, replay.world, &capture.buildings[building_index++]);
        }
        if (actor_index < capture.actor_count && capture.actors[actor_index].tick == tick) {
            snapshot_actors(api, replay.world, &capture.actors[actor_index], capture.actor_health, 1,
                            capture.actor_visuals ? &capture.actor_visuals[actor_index] : NULL);
            actor_index++;
        }
        capture_projectiles(api, replay.world, capture.projectiles, tick);
        if (capture.defenses && !(tick & 1)) capture_defenses(api, replay.world, capture.defenses, tick);
        if (tick >= result->document.end_tick || read_integer(replay.storage, 0) != 5) {
            break;
        }
        if (survivors && restore_at < 0 && survivor_index < survivors->count) {
            GameObject *row = survivors->items[survivor_index++];
            if (!row || ((int32_t (COC_ABI *)(void *))vtable(row)[2])(row) != 2) break;
            restore_at = get_integer(get_number(&api->json, row, "tick"), -1);
            restore_type = get_integer(get_number(&api->json, row, "data"), -1);
            restore_hp = get_integer(get_number(&api->json, row, "hp"), -1);
            if (restore_at < tick || restore_hp <= 0 || restore_type / 1000000 != 4 ||
                read_integer(replay.world, 0x490) != 1) break;
        }
        int32_t previous = restore_at == tick ? newest_attacker(replay.world, restore_type, NULL) : -1;
        api->step_context(replay.storage);
        if (restore_at == tick) {
            void *component = NULL;
            if (newest_attacker(replay.world, restore_type, &component) > previous && component) {
                int32_t current = read_integer(component, 0x20);
                if (restore_hp < current) *(int32_t *)((char *)component + 0x20) = restore_hp;
            }
            restore_at = -1;
        }
        int32_t next_tick = read_integer(replay.world, 0x60);
        if (next_tick <= tick) {
            break;
        }
        tick = next_tick;
    }
    api->clock_gettime(MONOTONIC_CLOCK, &finished);
    result->simulation_microseconds = microseconds_between(loaded, finished);
    int reached_end = read_context_result(api, &replay, result) && tick == result->document.end_tick;
    result->stage = REPLAY_DISPOSE;
    api->destroy_context(replay.storage);
    return reached_end ? REPLAY_DOCUMENT_OK : REPLAY_DOCUMENT_STEP_FAILED;
}

static int run_document(
    const GameReplayApi *api, const char *bytes, int32_t length, ReplayResult *result,
    ReplayCapture capture
) {
    result->stage = REPLAY_PARSE;
    if (bytes == NULL || length <= 0) {
        return REPLAY_DOCUMENT_EMPTY;
    }
    GameTime preparing;
    api->clock_gettime(MONOTONIC_CLOCK, &preparing);
    GameObject *root = parse_document(&api->json, bytes, length);
    if (!root) {
        return REPLAY_DOCUMENT_PARSE_ERROR;
    }

    ReplayInput input;
    input.village = NULL;
    input.defender = NULL;
    input.attacker = NULL;
    input.commands = NULL;
    input.modifier = NULL;
    input.direct_attack = 0;

    enum ReplayDocumentStatus status = read_info(&api->json, root, &result->document);
    int32_t previous_tick = -1;
    for (int32_t index = 0; status == REPLAY_DOCUMENT_OK && index < capture.building_count; index++) {
        int32_t tick = capture.buildings[index].tick;
        if (tick <= previous_tick || tick > result->document.end_tick) {
            status = REPLAY_DOCUMENT_INVALID_SNAPSHOT_TICK;
        }
        previous_tick = tick;
    }
    previous_tick = -1;
    for (int32_t index = 0; status == REPLAY_DOCUMENT_OK && index < capture.actor_count; index++) {
        int32_t tick = capture.actors[index].tick;
        if (tick <= previous_tick || tick > result->document.end_tick) {
            status = REPLAY_DOCUMENT_INVALID_SNAPSHOT_TICK;
        }
        previous_tick = tick;
    }
    if (status == REPLAY_DOCUMENT_OK) {
        status = prepare_input(api, root, &input, result);
    }
    if (status == REPLAY_DOCUMENT_OK) {
        status = simulate(api, &input, result, preparing, capture);
    }
    free_input(api, &input);
    delete_object(root);
    if (status == REPLAY_DOCUMENT_OK) {
        result->stage = REPLAY_COMPLETE;
    }
    return status;
}

__attribute__((visibility("default")))
int run_replay_document(
    const GameReplayApi *api, const char *bytes, int32_t length, ReplayResult *result
) {
    return run_document(api, bytes, length, result, (ReplayCapture){0});
}

static int run_replay_capture(const GameReplayApi *api, const char *bytes, int32_t length,
                              ReplayResult *result, ReplayCapture capture) {
    for (int32_t index = 0; index < capture.building_count; index++) {
        capture.buildings[index].count = -1;
        capture.buildings[index].buildings = NULL;
    }
    for (int32_t index = 0; index < capture.actor_count; index++) {
        capture.actors[index].count = -1;
        capture.actors[index].actors = NULL;
    }
    return run_document(api, bytes, length, result, capture);
}

__attribute__((visibility("default")))
int run_replay_timeline(
    const GameReplayApi *api, const char *bytes, int32_t length, ReplayResult *result,
    ReplaySnapshot *snapshots, int32_t snapshot_count
) {
    return run_replay_capture(api, bytes, length, result,
                              (ReplayCapture){.buildings = snapshots, .building_count = snapshot_count});
}

__attribute__((visibility("default")))
int run_replay_snapshot(
    const GameReplayApi *api, const char *bytes, int32_t length, ReplayResult *result,
    ReplaySnapshot *snapshot
) {
    return run_replay_timeline(api, bytes, length, result, snapshot, 1);
}
