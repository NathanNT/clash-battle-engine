#include "clash_battle_engine/core.hpp"
#include "detail/json_reader.hpp"
#include <stdexcept>
#include <string>
#include "generated_combat_source.inc"

namespace clash_battle_engine {
namespace {
std::map<std::string,std::string> raw_values(const json::Value& value) {
  if (value.type != json::Value::Type::Object) throw std::runtime_error("invalid combat source raw fields");
  std::map<std::string,std::string> result;
  for (const auto& [key, field] : value.object) result.emplace(key, field.string());
  return result;
}
std::string cell(const SourceRow& row, const std::string& field) {
  auto found = row.raw.find(field);
  if (found == row.raw.end()) throw std::invalid_argument("unknown combat source field: " + field);
  return found->second;
}
} // namespace

const GameData& GameData::baseline() { static const GameData data; return data; }
const GameData& GameData::pinned() {
  static const GameData data = [] {
    GameData result;
    const auto root = json::parse(kGeneratedCombatSource);
    root.keys({"format","apk_version","logic_data_version","archive_sha256","rows","named_rows","projectiles"});
    if (root.at("format").string() != "clash-battle-engine-combat-source-v2" ||
        root.at("apk_version").string() != "18.600.5" ||
        root.at("logic_data_version").string() != "18.600.3" ||
        root.at("archive_sha256").string() != "c17690c29f843905605d86530bf86a2b94b6fa3afac2b457556574ff6dee85e7")
      throw std::runtime_error("unsupported combat source version");
    for (const auto& value : root.at("rows").array) {
      value.keys({"source_table","source_id","name","level","csv_row","source_record","source_sha256","projectile_join","raw"});
      SourceRow row;
      row.source_table=value.at("source_table").string();
      row.source_id=static_cast<int>(value.at("source_id").integer());
      row.name=value.at("name").string();
      row.level=static_cast<int>(value.at("level").integer());
      row.csv_row=static_cast<int>(value.at("csv_row").integer());
      row.source_record=value.at("source_record").string();
      row.source_sha256=value.at("source_sha256").string();
      row.projectile_join=value.at("projectile_join").string();
      row.raw=raw_values(value.at("raw"));
      if (result.find(row.source_id,row.level)) throw std::runtime_error("duplicate combat source level");
      result.rows_.push_back(std::move(row));
    }
    for (const auto& value : root.at("projectiles").array) {
      value.keys({"name","source_table","source_record","source_sha256","csv_row","raw"});
      ProjectileSourceRow row;
      row.name=value.at("name").string();
      row.source_table=value.at("source_table").string();
      row.source_record=value.at("source_record").string();
      row.source_sha256=value.at("source_sha256").string();
      row.csv_row=static_cast<int>(value.at("csv_row").integer());
      row.raw=raw_values(value.at("raw"));
      if (result.projectile(row.name)) throw std::runtime_error("duplicate projectile source name");
      result.projectiles_.push_back(std::move(row));
    }
    for (const auto& value : root.at("named_rows").array) {
      value.keys({"source_table","source_id","name","level","csv_row","source_record",
                  "source_sha256","raw","typed_links"});
      NamedSourceRow row;
      row.source_table=value.at("source_table").string();
      row.source_id=static_cast<int>(value.at("source_id").integer());
      row.name=value.at("name").string();
      row.level=static_cast<int>(value.at("level").integer());
      row.csv_row=static_cast<int>(value.at("csv_row").integer());
      row.source_record=value.at("source_record").string();
      row.source_sha256=value.at("source_sha256").string();
      row.raw=raw_values(value.at("raw"));
      row.typed_links=raw_values(value.at("typed_links"));
      if (result.named_row(row.source_table,row.name,row.level))
        throw std::runtime_error("duplicate named combat source level");
      result.named_rows_.push_back(std::move(row));
    }
    return result;
  }();
  return data;
}
const SourceRow* GameData::find(int source_id, int level) const {
  for (const auto& row : rows_) if (row.source_id == source_id && row.level == level) return &row;
  return nullptr;
}
bool GameData::deployable(int source_id, int level) const {
  const auto* row=find(source_id,level);
  return row && row->source_table=="characters.csv" &&
    !(source_id==4000006 && row->raw.at("Projectile").empty());
}
bool GameData::placeable_structure(int source_id, int level) const {
  const auto* row=find(source_id,level);
  return row && row->source_table=="buildings.csv";
}
const ProjectileSourceRow* GameData::projectile(const std::string& name) const {
  for (const auto& row : projectiles_) if (row.name == name) return &row;
  return nullptr;
}
const NamedSourceRow* GameData::named_row(const std::string& source_table,
                                         const std::string& name,int level) const {
  for (const auto& row : named_rows_)
    if (row.source_table==source_table && row.name==name && row.level==level) return &row;
  return nullptr;
}
const NamedSourceRow* GameData::structure_weapon_row(int source_id,int building_level,
                                                     int weapon_level_index) const {
  if (weapon_level_index<0) return nullptr;
  const auto* building=find(source_id,building_level);
  if (!building || building->source_table!="buildings.csv") return nullptr;
  const auto link=building->raw.find("Weapon");
  if (link==building->raw.end() || link->second.empty()) return nullptr;
  for (const auto& row:named_rows_)
    if (row.source_table=="weapons.csv" && row.name==link->second &&
        row.level-1==weapon_level_index) return &row;
  return nullptr;
}
std::int64_t GameData::weapon_numeric(int source_id,int building_level,int weapon_level_index,
                                      const std::string& field) const {
  const auto* selected=structure_weapon_row(source_id,building_level,weapon_level_index);
  if (!selected) throw std::invalid_argument("unsupported structure weapon level index");
  const auto cell=selected->raw.find(field);
  if (cell==selected->raw.end()) throw std::invalid_argument("unknown weapon source field: "+field);
  if (!cell->second.empty()) return std::stoll(cell->second);
  const NamedSourceRow* previous=nullptr;
  bool later_concrete=false;
  for (const auto& row:named_rows_) {
    if (row.source_table!="weapons.csv" || row.name!=selected->name) continue;
    const auto found=row.raw.find(field);
    if (found==row.raw.end()) throw std::runtime_error("inconsistent weapon source fields");
    if (row.level<selected->level && !found->second.empty() &&
        (!previous || row.level>previous->level)) previous=&row;
    if (row.level>selected->level && !found->second.empty()) later_concrete=true;
  }
  // Native type-1 integer accessor trims only a trailing blank run.
  return later_concrete || !previous ? 0 : std::stoll(previous->raw.at(field));
}
bool GameData::weapon_boolean(int source_id,int building_level,int weapon_level_index,
                              const std::string& field) const {
  if (field!="MultiTargets" && field!="MultiHitsTarget" &&
      field!="AirTargets" && field!="GroundTargets")
    throw std::invalid_argument("unsupported weapon Boolean source field: "+field);
  const auto* selected=structure_weapon_row(source_id,building_level,weapon_level_index);
  if (!selected) throw std::invalid_argument("unsupported structure weapon level index");
  const auto cell=selected->raw.find(field);
  if (cell==selected->raw.end()) throw std::invalid_argument("unknown weapon source field: "+field);
  std::string effective=cell->second;
  if (effective.empty()) {
    const NamedSourceRow* previous=nullptr;
    bool later_concrete=false;
    for (const auto& row:named_rows_) {
      if (row.source_table!="weapons.csv" || row.name!=selected->name) continue;
      const auto found=row.raw.find(field);
      if (found==row.raw.end()) throw std::runtime_error("inconsistent weapon source fields");
      if (row.level<selected->level && !found->second.empty() &&
          (!previous || row.level>previous->level)) previous=&row;
      if (row.level>selected->level && !found->second.empty()) later_concrete=true;
    }
    if (!later_concrete && previous) effective=previous->raw.at(field);
  }
  if (effective.empty() || effective=="FALSE") return false;
  if (effective=="TRUE") return true;
  throw std::invalid_argument("weapon field is not a source Boolean: "+field);
}
std::string GameData::weapon_projectile_name(int source_id,int building_level,
                                             int weapon_level_index) const {
  const auto* selected=structure_weapon_row(source_id,building_level,weapon_level_index);
  if (!selected) throw std::invalid_argument("unsupported structure weapon level index");
  const auto cell=selected->raw.find("Projectile");
  if (cell==selected->raw.end()) throw std::runtime_error("weapon Projectile field missing");
  if (!cell->second.empty()) return cell->second;
  const NamedSourceRow* previous=nullptr;
  bool later_concrete=false;
  for (const auto& row:named_rows_) {
    if (row.source_table!="weapons.csv" || row.name!=selected->name) continue;
    const auto found=row.raw.find("Projectile");
    if (found==row.raw.end()) throw std::runtime_error("inconsistent weapon Projectile fields");
    if (row.level<selected->level && !found->second.empty() &&
        (!previous || row.level>previous->level)) previous=&row;
    if (row.level>selected->level && !found->second.empty()) later_concrete=true;
  }
  // This named string accessor is proven for the selected weapon Projectile field.
  return later_concrete || !previous ? std::string{} : previous->raw.at("Projectile");
}
std::int64_t GameData::numeric(const SourceRow& row, const std::string& field) const {
  const auto raw = cell(row,field);
  if (!raw.empty()) return std::stoll(raw);
  const SourceRow* previous = nullptr;
  bool later_concrete = false;
  for (const auto& candidate : rows_) {
    if (candidate.source_id != row.source_id) continue;
    const auto candidate_raw = cell(candidate,field);
    if (candidate.level < row.level && !candidate_raw.empty()) previous = &candidate;
    if (candidate.level > row.level && !candidate_raw.empty()) later_concrete = true;
  }
  // Native integer accessor: an interior missing cell is zero, while trailing
  // missing cells reuse the last concrete value. This is not string inheritance.
  if (later_concrete || !previous) return 0;
  return std::stoll(cell(*previous,field));
}
std::string GameData::record_value(const SourceRow& row, const std::string& field) const {
  auto raw = cell(row,field);
  if (!raw.empty()) return raw;
  // Explicit simulator policy for flags/classes stored only on a record-start
  // row. Projectile names and other per-level strings are never inherited.
  if (field != "IsFlying" && field != "GroundTargets" && field != "AirTargets" &&
      field != "SelfAsAoeCenter" &&
      field != "PreferedTargetBuildingClass" && field != "BuildingClass") return {};
  const auto* first = find(row.source_id,1);
  return first ? cell(*first,field) : std::string{};
}
} // namespace clash_battle_engine
