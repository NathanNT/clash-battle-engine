#if defined(CLASH_PORTABLE_WIRE) && !defined(_GNU_SOURCE)
#define _GNU_SOURCE
#endif
#include "clash_sim.h"

#include <errno.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#ifdef CLASH_WINDOWS
#include <io.h>
#include <fcntl.h>
#include <windows.h>
#include <psapi.h>
#endif

/* Two ordered series of up to five decimal digits plus a separator per tick. */
enum { MAX_DOCUMENT = 16 * 1024 * 1024, MAX_HEADER = 128 + 12 * CLASH_VISUAL_SAMPLES };
enum { VIEW_HEALTH = 1, VIEW_DESTRUCTION = 2 };
enum { LIVE_BUILDINGS = 1, LIVE_ACTORS = 2, LIVE_ACTOR_HEALTH = 4, LIVE_PROJECTILES = 8, LIVE_SPELLS = 16, LIVE_DEFENSES = 32,
       LIVE_RECALL_GROUPS = 64, LIVE_ACTOR_VISUALS = 128,
#ifdef CLASH_LIVE_DELTA
       LIVE_BUILDING_DELTA = 256,
#else
       LIVE_BUILDING_DELTA = 0,
#endif
       LIVE_PROJECTILE_FRAMES = 48, LIVE_SPELL_FRAMES = 96 };

static int32_t number(char **rest) {
    char *text = strtok_r(NULL, " \n\r", rest);
    if (!text || text[0] < '0' || text[0] > '9') {
        return -1;
    }
    errno = 0;
    char *end;
    long value = strtol(text, &end, 10);
    return *end || errno || value < 0 || value > INT32_MAX ? -1 : (int32_t)value;
}

static char *read_document(int32_t length) {
    if (length <= 0 || length > MAX_DOCUMENT) {
        return NULL;
    }
    char *bytes = calloc((size_t)length + 1, 1);
    if (!bytes || fread(bytes, 1, (size_t)length, stdin) != (size_t)length) {
        free(bytes);
        return NULL;
    }
    return bytes;
}

static void print_health(int32_t health) {
    if (health < 0) {
        fputs("null", stdout);
    } else {
        printf("%d.%02d", health / 100, health % 100);
    }
}

static char *append_text(char *out, const char *text) {
    size_t size = strlen(text);
    memcpy(out, text, size);
    return out + size;
}

static char *append_integer(char *out, int32_t value) {
    char digits[10];
    char *end = digits + sizeof(digits);
    char *first = end;
    uint32_t magnitude = (uint32_t)value;
    if (value < 0) {
        *out++ = '-';
        magnitude = 0u - magnitude;
    }
    do {
        *--first = (char)('0' + magnitude % 10);
        magnitude /= 10;
    } while (magnitude);
    size_t size = (size_t)(end - first);
    memcpy(out, first, size);
    return out + size;
}

static char *append_health(char *out, int32_t health) {
    if (health < 0) return append_text(out, "null");
    out = append_integer(out, health / 100);
    *out++ = '.';
    *out++ = (char)('0' + (health / 10) % 10);
    *out++ = (char)('0' + health % 10);
    return out;
}

static char *append_column(char *out, int32_t value) {
    *out++ = ',';
    return append_integer(out, value);
}

static void print_frame(const ClashFrame *frame) {
    printf("{\"tick\":%d,\"buildings\":[", frame->tick);
    char buffer[8192];
    char *out = buffer;
    for (int32_t index = 0; index < frame->count; index++) {
        const ClashBuilding *row = &frame->buildings[index];
        /* One complete JSON row fits in 128 bytes even for signed 32-bit extrema. */
        if ((size_t)(buffer + sizeof(buffer) - out) < 128) {
            fwrite(buffer, 1, (size_t)(out - buffer), stdout);
            out = buffer;
        }
        if (index) *out++ = ',';
        out = append_integer(append_text(out, "{\"id\":"), row->id);
        out = append_integer(append_text(out, ",\"dataId\":"), row->data_id);
        out = append_integer(append_text(out, ",\"levelIndex\":"), row->level_index);
        out = append_health(append_text(out, ",\"hp\":"), row->current_health);
        out = append_health(append_text(out, ",\"maxHp\":"), row->maximum_health);
        *out++ = '}';
    }
    fwrite(buffer, 1, (size_t)(out - buffer), stdout);
    fputs("]}", stdout);
}

#ifdef CLASH_LIVE_DELTA
/* One active session per worker. Only retain value copies of the previous
 * successful building observation. Oversized vectors always use full JSON. */
enum { DELTA_CAPACITY = 1024 };
static ClashBuilding previous_buildings[DELTA_CAPACITY];
static int32_t previous_count = -1;
static int32_t previous_tick;

#if (defined(CLASH_WINDOWS) && defined(CLASH_WINDOWS_CHANNELS)) || defined(CLASH_PORTABLE_WIRE)
#define CLASH_REPLY_WIRE
#include "windows/live_wire.h"
#include "windows/visual_wire.h"
#endif

static void print_session_frame(const ClashFrame *frame, int delta) {
    if (frame->count < 0 || frame->count > DELTA_CAPACITY) {
        previous_count = -1;
        print_frame(frame);
        return;
    }
    if (delta && previous_count == frame->count) {
        for (int32_t i = 0; i < frame->count; ++i) {
            const ClashBuilding *a = &previous_buildings[i], *b = &frame->buildings[i];
            if (a->id != b->id || a->data_id != b->data_id || a->level_index != b->level_index) {
                delta = 0;
                break;
            }
        }
    } else {
        delta = 0;
    }
    if (!delta) {
        print_frame(frame);
        if (frame->count) memcpy(previous_buildings, frame->buildings, frame->count * sizeof(ClashBuilding));
    } else {
        printf("{\"tick\":%d,\"baseTick\":%d,\"count\":%d,\"changes\":[",
               frame->tick, previous_tick, frame->count);
        char buffer[8192], *out = buffer;
        int any = 0;
        for (int32_t i = 0; i < frame->count; ++i) {
            const ClashBuilding *row = &frame->buildings[i];
            ClashBuilding *old = &previous_buildings[i];
            if (row->current_health == old->current_health && row->maximum_health == old->maximum_health) continue;
            if ((size_t)(buffer + sizeof(buffer) - out) < 64) {
                fwrite(buffer, 1, (size_t)(out - buffer), stdout);
                out = buffer;
            }
            if (any) *out++ = ',';
            any = 1;
            *out++ = '[';
            out = append_integer(out, i);
            *out++ = ',';
            out = append_health(out, row->current_health);
            *out++ = ',';
            out = append_health(out, row->maximum_health);
            *out++ = ']';
            *old = *row;
        }
        fwrite(buffer, 1, (size_t)(out - buffer), stdout);
        fputs("]}", stdout);
    }
    previous_count = frame->count;
    previous_tick = frame->tick;
}
#else
#define print_session_frame(frame, delta) print_frame(frame)
#endif

static int stable_buildings(const ClashFrame *frames, int32_t count) {
    for (int32_t sample = 1; sample < count; ++sample) {
        if (frames[sample].count != frames[0].count) {
            return 0;
        }
        for (int32_t index = 0; index < frames[0].count; ++index) {
            const ClashBuilding *first = &frames[0].buildings[index];
            const ClashBuilding *row = &frames[sample].buildings[index];
            if (row->id != first->id || row->data_id != first->data_id || row->level_index != first->level_index) {
                return 0;
            }
        }
    }
    return 1;
}

static int is_destroyed(const ClashBuilding *building) {
    return building->current_health == 0 && building->maximum_health > 0;
}

static void print_view(const ClashFrame *frames, int32_t count, int32_t fields) {
    fputs("\"placements\":[", stdout);
    for (int32_t index = 0; count && index < frames[0].count; ++index) {
        const ClashBuilding *row = &frames[0].buildings[index];
        printf("%s[%d,%d,%d]", index ? "," : "", row->id, row->data_id, row->level_index);
    }
    fputs("],\"samples\":[", stdout);
    for (int32_t sample = 0; sample < count; ++sample) {
        const ClashFrame *frame = &frames[sample];
        const ClashBuilding *previous = sample ? frames[sample - 1].buildings : NULL;
        printf("%s{\"tick\":%d", sample ? "," : "", frame->tick);
        if (fields & VIEW_HEALTH) {
            fputs(",\"health\":[", stdout);
            const char *separator = "";
            for (int32_t index = 0; index < frame->count; ++index) {
                const ClashBuilding *row = &frame->buildings[index];
                if ((!previous && row->current_health < 0) ||
                    (previous && row->current_health == previous[index].current_health &&
                     row->maximum_health == previous[index].maximum_health)) {
                    continue;
                }
                printf("%s[%d,", separator, index);
                print_health(row->current_health);
                fputc(',', stdout);
                print_health(row->maximum_health);
                fputc(']', stdout);
                separator = ",";
            }
            fputc(']', stdout);
        }
        if (fields & VIEW_DESTRUCTION) {
            fputs(",\"destroyed\":[", stdout);
            const char *separator = "";
            for (int32_t index = 0; index < frame->count; ++index) {
                int destroyed = is_destroyed(&frame->buildings[index]);
                if (destroyed == (previous && is_destroyed(&previous[index]))) {
                    continue;
                }
                printf("%s[%d,%s]", separator, index, destroyed ? "true" : "false");
                separator = ",";
            }
            fputc(']', stdout);
        }
        fputc('}', stdout);
    }
    fputc(']', stdout);
}

/* One worker processes one request at a time. Recalled actors can stay in
 * the native vector for the entire replay. Coalesce consecutive samples. */
enum { EXIT_LIMIT = 4096 };
static struct { int32_t tick, id, reason, last; } departures[EXIT_LIMIT];
static int departure_count;

static void observe_exit(int32_t tick, int32_t id, int32_t reason) {
    for (int i = departure_count - 1; i >= 0; --i) {
        if (departures[i].id != id) continue;
        if (departures[i].reason == reason && tick - departures[i].last <= 8) {
            departures[i].last = tick;
            return;
        }
        break;
    }
    if (departure_count == EXIT_LIMIT) return;
    departures[departure_count].id = id;
    departures[departure_count].reason = reason;
    departures[departure_count].tick = departures[departure_count].last = tick;
    ++departure_count;
}

static void print_exits(void) {
    fputs(",\"actorExits\":[", stdout);
    for (int i = 0; i < departure_count; ++i)
        printf("%s[%d,%d,%d]", i ? "," : "", departures[i].tick, departures[i].id, departures[i].reason);
    fputc(']', stdout);
}

static void print_actor_frame(const ClashActorFrame *frame, int include_health, const ClashActorVisual *visuals) {
    char buffer[8192];
    buffer[0] = '[';
    char *out = append_integer(buffer + 1, frame->tick);
    out = append_text(out, ",[");
    for (int32_t row = 0; row < frame->count; row++) {
        const ClashActor *actor = &frame->actors[row];
        /* Room for seven signed columns, delimiters and closing brackets. */
        if ((size_t)(buffer + sizeof(buffer) - out) < 96) {
            fwrite(buffer, 1, (size_t)(out - buffer), stdout);
            out = buffer;
        }
        if (row) *out++ = ',';
        *out++ = '[';
        out = append_integer(out, actor->id);
        if (visuals) {
            out = append_column(out, visuals[row].team);
            out = append_column(out, visuals[row].level);
            out = append_text(out, ",-1,-1"); /* No verified elevation or heading. */
            out = append_column(out, visuals[row].target_id);
            out = append_column(out, visuals[row].flags);
        } else {
            out = append_column(out, actor->data_id);
            out = append_column(out, actor->x);
            out = append_column(out, actor->y);
            if (include_health) {
                out = append_column(out, actor->current_health);
                out = append_column(out, actor->maximum_health);
            }
        }
        *out++ = ']';
    }
    out = append_text(out, "]]");
    fwrite(buffer, 1, (size_t)(out - buffer), stdout);
}

static void print_actors(const ClashActorFrame *frames, int32_t count, int include_health,
                         ClashActorVisual *const *visuals) {
    fputs(visuals ? ",\"actorVisualFrames\":[" : ",\"actorFrames\":[", stdout);
    for (int32_t index = 0; index < count; index++) {
        if (index) {
            fputc(',', stdout);
        }
        print_actor_frame(&frames[index], include_health, visuals ? visuals[index] : NULL);
    }
    fputc(']', stdout);
}

static void print_projectiles(const ClashProjectileCapture *capture) {
    fputs(",\"projectileFrames\":[", stdout);
    for (int32_t index = 0; index < capture->count; index++) {
        if (index) fputc(',', stdout);
        print_actor_frame(&capture->frames[index], 0, NULL);
    }
    printf("],\"projectilesOmitted\":%d", capture->omitted);
    fputs(",\"beamFrames\":[", stdout);
    const char *separator = "";
    for (int32_t index = 0; index < capture->count; index++) {
        const ClashBeamFrame *frame = &capture->beams[index];
        if (index && !frame->count && !capture->beams[index - 1].count) continue;
        printf("%s[%d,[", separator, capture->frames[index].tick);
        for (int32_t row = 0; row < frame->count; row++) {
            const ClashBeam *link = &frame->links[row];
            printf("%s[%d,%d,%d,%d,%d,%d,%d]", row ? "," : "", link->source_id, link->target_id,
                   link->target_x, link->target_y, link->source_x, link->source_y, link->source_data);
        }
        fputs("]]", stdout);
        separator = ",";
    }
    fputc(']', stdout);
}

static void print_spells(const ClashSpellCapture *capture) {
    fputs(",\"spellFrames\":[", stdout);
    for (int32_t index = 0; index < capture->count; index++) {
        const ClashSpellFrame *frame = &capture->frames[index];
        printf("%s[%d,[", index ? "," : "", frame->tick);
        for (int32_t row = 0; row < frame->count; row++) {
            const ClashSpellZone *zone = &frame->zones[row];
            printf("%s[%d,%d,%d,%d,%d,%d]", row ? "," : "", zone->id, zone->data_id, zone->x, zone->y,
                   zone->radius, zone->applied);
        }
        fputs("]]", stdout);
    }
    fputc(']', stdout);
}

static void print_defenses(const ClashDefenseCapture *capture) {
    fputs(",\"defenseFrames\":[", stdout);
    for (int32_t index = 0; index < capture->count; index++) {
        const ClashDefenseFrame *frame = &capture->frames[index];
        printf("%s[%d,[", index ? "," : "", frame->tick);
        for (int32_t row = 0; row < frame->count; row++) {
            const ClashDefenseState *state = &frame->states[row];
            printf("%s[%d,%d,%d,%d,%d]", row ? "," : "", state->id, state->frozen, state->spent,
                   state->angle, state->tier);
        }
        fputs("]]", stdout);
    }
    fputc(']', stdout);
}

static void print_result(const ClashResult *result) {
    printf("{\"status\":0,\"endTick\":%d,\"finalTick\":%d,\"commandCount\":%d,\"stars\":%d,"
           "\"destruction\":%d,\"contextFinished\":%s,\"scoreFinalized\":%s,\"pendingCommands\":%d,"
           "\"preparationMicroseconds\":%lld,\"loadMicroseconds\":%lld,\"simulationMicroseconds\":%lld",
           result->end_tick, result->tick, result->command_count, result->stars, result->destruction,
           result->context_finished ? "true" : "false", result->score_finalized ? "true" : "false",
           result->pending_commands, (long long)result->preparation_us, (long long)result->load_us,
           (long long)result->simulation_us);
}

static void send_status(int status) {
    printf("{\"status\":%d}\n", status);
}

static void run_document(char **rest, const char *document, int32_t length, int32_t fields, int actor_view,
                         int shots, int spells, int defenses) {
    int32_t count = number(rest);
    int32_t actor_count = actor_view ? number(rest) : 0;
    int actor_fields = actor_view ? number(rest) : 0;
    int include_health = actor_fields & 1;
    int include_visuals = actor_fields & 2;
    if (spells || defenses) shots = number(rest);
    if (defenses) spells = number(rest);
    int32_t limit = include_visuals && (!count || count == actor_count) ? CLASH_VISUAL_SAMPLES : CLASH_MAX_FRAMES;
    if (count < 0 || count > limit || actor_count > limit ||
        actor_count < 0 || (actor_view && !shots && !spells && !defenses && actor_count == 0) ||
        actor_fields < 0 || actor_fields > 3 || (include_visuals && !actor_count) ||
        shots < 0 || shots > 1 || spells < 0 || spells > 1) {
        send_status(400);
        return;
    }
    /* Bounded by limit above. Only reserve rows actually requested. */
    ClashFrame frames[count ? count : 1];
    for (int32_t index = 0; index < count; index++) {
        frames[index] = (ClashFrame){.tick = number(rest)};
        if (frames[index].tick < 0) {
            send_status(400);
            return;
        }
    }
    ClashActorFrame actors[actor_count ? actor_count : 1];
    for (int32_t index = 0; index < actor_count; index++) {
        actors[index] = (ClashActorFrame){.tick = number(rest)};
        if (actors[index].tick < 0 || (count > CLASH_MAX_FRAMES && actors[index].tick != frames[index].tick)) {
            send_status(400);
            return;
        }
    }
    ClashResult result = {0};
    ClashProjectileCapture capture = {.capacity = CLASH_PROJECTILE_FRAMES};
    ClashSpellCapture spell_capture = {.capacity = CLASH_SPELL_FRAMES};
    ClashDefenseCapture defense_capture = {.capacity = CLASH_PROJECTILE_FRAMES};
    if (shots) {
        capture.frames = calloc(CLASH_PROJECTILE_FRAMES, sizeof(*capture.frames));
        capture.beams = calloc(CLASH_PROJECTILE_FRAMES, sizeof(*capture.beams));
        if (!capture.frames || !capture.beams) {
            free(capture.frames);
            free(capture.beams);
            send_status(8);
            return;
        }
    }
    if (spells) {
        spell_capture.frames = calloc(CLASH_SPELL_FRAMES, sizeof(*spell_capture.frames));
        if (!spell_capture.frames) {
            free(capture.frames);
            free(capture.beams);
            send_status(8);
            return;
        }
        capture.spells = &spell_capture;
    }
    if (defenses) {
        defense_capture.frames = calloc(CLASH_PROJECTILE_FRAMES, sizeof(*defense_capture.frames));
        if (!defense_capture.frames) {
            free(capture.frames);
            free(capture.beams);
            free(spell_capture.frames);
            send_status(8);
            return;
        }
    }
    ClashActorVisual *visuals[include_visuals ? actor_count : 1];
    departure_count = 0;
    if (include_visuals) clash_watch_actor_exits(observe_exit);
    int status = clash_run_visual(document, length, frames, count, actors, actor_count, include_health, &result,
                                  shots || spells ? &capture : NULL, defenses ? &defense_capture : NULL,
                                  include_visuals ? visuals : NULL);
    if (include_visuals) clash_watch_actor_exits(NULL);
    for (int32_t index = 0; index < count; index++) {
        if (status == 0 && frames[index].count < 0) {
            status = 8;
        }
    }
    for (int32_t index = 0; index < actor_count; index++) {
        if (status == 0 && actors[index].count < 0) {
            status = 8;
        }
    }
    if (status != 0) {
        send_status(status);
    } else {
#ifdef CLASH_REPLY_WIRE
        size_t packed = pack_visual(actors, actor_count, include_health, include_visuals ? visuals : NULL,
            shots ? &capture : NULL, spells ? &spell_capture : NULL, defenses ? &defense_capture : NULL);
        if (packed) printf("#%u\n", (unsigned)packed);
#endif
        print_result(&result);
        if (include_visuals) print_exits();
        fputc(',', stdout);
        if (fields && stable_buildings(frames, count)) {
            print_view(frames, count, fields);
        } else {
            // Full snapshots preserve identity if the native vector changes its order.
            fputs("\"frames\":[", stdout);
            for (int32_t index = 0; index < count; index++) {
                if (index) {
                    fputc(',', stdout);
                }
                print_frame(&frames[index]);
            }
            fputc(']', stdout);
        }
#ifdef CLASH_REPLY_WIRE
        if (packed) {
            puts("}");
            fwrite(visual_buffer, 1, packed, stdout);
#ifdef __ANDROID__
            if (wire_trailer) fputc('\n', stdout);
#endif
        } else
#endif
        {
            if (actor_count) {
                print_actors(actors, actor_count, include_health, NULL);
                if (include_visuals) print_actors(actors, actor_count, 0, visuals);
            }
            if (shots) print_projectiles(&capture);
            if (spells) print_spells(&spell_capture);
            if (defenses) print_defenses(&defense_capture);
            puts("}");
        }
    }
    clash_release_frames(frames, count);
    clash_release_actor_frames(actors, actor_count);
    clash_release_actor_frames(capture.frames, capture.count);
    clash_release_beam_frames(capture.beams, capture.count);
    free(capture.frames);
    free(capture.beams);
    clash_release_spell_frames(spell_capture.frames, spell_capture.count);
    free(spell_capture.frames);
    clash_release_defense_frames(defense_capture.frames, defense_capture.count);
    free(defense_capture.frames);
}

static void send_state(ClashSession *session) {
    ClashFrame frame = {0};
    ClashResult result = {0};
    int status = clash_state(session, &frame, &result);
    if (status != 0) {
        send_status(status);
    } else {
        print_result(&result);
        fputs(",\"frame\":", stdout);
        print_session_frame(&frame, 0);
        puts("}");
    }
    clash_release_frames(&frame, 1);
}

static void step_session(ClashSession *session, char **rest) {
    int32_t tick = number(rest);
    int32_t action = number(rest);
    if (tick < 0 || action < 0 || action > 1) {
        send_status(400);
        return;
    }
    ClashDeployment deployment;
    if (action) {
        deployment.source_id = number(rest);
        deployment.x = number(rest);
        deployment.y = number(rest);
    }
    int status = clash_step(session, tick, action ? &deployment : NULL);
    if (status != 0) {
        send_status(status);
    } else {
        send_state(session);
    }
}

static int step_live_session(ClashSession *session, char **rest) {
    int32_t tick = number(rest);
    int32_t fields = number(rest);
    int32_t length = number(rest);
    if (length < 0 || length > CLASH_LIVE_MAX_BYTES) {
        send_status(400);
        return 0;
    }
    char *commands = length ? read_document(length) : NULL;
    if (length && !commands) {
        send_status(400);
        return 0;
    }
    if (tick < 0 || fields < 0 || fields > (LIVE_BUILDINGS | LIVE_ACTORS | LIVE_ACTOR_HEALTH | LIVE_PROJECTILES |
                                           LIVE_SPELLS | LIVE_DEFENSES | LIVE_RECALL_GROUPS | LIVE_ACTOR_VISUALS |
                                           LIVE_BUILDING_DELTA) ||
        ((fields & LIVE_BUILDING_DELTA) && !(fields & LIVE_BUILDINGS)) ||
        ((fields & (LIVE_ACTOR_HEALTH | LIVE_ACTOR_VISUALS)) && !(fields & LIVE_ACTORS))) {
        free(commands);
        send_status(400);
        return 1;
    }

    ClashFrame frame = {0};
    ClashActorFrame actor_frame = {0};
    ClashResult result = {0};
    ClashCommandReceipts receipts;
    int building_view = fields & LIVE_BUILDINGS;
    int actor_view = fields & LIVE_ACTORS;
    int actor_health = fields & LIVE_ACTOR_HEALTH;
    ClashActorFrame shots[LIVE_PROJECTILE_FRAMES];
    ClashBeamFrame beams[LIVE_PROJECTILE_FRAMES];
    ClashSpellFrame zones[LIVE_SPELL_FRAMES];
    ClashSpellCapture spell_capture = {.frames = zones, .capacity = LIVE_SPELL_FRAMES,
                                       .first_tick = tick - LIVE_SPELL_FRAMES + 1};
    int projectile_view = fields & LIVE_PROJECTILES;
    int spell_view = fields & LIVE_SPELLS;
    int defense_view = fields & LIVE_DEFENSES;
    ClashDefenseFrame state;
    ClashDefenseCapture defense_capture = {.frames = &state, .capacity = 1};
    ClashProjectileCapture capture = {.frames = projectile_view ? shots : NULL, .capacity = LIVE_PROJECTILE_FRAMES,
                                       .beams = beams, .spells = spell_view ? &spell_capture : NULL,
                                       .first_tick = tick - (LIVE_PROJECTILE_FRAMES - 1) * CLASH_PROJECTILE_INTERVAL};
    ClashActorVisual *visuals = NULL;
    departure_count = 0;
    if (fields & LIVE_ACTOR_VISUALS) clash_watch_actor_exits(observe_exit);
    int status = clash_live_visual(session, tick, commands, length, building_view ? &frame : NULL,
                                   actor_view ? &actor_frame : NULL, actor_health, &result, &receipts,
                                   projectile_view || spell_view ? &capture : NULL, defense_view ? &defense_capture : NULL,
                                   fields & LIVE_ACTOR_VISUALS ? &visuals : NULL);
    if (fields & LIVE_ACTOR_VISUALS) clash_watch_actor_exits(NULL);
    if (status != 0) {
        send_status(status);
#ifdef CLASH_REPLY_WIRE
    } else if (wire_reply(fields, &result, &receipts, &frame, &actor_frame, session)) {
        /* Success. The same release path follows both encodings. */
#endif
    } else {
        print_result(&result);
        fputs(",\"commandApplied\":[", stdout);
        for (int32_t index = 0; index < receipts.count; index++) {
            if (index) {
                fputc(',', stdout);
            }
            int8_t applied = receipts.applied[index];
            fputs(applied < 0 ? "null" : applied ? "true" : "false", stdout);
        }
        fputc(']', stdout);
        if (building_view) {
            fputs(",\"frame\":", stdout);
            print_session_frame(&frame, fields & LIVE_BUILDING_DELTA);
        }
        if (actor_view) {
            fputs(",\"actorFrame\":", stdout);
            print_actor_frame(&actor_frame, actor_health, NULL);
            if (fields & LIVE_ACTOR_VISUALS) {
                print_exits();
                fputs(",\"actorVisualFrame\":", stdout);
                print_actor_frame(&actor_frame, 0, visuals);
            }
        }
        if (projectile_view) print_projectiles(&capture);
        if (spell_view) print_spells(&spell_capture);
        if (defense_view) print_defenses(&defense_capture);
        if (fields & LIVE_RECALL_GROUPS) {
            ClashRecallGroup groups[2 * CLASH_RECALL_GROUP_LIMIT];
            int32_t count = clash_recalled_groups(session, groups, 2 * CLASH_RECALL_GROUP_LIMIT);
            fputs(",\"recalledGroups\":[", stdout);
            for (int32_t index = 0; index < count; index++) {
                const ClashRecallGroup *group = &groups[index];
                printf("%s{\"index\":%d,\"count\":%d,\"donated\":%s,\"ready\":%s}", index ? "," : "",
                       group->index, group->count, group->donated ? "true" : "false", group->ready ? "true" : "false");
            }
            fputc(']', stdout);
        }
        puts("}");
    }
    free(commands);
    clash_release_frames(&frame, 1);
    clash_release_actor_frames(&actor_frame, 1);
    clash_release_actor_frames(capture.frames, capture.count);
    clash_release_beam_frames(capture.beams, capture.count);
    clash_release_spell_frames(spell_capture.frames, spell_capture.count);
    clash_release_defense_frames(defense_capture.frames, defense_capture.count);
    return 1;
}

static void send_worker_info(void) {
    long rss = -1;
    long peak_rss = -1;
    long long cpu_ns = -1;
#ifdef CLASH_WINDOWS
    PROCESS_MEMORY_COUNTERS counters;
    if (GetProcessMemoryInfo(GetCurrentProcess(), &counters, sizeof(counters))) {
        rss = (long)(counters.WorkingSetSize / 1024);
        peak_rss = (long)(counters.PeakWorkingSetSize / 1024);
    }
    FILETIME creation, exit_time, kernel, user;
    if (GetProcessTimes(GetCurrentProcess(), &creation, &exit_time, &kernel, &user)) {
        uint64_t k = ((uint64_t)kernel.dwHighDateTime << 32) + kernel.dwLowDateTime;
        uint64_t u = ((uint64_t)user.dwHighDateTime << 32) + user.dwLowDateTime;
        cpu_ns = (long long)(100 * (k + u));
    }
#else
    FILE *status = fopen("/proc/self/status", "r");
    if (status) {
        char line[256];
        while (fgets(line, sizeof(line), status)) {
            sscanf(line, "VmRSS: %ld kB", &rss);
            sscanf(line, "VmHWM: %ld kB", &peak_rss);
            if (rss >= 0 && peak_rss >= 0) {
                break;
            }
        }
        fclose(status);
    }
    struct timespec cpu;
    if (clock_gettime(CLOCK_PROCESS_CPUTIME_ID, &cpu) == 0) {
        cpu_ns = (long long)cpu.tv_sec * 1000000000 + cpu.tv_nsec;
    }
#endif
    printf("{\"status\":0,\"pid\":%ld,\"rssKiB\":%ld,\"peakRssKiB\":%ld,\"cpuNs\":%lld}\n",
           (long)getpid(), rss, peak_rss, cpu_ns);
}

int main(int argc, char **argv) {
    if (argc != 3) {
        return EXIT_FAILURE;
    }
#ifdef CLASH_WINDOWS
    if (_setmode(_fileno(stdin), _O_BINARY) < 0 || _setmode(_fileno(stdout), _O_BINARY) < 0) return EXIT_FAILURE;
    setvbuf(stdout, NULL, _IOFBF, 65536);
#endif
    int status = clash_initialize(argv[1], argv[2]);
    if (status != 0) {
        send_status(status);
        return EXIT_FAILURE;
    }
    printf("{\"status\":0,\"version\":1,\"viewVersion\":1,\"actorsVersion\":1,\"actorVisualsVersion\":1,\"visualSamples\":%d,\"liveVersion\":1,\"projectilesVersion\":1,\"spellsVersion\":1,\"defensesVersion\":1,\"recallVersion\":1,"
#if defined(__x86_64__) || defined(_M_X64)
           "\"districtReplayVersion\":1,"
#endif
#ifdef CLASH_LIVE_DELTA
           "\"buildingDeltaVersion\":1,"
#endif
#if defined(CLASH_REPLY_WIRE) && defined(CLASH_WINDOWS)
           "\"windowsWireVersion\":1,"
#elif defined(CLASH_REPLY_WIRE)
           "\"portableWireVersion\":1,"
#ifdef __ANDROID__
           "\"adbTrailerVersion\":1,"
#endif
#endif
           "\"pid\":%ld}\n",
           CLASH_VISUAL_SAMPLES, (long)getpid());
    fflush(stdout);

    ClashSession *session = NULL;
    char line[MAX_HEADER];
    while (fgets(line, sizeof(line), stdin)) {
        if (!strchr(line, '\n')) {
            break;
        }
        char *rest;
        char *operation = strtok_r(line, " \n\r", &rest);
        if (!operation || strcmp(operation, "QUIT") == 0) {
            break;
        }
#ifdef CLASH_LIVE_DELTA
        if (!strcmp(operation, "CLOSE") || !strcmp(operation, "LOAD") || !strcmp(operation, "RESET")) {
            previous_count = -1;
        }
#endif
        int is_view = strcmp(operation, "VIEW") == 0;
        int is_shots = strcmp(operation, "SHOTS") == 0;
        int is_spells = strcmp(operation, "SPELLS") == 0;
        int is_defenses = strcmp(operation, "DEFENSES") == 0;
        int is_actor_view = is_shots || is_spells || is_defenses || strcmp(operation, "ACTORS") == 0;
        if (is_view || is_actor_view || strcmp(operation, "RUN") == 0 || strcmp(operation, "LOAD") == 0) {
            int32_t length = number(&rest);
            char *document = read_document(length);
            if (!document) {
                send_status(400);
                break;
            }
            if (is_view || is_actor_view) {
                int32_t fields = number(&rest);
                if (fields < (is_actor_view ? 0 : 1) || fields > (VIEW_HEALTH | VIEW_DESTRUCTION)) {
                    send_status(400);
                } else {
                    run_document(&rest, document, length, fields, is_actor_view, is_shots, is_spells, is_defenses);
                }
            } else if (strcmp(operation, "RUN") == 0) {
                run_document(&rest, document, length, 0, 0, 0, 0, 0);
            } else {
                if (session) {
                    clash_close(session);
                    session = NULL;
                }
                status = clash_load(document, length, &session);
                if (status != 0) {
                    send_status(status);
                } else {
                    send_state(session);
                }
            }
            free(document);
        } else if (strcmp(operation, "STEP") == 0) {
            step_session(session, &rest);
#ifdef CLASH_REPLY_WIRE
        } else if (strcmp(operation, "WIRE") == 0) {
            send_status(!session && wire_enable(strtok_r(NULL, " \n\r", &rest)) ? 0 : 400);
#endif
        } else if (strcmp(operation, "LIVE") == 0) {
#if defined(CLASH_REPLY_WIRE) && defined(CLASH_WINDOWS)
            /* Zero signals JSON fallback, including errors and full views. */
            if (live_ready) memset(live_wire, 0, sizeof(uint32_t));
#endif
            if (!step_live_session(session, &rest)) {
                break;
            }
#if defined(CLASH_REPLY_WIRE) && defined(CLASH_WINDOWS)
            if (live_ready) {
                fflush(stdout);
                if (!SetEvent(live_ready)) break;
                continue;
            }
#endif
        } else if (strcmp(operation, "STATE") == 0) {
            send_state(session);
        } else if (strcmp(operation, "RESET") == 0) {
            status = clash_reset(session);
            if (status != 0) {
                send_status(status);
            } else {
                send_state(session);
            }
        } else if (strcmp(operation, "CLOSE") == 0) {
            clash_close(session);
            session = NULL;
            send_status(0);
        } else if (strcmp(operation, "INFO") == 0) {
            send_worker_info();
        } else {
            send_status(400);
        }
        fflush(stdout);
    }
    clash_close(session);
#ifdef CLASH_REPLY_WIRE
    free(visual_buffer);
    wire_close();
#endif
    return EXIT_SUCCESS;
}
