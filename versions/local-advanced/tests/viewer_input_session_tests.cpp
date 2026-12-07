#include "input_session.hpp"
#include "board_layout.hpp"
#include <cstdio>
#include <stdexcept>
#include <string>
using namespace clash_battle_engine;

static void check(bool value,const char* message) {
  if (!value) throw std::runtime_error(message);
}
int main(int argc,char** argv) {
  try {
    check(argc==8,"expected original, alternate and malformed input paths");
    const auto viewport=viewer::BoardViewport::for_window(1480,900);
    check(viewport.side>800.0f && viewport.x>=294.0f && viewport.x+viewport.side<=1164.0f,
      "board overlaps a sidebar");
    viewer::InputSession inputs;
    std::string error;
    check(!inputs.load_actions_file(argv[3],error),"Actions loaded without Village and Composition");
    check(inputs.load_village_file(argv[1],error),error.c_str());
    check(inputs.bridge().state().entities().size()==3 && inputs.bridge().state().scenario().seed==7,
      "Village did not refresh the displayed board");
    check(inputs.load_composition_file(argv[2],error),error.c_str());
    check(inputs.composition().size()==5 && inputs.remaining_count(4000000,1)==1,
      "Composition was not displayed with counts");
    check(inputs.start_building_test(1000008,21,error),error.c_str());
    check(inputs.building_test_active() && inputs.bridge().state().scenario().structures.size()==1 &&
      inputs.bridge().state().scenario().structures[0].source_id==1000008 &&
      inputs.village_file()==argv[1] && inputs.composition_file()==argv[2],
      "Building test did not isolate one building or preserve loaded file selections");
    check(inputs.start_building_test(1000010,19,error),error.c_str());
    check(inputs.bridge().state().scenario().structures[0].source_id==1000010,
      "Changing the building did not regenerate a one-building test village");
    check(!inputs.start_building_test(1000001,19,error) && inputs.building_test_active() &&
      inputs.bridge().state().scenario().structures[0].source_id==1000010,
      "Unsupported building test level changed the active scenario");
    check(inputs.restore_loaded_village(error),error.c_str());
    check(!inputs.building_test_active() && inputs.bridge().state().scenario().seed==7 &&
      inputs.bridge().state().entities().size()==3 && inputs.remaining_count(4000000,1)==1,
      "Restoring the loaded Village after testing changed the normal workflow");
    check(inputs.deploy_next_tick(4000000,1,{2,10},error),error.c_str());
    check(inputs.remaining_count(4000000,1)==0,"manual deployment did not spend a troop");
    check(!inputs.deploy_next_tick(4000000,1,{2,10},error),"Composition overuse accepted by Viewer");
    inputs.bridge().step();
    check(inputs.bridge().state().entities().size()==4,"manual Viewer deployment did not reach Core");
    check(inputs.load_actions_file(argv[3],error),error.c_str());
    check(inputs.bridge().replay_loaded() && inputs.bridge().state().time_ms()==0,
      "Actions did not reset and load replay playback");
    check(inputs.remaining_count(4000003,1)==1,"future replay deployment spent a troop early");
    inputs.bridge().step();
    check(inputs.bridge().state().entities().size()==5 && inputs.remaining_count(4000003,1)==0,
      "Actions playback did not deploy composition troops");
    const auto replay_hash=inputs.bridge().state().state_hash();
    inputs.bridge().reset(); inputs.bridge().step();
    check(inputs.bridge().state().state_hash()==replay_hash,"Viewer replay reset changed logical state");
    const auto stable_village=inputs.village_file();
    const auto stable_hash=inputs.bridge().state().state_hash();
    check(!inputs.load_village_file(argv[6],error),"malformed Village accepted");
    check(inputs.village_file()==stable_village && inputs.bridge().state().state_hash()==stable_hash,
      "failed Village load discarded the current simulation");
    check(!inputs.load_composition_file(argv[6],error),"malformed Composition accepted");
    check(inputs.bridge().state().state_hash()==stable_hash,"failed Composition load changed the simulation");
    check(!inputs.load_actions_file(argv[6],error),"malformed Actions accepted");
    check(inputs.bridge().state().state_hash()==stable_hash,"failed Actions load changed the simulation");
    check(inputs.load_village_file(argv[4],error),error.c_str());
    check(!inputs.bridge().replay_loaded() && inputs.actions_file().empty() &&
          inputs.bridge().state().scenario().seed==19 && inputs.bridge().state().entities().size()==1,
      "different Village did not replace the current board and replay");
    check(inputs.load_composition_file(argv[5],error),error.c_str());
    check(inputs.composition().size()==2 && inputs.remaining_count(4000001,1)==2 &&
          inputs.remaining_count(4000000,1)==0 && inputs.bridge().state().time_ms()==0,
      "different Composition did not update the sidebar and simulation");
    check(!inputs.load_actions_file(argv[3],error),"Actions exceeding new Composition were accepted");
    check(inputs.load_village_file(argv[1],error),error.c_str());
    check(inputs.load_composition_file(argv[2],error),error.c_str());
    check(inputs.load_actions_file(argv[3],error),error.c_str());
    check(inputs.bridge().replay_loaded() && inputs.bridge().state().entities().size()==3,
      "original files could not be reloaded without restart");
    check(inputs.load_actions_file(argv[7],error),error.c_str());
    check(inputs.bridge().state().time_ms()==0 && inputs.bridge().commands_for_save().size()==1,
      "different Actions did not replace the current replay");
    inputs.bridge().step();
    check(inputs.bridge().state().entities().size()==4 && inputs.remaining_count(4000001,1)==0,
      "different Actions did not update replayed troop state");
    check(inputs.load_actions_file(argv[3],error),error.c_str());
    check(inputs.bridge().state().time_ms()==0 && inputs.bridge().commands_for_save().size()==5,
      "original Actions could not be restored without restart");
    check(inputs.load_village_file(argv[1],error),error.c_str());
    check(inputs.load_composition_file(argv[2],error),error.c_str());
    check(inputs.bridge().deploy_unlimited_next_tick(4000000,13,{2,10},error),error.c_str());
    check(inputs.remaining_count(4000000,1)==1,
      "Unlimited deployment consumed a Composition troop");
    check(inputs.deploy_next_tick(4000000,1,{2,11},error),error.c_str());
    check(inputs.remaining_count(4000000,1)==0,
      "Composition deployment was not restored after Unlimited deployment");
    viewer::InputSession no_village;
    check(no_village.load_composition_file(argv[2],error),error.c_str());
    check(no_village.start_building_test(1000010,1,error),error.c_str());
    check(no_village.restore_loaded_village(error),error.c_str());
    check(!no_village.building_test_active() && no_village.bridge().state().entities().empty() &&
      no_village.composition_file()==argv[2],
      "Leaving a test without a loaded Village discarded the Composition");
    return 0;
  } catch (const std::exception& failure) {
    std::fprintf(stderr,"viewer inputs test: %s\n",failure.what()); return 1;
  }
}
