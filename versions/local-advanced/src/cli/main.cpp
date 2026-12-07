#include "clash_battle_engine/core.hpp"
#include <exception>
#include <iomanip>
#include <iostream>
#include <stdexcept>
#include <string>
using namespace clash_battle_engine;
static Milliseconds number(const char* text) {
  std::size_t used{};
  auto value=std::stoll(text,&used);
  if (text[used]!='\0') throw std::runtime_error("invalid millisecond value");
  return value;
}
static void must(bool success,const std::string& error) { if (!success) throw std::runtime_error(error); }
static void deploy_spec(BattleState& battle,const std::string& spec,bool unlimited,std::string& error) {
  std::vector<std::int64_t> values;
  std::size_t start=0;
  for (;;) {
    const auto end=spec.find(':',start);
    const auto part=spec.substr(start,end==std::string::npos?end:end-start);
    if (part.empty()) throw std::runtime_error("deploy needs ID:LEVEL:X:Y:EFFECTIVE_MS");
    values.push_back(number(part.c_str()));
    if (end==std::string::npos) break;
    start=end+1;
  }
  if (values.size()!=5) throw std::runtime_error("deploy needs ID:LEVEL:X:Y:EFFECTIVE_MS");
  const auto cell=GridCell{static_cast<int>(values[2]),static_cast<int>(values[3])};
  const bool accepted=unlimited
    ?battle.deploy_unlimited(static_cast<int>(values[0]),static_cast<int>(values[1]),cell,values[4],error)
    :battle.deploy(static_cast<int>(values[0]),static_cast<int>(values[1]),cell,values[4],error);
  must(accepted,error);
}
static void report(const BattleState& battle) {
  std::cout << "{\"ruleset\":\"" << battle.scenario().ruleset << "\",\"time_ms\":" << battle.time_ms()
    << ",\"result\":\"" << result_name(battle.result()) << "\",\"entities\":[";
  bool first=true;
  for (const auto& e:battle.entities()) {
    if (!first) std::cout << ",";
    first=false;
    std::cout << "{\"id\":" << e.id << ",\"source_id\":" << e.source_id << ",\"level\":" << e.level
      << ",\"kind\":\"" << (e.kind==EntityKind::Structure?"structure":"troop") << "\"";
    if (e.kind==EntityKind::Structure) std::cout << ",\"wp_lvl\":" << e.weapon_level_index;
    std::cout << ",\"hp_fixed100\":" << e.hp_fixed100 << ",\"x_native\":" << e.x_native << ",\"y_native\":" << e.y_native
      << ",\"alive\":" << (e.alive?"true":"false") << "}";
  }
  std::cout << "],\"state_hash\":" << battle.state_hash() << ",\"outcome\":";
  const auto outcome=battle.outcome();
  if (!outcome) std::cout << "null";
  else {
    std::cout << std::setprecision(12)
      << "{\"stars\":" << outcome->stars
      << ",\"destruction_percentage\":" << outcome->destruction_percentage
      << ",\"remaining_troops\":{\"total_count\":" << outcome->remaining_troop_count
      << ",\"by_type\":[";
    bool first_type=true;
    for (const auto& type:outcome->remaining_troops_by_type) {
      if (!first_type) std::cout << ",";
      first_type=false;
      std::cout << "{\"source_id\":" << type.source_id << ",\"name\":\"" << type.name
        << "\",\"count\":" << type.count << "}";
    }
    std::cout << "],\"camp_space\":" << outcome->remaining_camp_space
      << ",\"initial_army_camp_space\":" << outcome->initial_army_camp_space
      << ",\"weighted_camp_value\":" << outcome->remaining_weighted_camp_value
      << ",\"weighted_camp_ratio\":";
    if (outcome->remaining_weighted_camp_ratio) std::cout << *outcome->remaining_weighted_camp_ratio;
    else std::cout << "null";
    std::cout << "},\"time_remaining_on_full_destruction_ms\":";
    if (outcome->time_remaining_on_full_destruction_ms)
      std::cout << *outcome->time_remaining_on_full_destruction_ms;
    else std::cout << "null";
    std::cout << "}";
  }
  std::cout << "}\n";
}
int main(int argc,char** argv) {
  try {
    if (argc<2) throw std::runtime_error("usage: clash_battle_engine demo | init-scenario PATH | validate PATH | simulate PATH [--until MS] [--deploy ID:LEVEL:X:Y:EFFECTIVE_MS] [--deploy-unlimited ID:LEVEL:X:Y:EFFECTIVE_MS] [--wait MS] [--end MS] [--save-replay PATH] [--save-snapshot PATH] | replay-inputs VILLAGE COMPOSITION ACTIONS [--save-replay PATH] | replay PATH | resume SCENARIO SNAPSHOT");
    const std::string mode=argv[1]; std::string error;
    if (mode=="init-scenario") {
      if (argc!=3) throw std::runtime_error("init-scenario needs output path");
      must(save_scenario(argv[2],Scenario{},error),error); return 0;
    }
    if (mode=="validate") {
      if (argc!=3) throw std::runtime_error("validate needs scenario path");
      Scenario scenario; must(load_scenario(argv[2],scenario,error),error);
      std::cout << "valid scenario: " << scenario.ruleset << "\n"; return 0;
    }
    if (mode=="replay-inputs") {
      if (argc!=5 && argc!=7) throw std::runtime_error("replay-inputs needs Village, Composition, Actions, and optional --save-replay PATH");
      Scenario scenario; std::vector<CompositionUnit> units; std::vector<Command> commands;
      must(load_replay_inputs(argv[2],argv[3],argv[4],scenario,units,commands,error),error);
      BattleState battle(scenario);
      must(battle.replay_commands(commands,scenario.duration_ms,error),error);
      if (argc==7) {
        if (std::string(argv[5])!="--save-replay") throw std::runtime_error("expected --save-replay PATH");
        must(save_replay(argv[6],scenario,commands,error),error);
      }
      report(battle); return 0;
    }
    if (mode=="replay") {
      if (argc!=3) throw std::runtime_error("replay needs replay path");
      Scenario scenario; std::vector<Command> commands;
      must(load_replay(argv[2],scenario,commands,error),error);
      BattleState battle(scenario);
      must(battle.replay_commands(commands,scenario.duration_ms,error),error);
      report(battle); return 0;
    }
    if (mode=="resume") {
      if (argc!=4) throw std::runtime_error("resume needs scenario and snapshot paths");
      Scenario scenario; std::string snapshot;
      must(load_scenario(argv[2],scenario,error),error);
      must(load_text(argv[3],snapshot,error),error);
      BattleState battle(scenario); must(battle.restore(snapshot,error),error);
      battle.advance_ticks(static_cast<std::uint64_t>((scenario.duration_ms-battle.time_ms())/kTickMs));
      report(battle); return 0;
    }
    if (mode=="demo" || mode=="simulate") {
      if (mode=="simulate" && argc<3) throw std::runtime_error("simulate needs scenario path");
      Scenario scenario;
      int index=mode=="demo"?2:3;
      if (mode=="simulate") must(load_scenario(argv[2],scenario,error),error);
      BattleState battle(scenario);
      Milliseconds until=scenario.duration_ms;
      std::string replay_path,snapshot_path;
      for (;index<argc;++index) {
        const std::string flag=argv[index];
        if (flag=="--until" && index+1<argc) until=number(argv[++index]);
        else if (flag=="--wait" && index+1<argc) must(battle.submit(CommandType::Wait,number(argv[++index]),error),error);
        else if (flag=="--end" && index+1<argc) must(battle.submit(CommandType::EndBattle,number(argv[++index]),error),error);
        else if (flag=="--deploy" && index+1<argc) deploy_spec(battle,argv[++index],false,error);
        else if (flag=="--deploy-unlimited" && index+1<argc) deploy_spec(battle,argv[++index],true,error);
        else if (flag=="--save-replay" && index+1<argc) replay_path=argv[++index];
        else if (flag=="--save-snapshot" && index+1<argc) snapshot_path=argv[++index];
        else throw std::runtime_error("unknown or incomplete option: "+flag);
      }
      must(battle.advance_to(until,error),error);
      if (!replay_path.empty()) must(save_replay(replay_path,scenario,battle.commands(),error),error);
      if (!snapshot_path.empty()) must(save_text(snapshot_path,battle.snapshot()+"\n",error),error);
      report(battle); return 0;
    }
    throw std::runtime_error("unsupported command: "+mode);
  } catch (const std::exception& e) { std::cerr << "error: " << e.what() << "\n"; return 2; }
}
