#include <stddef.h>
#include <stdint.h>

enum { MONOTONIC_CLOCK = 1 };

#ifndef COC_CLIENT_BUILD
#define COC_CLIENT_BUILD 180600006
#endif

#if COC_CLIENT_BUILD == 190032005
enum { AVATAR_SIZE = 0x4c0, CONTEXT_SIZE = 0xa8, CONTEXT_WORLD = 0x18,
       SCORE_DESTRUCTION = 0x1f8, SCORE_FINALIZED = 0x1e2, PLACE_ATTACKER = 0x1f1a,
       BUILDING_LEVEL = 0x158 };
#elif COC_CLIENT_BUILD == 180600006
enum { AVATAR_SIZE = 0x488, CONTEXT_SIZE = 0x98, CONTEXT_WORLD = 0x10,
       SCORE_DESTRUCTION = 0x1d0, SCORE_FINALIZED = 0x1ba, PLACE_ATTACKER = 0x1ecd,
       BUILDING_LEVEL = 0x150 };
#else
#error Unsupported replay client build
#endif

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
    void (*reserved)(void *);
    void (*delete_value)(void *);
} GameValueVtable;

typedef struct {
    const GameValueVtable *vtable;
} GameObject;

typedef struct {
    void (*string_from_bytes)(GameString *, const char *, int32_t);
    void (*string_from_cstr)(GameString *, const char *);
    void (*destroy_string)(GameString *);
    GameObject *(*parse_object)(const GameString *, void *, int32_t);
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
    void *(*allocate_object)(size_t);
    void (*free_object)(void *);
    void *(*allocate_array)(size_t);
    void (*free_array)(void *);
    GameString *(*serialize_node)(const GameObject *, int32_t);
    void (*construct_village)(void *);
    void (*destroy_village)(void *);
    void (*set_level)(void *, GameString *);
    void (*set_calendar)(void *, GameString *);
    void (*set_globals)(void *, void *);
    void (*construct_avatar)(void *);
    void (*load_avatar)(void *, const GameObject *);
    void *create_command;
    void *(*resolve_data_row)(int32_t);
    void *(*get_boolean)(const GameObject *, const GameString *, int32_t);
    void (*set_direct_attack)(void *, int32_t);
    void (*construct_context)(void *);
    void (*destroy_context)(void *);
    void (*load_replay)(void *, void *, void *, void *, CommandVector **,
                        int32_t, int32_t, int32_t, void **, void *, uint32_t, uint32_t);
    uint8_t (*step_context)(void *);
    int32_t (*get_score_stars)(void *);
    int32_t (*clock_gettime)(int32_t, GameTime *);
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

typedef struct {
    int32_t id;
    int32_t data_id;
    int32_t level_index;
    int32_t current_health;
    int32_t maximum_health;
} BuildingHealth;

typedef struct {
    int32_t tick;
    int32_t count;
    BuildingHealth *buildings;
} ReplaySnapshot;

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
} ReplayInput;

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
        ((void (*)(void *))vtable(object)[1])(object);
    }
}

static void free_input(const GameReplayApi *api, ReplayInput *input) {
    if (input->commands) {
        for (int32_t index = 0; index < input->commands->count; index++) {
            void *command = input->commands->items[index];
            ((void (*)(void *))vtable(command)[0])(command);
            ((void (*)(void *))vtable(command)[2])(command);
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

// The game's command factory returns through the ARM64 indirect-result register.
__attribute__((naked, noinline))
static void make_command(
    int32_t type __attribute__((unused)),
    void **out __attribute__((unused)),
    void *factory __attribute__((unused))
) {
    __asm__ volatile ("mov x8, x1\n\tbr x2");
}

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
        if (!entry || ((int32_t (*)(void *))vtable(entry)[2])(entry) != 2) {
            return REPLAY_DOCUMENT_INVALID_COMMANDS;
        }
        int32_t type = get_integer(get_number(&api->json, entry, "ct"), -1);
        GameObject *payload = get_object(&api->json, entry, "c");
        if (type < 0 || !payload) {
            return REPLAY_DOCUMENT_INVALID_COMMANDS;
        }
        if (type == PLACE_ATTACKER) {
            GameObject *base = get_object(&api->json, payload, "base");
            if (!base || !get_number(&api->json, base, "t") ||
                !get_number(&api->json, payload, "d") || !get_number(&api->json, payload, "x") ||
                !get_number(&api->json, payload, "y")) {
                return REPLAY_DOCUMENT_INVALID_COMMANDS;
            }
        }
        void *command = NULL;
        make_command(type, &command, api->create_command);
        if (!command) {
            return REPLAY_DOCUMENT_INVALID_COMMANDS;
        }
        ((void (*)(void *, const GameObject *))vtable(command)[8])(command, payload);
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
    void *globals_copy = ((void *(*)(void *))vtable(globals)[5])(globals);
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

    result->stage = REPLAY_BUILD_COMMANDS;
    return build_commands(api, get_array(&api->json, root, "cmd"), input);
}

static int64_t microseconds_between(GameTime start, GameTime end) {
    return ((end.seconds - start.seconds) * 1000000000
            + end.nanoseconds - start.nanoseconds) / 1000;
}

static void snapshot_buildings(const GameReplayApi *api, void *world, ReplaySnapshot *snapshot) {
    void *home_objects = read_pointer(world, 0x68);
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

static enum ReplayDocumentStatus simulate(
    const GameReplayApi *api, ReplayInput *input, ReplayResult *result, GameTime preparing,
    ReplaySnapshot *snapshot
) {
    _Alignas(16) uint64_t context[CONTEXT_SIZE / sizeof(uint64_t)] = {0};
    result->stage = REPLAY_CREATE_CONTEXT;
    api->construct_context(context);
    void *world = read_pointer(context, CONTEXT_WORLD);
    if (input->direct_attack) {
        api->set_direct_attack(world, 1);
    }

    // The ordinary recorded Home Village route supplies an empty auxiliary record.
    void *auxiliary[2] = {NULL, NULL};
    GameTime start;
    GameTime loaded;
    GameTime finished;
    api->clock_gettime(MONOTONIC_CLOCK, &start);
    result->stage = REPLAY_LOAD;
    api->load_replay(context, input->village, input->defender, input->attacker,
                     &input->commands, result->document.end_tick, result->document.timestamp,
                     1, auxiliary, input->modifier, 0, snapshot != NULL);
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
    if (read_integer(context, 0) != 5 || input->village || input->defender || input->attacker) {
        api->destroy_context(context);
        return REPLAY_DOCUMENT_LOAD_FAILED;
    }

    result->preparation_microseconds = microseconds_between(preparing, start);
    result->load_microseconds = microseconds_between(start, loaded);
    result->first_tick = read_integer(world, 0x60);
    int32_t tick = result->first_tick;
    result->stage = REPLAY_STEP;
    if (snapshot && snapshot->tick == tick) {
        snapshot_buildings(api, world, snapshot);
    }
    while (tick < result->document.end_tick && read_integer(context, 0) == 5) {
        api->step_context(context);
        int32_t next_tick = read_integer(world, 0x60);
        if (next_tick <= tick) {
            break;
        }
        tick = next_tick;
        if (snapshot && snapshot->tick == tick) {
            snapshot_buildings(api, world, snapshot);
        }
    }
    api->clock_gettime(MONOTONIC_CLOCK, &finished);
    result->simulation_microseconds = microseconds_between(loaded, finished);
    result->final_tick = tick;
    result->context_finished = ((const uint8_t *)context)[0x0c];
    void *score = read_pointer(world, 0x40);
    int reached_end = score && tick == result->document.end_tick;
    if (score) {
        result->destruction = read_integer(score, SCORE_DESTRUCTION);
        result->stars = api->get_score_stars(score);
        result->score_finalized = ((const uint8_t *)score)[SCORE_FINALIZED];
    }
    result->stage = REPLAY_DISPOSE;
    api->destroy_context(context);
    return reached_end ? REPLAY_DOCUMENT_OK : REPLAY_DOCUMENT_STEP_FAILED;
}

static int run_document(
    const GameReplayApi *api, const char *bytes, int32_t length, ReplayResult *result,
    ReplaySnapshot *snapshot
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
    if (status == REPLAY_DOCUMENT_OK && snapshot &&
        (snapshot->tick < 0 || snapshot->tick > result->document.end_tick)) {
        status = REPLAY_DOCUMENT_INVALID_SNAPSHOT_TICK;
    }
    if (status == REPLAY_DOCUMENT_OK) {
        status = prepare_input(api, root, &input, result);
    }
    if (status == REPLAY_DOCUMENT_OK) {
        status = simulate(api, &input, result, preparing, snapshot);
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
    return run_document(api, bytes, length, result, NULL);
}

__attribute__((visibility("default")))
int run_replay_snapshot(
    const GameReplayApi *api, const char *bytes, int32_t length, ReplayResult *result,
    ReplaySnapshot *snapshot
) {
    snapshot->count = -1;
    snapshot->buildings = NULL;
    return run_document(api, bytes, length, result, snapshot);
}
