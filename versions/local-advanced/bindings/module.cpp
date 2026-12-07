#include "clash_battle_engine/core.hpp"
#include <pybind11/pybind11.h>
#include <pybind11/stl.h>
#include <stdexcept>
namespace py=pybind11;
using namespace clash_battle_engine;
class NativeBattle {
 public:
  explicit NativeBattle(std::uint64_t seed=1) { Scenario s; s.seed=seed; state_=BattleState(s); }
  void reset(std::uint64_t seed=1) { Scenario s; s.seed=seed; state_=BattleState(s); }
  void load_scenario_json(const std::string& text) {
    Scenario s; std::string error;
    if (!parse_scenario(text,s,error)) throw std::invalid_argument(error);
    state_=BattleState(s);
  }
  void load_composition_json(const std::string& text) {
    if (state_.time_ms()!=0 || !state_.commands().empty())
      throw std::invalid_argument("load composition before battle commands or ticks");
    std::vector<CompositionUnit> units; std::string error;
    if (!parse_composition(text,units,error)) throw std::invalid_argument(error);
    Scenario scenario=state_.scenario();
    scenario.army=std::move(units);
    state_=BattleState(std::move(scenario));
  }
  void wait_at(Milliseconds effective) { submit(CommandType::Wait,effective); }
  void end_at(Milliseconds effective) { submit(CommandType::EndBattle,effective); }
  void deploy_at(int source_id,int level,int x,int y,Milliseconds effective) {
    std::string error;
    if (!state_.deploy(source_id,level,{x,y},effective,error)) throw std::invalid_argument(error);
  }
  void deploy_unlimited_at(int source_id,int level,int x,int y,Milliseconds effective) {
    std::string error;
    if (!state_.deploy_unlimited(source_id,level,{x,y},effective,error)) throw std::invalid_argument(error);
  }
  py::list available_troops() const {
    py::list out;
    for (const auto& row:GameData::pinned().rows())
      if (row.source_table=="characters.csv" && row.level==1)
        out.append(py::make_tuple(row.source_id,row.name));
    return out;
  }
  void advance_ticks(std::uint64_t ticks) { state_.advance_ticks(ticks); }
  std::string snapshot() const { return state_.snapshot(); }
  void restore(const std::string& data) { std::string error; if (!state_.restore(data,error)) throw std::invalid_argument(error); }
  std::string replay_json() const { return clash_battle_engine::replay_json(state_.scenario(),state_.commands()); }
  py::object outcome() const {
    const auto result=state_.outcome();
    if (!result) return py::none();
    py::dict troops,summary;
    py::list by_type;
    for (const auto& type:result->remaining_troops_by_type) {
      py::dict item;
      item["source_id"]=type.source_id; item["name"]=type.name; item["count"]=type.count;
      by_type.append(item);
    }
    troops["total_count"]=result->remaining_troop_count;
    troops["by_type"]=by_type;
    troops["camp_space"]=result->remaining_camp_space;
    troops["initial_army_camp_space"]=result->initial_army_camp_space;
    troops["weighted_camp_value"]=result->remaining_weighted_camp_value;
    troops["weighted_camp_ratio"]=result->remaining_weighted_camp_ratio
      ?py::cast(*result->remaining_weighted_camp_ratio):py::none();
    summary["stars"]=result->stars;
    summary["destruction_percentage"]=result->destruction_percentage;
    summary["remaining_troops"]=troops;
    summary["time_remaining_on_full_destruction_ms"]=result->time_remaining_on_full_destruction_ms
      ?py::cast(*result->time_remaining_on_full_destruction_ms):py::none();
    return summary;
  }
  py::dict observation() const {
    auto o=state_.observe(); py::dict d;
    d["time_ms"]=o.time_ms; d["width"]=o.width; d["height"]=o.height;
    d["result"]=result_name(o.result); d["state_hash"]=o.state_hash;
    py::list entities;
    for (const auto& entity:o.entities) {
      py::dict e;
      e["id"]=entity.id; e["source_id"]=entity.source_id; e["level"]=entity.level;
      e["kind"]=entity.kind==EntityKind::Structure?"structure":"troop";
      if (entity.kind==EntityKind::Structure) e["wp_lvl"]=entity.weapon_level_index;
      e["hp_fixed100"]=entity.hp_fixed100; e["x_native"]=entity.x_native;
      e["y_native"]=entity.y_native; e["alive"]=entity.alive;
      entities.append(e);
    }
    d["entities"]=entities;
    py::list projectiles;
    for (const auto& projectile:state_.projectiles()) {
      py::dict p;
      p["id"]=projectile.id; p["source_id"]=projectile.source_id;
      p["target_id"]=projectile.target_id; p["source_name"]=projectile.source_name;
      p["x_native"]=projectile.x_native; p["y_native"]=projectile.y_native;
      projectiles.append(p);
    }
    d["projectiles"]=projectiles;
    d["outcome"]=outcome();
    return d;
  }
 private:
  BattleState state_;
  void submit(CommandType type,Milliseconds at) { std::string error; if (!state_.submit(type,at,error)) throw std::invalid_argument(error); }
};
PYBIND11_MODULE(_clash_battle_engine,m) {
  m.attr("tick_ms")=kTickMs;
  py::class_<NativeBattle>(m,"NativeBattle")
    .def(py::init<std::uint64_t>(),py::arg("seed")=1)
    .def("reset",&NativeBattle::reset,py::arg("seed")=1)
    .def("load_scenario_json",&NativeBattle::load_scenario_json)
    .def("load_composition_json",&NativeBattle::load_composition_json)
    .def("wait_at",&NativeBattle::wait_at)
    .def("end_at",&NativeBattle::end_at)
    .def("deploy_at",&NativeBattle::deploy_at)
    .def("deploy_unlimited_at",&NativeBattle::deploy_unlimited_at)
    .def("available_troops",&NativeBattle::available_troops)
    .def("advance_ticks",&NativeBattle::advance_ticks)
    .def("snapshot",&NativeBattle::snapshot)
    .def("restore",&NativeBattle::restore)
    .def("replay_json",&NativeBattle::replay_json)
    .def("outcome",&NativeBattle::outcome)
    .def("observation",&NativeBattle::observation);
}
