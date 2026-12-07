#include "clash_battle_engine/core.hpp"
#include "detail/json_reader.hpp"
#include <limits>
#include <map>
#include <stdexcept>
#include <utility>

namespace clash_battle_engine {
namespace {
int integer_field(const json::Value& value, const char* name) {
  const auto number=value.at(name).integer();
  if (number<std::numeric_limits<int>::min() || number>std::numeric_limits<int>::max())
    throw std::runtime_error(std::string(name)+" out of int range");
  return static_cast<int>(number);
}
void require_array(const json::Value& value, const char* name) {
  if (value.type!=json::Value::Type::Array) throw std::runtime_error(std::string(name)+" must be an array");
}
} // namespace

bool parse_village(const std::string& text, Scenario& scenario, std::string& error) {
  try {
    const auto root=json::parse(text);
    root.keys({"format_version","ruleset","width","height","seed","duration_ms","buildings"});
    if (root.at("format_version").integer()!=1 || root.at("ruleset").string()!=kCombatRulesetId)
      throw std::runtime_error("unsupported Village format or ruleset");
    Scenario parsed;
    parsed.ruleset=kCombatRulesetId;
    parsed.width=integer_field(root,"width");
    parsed.height=integer_field(root,"height");
    parsed.seed=root.at("seed").unsigned_integer();
    parsed.duration_ms=root.at("duration_ms").integer();
    const auto& buildings=root.at("buildings");
    require_array(buildings,"buildings");
    for (const auto& item:buildings.array) {
      const bool has_weapon_level=item.object.contains("wp_lvl");
      if (has_weapon_level) item.keys({"entity_id","source_id","level","x","y","wp_lvl"});
      else item.keys({"entity_id","source_id","level","x","y"});
      parsed.structures.push_back({item.at("entity_id").unsigned_integer(),
        integer_field(item,"source_id"),integer_field(item,"level"),
        {integer_field(item,"x"),integer_field(item,"y")},
        has_weapon_level?integer_field(item,"wp_lvl"):0});
    }
    (void)BattleState(parsed); // Core validates exact source levels, footprint and overlaps.
    scenario=std::move(parsed); error.clear(); return true;
  } catch (const std::exception& failure) { error=failure.what(); return false; }
}
bool load_village(const std::string& path, Scenario& scenario, std::string& error) {
  std::string text; return load_text(path,text,error) && parse_village(text,scenario,error);
}
bool parse_composition(const std::string& text, std::vector<CompositionUnit>& units, std::string& error) {
  try {
    const auto root=json::parse(text);
    root.keys({"format_version","units"});
    if (root.at("format_version").integer()!=1) throw std::runtime_error("unsupported Composition format");
    const auto& entries=root.at("units");
    require_array(entries,"units");
    std::vector<CompositionUnit> parsed;
    std::map<std::pair<int,int>,bool> seen;
    for (const auto& item:entries.array) {
      item.keys({"source_id","level","count"});
      CompositionUnit unit{integer_field(item,"source_id"),integer_field(item,"level"),item.at("count").unsigned_integer()};
      if (!unit.count || !GameData::pinned().deployable(unit.source_id,unit.level))
        throw std::runtime_error("unsupported Composition unit, level, or count");
      if (!seen.emplace(std::pair{unit.source_id,unit.level},true).second)
        throw std::runtime_error("duplicate Composition unit and level");
      parsed.push_back(unit);
    }
    units=std::move(parsed); error.clear(); return true;
  } catch (const std::exception& failure) { error=failure.what(); return false; }
}
bool load_composition(const std::string& path, std::vector<CompositionUnit>& units, std::string& error) {
  std::string text; return load_text(path,text,error) && parse_composition(text,units,error);
}
bool parse_actions(const std::string& text, std::vector<Command>& commands, std::string& error) {
  try {
    const auto root=json::parse(text);
    root.keys({"format_version","tick_ms","actions"});
    if (root.at("format_version").integer()!=1 || root.at("tick_ms").integer()!=kTickMs)
      throw std::runtime_error("unsupported Actions format or tick");
    const auto& entries=root.at("actions");
    require_array(entries,"actions");
    std::vector<Command> parsed;
    for (const auto& item:entries.array) {
      const auto type=item.at("type").string();
      Command command;
      if (type=="deploy_troop") {
        item.keys({"type","requested_at_ms","effective_at_ms","sequence","source_id","level","x","y"});
        command.type=CommandType::DeployTroop;
        command.source_id=integer_field(item,"source_id");
        command.level=integer_field(item,"level");
        command.cell={integer_field(item,"x"),integer_field(item,"y")};
      } else {
        item.keys({"type","requested_at_ms","effective_at_ms","sequence"});
        if (type=="wait") command.type=CommandType::Wait;
        else if (type=="end_battle") command.type=CommandType::EndBattle;
        else throw std::runtime_error("unsupported Actions command: "+type);
      }
      command.requested_at_ms=item.at("requested_at_ms").integer();
      command.effective_at_ms=item.at("effective_at_ms").integer();
      command.sequence=item.at("sequence").unsigned_integer();
      parsed.push_back(command);
    }
    commands=std::move(parsed); error.clear(); return true;
  } catch (const std::exception& failure) { error=failure.what(); return false; }
}
bool load_actions(const std::string& path, std::vector<Command>& commands, std::string& error) {
  std::string text; return load_text(path,text,error) && parse_actions(text,commands,error);
}
bool parse_replay_inputs(const std::string& village_json, const std::string& composition_json,
                         const std::string& actions_json, Scenario& scenario,
                         std::vector<CompositionUnit>& units, std::vector<Command>& commands,
                         std::string& error) {
  Scenario parsed_scenario;
  std::vector<CompositionUnit> parsed_units;
  std::vector<Command> parsed_commands;
  if (!parse_village(village_json,parsed_scenario,error) ||
      !parse_composition(composition_json,parsed_units,error) ||
      !parse_actions(actions_json,parsed_commands,error)) return false;
  parsed_scenario.army=parsed_units;
  std::map<std::pair<int,int>,std::uint64_t> remaining;
  for (const auto& unit:parsed_units) remaining[{unit.source_id,unit.level}]=unit.count;
  for (const auto& command:parsed_commands) {
    if (command.type!=CommandType::DeployTroop) continue;
    auto found=remaining.find({command.source_id,command.level});
    if (found==remaining.end() || found->second==0) {
      error="Actions deploy an undeclared or exhausted Composition unit"; return false;
    }
    --found->second;
  }
  BattleState probe(parsed_scenario);
  const auto last_request=parsed_commands.empty()?Milliseconds{0}:parsed_commands.back().requested_at_ms;
  if (!probe.replay_commands(parsed_commands,last_request,error)) return false;
  scenario=std::move(parsed_scenario);
  units=std::move(parsed_units);
  commands=std::move(parsed_commands);
  error.clear(); return true;
}
bool load_replay_inputs(const std::string& village_path, const std::string& composition_path,
                        const std::string& actions_path, Scenario& scenario,
                        std::vector<CompositionUnit>& units, std::vector<Command>& commands,
                        std::string& error) {
  std::string village_json,composition_json,actions_json;
  if (!load_text(village_path,village_json,error) ||
      !load_text(composition_path,composition_json,error) ||
      !load_text(actions_path,actions_json,error)) return false;
  return parse_replay_inputs(village_json,composition_json,actions_json,scenario,units,commands,error);
}
} // namespace clash_battle_engine
