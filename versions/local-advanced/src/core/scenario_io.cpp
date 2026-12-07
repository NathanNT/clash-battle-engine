#include "clash_battle_engine/core.hpp"
#include "detail/json_reader.hpp"
#include <fstream>
#include <limits>
#include <sstream>
#include <stdexcept>
namespace clash_battle_engine {
bool save_text(const std::string& path, const std::string& value, std::string& error) {
  std::ofstream file(path, std::ios::binary | std::ios::trunc);
  if (!file || !(file << value)) { error = "cannot write " + path; return false; }
  error.clear(); return true;
}
bool load_text(const std::string& path, std::string& value, std::string& error) {
  std::ifstream file(path, std::ios::binary);
  if (!file) { error = "cannot open " + path; return false; }
  std::ostringstream buffer; buffer << file.rdbuf();
  if (!file.good() && !file.eof()) { error = "cannot read " + path; return false; }
  value = buffer.str(); error.clear(); return true;
}
std::string scenario_json(const Scenario& s) {
  if ((s.ruleset!=kRulesetId && s.ruleset!=kCombatRulesetId) || s.width!=kHomeVillageTotalTiles || s.height!=kHomeVillageTotalTiles
      || s.duration_ms<=0 || s.duration_ms%kTickMs!=0)
    throw std::invalid_argument("unsupported scenario ruleset, board size, or duration");
  const bool combat=s.ruleset==kCombatRulesetId;
  std::string out="{\"format_version\":"+std::to_string(combat?2:1)+",\"ruleset\":\""+s.ruleset+"\",\"width\":" + std::to_string(s.width)
    + ",\"height\":" + std::to_string(s.height) + ",\"seed\":" + std::to_string(s.seed)
    + ",\"duration_ms\":" + std::to_string(s.duration_ms);
  if (combat) {
    out+=",\"structures\":[";
    for (std::size_t i=0;i<s.structures.size();++i) {
      if (i) out+=",";
      const auto& p=s.structures[i];
      out+="{\"entity_id\":"+std::to_string(p.entity_id)+",\"source_id\":"+std::to_string(p.source_id)
        +",\"level\":"+std::to_string(p.level)+",\"x\":"+std::to_string(p.cell.x)+",\"y\":"+std::to_string(p.cell.y);
      if (p.weapon_level_index!=0) out+=",\"wp_lvl\":"+std::to_string(p.weapon_level_index);
      out+="}";
    }
    out+="]";
    if (!s.army.empty()) {
      out+=",\"army\":[";
      for (std::size_t i=0;i<s.army.size();++i) {
        if (i) out+=",";
        const auto& unit=s.army[i];
        out+="{\"source_id\":"+std::to_string(unit.source_id)+",\"level\":"+std::to_string(unit.level)
          +",\"count\":"+std::to_string(unit.count)+"}";
      }
      out+="]";
    }
  } else if (!s.structures.empty() || !s.army.empty())
    throw std::invalid_argument("baseline scenario cannot include structures or army");
  return out+"}";
}
static Scenario decode_scenario(const json::Value& value) {
  const auto version=value.at("format_version").integer();
  if (version==1) value.keys({"format_version","ruleset","width","height","seed","duration_ms"});
  else if (version==2) {
    if (value.object.contains("army"))
      value.keys({"format_version","ruleset","width","height","seed","duration_ms","structures","army"});
    else value.keys({"format_version","ruleset","width","height","seed","duration_ms","structures"});
  }
  else throw std::runtime_error("unsupported scenario format");
  Scenario s;
  s.ruleset = value.at("ruleset").string();
  if ((version==1 && s.ruleset!=kRulesetId) || (version==2 && s.ruleset!=kCombatRulesetId))
    throw std::runtime_error("scenario format and ruleset mismatch");
  const auto width = value.at("width").integer(), height = value.at("height").integer();
  if (width != kHomeVillageTotalTiles || height != kHomeVillageTotalTiles) throw std::runtime_error("unsupported board size");
  s.width = static_cast<int>(width); s.height = static_cast<int>(height);
  s.seed = value.at("seed").unsigned_integer();
  s.duration_ms = value.at("duration_ms").integer();
  if (version==2) {
    const auto& array=value.at("structures");
    if (array.type!=json::Value::Type::Array) throw std::runtime_error("expected structures array");
    for (const auto& entry:array.array) {
      const bool has_weapon_level=entry.object.contains("wp_lvl");
      if (has_weapon_level) entry.keys({"entity_id","source_id","level","x","y","wp_lvl"});
      else entry.keys({"entity_id","source_id","level","x","y"});
      StructurePlacement placement;
      placement.entity_id=entry.at("entity_id").unsigned_integer();
      placement.source_id=static_cast<int>(entry.at("source_id").integer());
      placement.level=static_cast<int>(entry.at("level").integer());
      placement.cell={static_cast<int>(entry.at("x").integer()),static_cast<int>(entry.at("y").integer())};
      if (has_weapon_level) {
        const auto index=entry.at("wp_lvl").integer();
        if (index<std::numeric_limits<int>::min() || index>std::numeric_limits<int>::max())
          throw std::runtime_error("wp_lvl out of int range");
        placement.weapon_level_index=static_cast<int>(index);
      }
      s.structures.push_back(placement);
    }
    if (auto found=value.object.find("army");found!=value.object.end()) {
      if (found->second.type!=json::Value::Type::Array) throw std::runtime_error("expected army array");
      for (const auto& entry:found->second.array) {
        entry.keys({"source_id","level","count"});
        s.army.push_back({static_cast<int>(entry.at("source_id").integer()),
          static_cast<int>(entry.at("level").integer()),entry.at("count").unsigned_integer()});
      }
    }
  }
  (void)BattleState(s);
  return s;
}
bool parse_scenario(const std::string& text, Scenario& scenario, std::string& error) {
  try { auto decoded = decode_scenario(json::parse(text)); scenario = std::move(decoded); error.clear(); return true; }
  catch (const std::exception& e) { error = e.what(); return false; }
}
bool load_scenario(const std::string& path, Scenario& s, std::string& error) {
  std::string text; return load_text(path,text,error) && parse_scenario(text,s,error);
}
bool save_scenario(const std::string& path, const Scenario& s, std::string& error) {
  try { (void)BattleState(s); return save_text(path,scenario_json(s) + "\n",error); }
  catch (const std::exception& e) { error=e.what(); return false; }
}
std::string replay_json(const Scenario& s, const std::vector<Command>& commands) {
  std::string out = "{\"format_version\":"+std::to_string(s.ruleset==kCombatRulesetId?2:1)
    +",\"tick_ms\":16,\"scenario\":" + scenario_json(s) + ",\"commands\":[";
  for (std::size_t i=0;i<commands.size();++i) {
    if (i) out += ",";
    const auto& c=commands[i];
    out += "{\"type\":\"" + std::string(command_name(c.type)) + "\",\"requested_at_ms\":" + std::to_string(c.requested_at_ms)
      + ",\"effective_at_ms\":" + std::to_string(c.effective_at_ms) + ",\"sequence\":" + std::to_string(c.sequence);
    if (c.type==CommandType::DeployTroop)
      out+=",\"source_id\":"+std::to_string(c.source_id)+",\"level\":"+std::to_string(c.level)
        +",\"x\":"+std::to_string(c.cell.x)+",\"y\":"+std::to_string(c.cell.y);
    if (c.ignore_army_limit) out+=",\"ignore_army_limit\":1";
    out+="}";
  }
  return out + "]}";
}
bool parse_replay(const std::string& text, Scenario& s, std::vector<Command>& commands, std::string& error) {
  try {
    const auto root=json::parse(text);
    root.keys({"format_version","tick_ms","scenario","commands"});
    const auto version=root.at("format_version").integer();
    if ((version!=1 && version!=2) || root.at("tick_ms").integer()!=kTickMs) throw std::runtime_error("unsupported replay version or tick");
    auto candidate=decode_scenario(root.at("scenario"));
    if ((version==1)!=(candidate.ruleset==kRulesetId)) throw std::runtime_error("replay format and ruleset mismatch");
    const auto& array=root.at("commands");
    if (array.type!=json::Value::Type::Array) throw std::runtime_error("expected replay commands array");
    std::vector<Command> decoded;
    for (const auto& entry:array.array) {
      const auto type=entry.at("type").string();
      Command c;
      if (type=="wait") c.type=CommandType::Wait;
      else if (type=="end_battle") c.type=CommandType::EndBattle;
      else if (type=="deploy_troop" && version==2) c.type=CommandType::DeployTroop;
      else throw std::runtime_error("unsupported replay command: "+type);
      if (c.type==CommandType::DeployTroop) {
        if (entry.object.contains("ignore_army_limit"))
          entry.keys({"type","requested_at_ms","effective_at_ms","sequence","source_id","level","x","y","ignore_army_limit"});
        else entry.keys({"type","requested_at_ms","effective_at_ms","sequence","source_id","level","x","y"});
      }
      else entry.keys({"type","requested_at_ms","effective_at_ms","sequence"});
      c.requested_at_ms=entry.at("requested_at_ms").integer();
      c.effective_at_ms=entry.at("effective_at_ms").integer();
      c.sequence=entry.at("sequence").unsigned_integer();
      if (c.type==CommandType::DeployTroop) {
        c.source_id=static_cast<int>(entry.at("source_id").integer());
        c.level=static_cast<int>(entry.at("level").integer());
        c.cell={static_cast<int>(entry.at("x").integer()),static_cast<int>(entry.at("y").integer())};
        if (auto found=entry.object.find("ignore_army_limit");found!=entry.object.end()) {
          if (found->second.integer()!=1)
            throw std::runtime_error("ignore_army_limit must be 1 when present");
          c.ignore_army_limit=true;
        }
      }
      decoded.push_back(c);
    }
    BattleState probe(candidate);
    if (!probe.replay_commands(decoded,candidate.duration_ms,error)) return false;
    s=std::move(candidate); commands=std::move(decoded); error.clear(); return true;
  } catch (const std::exception& e) { error=e.what(); return false; }
}
bool load_replay(const std::string& path, Scenario& s, std::vector<Command>& c, std::string& error) {
  std::string text; return load_text(path,text,error) && parse_replay(text,s,c,error);
}
bool save_replay(const std::string& path, const Scenario& s, const std::vector<Command>& c, std::string& error) {
  try {
    const auto encoded=replay_json(s,c);
    Scenario checked; std::vector<Command> checked_commands;
    if (!parse_replay(encoded,checked,checked_commands,error)) return false;
    return save_text(path,encoded + "\n",error);
  } catch (const std::exception& e) { error=e.what(); return false; }
}
} // namespace clash_battle_engine
