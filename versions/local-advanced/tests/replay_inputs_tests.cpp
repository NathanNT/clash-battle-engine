#include "clash_battle_engine/core.hpp"
#include <cstdio>
#include <stdexcept>
#include <string>
#include <vector>
using namespace clash_battle_engine;

static void check(bool condition,const char* message) {
  if (!condition) throw std::runtime_error(message);
}
static std::string replace_once(std::string text,const std::string& old_value,const std::string& new_value) {
  const auto offset=text.find(old_value);
  check(offset!=std::string::npos,"test replacement marker missing");
  text.replace(offset,old_value.size(),new_value);
  return text;
}
int main(int argc,char** argv) {
  try {
    check(argc==4,"expected Village, Composition, Actions paths");
    std::string village_json,composition_json,actions_json,error;
    check(load_text(argv[1],village_json,error),"Village fixture missing");
    check(load_text(argv[2],composition_json,error),"Composition fixture missing");
    check(load_text(argv[3],actions_json,error),"Actions fixture missing");
    Scenario scenario; std::vector<CompositionUnit> units; std::vector<Command> commands;
    check(load_replay_inputs(argv[1],argv[2],argv[3],scenario,units,commands,error),error.c_str());
    check(scenario.ruleset==kCombatRulesetId && scenario.structures.size()==3,"Village did not initialize structures");
    check(units.size()==5 && commands.size()==5,"Composition or Actions lost entries");
    check(commands[0].effective_at_ms==16 && commands[1].sequence==2,"Actions timing/order changed");
    BattleState first(scenario),second(scenario);
    check(first.replay_commands(commands,scenario.duration_ms,error),error.c_str());
    check(second.replay_commands(commands,scenario.duration_ms,error),error.c_str());
    check(first.state_hash()==second.state_hash() && first.events()==second.events(),"three-input replay is nondeterministic");
    check(scenario.duration_ms==kHomeVillageAttackDurationMs,
      "Village fixture must use the pinned Home Village attack duration");
    check(first.entities().size()==8 && first.result()==Result::Ended && first.time_ms()==27888,
      "Village and army did not reach the expected early victory");
    Scenario canonical; std::vector<Command> canonical_commands;
    check(parse_replay(replay_json(scenario,commands),canonical,canonical_commands,error),error.c_str());
    check(canonical_commands==commands && scenario_json(canonical)==scenario_json(scenario),"canonical replay differs");
    Scenario explicit_zero,implicit_zero;
    check(parse_village(village_json,implicit_zero,error),error.c_str());
    check(parse_village(replace_once(village_json,"\"level\": 1, \"x\": 10",
      "\"level\": 1, \"x\": 10, \"wp_lvl\": 0"),explicit_zero,error),error.c_str());
    check(explicit_zero.structures[0].weapon_level_index==0 &&
      scenario_json(explicit_zero)==scenario_json(implicit_zero),"zero weapon index changed scenario values");
    check(!parse_village(replace_once(village_json,"\"level\": 1, \"x\": 10",
      "\"level\": 1, \"x\": 10, \"wp_lvl\": 1"),explicit_zero,error),
      "unlinked Village weapon index accepted");
    check(!parse_scenario(replace_once(scenario_json(scenario),"\"level\":1,\"x\":10",
      "\"level\":1,\"x\":10,\"wp_lvl\":1"),explicit_zero,error),
      "unlinked scenario weapon index accepted");
    check(parse_village(replace_once(village_json,"\"level\": 1, \"x\": 10",
      "\"level\": 17, \"x\": 10, \"wp_lvl\": 4"),explicit_zero,error) &&
      explicit_zero.structures[0].weapon_level_index==4,
      "TH17 weapon level did not load from Village JSON");
    check(!parse_village(replace_once(village_json,"\"buildings\": [","\"unknown\": 0, \"buildings\": ["),scenario,error),"unknown Village field accepted");
    check(parse_village(replace_once(village_json,"\"source_id\": 1000001, \"level\": 1","\"source_id\": 1000001, \"level\": 12"),scenario,error),"Town Hall 12 Village JSON did not load");
    check(!parse_composition(replace_once(composition_json,"\"count\": 1","\"count\": 0"),units,error),"zero unit count accepted");
    check(!parse_composition(replace_once(composition_json,"\"source_id\": 4000000","\"source_id\": 9999999"),units,error),"unsupported unit accepted");
    check(!parse_replay_inputs(village_json,composition_json,
      replace_once(actions_json,"\"source_id\": 4000003","\"source_id\": 4000000"),
      scenario,units,commands,error),"Composition overuse accepted");
    check(!parse_replay_inputs(village_json,composition_json,
      replace_once(actions_json,"\"effective_at_ms\": 16","\"effective_at_ms\": 17"),
      scenario,units,commands,error),"nonaligned action accepted");
    check(!parse_replay_inputs(village_json,composition_json,
      replace_once(actions_json,"\"x\": 2, \"y\": 10","\"x\": 9, \"y\": 10"),
      scenario,units,commands,error),"deployment inside a building's one-tile ring accepted");
    check(!parse_replay_inputs(village_json,composition_json,
      replace_once(actions_json,"\"sequence\": 2","\"sequence\": 1"),
      scenario,units,commands,error),"duplicate sequence accepted");
    return 0;
  } catch (const std::exception& failure) {
    std::fprintf(stderr,"replay inputs test: %s\n",failure.what()); return 1;
  }
}
