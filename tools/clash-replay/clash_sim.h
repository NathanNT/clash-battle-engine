#ifndef CLASH_SIM_H
#define CLASH_SIM_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct ClashSession ClashSession;

typedef struct {
    int32_t id;
    int32_t data_id;
    int32_t level_index;
    int32_t current_health;
    int32_t maximum_health;
} ClashBuilding;

typedef struct {
    int32_t tick;
    int32_t count;
    ClashBuilding *buildings;
} ClashFrame;

typedef struct {
    int32_t id;
    int32_t data_id;
    int32_t x;
    int32_t y;
    int32_t current_health;
    int32_t maximum_health;
} ClashActor;

typedef struct {
    int32_t tick;
    int32_t count;
    ClashActor *actors;
} ClashActorFrame;

/* Optional observations parallel to the actor rows, owned and released by
 * the corresponding ClashActorFrame. Unknown values are -1. Target can
 * be friendly (healing/repair), and does not imply a hit. */
typedef struct {
    int32_t team;      /* 0 attacking, 1 defending */
    int32_t level;     /* one-based */
    int32_t target_id;
    int32_t flags;     /* bit 0: airborne */
} ClashActorVisual;

/* Optional per-thread observer for rows filtered during a visual sample.
 * Register only around a synchronous call and clear it before returning.
 * A missing row on its own does not indicate zero health. */
enum { CLASH_ZERO_HEALTH = 1, CLASH_RECALLED = 2 };
typedef void (*ClashExitObserver)(int32_t tick, int32_t id, int32_t reason);
void clash_watch_actor_exits(ClashExitObserver observer);

typedef struct {
    int32_t source_id;
    int32_t target_id;
    int32_t target_x;
    int32_t target_y;
    int32_t source_x;
    int32_t source_y;
    int32_t source_data;
} ClashBeam;

typedef struct {
    int32_t count;
    ClashBeam *links;
} ClashBeamFrame;

typedef struct {
    int32_t id;
    int32_t data_id;
    int32_t x;
    int32_t y;
    int32_t radius;
    int32_t applied;
} ClashSpellZone;

typedef struct {
    int32_t tick;
    int32_t count;
    ClashSpellZone *zones;
} ClashSpellFrame;

enum { CLASH_SPELL_FRAMES = 11251 };
typedef struct {
    ClashSpellFrame *frames;
    int32_t capacity;
    int32_t count;
    int32_t first_tick;
} ClashSpellCapture;

typedef struct {
    int32_t id;
    int32_t frozen;
    int32_t spent;
    int32_t angle;
    int32_t tier;
} ClashDefenseState;

typedef struct {
    int32_t tick;
    int32_t count;
    ClashDefenseState *states;
} ClashDefenseFrame;

typedef struct {
    ClashDefenseFrame *frames;
    int32_t capacity;
    int32_t count;
    int32_t first_tick;
} ClashDefenseCapture;

/* Projectile rows use id, data_id, x, and y. Samples are two ticks apart.
 * Initialize count and omitted to zero and release samples as actor frames. */
enum { CLASH_PROJECTILE_INTERVAL = 2, CLASH_PROJECTILE_FRAMES = 5626 };
typedef struct {
    ClashActorFrame *frames;
    int32_t capacity;
    int32_t count;
    int32_t first_tick;
    int32_t omitted;
    /* Optional links sampled at the same ticks as frames. */
    ClashBeamFrame *beams;
    /* Optional per-tick spell zone changes, independent of projectile sampling. */
    ClashSpellCapture *spells;
} ClashProjectileCapture;

typedef struct {
    int32_t end_tick;
    int32_t tick;
    int32_t command_count;
    int32_t stars;
    int32_t destruction;
    int32_t context_finished;
    int32_t score_finalized;
    int32_t pending_commands;
    int64_t preparation_us;
    int64_t load_us;
    int64_t simulation_us;
} ClashResult;

typedef struct {
    int32_t source_id;
    int32_t x;
    int32_t y;
} ClashDeployment;

enum { CLASH_LIVE_MAX_COMMANDS = 400, CLASH_LIVE_MAX_BYTES = 128 * 1024 };
enum { CLASH_MAX_FRAMES = 512, CLASH_VISUAL_SAMPLES = 1536 };

typedef struct {
    int32_t count;
    int8_t applied[CLASH_LIVE_MAX_COMMANDS];
} ClashCommandReceipts;

#define CLASH_RECALL_GROUP_LIMIT 4096

typedef struct {
    int32_t index, count;
    int8_t donated, ready;
} ClashRecallGroup;

/* Use one calling thread at a time and at most one live session per process.
 * The registry lasts until process exit. Zero is success.
 *
 * Documents are UTF-8 native replay JSON and need not be NUL-terminated.
 * Fill only ClashFrame.tick before clash_run; ticks are ordered and unique.
 * Frames returned by clash_run and clash_state own their buildings array.
 * Release those arrays with clash_release_frames, including after failure.
 * Health is in hundredths of HP (-1 for objects without a health component).
 *
 * Each tick is 16 ms. clash_step queues an optional deployment at the current
 * tick, then advances towards target_tick. Coordinates are in 1/512 of a tile.
 * clash_reset rebuilds the initial world from the session's loaded document. */
int clash_initialize(const char *library, const char *assets);
int clash_run(const char *document, int32_t length, ClashFrame *frames, int32_t count, ClashResult *result);
/* Actor ticks are independent of building ticks. Fill only tick before running.
 * Actor coordinates use 1/512 of a tile. The output owns its actor arrays. */
int clash_run_actors(const char *document, int32_t length, ClashFrame *frames, int32_t count,
                     ClashActorFrame *actors, int32_t actor_count, int include_health, ClashResult *result);
int clash_run_capture(const char *document, int32_t length, ClashFrame *frames, int32_t count,
                      ClashActorFrame *actors, int32_t actor_count, int include_health, ClashResult *result,
                      ClashProjectileCapture *projectiles);
int clash_run_observed(const char *document, int32_t length, ClashFrame *frames, int32_t count,
                       ClashActorFrame *actors, int32_t actor_count, int include_health, ClashResult *result,
                       ClashProjectileCapture *projectiles, ClashDefenseCapture *defenses);
/* visuals is NULL or a caller-owned table of actor_count output pointers.
 * Beyond CLASH_MAX_FRAMES, visuals must be enabled and building ticks
 * either omitted or identical. The extended limit is CLASH_VISUAL_SAMPLES. */
int clash_run_visual(const char *document, int32_t length, ClashFrame *frames, int32_t count,
                     ClashActorFrame *actors, int32_t actor_count, int include_health, ClashResult *result,
                     ClashProjectileCapture *projectiles, ClashDefenseCapture *defenses, ClashActorVisual **visuals);
int clash_load(const char *document, int32_t length, ClashSession **session);
int clash_reset(ClashSession *session);
int clash_state(ClashSession *session, ClashFrame *frame, ClashResult *result);
int clash_step(ClashSession *session, int32_t target_tick, const ClashDeployment *deployment);
/* Queue a native JSON {"cmd":[...]} at the current tick, then step to the
 * requested tick or the native end of battle. A zero length queues nothing.
 * Omit either frame to skip its collection. Release requested frames as usual.
 * command_count counts submissions to the native queue, independent of effects.
 * Optional receipts describe effects observed in the command's native tick.
 * An applied value of -1 indicates an effect that could not be established. */
int clash_live_step(ClashSession *session, int32_t target_tick, const char *commands, int32_t length,
                    ClashFrame *frame, ClashActorFrame *actors, int include_actor_health, ClashResult *result,
                    ClashCommandReceipts *receipts);
int clash_live_capture(ClashSession *session, int32_t target_tick, const char *commands, int32_t length,
                       ClashFrame *frame, ClashActorFrame *actors, int include_actor_health, ClashResult *result,
                       ClashCommandReceipts *receipts, ClashProjectileCapture *projectiles);
int clash_live_observed(ClashSession *session, int32_t target_tick, const char *commands, int32_t length,
                        ClashFrame *frame, ClashActorFrame *actors, int include_actor_health, ClashResult *result,
                        ClashCommandReceipts *receipts, ClashProjectileCapture *projectiles, ClashDefenseCapture *defenses);
/* visuals supplies one output pointer, or NULL to omit. */
int clash_live_visual(ClashSession *session, int32_t target_tick, const char *commands, int32_t length,
                      ClashFrame *frame, ClashActorFrame *actors, int include_actor_health, ClashResult *result,
                      ClashCommandReceipts *receipts, ClashProjectileCapture *projectiles, ClashDefenseCapture *defenses,
                      ClashActorVisual **visuals);
int32_t clash_recalled_groups(ClashSession *session, ClashRecallGroup *groups, int32_t capacity);
void clash_release_frames(ClashFrame *frames, int32_t count);
void clash_release_actor_frames(ClashActorFrame *frames, int32_t count);
void clash_release_beam_frames(ClashBeamFrame *frames, int32_t count);
void clash_release_spell_frames(ClashSpellFrame *frames, int32_t count);
void clash_release_defense_frames(ClashDefenseFrame *frames, int32_t count);
void clash_close(ClashSession *session);

#ifdef __cplusplus
}
#endif
#endif
