#pragma once
#include "clash_battle_engine/core.hpp"
#include <algorithm>
#include <map>
#include <stdexcept>
#include <string>
#include <vector>

namespace clash_battle_engine::viewer {
struct BuildingTestOption {
  int source_id{};
  std::string name;
  std::vector<int> levels;
};

inline std::vector<BuildingTestOption> available_building_tests(const GameData& data=GameData::pinned()) {
  std::map<int,BuildingTestOption> by_id;
  for (const auto& row:data.rows()) {
    if (!data.placeable_structure(row.source_id,row.level)) continue;
    auto& option=by_id[row.source_id];
    option.source_id=row.source_id;
    option.name=row.name;
    option.levels.push_back(row.level);
  }
  std::vector<BuildingTestOption> result;
  for (auto& [_,option]:by_id) {
    std::sort(option.levels.begin(),option.levels.end());
    result.push_back(std::move(option));
  }
  std::sort(result.begin(),result.end(),[](const auto& left,const auto& right) {
    return left.name==right.name?left.source_id<right.source_id:left.name<right.name;
  });
  return result;
}

inline Scenario make_building_test_scenario(int source_id,int level,
  std::vector<CompositionUnit> army={},const GameData& data=GameData::pinned()) {
  const auto* row=data.find(source_id,level);
  if (!row || !data.placeable_structure(source_id,level))
    throw std::invalid_argument("building type or level is not supported by Core");
  const auto width=data.numeric(*row,"Width");
  const auto height=data.numeric(*row,"Height");
  if (width<=0 || height<=0 || width>kHomeVillageBuildTiles || height>kHomeVillageBuildTiles)
    throw std::invalid_argument("invalid source building footprint");
  Scenario scenario;
  scenario.ruleset=kCombatRulesetId;
  scenario.structures={{1,source_id,level,
    {static_cast<int>((scenario.width-width)/2),static_cast<int>((scenario.height-height)/2)}}};
  scenario.army=std::move(army);
  return scenario;
}
} // namespace clash_battle_engine::viewer
