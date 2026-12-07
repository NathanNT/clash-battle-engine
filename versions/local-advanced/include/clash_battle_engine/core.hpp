#pragma once
#include <cstdint>
#include <map>
#include <optional>
#include <string>
#include <vector>

namespace clash_battle_engine {
using Milliseconds = std::int64_t;
constexpr Milliseconds kTickMs = 16;
// globals.csv:48 ATTACK_LENGTH_SEC=180 in the pinned 18.600.3 data.
constexpr Milliseconds kHomeVillageAttackDurationMs = 180000;
constexpr int kHomeVillageDeploymentClearanceTiles = 1;
constexpr int kHomeVillageBuildTiles = 44;
constexpr int kHomeVillageDeploymentBorderTiles = 3;
constexpr int kHomeVillageTotalTiles = kHomeVillageBuildTiles + 2 * kHomeVillageDeploymentBorderTiles;
constexpr const char* kRulesetId = "clash-battle-engine-16ms-v1";
constexpr const char* kCombatRulesetId = "clash-battle-engine-home-village-18.600.3-policy-v1";

struct GridCell { int x{}; int y{}; friend bool operator==(const GridCell&, const GridCell&) = default; };
struct Rect { int x{}; int y{}; int width{}; int height{}; };
class Board {
 public:
  Board(int width = kHomeVillageTotalTiles, int height = kHomeVillageTotalTiles);
  int width() const { return width_; }
  int height() const { return height_; }
  bool contains(GridCell cell) const;
  bool contains(Rect area) const;
  bool buildable(GridCell cell) const;
  bool buildable(Rect area) const;
  std::vector<GridCell> shortest_path(GridCell from, GridCell to, const std::vector<Rect>& blocked = {}) const;
 private:
  int width_;
  int height_;
};

struct SourceRow {
  std::string source_table;
  int source_id{};
  std::string name;
  int level{};
  int csv_row{};
  std::string source_record;
  std::string source_sha256;
  std::string projectile_join;
  std::map<std::string,std::string> raw;
};
struct ProjectileSourceRow {
  std::string name;
  std::string source_table;
  std::string source_record;
  std::string source_sha256;
  int csv_row{};
  std::map<std::string,std::string> raw;
};
struct NamedSourceRow {
  std::string source_table;
  int source_id{}; // Zero when the source table has no GlobalID.
  std::string name;
  int level{}; // Zero for unlevelled source tables such as building_classes.csv.
  int csv_row{};
  std::string source_record;
  std::string source_sha256;
  std::map<std::string,std::string> raw;
  // Exact source-column joins only; blank source cells are not inferred here.
  std::map<std::string,std::string> typed_links;
};
class GameData {
 public:
  static const GameData& baseline();
  static const GameData& pinned();
  const SourceRow* find(int source_id, int level) const;
  bool deployable(int source_id, int level) const;
  bool placeable_structure(int source_id, int level) const;
  const ProjectileSourceRow* projectile(const std::string& name) const;
  const NamedSourceRow* named_row(const std::string& source_table,
                                 const std::string& name,int level) const;
  // Exact building Weapon reference and zero-based native wp_lvl index.
  // Returns null for an unlinked weapon or an absent explicit level row.
  const NamedSourceRow* structure_weapon_row(int source_id,int building_level,
                                              int weapon_level_index) const;
  // Effective selected weapon cells; raw cells in named_row remain untouched.
  std::int64_t weapon_numeric(int source_id,int building_level,int weapon_level_index,
                              const std::string& field) const;
  // Traced named type-2 Boolean fields only: trailing blank cells reuse the
  // final concrete value within the selected weapon record; raw cells stay intact.
  bool weapon_boolean(int source_id,int building_level,int weapon_level_index,
                      const std::string& field) const;
  std::string weapon_projectile_name(int source_id,int building_level,
                                     int weapon_level_index) const;
  std::int64_t numeric(const SourceRow& row, const std::string& field) const;
  std::string record_value(const SourceRow& row, const std::string& field) const;
  const std::vector<SourceRow>& rows() const { return rows_; }
 private:
  GameData() = default;
  std::vector<SourceRow> rows_;
  std::vector<ProjectileSourceRow> projectiles_;
  std::vector<NamedSourceRow> named_rows_;
};
struct StructurePlacement {
  std::uint64_t entity_id{};
  int source_id{};
  int level{};
  GridCell cell{};
  int weapon_level_index{}; // Native wp_lvl is zero-based; absent means zero.
  friend bool operator==(const StructurePlacement&, const StructurePlacement&) = default;
};
struct CompositionUnit {
  int source_id{};
  int level{};
  std::uint64_t count{};
  friend bool operator==(const CompositionUnit&, const CompositionUnit&) = default;
};
struct Scenario {
  int width{kHomeVillageTotalTiles};
  int height{kHomeVillageTotalTiles};
  std::uint64_t seed{1};
  Milliseconds duration_ms{kHomeVillageAttackDurationMs};
  std::string ruleset{kRulesetId};
  std::vector<StructurePlacement> structures;
  // Present when the complete army composition is known. Kept in replay/snapshot scenario values.
  std::vector<CompositionUnit> army;
};
enum class CommandType { Wait, EndBattle, DeployTroop };
struct Command {
  CommandType type{CommandType::Wait};
  Milliseconds requested_at_ms{};
  Milliseconds effective_at_ms{};
  std::uint64_t sequence{};
  int source_id{};
  int level{};
  GridCell cell{};
  bool ignore_army_limit{};
  friend bool operator==(const Command&, const Command&) = default;
};
enum class EventType { Accepted, Rejected, Executed, Finished, Spawned, Moved, Launched, Hit, Destroyed, DeathDamage };
struct Event {
  EventType type{};
  Milliseconds time_ms{};
  std::uint64_t sequence{};
  std::string detail;
  std::uint64_t entity_id{};
  std::uint64_t target_id{};
  std::int64_t value{};
  friend bool operator==(const Event&, const Event&) = default;
};
enum class Result { Active, Ended, TimedOut };
enum class EntityKind { Structure, Troop };
struct EntityState {
  std::uint64_t id{};
  int source_id{};
  int level{};
  EntityKind kind{EntityKind::Structure};
  std::int64_t hp_fixed100{};
  std::int64_t x_native{};
  std::int64_t y_native{};
  std::int64_t move_residue{};
  std::int64_t attack_counter_ms{};
  Milliseconds next_attack_ms{};
  std::uint64_t target_id{};
  bool alive{true};
  GridCell cell{};
  int width{1};
  int height{1};
  int weapon_level_index{};
  bool weapon_activated{};
  Milliseconds weapon_warmup_remaining_ms{};
  std::int64_t weapon_activation_damage_fixed100{};
  bool weapon_first_salvo{};
  Milliseconds slowed_until_ms{};
  int movement_speed_percent{100};
  int attack_speed_percent{100};
  friend bool operator==(const EntityState&, const EntityState&) = default;
};
struct ProjectileState {
  std::uint64_t id{};
  std::uint64_t source_id{};
  std::uint64_t target_id{};
  std::string source_name;
  std::int64_t x_native{};
  std::int64_t y_native{};
  std::int64_t target_x_native{};
  std::int64_t target_y_native{};
  std::int64_t damage_fixed100{};
  std::int64_t radius_native{};
  bool tracks_target{};
  Milliseconds next_retarget_ms{};
  friend bool operator==(const ProjectileState&, const ProjectileState&) = default;
};
struct PendingDeathEffect {
  std::uint64_t source_id{};
  Milliseconds due_ms{};
  std::int64_t x_native{};
  std::int64_t y_native{};
  std::int64_t damage_fixed100{};
  std::int64_t radius_native{};
  std::string spell_name;
  friend bool operator==(const PendingDeathEffect&, const PendingDeathEffect&) = default;
};
struct AreaEffectState {
  std::uint64_t source_id{};
  std::string source_name;
  std::int64_t x_native{};
  std::int64_t y_native{};
  std::int64_t radius_native{};
  Milliseconds next_pulse_ms{};
  Milliseconds pulse_interval_ms{};
  int remaining_pulses{};
  std::int64_t damage_per_pulse_fixed100{};
  int movement_speed_percent{100};
  int attack_speed_percent{100};
  Milliseconds slow_duration_ms{};
  bool affects_air{true};
  friend bool operator==(const AreaEffectState&, const AreaEffectState&) = default;
};
struct Observation {
  Milliseconds time_ms{};
  int width{};
  int height{};
  Result result{Result::Active};
  std::uint64_t state_hash{};
  std::vector<EntityState> entities;
};
struct RemainingTroopType {
  int source_id{};
  std::string name;
  std::uint64_t count{};
};
struct BattleOutcome {
  int stars{};
  double destruction_percentage{};
  std::uint64_t remaining_troop_count{};
  std::vector<RemainingTroopType> remaining_troops_by_type;
  std::int64_t remaining_camp_space{};
  std::int64_t initial_army_camp_space{};
  double remaining_weighted_camp_value{};
  std::optional<double> remaining_weighted_camp_ratio;
  std::optional<Milliseconds> time_remaining_on_full_destruction_ms;
};
class BattleState {
 public:
  explicit BattleState(Scenario scenario = {}, const GameData& data = GameData::pinned());
  const Scenario& scenario() const { return scenario_; }
  const Board& board() const { return board_; }
  Milliseconds time_ms() const { return time_ms_; }
  Result result() const { return result_; }
  std::optional<BattleOutcome> outcome() const;
  const std::vector<Command>& commands() const { return commands_; }
  const std::vector<Event>& events() const { return events_; }
  const std::vector<EntityState>& entities() const { return entities_; }
  const std::vector<ProjectileState>& projectiles() const { return projectiles_; }
  const std::vector<AreaEffectState>& area_effects() const { return area_effects_; }
  bool can_deploy_at(GridCell cell) const;
  bool submit(CommandType type, Milliseconds effective_at_ms, std::string& error);
  bool deploy(int source_id, int level, GridCell cell, Milliseconds effective_at_ms, std::string& error);
  bool deploy_unlimited(int source_id, int level, GridCell cell, Milliseconds effective_at_ms, std::string& error);
  void advance_ticks(std::uint64_t count);
  bool advance_to(Milliseconds target_ms, std::string& error);
  bool replay_commands(const std::vector<Command>& commands, Milliseconds target_ms, std::string& error);
  Observation observe() const;
  std::uint64_t state_hash() const;
  std::string snapshot() const;
  bool restore(const std::string& bytes, std::string& error);
 private:
  const GameData* data_{};
  Scenario scenario_;
  Board board_;
  Milliseconds time_ms_{};
  Result result_{Result::Active};
  std::uint64_t next_sequence_{1};
  std::uint64_t next_entity_id_{1};
  std::uint64_t next_projectile_id_{1};
  std::vector<Command> commands_;
  std::vector<Event> events_;
  std::vector<EntityState> entities_;
  std::vector<ProjectileState> projectiles_;
  std::vector<PendingDeathEffect> death_effects_;
  std::vector<AreaEffectState> area_effects_;
  void combat_tick();
  void weapon_tick(std::uint64_t actor_id);
  void schedule_area_effect(std::uint64_t source_id,const std::string& spell_name,
                            std::int64_t x_native,std::int64_t y_native);
  bool submit_command(Command command, std::string& error);
  void execute_deployment(const Command& command);
  void damage_at(std::uint64_t attacker_id, std::int64_t x_native, std::int64_t y_native,
                 std::int64_t radius_native, std::int64_t amount_fixed100, std::uint64_t primary_target);
  EntityState* entity(std::uint64_t id);
  const EntityState* entity(std::uint64_t id) const;
};
std::string scenario_json(const Scenario& scenario);
bool parse_scenario(const std::string& json, Scenario& scenario, std::string& error);
bool load_scenario(const std::string& path, Scenario& scenario, std::string& error);
bool save_scenario(const std::string& path, const Scenario& scenario, std::string& error);
std::string replay_json(const Scenario& scenario, const std::vector<Command>& commands);
bool parse_replay(const std::string& json, Scenario& scenario, std::vector<Command>& commands, std::string& error);
bool load_replay(const std::string& path, Scenario& scenario, std::vector<Command>& commands, std::string& error);
bool save_replay(const std::string& path, const Scenario& scenario, const std::vector<Command>& commands, std::string& error);
bool parse_village(const std::string& json, Scenario& scenario, std::string& error);
bool load_village(const std::string& path, Scenario& scenario, std::string& error);
bool parse_composition(const std::string& json, std::vector<CompositionUnit>& units, std::string& error);
bool load_composition(const std::string& path, std::vector<CompositionUnit>& units, std::string& error);
bool parse_actions(const std::string& json, std::vector<Command>& commands, std::string& error);
bool load_actions(const std::string& path, std::vector<Command>& commands, std::string& error);
bool parse_replay_inputs(const std::string& village_json, const std::string& composition_json,
                         const std::string& actions_json, Scenario& scenario,
                         std::vector<CompositionUnit>& units, std::vector<Command>& commands,
                         std::string& error);
bool load_replay_inputs(const std::string& village_path, const std::string& composition_path,
                        const std::string& actions_path, Scenario& scenario,
                        std::vector<CompositionUnit>& units, std::vector<Command>& commands,
                        std::string& error);
bool save_text(const std::string& path, const std::string& text, std::string& error);
bool load_text(const std::string& path, std::string& text, std::string& error);
const char* result_name(Result result);
const char* command_name(CommandType type);
} // namespace clash_battle_engine
