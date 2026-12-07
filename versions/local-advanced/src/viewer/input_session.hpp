#pragma once
#include "simulation_bridge.hpp"
#include "building_test.hpp"
#include <algorithm>
#include <cstdint>
#include <string>
#include <utility>
#include <vector>

namespace clash_battle_engine::viewer {
class InputSession {
 public:
  explicit InputSession(Scenario scenario = {}) : bridge_(std::move(scenario)) {}
  SimulationBridge& bridge() { return bridge_; }
  const SimulationBridge& bridge() const { return bridge_; }
  const std::string& village_file() const { return village_file_; }
  const std::string& composition_file() const { return composition_file_; }
  const std::string& actions_file() const { return actions_file_; }
  const std::vector<CompositionUnit>& composition() const { return composition_; }
  bool building_test_active() const { return building_test_active_; }
  void new_scenario() {
    bridge_.new_scenario(); village_file_.clear(); composition_file_.clear();
    actions_file_.clear(); village_json_.clear(); composition_json_.clear();
    actions_json_.clear(); composition_.clear(); building_test_active_=false;
  }
  bool load_village_file(const std::string& path,std::string& error) {
    std::string contents;
    Scenario scenario;
    if (!load_text(path,contents,error) || !parse_village(contents,scenario,error)) return false;
    scenario.army=composition_;
    bridge_.replace_scenario(std::move(scenario));
    village_file_=path; village_json_=std::move(contents);
    actions_file_.clear(); actions_json_.clear(); building_test_active_=false;
    error.clear(); return true;
  }
  bool load_composition_file(const std::string& path,std::string& error) {
    std::string contents;
    std::vector<CompositionUnit> units;
    if (!load_text(path,contents,error) || !parse_composition(contents,units,error)) return false;
    Scenario scenario=bridge_.state().scenario();
    if (scenario.ruleset==kCombatRulesetId) scenario.army=units;
    bridge_.replace_scenario(std::move(scenario));
    composition_=std::move(units); composition_file_=path; composition_json_=std::move(contents);
    actions_file_.clear(); actions_json_.clear();
    error.clear(); return true;
  }
  bool load_actions_file(const std::string& path,std::string& error) {
    if (village_file_.empty() || composition_file_.empty()) {
      error="load Village and Composition before Actions"; return false;
    }
    std::string contents;
    if (!load_text(path,contents,error)) return false;
    Scenario scenario; std::vector<CompositionUnit> units; std::vector<Command> commands;
    if (!parse_replay_inputs(village_json_,composition_json_,contents,scenario,units,commands,error)) return false;
    bridge_.load_replay_data(std::move(scenario),std::move(commands));
    composition_=std::move(units); actions_file_=path; actions_json_=std::move(contents);
    building_test_active_=false; error.clear(); return true;
  }
  bool load_replay_file(const std::string& path,std::string& error) {
    if (!bridge_.load_replay_file(path,error)) return false;
    village_file_.clear(); composition_file_.clear(); actions_file_.clear(); composition_.clear();
    village_json_.clear(); composition_json_.clear(); actions_json_.clear();
    building_test_active_=false;
    return true;
  }
  bool start_building_test(int source_id,int level,std::string& error) {
    try {
      auto scenario=make_building_test_scenario(source_id,level,composition_);
      bridge_.replace_scenario(std::move(scenario));
      building_test_active_=true;
      actions_file_.clear(); actions_json_.clear(); error.clear(); return true;
    } catch (const std::exception& failure) { error=failure.what(); return false; }
  }
  bool restore_loaded_village(std::string& error) {
    Scenario scenario;
    if (!village_json_.empty()) {
      if (!parse_village(village_json_,scenario,error)) return false;
      scenario.army=composition_;
    }
    bridge_.replace_scenario(std::move(scenario));
    building_test_active_=false;
    actions_file_.clear(); actions_json_.clear(); error.clear(); return true;
  }
  std::uint64_t used_count(int source_id,int level) const {
    std::uint64_t count=0;
    for (const auto& command:bridge_.commands_for_save()) {
      if (command.type!=CommandType::DeployTroop || command.ignore_army_limit ||
          command.source_id!=source_id || command.level!=level) continue;
      if (bridge_.replay_loaded() && command.effective_at_ms>bridge_.state().time_ms()) continue;
      if (!bridge_.replay_loaded() || std::any_of(bridge_.state().events().begin(),bridge_.state().events().end(),
          [&](const Event& event){ return event.type==EventType::Executed && event.sequence==command.sequence; })) ++count;
    }
    return count;
  }
  std::uint64_t remaining_count(int source_id,int level) const {
    for (const auto& unit:composition_)
      if (unit.source_id==source_id && unit.level==level)
        return unit.count-std::min(unit.count,used_count(source_id,level));
    return 0;
  }
  bool deploy_next_tick(int source_id,int level,GridCell cell,std::string& error) {
    if (composition_file_.empty()) { error="load Composition before deploying"; return false; }
    if (!remaining_count(source_id,level)) { error="selected troop is not available in Composition"; return false; }
    return bridge_.deploy_next_tick(source_id,level,cell,error);
  }
 private:
  SimulationBridge bridge_;
  std::string village_file_,composition_file_,actions_file_;
  std::string village_json_,composition_json_,actions_json_;
  std::vector<CompositionUnit> composition_;
  bool building_test_active_{};
};
} // namespace clash_battle_engine::viewer
