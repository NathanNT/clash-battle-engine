#include "simulation_bridge.hpp"
#include "board_layout.hpp"
#include "building_test.hpp"
#include "file_catalog.hpp"
#include "sprite_assets.hpp"
#include <cassert>
#include <cstdio>
#include <cstdlib>
#undef assert
#define assert(condition) do { if (!(condition)) { std::fprintf(stderr, "assertion failed: %s at line %d\n", #condition, __LINE__); std::abort(); } } while (false)
using namespace clash_battle_engine;
int main() {
  Board board;
  const auto viewport=viewer::BoardViewport::for_window(1480,900);
  const GridCell origin_cell{0,0};
  assert(viewport.side>800.0f);
  assert(viewport.cell_at(viewport.x+1.0f,viewport.y+1.0f,board)==origin_cell);
  assert(!viewport.cell_at(viewport.x-1.0f,viewport.y,board));
  assert(!viewport.cell_at(viewport.x+viewport.side,viewport.y,board));
  for (const int source_id:{4000000,4000001,4000003,4000005,4000006}) {
    EntityState troop; troop.kind=EntityKind::Troop; troop.source_id=source_id; troop.level=1;
    assert(std::filesystem::exists(viewer::sprite_path(troop,CLASH_BATTLE_ENGINE_ASSET_DIR)));
  }
  for (const int source_id:{1000001,1000008,1000009}) {
    EntityState building; building.kind=EntityKind::Structure; building.source_id=source_id; building.level=1;
    assert(std::filesystem::exists(viewer::sprite_path(building,CLASH_BATTLE_ENGINE_ASSET_DIR)));
  }
  EntityState second_level; second_level.kind=EntityKind::Troop; second_level.source_id=4000000;
  second_level.level=2;
  assert(viewer::sprite_path(second_level,CLASH_BATTLE_ENGINE_ASSET_DIR).filename()=="level-1.png");
  ProjectileState arrow; arrow.source_name="Arrow_small";
  ProjectileState cannonball; cannonball.source_name="Cannonball";
  ProjectileState wizard; wizard.source_name="ps_chr_WizardAttack_Projectile";
  assert(std::filesystem::exists(viewer::sprite_path(arrow,CLASH_BATTLE_ENGINE_ASSET_DIR)));
  assert(std::filesystem::exists(viewer::sprite_path(cannonball,CLASH_BATTLE_ENGINE_ASSET_DIR)));
  assert(std::filesystem::exists(viewer::sprite_path(wizard,CLASH_BATTLE_ENGINE_ASSET_DIR)));
  viewer::SimulationBridge bridge;
  assert(bridge.state().time_ms()==0);
  bridge.present_elapsed(1000); assert(bridge.state().time_ms()==0);
  bridge.set_speed(2); bridge.set_paused(false);
  bridge.present_elapsed(8); assert(bridge.state().time_ms()==16);
  bridge.present_elapsed(8); assert(bridge.state().time_ms()==32);
  bridge.set_paused(true); bridge.step(); assert(bridge.state().time_ms()==48);
  bridge.reset(); assert(bridge.state().time_ms()==0);
  std::string error;
  assert(bridge.wait_next_tick(error));
  const auto replay_path=std::string("viewer-bridge-replay.json");
  assert(save_replay(replay_path,bridge.state().scenario(),bridge.state().commands(),error));
  assert(bridge.load_replay_file(replay_path,error));
  assert(bridge.replay_loaded() && bridge.state().time_ms()==0);
  bridge.step(); assert(bridge.state().time_ms()==16);
  assert(bridge.state().events().size()==2);
  bridge.reset(); assert(bridge.state().time_ms()==0 && bridge.replay_loaded());
  bridge.new_scenario(); assert(!bridge.replay_loaded());
  assert(save_replay(replay_path,bridge.state().scenario(),{},error));
  assert(bridge.load_replay_file(replay_path,error));
  assert(bridge.replay_loaded());
  assert(!bridge.wait_next_tick(error));
  const auto project_root=std::filesystem::path(CLASH_BATTLE_ENGINE_ASSET_DIR).parent_path();
  viewer::FileCatalogConfig catalog;
  assert(viewer::load_file_catalog(project_root/"config"/"viewer-files.json",catalog,error));
  assert(std::filesystem::exists(catalog.default_village));
  assert(std::filesystem::exists(catalog.default_composition));
  const auto villages=viewer::scan_catalog(catalog.village_directories,true);
  const auto compositions=viewer::scan_catalog(catalog.composition_directories,false);
  assert(std::any_of(villages.begin(),villages.end(),[](const auto& entry) {
    return entry.path.filename()=="village.json";
  }));
  assert(std::any_of(compositions.begin(),compositions.end(),[](const auto& entry) {
    return entry.path.filename()=="composition.json";
  }));
  const auto selection_path=std::filesystem::path("viewer-last-files-test.json");
  viewer::LastFiles selection{catalog.default_village,catalog.default_composition},restored_selection;
  assert(viewer::save_last_files(selection_path,selection,error));
  assert(viewer::load_last_files(selection_path,restored_selection,error));
  assert(restored_selection.village==selection.village);
  assert(restored_selection.composition==selection.composition);
  const auto building_options=viewer::available_building_tests();
  assert(building_options.size()==4);
  for (const auto& option:building_options) {
    assert(!option.levels.empty());
    for (const int level:option.levels) {
      assert(GameData::pinned().placeable_structure(option.source_id,level));
      const auto test_scenario=viewer::make_building_test_scenario(option.source_id,level);
      assert(test_scenario.structures.size()==1 && test_scenario.structures[0].entity_id==1);
      const auto& placed=test_scenario.structures[0];
      const auto* row=GameData::pinned().find(option.source_id,level);
      assert(placed.cell.x==(test_scenario.width-GameData::pinned().numeric(*row,"Width"))/2);
      assert(placed.cell.y==(test_scenario.height-GameData::pinned().numeric(*row,"Height"))/2);
      BattleState validated(test_scenario);
      assert(validated.entities().size()==1);
    }
  }
  assert(GameData::pinned().placeable_structure(1000001,12));
  assert(viewer::make_building_test_scenario(1000001,12).structures[0].level==12);
  bool rejected_test_level=false;
  try { (void)viewer::make_building_test_scenario(1000001,19); }
  catch (const std::invalid_argument&) { rejected_test_level=true; }
  assert(rejected_test_level);
  const auto wall_test_scenario=viewer::make_building_test_scenario(1000010,19);
  BattleState wall_test(wall_test_scenario);
  assert(wall_test.deploy(4000000,13,{21,24},16,error));
  wall_test.advance_ticks(1);
  const auto wall_test_snapshot=wall_test.snapshot();
  BattleState restored_wall_test(wall_test_scenario);
  assert(restored_wall_test.restore(wall_test_snapshot,error));
  assert(restored_wall_test.state_hash()==wall_test.state_hash());
  Scenario wall_replay_scenario;
  std::vector<Command> wall_replay_commands;
  assert(parse_replay(replay_json(wall_test_scenario,wall_test.commands()),
    wall_replay_scenario,wall_replay_commands,error));
  BattleState wall_replay(wall_replay_scenario);
  assert(wall_replay.replay_commands(wall_replay_commands,16,error));
  assert(wall_replay.state_hash()==wall_test.state_hash());
  assert(save_text(selection_path.string(),"{malformed",error));
  assert(!viewer::load_last_files(selection_path,restored_selection,error));
  assert(!error.empty());
  std::filesystem::remove(selection_path);
  Scenario combat; combat.ruleset=kCombatRulesetId; combat.structures={{1,1000001,1,{3,20}}};
  viewer::SimulationBridge combat_bridge(combat);
  assert(combat_bridge.deploy_next_tick(4000000,1,{1,20},error));
  combat_bridge.step();
  assert(combat_bridge.state().entities().size()==2);
  const auto combat_replay=std::string("viewer-combat-replay.json");
  assert(save_replay(combat_replay,combat_bridge.state().scenario(),combat_bridge.state().commands(),error));
  const auto expected_hash=combat_bridge.state().state_hash();
  assert(combat_bridge.load_replay_file(combat_replay,error));
  assert(!combat_bridge.deploy_next_tick(4000000,1,{1,20},error));
  combat_bridge.step();
  assert(combat_bridge.state().state_hash()==expected_hash);
  Scenario limited=combat;
  limited.army={{4000000,1,1}};
  viewer::SimulationBridge unlimited_bridge(limited);
  assert(unlimited_bridge.deploy_unlimited_next_tick(4000000,13,{1,20},error));
  assert(unlimited_bridge.deploy_unlimited_next_tick(4000000,13,{1,21},error));
  assert(unlimited_bridge.deploy_next_tick(4000000,1,{1,22},error));
  assert(!unlimited_bridge.deploy_next_tick(4000000,1,{1,23},error));
  unlimited_bridge.step();
  const auto unlimited_hash=unlimited_bridge.state().state_hash();
  const auto unlimited_json=replay_json(limited,unlimited_bridge.state().commands());
  Scenario parsed_scenario;
  std::vector<Command> parsed_commands;
  assert(parse_replay(unlimited_json,parsed_scenario,parsed_commands,error));
  assert(parsed_commands.size()==3 && parsed_commands[0].ignore_army_limit &&
    parsed_commands[1].ignore_army_limit && !parsed_commands[2].ignore_army_limit);
  BattleState restored_unlimited(parsed_scenario);
  assert(restored_unlimited.replay_commands(parsed_commands,kTickMs,error));
  assert(restored_unlimited.state_hash()==unlimited_hash);
  return 0;
}
