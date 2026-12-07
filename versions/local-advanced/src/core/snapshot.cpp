#include "clash_battle_engine/core.hpp"
#include "detail/json_reader.hpp"
#include <stdexcept>
namespace clash_battle_engine {
static void hash_bytes(std::uint64_t& hash, const std::string& text) {
  for (unsigned char byte : text) { hash ^= byte; hash *= 1099511628211ULL; }
}
std::uint64_t BattleState::state_hash() const {
  std::uint64_t hash=14695981039346656037ULL;
  hash_bytes(hash,scenario_json(scenario_));
  hash_bytes(hash,"|"+std::to_string(time_ms_)+"|"+result_name(result_)+"|"+std::to_string(next_sequence_));
  for (const auto& command:commands_)
    hash_bytes(hash,"|"+std::string(command_name(command.type))+":"+std::to_string(command.requested_at_ms)+":"
      +std::to_string(command.effective_at_ms)+":"+std::to_string(command.sequence)+":"
      +std::to_string(command.source_id)+":"+std::to_string(command.level)+":"
      +std::to_string(command.cell.x)+":"+std::to_string(command.cell.y));
  for (const auto& command:commands_) if (command.ignore_army_limit)
    hash_bytes(hash,"|unlimited:"+std::to_string(command.sequence));
  hash_bytes(hash,"|ids:"+std::to_string(next_entity_id_)+":"+std::to_string(next_projectile_id_));
  for (const auto& e:entities_)
    hash_bytes(hash,"|entity:"+std::to_string(e.id)+":"+std::to_string(e.source_id)+":"+std::to_string(e.level)+":"
      +std::to_string(static_cast<int>(e.kind))+":"+std::to_string(e.hp_fixed100)+":"
      +std::to_string(e.x_native)+":"+std::to_string(e.y_native)+":"+std::to_string(e.move_residue)+":"
      +std::to_string(e.attack_counter_ms)+":"+std::to_string(e.next_attack_ms)+":"+std::to_string(e.target_id)+":"
      +std::to_string(e.alive)+":"+std::to_string(e.cell.x)+":"+std::to_string(e.cell.y)+":"
      +std::to_string(e.width)+":"+std::to_string(e.height)+":"+std::to_string(e.weapon_level_index));
  for (const auto& e:entities_) {
    if (e.weapon_activated || e.weapon_warmup_remaining_ms ||
        e.weapon_activation_damage_fixed100 || e.weapon_first_salvo)
      hash_bytes(hash,"|weapon-state:"+std::to_string(e.id)+":"+
        std::to_string(e.weapon_activated)+":"+std::to_string(e.weapon_warmup_remaining_ms)+":"+
        std::to_string(e.weapon_activation_damage_fixed100)+":"+
        std::to_string(e.weapon_first_salvo));
    if (e.slowed_until_ms || e.movement_speed_percent!=100 || e.attack_speed_percent!=100)
      hash_bytes(hash,"|status:"+std::to_string(e.id)+":"+
        std::to_string(e.slowed_until_ms)+":"+
        std::to_string(e.movement_speed_percent)+":"+
        std::to_string(e.attack_speed_percent));
  }
  for (const auto& p:projectiles_)
    hash_bytes(hash,"|projectile:"+std::to_string(p.id)+":"+std::to_string(p.source_id)+":"+std::to_string(p.target_id)+":"
      +p.source_name+":"+std::to_string(p.x_native)+":"+std::to_string(p.y_native)+":"
      +std::to_string(p.target_x_native)+":"+std::to_string(p.target_y_native)+":"
      +std::to_string(p.damage_fixed100)+":"+std::to_string(p.radius_native)+":"+std::to_string(p.tracks_target));
  for (const auto& p:projectiles_) if (p.next_retarget_ms)
    hash_bytes(hash,"|projectile-retarget:"+std::to_string(p.id)+":"+
      std::to_string(p.next_retarget_ms));
  for (const auto& d:death_effects_)
    hash_bytes(hash,"|death:"+std::to_string(d.source_id)+":"+std::to_string(d.due_ms)+":"
      +std::to_string(d.x_native)+":"+std::to_string(d.y_native)+":"
      +std::to_string(d.damage_fixed100)+":"+std::to_string(d.radius_native));
  for (const auto& d:death_effects_) if (!d.spell_name.empty())
    hash_bytes(hash,"|death-spell:"+std::to_string(d.source_id)+":"+d.spell_name);
  for (const auto& a:area_effects_)
    hash_bytes(hash,"|area:"+std::to_string(a.source_id)+":"+a.source_name+":"+
      std::to_string(a.x_native)+":"+std::to_string(a.y_native)+":"+
      std::to_string(a.radius_native)+":"+std::to_string(a.next_pulse_ms)+":"+
      std::to_string(a.pulse_interval_ms)+":"+std::to_string(a.remaining_pulses)+":"+
      std::to_string(a.damage_per_pulse_fixed100)+":"+
      std::to_string(a.movement_speed_percent)+":"+
      std::to_string(a.attack_speed_percent)+":"+
      std::to_string(a.slow_duration_ms)+":"+std::to_string(a.affects_air));
  return hash;
}
std::string BattleState::snapshot() const {
  const bool combat=scenario_.ruleset==kCombatRulesetId;
  std::string out = "{\"format_version\":"+std::to_string(combat?2:1)
    +",\"kind\":\""+(combat?"clash-battle-engine-combat-snapshot-v2":"clash-battle-engine-snapshot-v1")
    +"\",\"time_ms\":"+std::to_string(time_ms_)
    +",\"replay\":"+replay_json(scenario_,commands_)+",\"events\":[";
  for (std::size_t i=0;i<events_.size();++i) {
    if (i) out+=",";
    const auto& e=events_[i];
    json::Value detail; detail.type=json::Value::Type::String; detail.scalar=e.detail;
    out+="{\"type\":"+std::to_string(static_cast<int>(e.type))+",\"time_ms\":"+std::to_string(e.time_ms)
      +",\"sequence\":"+std::to_string(e.sequence)+",\"detail\":"+json::stringify(detail);
    if (combat) out+=",\"entity_id\":"+std::to_string(e.entity_id)+",\"target_id\":"+std::to_string(e.target_id)
      +",\"value\":"+std::to_string(e.value);
    out+="}";
  }
  out+="]";
  if (combat) out+=",\"state_hash\":"+std::to_string(state_hash());
  return out+"}";
}
bool BattleState::restore(const std::string& bytes,std::string& error) {
  try {
    const auto root=json::parse(bytes);
    const auto version=root.at("format_version").integer();
    if (version==1) root.keys({"format_version","kind","time_ms","replay","events"});
    else if (version==2) root.keys({"format_version","kind","time_ms","replay","events","state_hash"});
    else throw std::runtime_error("unsupported snapshot format");
    if ((version==1 && root.at("kind").string()!="clash-battle-engine-snapshot-v1") ||
        (version==2 && root.at("kind").string()!="clash-battle-engine-combat-snapshot-v2"))
      throw std::runtime_error("unsupported snapshot format");
    const auto target=root.at("time_ms").integer();
    // Reuse the strict replay parser, then reconstruct every event and queued command.
    const auto& replay=root.at("replay");
    if (replay.type!=json::Value::Type::Object) throw std::runtime_error("invalid snapshot replay");
    Scenario s; std::vector<Command> commands;
    if (!parse_replay(json::stringify(replay),s,commands,error)) return false;
    if (scenario_json(s)!=scenario_json(scenario_)) throw std::runtime_error("snapshot scenario mismatch");
    BattleState candidate(s,*data_);
    // A snapshot may precede later replay submissions; only restore commands already accepted.
    if (!candidate.replay_commands(commands,target,error)) return false;
    if (version==2 && candidate.state_hash()!=root.at("state_hash").unsigned_integer())
      throw std::runtime_error("snapshot logical state hash mismatch");
    const auto& events=root.at("events");
    if (events.type!=json::Value::Type::Array) throw std::runtime_error("invalid snapshot events");
    std::vector<Event> restored_events;
    for (const auto& value:events.array) {
      if (version==1) value.keys({"type","time_ms","sequence","detail"});
      else value.keys({"type","time_ms","sequence","detail","entity_id","target_id","value"});
      const auto type=value.at("type").integer();
      if (type<0 || type>(version==1?3:9)) throw std::runtime_error("invalid snapshot event type");
      Event event{static_cast<EventType>(type),value.at("time_ms").integer(),
        value.at("sequence").unsigned_integer(),value.at("detail").string()};
      if (version==2) {
        event.entity_id=value.at("entity_id").unsigned_integer();
        event.target_id=value.at("target_id").unsigned_integer();
        event.value=value.at("value").integer();
      }
      restored_events.push_back(std::move(event));
    }
    candidate.events_=std::move(restored_events);
    *this=std::move(candidate); error.clear(); return true;
  } catch(const std::exception& e) { error=e.what(); return false; }
}
} // namespace clash_battle_engine
