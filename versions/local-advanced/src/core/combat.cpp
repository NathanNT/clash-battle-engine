#include "clash_battle_engine/core.hpp"
#include <algorithm>
#include <cstdint>
#include <limits>
#include <stdexcept>
#include <vector>

namespace clash_battle_engine {
namespace {
constexpr std::int64_t kNativePerTile = 512;
std::int64_t native_distance(std::int64_t raw) { return raw * kNativePerTile / 100; }
std::int64_t square(std::int64_t value) { return value * value; }
std::int64_t integer_sqrt(std::int64_t value) {
  std::int64_t low=0, high=std::min<std::int64_t>(value,1'000'000);
  while (low < high) {
    const auto middle=(low+high+1)/2;
    if (middle <= value/middle) low=middle; else high=middle-1;
  }
  return low;
}
std::pair<std::int64_t,std::int64_t> target_point(const EntityState& attacker,const EntityState& target) {
  if (target.kind == EntityKind::Troop) return {target.x_native,target.y_native};
  const auto left=static_cast<std::int64_t>(target.cell.x)*kNativePerTile;
  const auto top=static_cast<std::int64_t>(target.cell.y)*kNativePerTile;
  return {std::clamp(attacker.x_native,left,left+target.width*kNativePerTile),
          std::clamp(attacker.y_native,top,top+target.height*kNativePerTile)};
}
std::int64_t distance_squared(const EntityState& attacker,const EntityState& target) {
  const auto [x,y]=target_point(attacker,target);
  return square(attacker.x_native-x)+square(attacker.y_native-y);
}
std::int64_t ceil_tick(Milliseconds value) { return ((value+kTickMs-1)/kTickMs)*kTickMs; }
std::int64_t named_number(const NamedSourceRow& row,const char* field) {
  const auto found=row.raw.find(field);
  if (found==row.raw.end()) throw std::runtime_error(std::string("missing named combat field: ")+field);
  return found->second.empty()?0:std::stoll(found->second);
}
void move_toward(EntityState& actor,std::int64_t x,std::int64_t y,std::int64_t step) {
  const auto dx=x-actor.x_native, dy=y-actor.y_native;
  const auto distance=integer_sqrt(square(dx)+square(dy));
  if (distance == 0 || step <= 0) return;
  if (distance <= step) { actor.x_native=x; actor.y_native=y; return; }
  auto mx=dx*step/distance, my=dy*step/distance;
  if (mx == 0 && dx != 0) mx=dx>0?1:-1;
  if (my == 0 && dy != 0) my=dy>0?1:-1;
  actor.x_native+=mx; actor.y_native+=my;
}
bool is_flying(const GameData& data,const EntityState& entity) {
  const auto* row=data.find(entity.source_id,entity.level);
  return row && data.record_value(*row,"IsFlying") == "TRUE";
}
std::vector<Rect> blocked_structures(const std::vector<EntityState>& entities) {
  std::vector<Rect> blocked;
  for (const auto& entity:entities)
    if (entity.alive && entity.kind == EntityKind::Structure)
      blocked.push_back({entity.cell.x,entity.cell.y,entity.width,entity.height});
  return blocked;
}
std::vector<GridCell> ground_path(const Board& board,const EntityState& from,const EntityState& target,
                                  const std::vector<Rect>& blocked) {
  const GridCell start{static_cast<int>(from.x_native/kNativePerTile),static_cast<int>(from.y_native/kNativePerTile)};
  std::vector<GridCell> best;
  for (int y=target.cell.y-1;y<=target.cell.y+target.height;++y) {
    for (int x=target.cell.x-1;x<=target.cell.x+target.width;++x) {
      if (x>=target.cell.x && x<target.cell.x+target.width && y>=target.cell.y && y<target.cell.y+target.height) continue;
      GridCell goal{x,y};
      auto path=board.shortest_path(start,goal,blocked);
      if (!path.empty() && (best.empty() || path.size()<best.size() ||
          (path.size()==best.size() && (goal.y<best.back().y ||
           (goal.y==best.back().y && goal.x<best.back().x))))) best=std::move(path);
    }
  }
  return best;
}
} // namespace

EntityState* BattleState::entity(std::uint64_t id) {
  for (auto& value:entities_) if (value.id==id) return &value;
  return nullptr;
}
const EntityState* BattleState::entity(std::uint64_t id) const {
  for (const auto& value:entities_) if (value.id==id) return &value;
  return nullptr;
}
void BattleState::execute_deployment(const Command& command) {
  const auto* row=data_->find(command.source_id,command.level);
  if (!row) throw std::runtime_error("validated deployment lost source row");
  EntityState troop;
  troop.id=next_entity_id_++;
  troop.source_id=command.source_id; troop.level=command.level; troop.kind=EntityKind::Troop;
  troop.hp_fixed100=data_->numeric(*row,"Hitpoints")*100;
  troop.cell=command.cell;
  troop.x_native=static_cast<std::int64_t>(command.cell.x)*kNativePerTile+kNativePerTile/2;
  troop.y_native=static_cast<std::int64_t>(command.cell.y)*kNativePerTile+kNativePerTile/2;
  entities_.push_back(troop);
  events_.push_back({EventType::Spawned,time_ms_,command.sequence,row->name,troop.id});
}
void BattleState::damage_at(std::uint64_t attacker_id,std::int64_t x,std::int64_t y,
                            std::int64_t radius,std::int64_t amount,std::uint64_t primary) {
  const auto* attacker=entity(attacker_id);
  if (!attacker) throw std::runtime_error("damage source entity missing");
  const auto attacker_kind=attacker->kind;
  for (auto& victim:entities_) {
    if (!victim.alive || victim.kind==attacker_kind) continue;
    bool in_area=victim.id==primary;
    if (radius>0) {
      EntityState center; center.x_native=x; center.y_native=y;
      const auto [near_x,near_y]=target_point(center,victim);
      in_area=square(near_x-x)+square(near_y-y)<=square(radius);
    }
    if (!in_area) continue;
    const auto old_hp=victim.hp_fixed100;
    victim.hp_fixed100=std::max<std::int64_t>(0,victim.hp_fixed100-amount);
    if (victim.source_id==1000001 && victim.level>=12 && victim.level<=16 &&
        victim.kind==EntityKind::Structure && !victim.weapon_activated && old_hp>victim.hp_fixed100) {
      const auto* hall=data_->find(victim.source_id,victim.level);
      victim.weapon_activation_damage_fixed100+=old_hp-victim.hp_fixed100;
      if (victim.weapon_activation_damage_fixed100>=
          data_->numeric(*hall,"ActivateCombatOnDamageTaken")*100) {
        victim.weapon_activated=true;
        victim.weapon_warmup_remaining_ms=data_->numeric(*hall,"CombatActivationDelay");
      }
    }
    events_.push_back({EventType::Hit,time_ms_,0,"fixed100 damage",attacker_id,victim.id,amount});
    if (victim.hp_fixed100==0) {
      victim.alive=false;
      events_.push_back({EventType::Destroyed,time_ms_,0,"destroyed",victim.id});
      if (victim.source_id==4000005) {
        const auto* row=data_->find(victim.source_id,victim.level);
        const auto delay=data_->numeric(*row,"DieDamageDelay");
        death_effects_.push_back({victim.id,time_ms_+ceil_tick(delay),victim.x_native,victim.y_native,
          data_->numeric(*row,"DieDamage")*100,native_distance(data_->numeric(*row,"DieDamageRadius"))});
      } else if (victim.source_id==1000001 && victim.level>=12 && victim.level<=16) {
        const auto* weapon=data_->structure_weapon_row(victim.source_id,victim.level,
                                                       victim.weapon_level_index);
        if (!weapon) throw std::runtime_error("Town Hall death weapon row missing");
        const auto delay=data_->weapon_numeric(victim.source_id,victim.level,
                                               victim.weapon_level_index,"DieDamageDelay");
        // POLICY: the native strict crossing is represented as 64 ms local
        // updates starting after destruction; world-frame phase is unmeasured.
        const auto local_due=(delay/64+1)*64;
        death_effects_.push_back({victim.id,time_ms_+local_due,victim.x_native,victim.y_native,
          data_->weapon_numeric(victim.source_id,victim.level,victim.weapon_level_index,"DieDamage")*100,
          native_distance(data_->weapon_numeric(victim.source_id,victim.level,
                                                victim.weapon_level_index,"DieDamageRadius")),
          weapon->raw.at("DieDamageSpell")});
      }
    }
  }
}
void BattleState::schedule_area_effect(std::uint64_t source_id,const std::string& spell_name,
                                       std::int64_t x,std::int64_t y) {
  const auto* spell=data_->named_row("spells.csv",spell_name,1);
  if (!spell) throw std::runtime_error("missing typed Town Hall area spell");
  const auto hits=named_number(*spell,"NumberOfHits");
  const auto interval=named_number(*spell,"TimeBetweenHitsMS");
  if (hits<=0 || (hits>1 && interval<=0)) throw std::runtime_error("unsupported Town Hall spell hit timing");
  AreaEffectState effect;
  effect.source_id=source_id;
  effect.source_name=spell_name;
  effect.x_native=x; effect.y_native=y;
  effect.radius_native=native_distance(named_number(*spell,"Radius"));
  effect.next_pulse_ms=time_ms_+ceil_tick(named_number(*spell,"HitTimeMS"));
  effect.pulse_interval_ms=interval>0?ceil_tick(interval):kTickMs;
  effect.remaining_pulses=static_cast<int>(hits);
  effect.damage_per_pulse_fixed100=named_number(*spell,"PoisonDPS")*effect.pulse_interval_ms/10;
  const auto freeze=named_number(*spell,"FreezePercent");
  if (freeze>0) {
    effect.movement_speed_percent=static_cast<int>(std::clamp<std::int64_t>(100-freeze,1,100));
    effect.attack_speed_percent=effect.movement_speed_percent;
  }
  effect.movement_speed_percent=static_cast<int>(std::clamp<std::int64_t>(
    effect.movement_speed_percent+named_number(*spell,"SpeedBoost"),1,100));
  effect.attack_speed_percent=static_cast<int>(std::clamp<std::int64_t>(
    effect.attack_speed_percent+named_number(*spell,"AttackSpeedBoost"),1,100));
  effect.slow_duration_ms=ceil_tick(std::max(named_number(*spell,"FreezeTimeMS"),
                                         named_number(*spell,"BoostTimeMS")));
  // TH17's official release notes explicitly include ground and flying troops.
  // Other linked death spells use an all-troop eligibility POLICY here.
  effect.affects_air=true;
  area_effects_.push_back(std::move(effect));
}
void BattleState::weapon_tick(std::uint64_t actor_id) {
  auto* actor=entity(actor_id);
  if (!actor || !actor->alive || !actor->weapon_activated || actor->weapon_warmup_remaining_ms>0 ||
      time_ms_%64!=0) return;
  const auto* weapon=data_->structure_weapon_row(actor->source_id,actor->level,
                                                 actor->weapon_level_index);
  if (!weapon) throw std::runtime_error("active structure weapon row missing");
  const auto range=native_distance(data_->weapon_numeric(actor->source_id,actor->level,
                                                        actor->weapon_level_index,"AttackRange"));
  std::vector<std::pair<std::int64_t,std::uint64_t>> candidates;
  for (const auto& target:entities_) {
    if (!target.alive || target.kind!=EntityKind::Troop) continue;
    if (!data_->weapon_boolean(actor->source_id,actor->level,actor->weapon_level_index,
                               is_flying(*data_,target)?"AirTargets":"GroundTargets")) continue;
    const auto distance=distance_squared(*actor,target);
    if (distance<=square(range)) candidates.emplace_back(distance,target.id);
  }
  std::sort(candidates.begin(),candidates.end()); // distance, then entity ID: POLICY
  if (candidates.empty()) { actor->attack_counter_ms=0; return; }
  const auto speed=data_->weapon_numeric(actor->source_id,actor->level,
                                         actor->weapon_level_index,"AttackSpeed");
  const auto dps=data_->weapon_numeric(actor->source_id,actor->level,
                                       actor->weapon_level_index,"DPS");
  auto cooldown=data_->weapon_numeric(actor->source_id,actor->level,
                                      actor->weapon_level_index,"CoolDownOverride");
  if (cooldown==0) cooldown=std::max<std::int64_t>(0,speed-(dps>0?1500:200));
  const auto threshold=actor->weapon_first_salvo?speed-cooldown:speed;
  if (speed<=0 || threshold<=0 || dps<=0) throw std::runtime_error("unsupported Town Hall weapon timing");
  actor->attack_counter_ms+=64;
  if (actor->attack_counter_ms<threshold) return;
  actor->attack_counter_ms-=threshold;
  actor->weapon_first_salvo=false;
  const auto slots=data_->weapon_boolean(actor->source_id,actor->level,actor->weapon_level_index,
                                         "MultiTargets")
    ?data_->weapon_numeric(actor->source_id,actor->level,actor->weapon_level_index,"NumMultiTargets"):1;
  if (slots<=0) throw std::runtime_error("invalid Town Hall weapon slot count");
  const auto occupied=std::min<std::size_t>(static_cast<std::size_t>(slots),candidates.size());
  const bool multi_hits=data_->weapon_boolean(actor->source_id,actor->level,
                                               actor->weapon_level_index,"MultiHitsTarget");
  const auto damage=dps*speed/10;
  const auto projectile_name=data_->weapon_projectile_name(actor->source_id,actor->level,
                                                            actor->weapon_level_index);
  for (std::size_t slot=0;slot<occupied;++slot) {
    const auto target_id=candidates[slot].second;
    auto* target=entity(target_id);
    if (!target || !target->alive) continue;
    const auto [impact_x,impact_y]=target_point(*actor,*target);
    const auto launches=multi_hits?(static_cast<std::size_t>(slots)/occupied+
      (slot<static_cast<std::size_t>(slots)%occupied?1:0)):1;
    for (std::size_t hit=0;hit<launches;++hit) {
      if (projectile_name.empty()) {
        events_.push_back({EventType::Launched,time_ms_,0,weapon->name+" beam",
                           actor->id,target_id,damage});
        damage_at(actor->id,impact_x,impact_y,0,damage,target_id);
      } else {
        const auto* projectile_source=data_->projectile(projectile_name);
        if (!projectile_source) throw std::runtime_error("unresolved Town Hall projectile");
        const auto& raw=projectile_source->raw;
        const auto timer=raw.at("RetargetTimer").empty()?0:std::stoll(raw.at("RetargetTimer"));
        projectiles_.push_back({next_projectile_id_++,actor->id,target_id,projectile_name,
          actor->x_native,actor->y_native,impact_x,impact_y,damage,0,true,
          time_ms_+ceil_tick(timer)});
        events_.push_back({EventType::Launched,time_ms_,0,projectile_name,
                           actor->id,target_id,damage});
      }
    }
  }
}
void BattleState::combat_tick() {
  // Stable phase order: delayed death effects, travelling projectiles, then
  // actor updates in entity-ID order. Newly launched projectiles move next tick.
  for (auto& actor:entities_) {
    if (actor.slowed_until_ms && time_ms_>=actor.slowed_until_ms) {
      actor.slowed_until_ms=0;
      actor.movement_speed_percent=100;
      actor.attack_speed_percent=100;
    }
    if (actor.weapon_activated && actor.weapon_warmup_remaining_ms>0)
      actor.weapon_warmup_remaining_ms=std::max<Milliseconds>(
        0,actor.weapon_warmup_remaining_ms-kTickMs);
  }
  for (std::size_t index=0;index<death_effects_.size();) {
    const auto effect=death_effects_[index];
    if (effect.due_ms>time_ms_) { ++index; continue; }
    events_.push_back({EventType::DeathDamage,time_ms_,0,
      effect.spell_name.empty()?"delayed death area":"Town Hall delayed death area",
      effect.source_id,0,effect.damage_fixed100});
    damage_at(effect.source_id,effect.x_native,effect.y_native,effect.radius_native,effect.damage_fixed100,0);
    if (!effect.spell_name.empty())
      schedule_area_effect(effect.source_id,effect.spell_name,effect.x_native,effect.y_native);
    death_effects_.erase(death_effects_.begin()+static_cast<std::ptrdiff_t>(index));
  }
  for (std::size_t index=0;index<projectiles_.size();) {
    auto& projectile=projectiles_[index];
    const auto* source=data_->projectile(projectile.source_name);
    if (!source) throw std::runtime_error("missing typed projectile source");
    const auto& raw=source->raw;
    const auto speed=native_distance(std::stoll(raw.at("Speed")));
    const auto step=speed*kTickMs/1000;
    const auto* current_target=entity(projectile.target_id);
    if ((!current_target || !current_target->alive) && projectile.next_retarget_ms>0 &&
        time_ms_>=projectile.next_retarget_ms && !raw.at("RetargetRadius").empty()) {
      const auto retarget_radius=native_distance(std::stoll(raw.at("RetargetRadius")));
      std::pair<std::int64_t,std::uint64_t> best{std::numeric_limits<std::int64_t>::max(),0};
      for (const auto& candidate:entities_) {
        if (!candidate.alive || candidate.kind!=EntityKind::Troop) continue;
        const auto d=square(candidate.x_native-projectile.target_x_native)+
                     square(candidate.y_native-projectile.target_y_native);
        if (d<=square(retarget_radius) && std::pair{d,candidate.id}<best)
          best={d,candidate.id};
      }
      if (best.second) projectile.target_id=best.second;
      const auto interval=ceil_tick(std::stoll(raw.at("RetargetTimer")));
      if (interval>0) projectile.next_retarget_ms+=interval;
    }
    if (projectile.tracks_target) {
      const auto* target=entity(projectile.target_id);
      if (target && target->alive) {
        EntityState origin; origin.x_native=projectile.x_native; origin.y_native=projectile.y_native;
        const auto [tx,ty]=target_point(origin,*target);
        projectile.target_x_native=tx; projectile.target_y_native=ty;
      }
    }
    const auto dx=projectile.target_x_native-projectile.x_native;
    const auto dy=projectile.target_y_native-projectile.y_native;
    const auto distance=integer_sqrt(square(dx)+square(dy));
    if (distance<=step) {
      damage_at(projectile.source_id,projectile.target_x_native,projectile.target_y_native,
                projectile.radius_native,projectile.damage_fixed100,projectile.target_id);
      if (!raw.at("HitSpell").empty()) {
        if (raw.at("HitSpellLevel")!="1" || raw.at("DamageDelay")!="0")
          throw std::runtime_error("unsupported projectile hit-spell branch");
        schedule_area_effect(projectile.source_id,raw.at("HitSpell"),
                             projectile.target_x_native,projectile.target_y_native);
      }
      projectiles_.erase(projectiles_.begin()+static_cast<std::ptrdiff_t>(index));
    } else {
      EntityState position; position.x_native=projectile.x_native; position.y_native=projectile.y_native;
      move_toward(position,projectile.target_x_native,projectile.target_y_native,step);
      projectile.x_native=position.x_native; projectile.y_native=position.y_native;
      ++index;
    }
  }
  for (std::size_t index=0;index<area_effects_.size();) {
    auto& effect=area_effects_[index];
    if (effect.next_pulse_ms>time_ms_) { ++index; continue; }
    if (effect.damage_per_pulse_fixed100>0)
      damage_at(effect.source_id,effect.x_native,effect.y_native,effect.radius_native,
                effect.damage_per_pulse_fixed100,0);
    if (effect.slow_duration_ms>0 &&
        (effect.movement_speed_percent<100 || effect.attack_speed_percent<100)) {
      for (auto& target:entities_) {
        if (!target.alive || target.kind!=EntityKind::Troop ||
            (!effect.affects_air && is_flying(*data_,target))) continue;
        const auto d=square(target.x_native-effect.x_native)+
                     square(target.y_native-effect.y_native);
        if (d>square(effect.radius_native)) continue;
        target.movement_speed_percent=std::min(target.movement_speed_percent,
                                                effect.movement_speed_percent);
        target.attack_speed_percent=std::min(target.attack_speed_percent,
                                             effect.attack_speed_percent);
        target.slowed_until_ms=std::max(target.slowed_until_ms,
                                        time_ms_+effect.slow_duration_ms);
      }
    }
    --effect.remaining_pulses;
    effect.next_pulse_ms+=effect.pulse_interval_ms;
    if (effect.remaining_pulses==0)
      area_effects_.erase(area_effects_.begin()+static_cast<std::ptrdiff_t>(index));
    else ++index;
  }
  const auto blockers=blocked_structures(entities_);
  const std::size_t actor_count=entities_.size();
  for (std::size_t index=0;index<actor_count;++index) {
    auto& actor=entities_[index];
    if (!actor.alive) continue;
    const auto* row=data_->find(actor.source_id,actor.level);
    if (!row) throw std::runtime_error("active actor missing source row");
    if (actor.kind==EntityKind::Structure && actor.source_id==1000001 &&
        actor.level>=12 && actor.level<=17) { weapon_tick(actor.id); continue; }
    if (actor.kind==EntityKind::Structure && data_->numeric(*row,"DPS")<=0) continue;
    auto* target=entity(actor.target_id);
    if (!target || !target->alive) {
      if (actor.target_id && actor.source_id==4000005)
        actor.next_attack_ms=time_ms_+ceil_tick(data_->numeric(*row,"NewTargetAttackDelay"));
      actor.target_id=0; actor.attack_counter_ms=0;
      std::int64_t best_distance=std::numeric_limits<std::int64_t>::max();
      bool best_preferred=false;
      const auto range=native_distance(data_->numeric(*row,"AttackRange"));
      const bool flying_actor=actor.kind==EntityKind::Troop && is_flying(*data_,actor);
      const bool has_wall=std::any_of(entities_.begin(),entities_.end(),[](const EntityState& candidate){
        return candidate.alive && candidate.kind==EntityKind::Structure && candidate.source_id==1000010;
      });
      auto consider=[&](bool walls_only) {
        for (const auto& candidate:entities_) {
          if (!candidate.alive || candidate.kind==actor.kind) continue;
          const bool wall=candidate.kind==EntityKind::Structure && candidate.source_id==1000010;
          if (actor.kind==EntityKind::Troop && (wall!=walls_only || (wall && flying_actor))) continue;
          if (actor.kind==EntityKind::Structure) {
            const auto flying=is_flying(*data_,candidate);
            if (data_->record_value(*row,flying?"AirTargets":"GroundTargets")!="TRUE") continue;
          }
          const auto d=distance_squared(actor,candidate);
          if (has_wall && actor.kind==EntityKind::Troop && !flying_actor && d>square(range) &&
              ground_path(board_,actor,candidate,blockers).empty()) continue;
          const auto* candidate_row=data_->find(candidate.source_id,candidate.level);
          const bool preferred=actor.kind==EntityKind::Troop &&
            data_->record_value(*row,"PreferedTargetBuildingClass")==data_->record_value(*candidate_row,"BuildingClass") &&
            !data_->record_value(*row,"PreferedTargetBuildingClass").empty();
          if (!actor.target_id || (preferred && !best_preferred) ||
              (preferred==best_preferred && (d<best_distance || (d==best_distance && candidate.id<actor.target_id)))) {
            actor.target_id=candidate.id; best_distance=d; best_preferred=preferred;
          }
        }
      };
      consider(false);
      if (!actor.target_id && actor.kind==EntityKind::Troop && !flying_actor) consider(true);
      target=entity(actor.target_id);
    }
    if (!target) continue;
    const auto range=native_distance(data_->numeric(*row,"AttackRange"));
    if (distance_squared(actor,*target)>square(range)) {
      if (actor.kind==EntityKind::Structure) continue;
      const auto speed=native_distance(data_->numeric(*row,"Speed"))*
                       actor.movement_speed_percent/100;
      const auto numerator=speed*kTickMs+actor.move_residue;
      const auto step=numerator/1000;
      actor.move_residue=numerator%1000;
      std::int64_t target_x{},target_y{};
      if (is_flying(*data_,actor)) {
        const auto point=target_point(actor,*target); target_x=point.first; target_y=point.second;
      } else {
        const auto path=ground_path(board_,actor,*target,blockers);
        if (path.empty()) continue;
        if (path.size()>1) {
          target_x=static_cast<std::int64_t>(path[1].x)*kNativePerTile+kNativePerTile/2;
          target_y=static_cast<std::int64_t>(path[1].y)*kNativePerTile+kNativePerTile/2;
        } else {
          const auto point=target_point(actor,*target); target_x=point.first; target_y=point.second;
        }
      }
      const auto old_x=actor.x_native,old_y=actor.y_native;
      move_toward(actor,target_x,target_y,step);
      actor.cell={static_cast<int>(actor.x_native/kNativePerTile),static_cast<int>(actor.y_native/kNativePerTile)};
      if (actor.x_native!=old_x || actor.y_native!=old_y)
        events_.push_back({EventType::Moved,time_ms_,0,"native position",actor.id,0,actor.x_native});
      continue;
    }
    // Observed ordinary branch updates its attack counter on a four-frame
    // boundary. First-action and animation-callback alignment remain POLICY.
    if (time_ms_%64!=0 || time_ms_<actor.next_attack_ms) continue;
    actor.attack_counter_ms+=64*actor.attack_speed_percent/100;
    const auto period=data_->numeric(*row,"AttackSpeed");
    if (period<=0 || actor.attack_counter_ms<period) continue;
    actor.attack_counter_ms-=period;
    const auto damage=data_->numeric(*row,"DPS")*period/10;
    const auto radius=native_distance(data_->numeric(*row,"DamageRadius"));
    const auto [impact_x,impact_y]=target_point(actor,*target);
    if (actor.source_id==4000005) {
      // Flight and direct area drop are a named simulator policy. Balloon
      // retarget and delayed death are separate state machines.
      const auto center_on_self=data_->record_value(*row,"SelfAsAoeCenter")=="TRUE";
      events_.push_back({EventType::Launched,time_ms_,0,"Balloon direct area",actor.id,target->id,damage});
      damage_at(actor.id,center_on_self?actor.x_native:impact_x,center_on_self?actor.y_native:impact_y,
                radius,damage,target->id);
    } else if (row->raw.at("Projectile").empty()) {
      events_.push_back({EventType::Launched,time_ms_,0,"melee",actor.id,target->id,damage});
      damage_at(actor.id,impact_x,impact_y,0,damage,target->id);
    } else {
      const auto& name=row->raw.at("Projectile");
      const auto* projectile_source=data_->projectile(name);
      if (!projectile_source || projectile_source->source_table!="projectiles.csv")
        throw std::runtime_error("unresolved typed projectile");
      const auto& raw=projectile_source->raw;
      if (raw.at("FixedTravelTime")!="0" || raw.at("DamageDelay")!="0" || !raw.at("HitSpell").empty())
        throw std::runtime_error("unsupported projectile timing or hit spell");
      projectiles_.push_back({next_projectile_id_++,actor.id,target->id,name,actor.x_native,actor.y_native,
                              impact_x,impact_y,damage,radius,raw.at("DontTrackTarget")=="FALSE"});
      events_.push_back({EventType::Launched,time_ms_,0,name,actor.id,target->id,damage});
    }
  }
  const bool has_non_wall=std::any_of(entities_.begin(),entities_.end(),[](const EntityState& value){
    return value.kind==EntityKind::Structure && value.source_id!=1000010;
  });
  bool any_structure=false;
  for (const auto& value:entities_)
    if (value.alive && value.kind==EntityKind::Structure && (!has_non_wall || value.source_id!=1000010))
      any_structure=true;
  const bool town_hall_effect_pending=std::any_of(projectiles_.begin(),projectiles_.end(),
    [&](const ProjectileState& projectile) {
      const auto* source=entity(projectile.source_id);
      return source && source->source_id==1000001;
    }) || std::any_of(death_effects_.begin(),death_effects_.end(),
    [&](const PendingDeathEffect& effect) {
      const auto* source=entity(effect.source_id);
      return source && source->source_id==1000001;
    }) || std::any_of(area_effects_.begin(),area_effects_.end(),[&](const AreaEffectState& effect) {
      const auto* source=entity(effect.source_id);
      return source && source->source_id==1000001;
    });
  if (!any_structure && !town_hall_effect_pending) result_=Result::Ended;
}
} // namespace clash_battle_engine
