#pragma once
#include "clash_battle_engine/core.hpp"
#include <algorithm>
#include <cstdint>
#include <stdexcept>
#include <string>
namespace clash_battle_engine::viewer {
class SimulationBridge {
 public:
  explicit SimulationBridge(Scenario scenario = {}) : state_(scenario) {}
  const BattleState& state() const { return state_; }
  BattleState& state() { return state_; }
  bool paused() const { return paused_; }
  void set_paused(bool value) { paused_=value; }
  int speed() const { return speed_; }
  void set_speed(int value) { speed_=std::clamp(value,1,8); }
  void reset() { auto scenario=state_.scenario(); state_=BattleState(scenario); replay_index_=0; accumulated_=0; paused_=true; }
  void new_scenario() { replay_.clear(); replay_mode_=false; state_=BattleState(); replay_index_=0; accumulated_=0; paused_=true; }
  void replace_scenario(Scenario scenario) {
    state_=BattleState(std::move(scenario)); replay_.clear(); replay_mode_=false;
    replay_index_=0; accumulated_=0; paused_=true;
  }
  bool replay_loaded() const { return replay_mode_; }
  const std::vector<Command>& commands_for_save() const { return replay_loaded()?replay_:state_.commands(); }
  void step() { tick_once(); }
  void present_elapsed(std::uint64_t wall_ms) {
    if (paused_ || state_.result()!=Result::Active) return;
    if (speed_==8) {
      // Instant completes the logical battle without consulting a frame budget.
      while (state_.result()==Result::Active) tick_once();
      return;
    }
    // Wall time only budgets how many fixed logical ticks to execute.
    const auto multiplier=std::uint64_t{1} << static_cast<unsigned>(speed_-1);
    accumulated_ += std::min<std::uint64_t>(wall_ms,250) * multiplier;
    const auto ticks=accumulated_/static_cast<std::uint64_t>(kTickMs);
    accumulated_ %= static_cast<std::uint64_t>(kTickMs);
    for (std::uint64_t i=0;i<ticks && state_.result()==Result::Active;++i) tick_once();
  }
  bool end_next_tick(std::string& error) {
    if (replay_loaded()) { error="replay commands are fixed"; return false; }
    return state_.submit(CommandType::EndBattle,state_.time_ms()+kTickMs,error);
  }
  bool wait_next_tick(std::string& error) {
    if (replay_loaded()) { error="replay commands are fixed"; return false; }
    return state_.submit(CommandType::Wait,state_.time_ms()+kTickMs,error);
  }
  bool deploy_next_tick(int source_id,int level,GridCell cell,std::string& error) {
    if (replay_loaded()) { error="replay commands are fixed"; return false; }
    return state_.deploy(source_id,level,cell,state_.time_ms()+kTickMs,error);
  }
  bool deploy_unlimited_next_tick(int source_id,int level,GridCell cell,std::string& error) {
    if (replay_loaded()) { error="replay commands are fixed"; return false; }
    return state_.deploy_unlimited(source_id,level,cell,state_.time_ms()+kTickMs,error);
  }
  bool load_replay_file(const std::string& path,std::string& error) {
    Scenario scenario; std::vector<Command> commands;
    if (!load_replay(path,scenario,commands,error)) return false;
    load_replay_data(std::move(scenario),std::move(commands)); error.clear(); return true;
  }
  void load_replay_data(Scenario scenario,std::vector<Command> commands) {
    state_=BattleState(std::move(scenario)); replay_=std::move(commands); replay_mode_=true;
    replay_index_=0; paused_=true; accumulated_=0;
  }
 private:
  BattleState state_;
  bool paused_{true};
  int speed_{1};
  std::uint64_t accumulated_{};
  std::vector<Command> replay_;
  bool replay_mode_{};
  std::size_t replay_index_{};
  void tick_once() {
    while (replay_index_<replay_.size() && replay_[replay_index_].requested_at_ms==state_.time_ms()) {
      std::string error;
      const auto& command=replay_[replay_index_];
      const bool accepted=command.type==CommandType::DeployTroop
        ? (command.ignore_army_limit
          ? state_.deploy_unlimited(command.source_id,command.level,command.cell,command.effective_at_ms,error)
          : state_.deploy(command.source_id,command.level,command.cell,command.effective_at_ms,error))
        : state_.submit(command.type,command.effective_at_ms,error);
      if (!accepted)
        throw std::runtime_error("validated replay failed: "+error);
      ++replay_index_;
    }
    state_.advance_ticks(1);
  }
};
} // namespace clash_battle_engine::viewer
