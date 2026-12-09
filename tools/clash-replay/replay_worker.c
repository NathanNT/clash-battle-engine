#include "clash_sim.h"

#include <errno.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

enum { MAX_DOCUMENT = 16 * 1024 * 1024, MAX_FRAMES = 512 };
enum { VIEW_HEALTH = 1, VIEW_DESTRUCTION = 2 };
enum { LIVE_BUILDINGS = 1, LIVE_ACTORS = 2, LIVE_ACTOR_HEALTH = 4, LIVE_PROJECTILES = 8, LIVE_SPELLS = 16, LIVE_DEFENSES = 32,
       LIVE_RECALL_GROUPS = 64,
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

static void print_frame(const ClashFrame *frame) {
    printf("{\"tick\":%d,\"buildings\":[", frame->tick);
    for (int32_t index = 0; index < frame->count; index++) {
        const ClashBuilding *row = &frame->buildings[index];
        printf("%s{\"id\":%d,\"dataId\":%d,\"levelIndex\":%d,\"hp\":",
               index ? "," : "", row->id, row->data_id, row->level_index);
        print_health(row->current_health);
        fputs(",\"maxHp\":", stdout);
        print_health(row->maximum_health);
        fputc('}', stdout);
    }
    fputs("]}", stdout);
}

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

static void print_actor_frame(const ClashActorFrame *frame, int include_health) {
    printf("[%d,[", frame->tick);
    for (int32_t row = 0; row < frame->count; row++) {
        const ClashActor *actor = &frame->actors[row];
        printf("%s[%d,%d,%d,%d", row ? "," : "", actor->id, actor->data_id, actor->x, actor->y);
        if (include_health) {
            printf(",%d,%d", actor->current_health, actor->maximum_health);
        }
        fputc(']', stdout);
    }
    fputs("]]", stdout);
}

static void print_actors(const ClashActorFrame *frames, int32_t count, int include_health) {
    fputs(",\"actorFrames\":[", stdout);
    for (int32_t index = 0; index < count; index++) {
        if (index) {
            fputc(',', stdout);
        }
        print_actor_frame(&frames[index], include_health);
    }
    fputc(']', stdout);
}

static void print_projectiles(const ClashProjectileCapture *capture) {
    fputs(",\"projectileFrames\":[", stdout);
    for (int32_t index = 0; index < capture->count; index++) {
        if (index) fputc(',', stdout);
        print_actor_frame(&capture->frames[index], 0);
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
    int include_health = actor_view ? number(rest) : 0;
    if (spells || defenses) shots = number(rest);
    if (defenses) spells = number(rest);
    if (count < 0 || count > MAX_FRAMES || actor_count > MAX_FRAMES ||
        actor_count < 0 || (actor_view && !shots && !spells && !defenses && actor_count == 0) ||
        include_health < 0 || include_health > 1 || shots < 0 || shots > 1 || spells < 0 || spells > 1) {
        send_status(400);
        return;
    }
    ClashFrame frames[MAX_FRAMES] = {0};
    for (int32_t index = 0; index < count; index++) {
        frames[index].tick = number(rest);
        if (frames[index].tick < 0) {
            send_status(400);
            return;
        }
    }
    ClashActorFrame actors[MAX_FRAMES];
    for (int32_t index = 0; index < actor_count; index++) {
        actors[index].tick = number(rest);
        if (actors[index].tick < 0) {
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
    int status = clash_run_observed(document, length, frames, count, actors, actor_count, include_health, &result,
                                     shots || spells ? &capture : NULL, defenses ? &defense_capture : NULL);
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
        print_result(&result);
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
        if (actor_count) {
            print_actors(actors, actor_count, include_health);
        }
        if (shots) print_projectiles(&capture);
        if (spells) print_spells(&spell_capture);
        if (defenses) print_defenses(&defense_capture);
        puts("}");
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
        print_frame(&frame);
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
                                           LIVE_SPELLS | LIVE_DEFENSES | LIVE_RECALL_GROUPS) ||
        ((fields & LIVE_ACTOR_HEALTH) && !(fields & LIVE_ACTORS))) {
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
    int status = clash_live_observed(session, tick, commands, length, building_view ? &frame : NULL,
                                     actor_view ? &actor_frame : NULL, actor_health, &result, &receipts,
                                     projectile_view || spell_view ? &capture : NULL, defense_view ? &defense_capture : NULL);
    if (status != 0) {
        send_status(status);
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
            print_frame(&frame);
        }
        if (actor_view) {
            fputs(",\"actorFrame\":", stdout);
            print_actor_frame(&actor_frame, actor_health);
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
    long long cpu_ns = -1;
    if (clock_gettime(CLOCK_PROCESS_CPUTIME_ID, &cpu) == 0) {
        cpu_ns = (long long)cpu.tv_sec * 1000000000 + cpu.tv_nsec;
    }
    printf("{\"status\":0,\"pid\":%ld,\"rssKiB\":%ld,\"peakRssKiB\":%ld,\"cpuNs\":%lld}\n",
           (long)getpid(), rss, peak_rss, cpu_ns);
}

int main(int argc, char **argv) {
    if (argc != 3) {
        return EXIT_FAILURE;
    }
    int status = clash_initialize(argv[1], argv[2]);
    if (status != 0) {
        send_status(status);
        return EXIT_FAILURE;
    }
    printf("{\"status\":0,\"version\":1,\"viewVersion\":1,\"actorsVersion\":1,\"liveVersion\":1,\"projectilesVersion\":1,\"spellsVersion\":1,\"defensesVersion\":1,\"recallVersion\":1,\"pid\":%ld}\n",
           (long)getpid());
    fflush(stdout);

    ClashSession *session = NULL;
    char line[8192];
    while (fgets(line, sizeof(line), stdin)) {
        if (!strchr(line, '\n')) {
            break;
        }
        char *rest;
        char *operation = strtok_r(line, " \n\r", &rest);
        if (!operation || strcmp(operation, "QUIT") == 0) {
            break;
        }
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
        } else if (strcmp(operation, "LIVE") == 0) {
            if (!step_live_session(session, &rest)) {
                break;
            }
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
    return EXIT_SUCCESS;
}
