#include "clash_battle_engine/core.hpp"
#include <algorithm>
#include <limits>
#include <map>
#include <stdexcept>
namespace clash_battle_engine {
const char* result_name(Result r) {
  switch (r) { case Result::Active: return "active"; case Result::Ended: return "ended"; case Result::TimedOut: return "timed_out"; }
  return "invalid";
}
const char* command_name(CommandType t) {
  switch (t) { case CommandType::Wait: return "wait"; case CommandType::EndBattle: return "end_battle"; case CommandType::DeployTroop: return "deploy_troop"; }
  return "invalid";
}
BattleState::BattleState(Scenario scenario, const GameData& data) : data_(&data), scenario_(std::move(scenario)), board_(scenario_.width, scenario_.height) {
  if (scenario_.ruleset != kRulesetId && scenario_.ruleset != kCombatRulesetId)
    throw std::invalid_argument("unsupported ruleset: " + scenario_.ruleset);
  if (scenario_.duration_ms <= 0 || scenario_.duration_ms % kTickMs != 0)
    throw std::invalid_argument("duration must be positive and 16 ms tick aligned");
  if (scenario_.ruleset == kRulesetId && !scenario_.structures.empty())
    throw std::invalid_argument("baseline ruleset does not support structures");
  if (scenario_.ruleset == kRulesetId && !scenario_.army.empty())
    throw std::invalid_argument("baseline ruleset does not support an army");
  if (scenario_.ruleset == kCombatRulesetId && scenario_.structures.empty())
    throw std::invalid_argument("combat scenario requires at least one structure");
  std::map<std::pair<int,int>,bool> army_types;
  std::int64_t army_camp=0;
  for (const auto& unit:scenario_.army) {
    const auto* row=data_->find(unit.source_id,unit.level);
    if (!unit.count || !data_->deployable(unit.source_id,unit.level) || !row ||
        !army_types.emplace(std::pair{unit.source_id,unit.level},true).second)
      throw std::invalid_argument("invalid or duplicate army unit");
    const auto housing=data_->numeric(*row,"HousingSpace");
    if (housing<=0 || unit.count>static_cast<std::uint64_t>((std::numeric_limits<std::int64_t>::max()-army_camp)/housing))
      throw std::invalid_argument("invalid or overflowing army housing space");
    army_camp+=static_cast<std::int64_t>(unit.count)*housing;
  }
  for (const auto& placement : scenario_.structures) {
    if (placement.entity_id == 0 || placement.entity_id == std::numeric_limits<std::uint64_t>::max())
      throw std::invalid_argument("invalid structure entity ID");
    const auto* row = data_->find(placement.source_id,placement.level);
    if (row && row->source_table=="buildings.csv") {
      const auto weapon=row->raw.find("Weapon");
      const bool linked=weapon!=row->raw.end() && !weapon->second.empty();
      if (placement.weapon_level_index<0 ||
          (linked && !data_->structure_weapon_row(placement.source_id,placement.level,
                                                  placement.weapon_level_index)) ||
          (!linked && placement.weapon_level_index!=0))
        throw std::invalid_argument("unsupported structure weapon level index");
    }
    if (!row || !data_->placeable_structure(placement.source_id,placement.level))
      throw std::invalid_argument("unsupported structure source ID or level");
    const int width=static_cast<int>(data_->numeric(*row,"Width"));
    const int height=static_cast<int>(data_->numeric(*row,"Height"));
    const Rect area{placement.cell.x,placement.cell.y,width,height};
    if (!board_.buildable(area)) throw std::invalid_argument("structure outside buildable board");
    for (const auto& existing : entities_) {
      const Rect other{existing.cell.x,existing.cell.y,existing.width,existing.height};
      if (existing.id == placement.entity_id ||
          (area.x < other.x+other.width && area.x+area.width > other.x &&
           area.y < other.y+other.height && area.y+area.height > other.y))
        throw std::invalid_argument("duplicate entity ID or overlapping structures");
    }
    EntityState entity;
    entity.id=placement.entity_id; entity.source_id=placement.source_id; entity.level=placement.level;
    entity.kind=EntityKind::Structure; entity.hp_fixed100=data_->numeric(*row,"Hitpoints")*100;
    entity.cell=placement.cell; entity.width=width; entity.height=height;
    entity.weapon_level_index=placement.weapon_level_index;
    if (placement.source_id==1000001 && placement.level>=12 && placement.level<=17) {
      entity.weapon_activated=data_->numeric(*row,"ActivateCombatOnDamageTaken")==0;
      entity.weapon_first_salvo=true;
      // Source ActivateAfterSeconds is a sampled-attack counter; the pinned
      // native branch requires 16 qualifying 64 ms updates for value 1.
      entity.weapon_warmup_remaining_ms=data_->numeric(*row,"ActivateAfterSeconds")*1024;
    }
    entity.x_native=(static_cast<std::int64_t>(placement.cell.x)*2+width)*256;
    entity.y_native=(static_cast<std::int64_t>(placement.cell.y)*2+height)*256;
    entities_.push_back(entity);
    next_entity_id_=std::max(next_entity_id_,placement.entity_id+1);
  }
  std::sort(entities_.begin(),entities_.end(),[](const auto& a,const auto& b){return a.id<b.id;});
}
bool BattleState::submit(CommandType type, Milliseconds effective, std::string& error) {
  if (type == CommandType::DeployTroop) { error="deploy_troop requires source ID, level, and cell"; return false; }
  return submit_command({type,time_ms_,effective,0},error);
}
bool BattleState::deploy(int source_id,int level,GridCell cell,Milliseconds effective,std::string& error) {
  return submit_command({CommandType::DeployTroop,time_ms_,effective,0,source_id,level,cell},error);
}
bool BattleState::deploy_unlimited(int source_id,int level,GridCell cell,Milliseconds effective,std::string& error) {
  return submit_command({CommandType::DeployTroop,time_ms_,effective,0,source_id,level,cell,true},error);
}
bool BattleState::can_deploy_at(GridCell cell) const {
  if (scenario_.ruleset!=kCombatRulesetId || !board_.contains(cell)) return false;
  for (const auto& entity:entities_) {
    if (entity.kind!=EntityKind::Structure) continue;
    const int left=entity.cell.x-kHomeVillageDeploymentClearanceTiles;
    const int top=entity.cell.y-kHomeVillageDeploymentClearanceTiles;
    const int right=entity.cell.x+entity.width+kHomeVillageDeploymentClearanceTiles;
    const int bottom=entity.cell.y+entity.height+kHomeVillageDeploymentClearanceTiles;
    if (cell.x>=left && cell.x<right && cell.y>=top && cell.y<bottom) return false;
  }
  return true;
}
bool BattleState::submit_command(Command command,std::string& error) {
  if (result_ != Result::Active) { error = "simulation already finished"; events_.push_back({EventType::Rejected,time_ms_,0,error}); return false; }
  if (command.type != CommandType::Wait && command.type != CommandType::EndBattle && command.type != CommandType::DeployTroop) {
    error = "unsupported command"; events_.push_back({EventType::Rejected,time_ms_,0,error}); return false;
  }
  if (command.effective_at_ms <= time_ms_ || command.effective_at_ms % kTickMs != 0 || command.effective_at_ms > scenario_.duration_ms) {
    error = "command effective time must be future, 16 ms aligned, and within scenario duration";
    events_.push_back({EventType::Rejected,time_ms_,0,error}); return false;
  }
  if (command.type == CommandType::DeployTroop) {
    if (!data_->deployable(command.source_id,command.level) || !can_deploy_at(command.cell)) {
      error="unsupported troop source ID, level, or deployment cell";
      events_.push_back({EventType::Rejected,time_ms_,0,error}); return false;
    }
    if (!scenario_.army.empty() && !command.ignore_army_limit) {
      std::uint64_t allowed=0,used=0;
      for (const auto& unit:scenario_.army)
        if (unit.source_id==command.source_id && unit.level==command.level) allowed=unit.count;
      for (const auto& accepted:commands_)
        if (accepted.type==CommandType::DeployTroop && !accepted.ignore_army_limit &&
            accepted.source_id==command.source_id && accepted.level==command.level)
          ++used;
      if (used>=allowed) {
        error="deployment exceeds scenario army composition";
        events_.push_back({EventType::Rejected,time_ms_,0,error}); return false;
      }
    }
  } else if (command.source_id || command.level || command.cell != GridCell{} || command.ignore_army_limit) {
    error="non-deployment command cannot carry entity fields";
    events_.push_back({EventType::Rejected,time_ms_,0,error}); return false;
  }
  command.sequence=next_sequence_++;
  commands_.push_back(command);
  events_.push_back({EventType::Accepted,time_ms_,command.sequence,command_name(command.type)});
  error.clear(); return true;
}
void BattleState::advance_ticks(std::uint64_t count) {
  if (count > static_cast<std::uint64_t>(std::numeric_limits<Milliseconds>::max() / kTickMs))
    throw std::overflow_error("tick count overflow");
  for (std::uint64_t tick = 0; tick < count && result_ == Result::Active; ++tick) {
    time_ms_ += kTickMs;
    for (const auto& command : commands_) {
      if (command.effective_at_ms == time_ms_) {
        events_.push_back({EventType::Executed,time_ms_,command.sequence,command_name(command.type)});
        if (command.type == CommandType::EndBattle) result_ = Result::Ended;
        else if (command.type == CommandType::DeployTroop) execute_deployment(command);
      }
    }
    if (result_ == Result::Active && scenario_.ruleset == kCombatRulesetId) combat_tick();
    if (result_ == Result::Active && time_ms_ >= scenario_.duration_ms) result_ = Result::TimedOut;
    if (result_ != Result::Active) events_.push_back({EventType::Finished,time_ms_,0,result_name(result_)});
  }
}
bool BattleState::advance_to(Milliseconds target, std::string& error) {
  if (target < time_ms_ || target % kTickMs != 0) { error = "target time must be current or future and 16 ms aligned"; return false; }
  advance_ticks(static_cast<std::uint64_t>((target - time_ms_) / kTickMs));
  error.clear(); return true;
}
bool BattleState::replay_commands(const std::vector<Command>& commands, Milliseconds target, std::string& error) {
  if (time_ms_ != 0 || !commands_.empty()) { error = "replay requires a fresh state"; return false; }
  std::uint64_t sequence = 1;
  for (const auto& command : commands) {
    if (command.sequence != sequence++ || command.requested_at_ms < time_ms_ ||
        command.requested_at_ms % kTickMs != 0 || command.requested_at_ms >= command.effective_at_ms ||
        command.effective_at_ms > scenario_.duration_ms) { error = "invalid replay command ordering or timing"; return false; }
    if (!advance_to(command.requested_at_ms,error)) return false;
    if (command.type == CommandType::DeployTroop) {
      const bool accepted=command.ignore_army_limit
        ? deploy_unlimited(command.source_id,command.level,command.cell,command.effective_at_ms,error)
        : deploy(command.source_id,command.level,command.cell,command.effective_at_ms,error);
      if (!accepted) return false;
    } else if (!submit(command.type,command.effective_at_ms,error)) return false;
  }
  if (target < time_ms_) { error = "replay target precedes last command submission"; return false; }
  return advance_to(target,error);
}
Observation BattleState::observe() const { return {time_ms_,board_.width(),board_.height(),result_,state_hash(),entities_}; }
std::optional<BattleOutcome> BattleState::outcome() const {
  if (result_==Result::Active) return std::nullopt;
  BattleOutcome final;
  std::size_t total_buildings=0,destroyed_buildings=0;
  bool town_hall_destroyed=false;
  const bool has_non_wall=std::any_of(entities_.begin(),entities_.end(),[](const EntityState& entity){
    return entity.kind==EntityKind::Structure && entity.source_id!=1000010;
  });
  std::map<int,RemainingTroopType> survivors;
  const bool used_unlimited=std::any_of(commands_.begin(),commands_.end(),[&](const Command& command) {
    return command.type==CommandType::DeployTroop && command.ignore_army_limit &&
      command.effective_at_ms<=time_ms_;
  });
  std::int64_t weighted_micro=0;
  for (const auto& unit:entities_) {
    if (unit.kind==EntityKind::Structure) {
      // Wall HP and destruction affect combat paths, but wall segments do not
      // contribute to the village building-destruction objective.
      if (has_non_wall && unit.source_id==1000010) continue;
      ++total_buildings;
      if (!unit.alive) {
        ++destroyed_buildings;
        if (unit.source_id==1000001) town_hall_destroyed=true;
      }
      continue;
    }
    const auto* row=data_->find(unit.source_id,unit.level);
    if (!row) throw std::runtime_error("outcome troop source row missing");
    const auto housing=data_->numeric(*row,"HousingSpace");
    const auto max_hp=data_->numeric(*row,"Hitpoints")*100;
    if (housing<=0 || max_hp<=0) throw std::runtime_error("outcome troop housing or HP unavailable");
    if (scenario_.army.empty() || used_unlimited) final.initial_army_camp_space+=housing;
    if (!unit.alive) continue;
    ++final.remaining_troop_count;
    final.remaining_camp_space+=housing;
    auto& group=survivors[unit.source_id];
    group.source_id=unit.source_id;
    group.name=row->name;
    ++group.count;
    const auto hp=std::clamp<std::int64_t>(unit.hp_fixed100,0,max_hp);
    weighted_micro+=(housing*hp*1'000'000+max_hp/2)/max_hp;
  }
  if (!scenario_.army.empty() && !used_unlimited) {
    for (const auto& unit:scenario_.army) {
      const auto* row=data_->find(unit.source_id,unit.level);
      final.initial_army_camp_space+=static_cast<std::int64_t>(unit.count)*data_->numeric(*row,"HousingSpace");
    }
  }
  for (auto& [_,group]:survivors) final.remaining_troops_by_type.push_back(std::move(group));
  if (total_buildings) {
    final.destruction_percentage=100.0*static_cast<double>(destroyed_buildings)/static_cast<double>(total_buildings);
    if (has_non_wall) final.stars=static_cast<int>(destroyed_buildings*2>=total_buildings)
      +static_cast<int>(town_hall_destroyed)
      +static_cast<int>(destroyed_buildings==total_buildings);
    if (destroyed_buildings==total_buildings) {
      Milliseconds destruction_at=time_ms_;
      for (auto it=events_.rbegin();it!=events_.rend();++it) {
        if (it->type!=EventType::Destroyed) continue;
        const auto* destroyed=entity(it->entity_id);
        if (destroyed && destroyed->kind==EntityKind::Structure &&
            (!has_non_wall || destroyed->source_id!=1000010)) {
          destruction_at=it->time_ms;
          break;
        }
      }
      final.time_remaining_on_full_destruction_ms=scenario_.duration_ms-destruction_at;
    }
  }
  final.remaining_weighted_camp_value=static_cast<double>(weighted_micro)/1'000'000.0;
  if (final.initial_army_camp_space>0)
    final.remaining_weighted_camp_ratio=final.remaining_weighted_camp_value/
      static_cast<double>(final.initial_army_camp_space);
  return final;
}
} // namespace clash_battle_engine
