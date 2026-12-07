#include "input_session.hpp"
#include "file_catalog.hpp"
#include "render.hpp"
#include "imgui.h"
#include "backends/imgui_impl_sdl3.h"
#include "backends/imgui_impl_sdlrenderer3.h"
#include <SDL3/SDL.h>
#include <algorithm>
#include <cstdlib>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <memory>
#include <map>
#include <mutex>
#include <optional>
#include <string>
#include <vector>
using namespace clash_battle_engine;
namespace {
enum class FileKind { Village, Composition, Actions };
struct UnlimitedTroop {
  int source_id{};
  std::string name;
  std::vector<int> levels;
  int selected_level{};
};
std::vector<UnlimitedTroop> available_unlimited_troops() {
  std::map<int,UnlimitedTroop> by_id;
  const auto& data=GameData::pinned();
  for (const auto& row:data.rows()) {
    if (row.source_table!="characters.csv" || !data.deployable(row.source_id,row.level)) continue;
    auto& troop=by_id[row.source_id];
    troop.source_id=row.source_id;
    troop.name=row.name;
    troop.levels.push_back(row.level);
  }
  std::vector<UnlimitedTroop> troops;
  for (auto& [_,troop]:by_id) {
    std::sort(troop.levels.begin(),troop.levels.end());
    troop.selected_level=troop.levels.front();
    troops.push_back(std::move(troop));
  }
  return troops;
}
struct DialogResult { FileKind kind; std::string path; std::string error; bool canceled{}; };
struct DialogQueue { std::mutex mutex; std::vector<DialogResult> results; };
struct DialogRequest { std::shared_ptr<DialogQueue> queue; FileKind kind; };
void SDLCALL on_file_selected(void* userdata,const char* const* paths,int) {
  std::unique_ptr<DialogRequest> request(static_cast<DialogRequest*>(userdata));
  DialogResult result{request->kind};
  if (!paths) {
    const char* detail=SDL_GetError();
    result.error=detail && detail[0]?detail:"file dialog failed";
  }
  else if (!paths[0]) result.canceled=true;
  else result.path=paths[0];
  std::lock_guard lock(request->queue->mutex);
  request->queue->results.push_back(std::move(result));
}
void browse_json(SDL_Window* window,const std::shared_ptr<DialogQueue>& queue,FileKind kind) {
  static constexpr SDL_DialogFileFilter filters[]={{"JSON files","json"}};
  SDL_ShowOpenFileDialog(on_file_selected,new DialogRequest{queue,kind},window,filters,1,nullptr,false);
}
void set_path(char* buffer,std::size_t size,const std::string& path) {
  std::snprintf(buffer,size,"%s",path.c_str());
}
} // namespace
int main(int argc,char** argv) {
  bool smoke=false;
  bool start_unlimited=false;
  std::uint64_t smoke_ticks=0;
  std::string scenario_path,replay_path,screenshot_path,village_path,composition_path,actions_path;
  std::string files_config_path,selection_file_path;
  for (int i=1;i<argc;++i) {
    if (std::strcmp(argv[i],"--smoke-test")==0) smoke=true;
    else if (std::strcmp(argv[i],"--unlimited-troops")==0) start_unlimited=true;
    else if (std::strcmp(argv[i],"--smoke-ticks")==0 && i+1<argc) {
      char* end=nullptr;
      smoke_ticks=std::strtoull(argv[++i],&end,10);
      if (!end || *end!='\0' || smoke_ticks>10000) {
        std::fprintf(stderr,"--smoke-ticks requires a count from 0 to 10000\n"); return 2;
      }
      smoke=true;
    }
    else if (std::strcmp(argv[i],"--screenshot")==0 && i+1<argc) { screenshot_path=argv[++i]; smoke=true; }
    else if (std::strcmp(argv[i],"--scenario")==0 && i+1<argc) scenario_path=argv[++i];
    else if (std::strcmp(argv[i],"--replay")==0 && i+1<argc) replay_path=argv[++i];
    else if (std::strcmp(argv[i],"--village")==0 && i+1<argc) village_path=argv[++i];
    else if (std::strcmp(argv[i],"--composition")==0 && i+1<argc) composition_path=argv[++i];
    else if (std::strcmp(argv[i],"--actions")==0 && i+1<argc) actions_path=argv[++i];
    else if (std::strcmp(argv[i],"--files-config")==0 && i+1<argc) files_config_path=argv[++i];
    else if (std::strcmp(argv[i],"--selection-file")==0 && i+1<argc) selection_file_path=argv[++i];
    else { std::fprintf(stderr,"unknown option: %s\n",argv[i]); return 2; }
  }
  if ((!scenario_path.empty() && !village_path.empty()) ||
      (!replay_path.empty() && (!village_path.empty() || !composition_path.empty() || !actions_path.empty()))) {
    std::fprintf(stderr,"choose either scenario/replay or Village/Composition/Actions inputs\n"); return 2;
  }
  Scenario scenario;
  std::string error;
  if (!scenario_path.empty() && !load_scenario(scenario_path,scenario,error)) {
    std::fprintf(stderr,"scenario: %s\n",error.c_str()); return 2;
  }
  viewer::InputSession inputs(scenario);
  if (!village_path.empty() && !inputs.load_village_file(village_path,error)) {
    std::fprintf(stderr,"Village: %s\n",error.c_str()); return 2;
  }
  if (!composition_path.empty() && !inputs.load_composition_file(composition_path,error)) {
    std::fprintf(stderr,"Composition: %s\n",error.c_str()); return 2;
  }
  if (!replay_path.empty() && !inputs.load_replay_file(replay_path,error)) {
    std::fprintf(stderr,"replay: %s\n",error.c_str()); return 2;
  }
  if (!SDL_Init(SDL_INIT_VIDEO)) { std::fprintf(stderr,"SDL init: %s\n",SDL_GetError()); return 1; }
  const auto project_root=std::filesystem::path(CLASH_BATTLE_ENGINE_ASSET_DIR).parent_path();
  const auto config_path=files_config_path.empty()
    ?project_root/"config"/"viewer-files.json"
    :std::filesystem::absolute(std::filesystem::path(files_config_path));
  viewer::FileCatalogConfig catalog_config=viewer::fallback_file_catalog(project_root);
  std::vector<std::string> startup_notes;
  if (!viewer::load_file_catalog(config_path,catalog_config,error))
    startup_notes.push_back("File catalog: "+error+"; using built-in defaults");
  std::filesystem::path last_files_path;
  if (!selection_file_path.empty()) last_files_path=std::filesystem::absolute(selection_file_path);
  else if (char* preference_directory=SDL_GetPrefPath("Clash Battle Engine","Viewer")) {
    last_files_path=std::filesystem::u8path(preference_directory)/"last-files.json";
    SDL_free(preference_directory);
  } else startup_notes.push_back(std::string("Cannot locate Viewer preferences: ")+SDL_GetError());
  viewer::LastFiles remembered;
  if (!last_files_path.empty() && !viewer::load_last_files(last_files_path,remembered,error) && !error.empty())
    startup_notes.push_back("Saved file selection: "+error+"; using defaults");
  if (scenario_path.empty() && replay_path.empty()) {
    auto restore=[&](FileKind kind,const std::filesystem::path& last,const std::filesystem::path& fallback) {
      std::filesystem::path previous;
      for (const auto& candidate:{last,fallback}) {
        if (candidate.empty() || candidate==previous) continue;
        previous=candidate;
        std::string load_error;
        const bool loaded=kind==FileKind::Village
          ?inputs.load_village_file(candidate.string(),load_error)
          :inputs.load_composition_file(candidate.string(),load_error);
        if (loaded) return candidate.string();
        startup_notes.push_back(std::string(kind==FileKind::Village?"Village":"Composition")+
          " unavailable: "+candidate.string()+" ("+load_error+")");
      }
      return std::string{};
    };
    if (village_path.empty()) village_path=restore(FileKind::Village,remembered.village,catalog_config.default_village);
    if (composition_path.empty()) composition_path=restore(FileKind::Composition,remembered.composition,catalog_config.default_composition);
  }
  if (!actions_path.empty() && !inputs.load_actions_file(actions_path,error)) {
    std::fprintf(stderr,"Actions: %s\n",error.c_str()); SDL_Quit(); return 2;
  }
  auto village_catalog=viewer::scan_catalog(catalog_config.village_directories,true);
  auto composition_catalog=viewer::scan_catalog(catalog_config.composition_directories,false);
  auto add_loaded_to_catalog=[&](FileKind kind,const std::string& path) {
    if (path.empty() || kind==FileKind::Actions) return;
    auto& entries=kind==FileKind::Village?village_catalog:composition_catalog;
    const auto normalized=std::filesystem::path(path).lexically_normal();
    if (std::none_of(entries.begin(),entries.end(),[&](const auto& item){return item.path==normalized;}))
      entries.push_back({normalized,normalized.filename().string()+"  (loaded file)"});
  };
  add_loaded_to_catalog(FileKind::Village,inputs.village_file());
  add_loaded_to_catalog(FileKind::Composition,inputs.composition_file());
  auto remember_loaded=[&]() -> std::string {
    if (smoke || last_files_path.empty()) return {};
    const auto absolute_if_loaded=[](const std::string& path) {
      return path.empty()?std::filesystem::path{}:std::filesystem::absolute(std::filesystem::path(path));
    };
    const viewer::LastFiles current{absolute_if_loaded(inputs.village_file()),
      absolute_if_loaded(inputs.composition_file())};
    std::string save_error;
    if (!viewer::save_last_files(last_files_path,current,save_error))
      return "Could not remember loaded files: "+save_error;
    return {};
  };
  if (scenario_path.empty() && replay_path.empty() &&
      (!inputs.village_file().empty() || !inputs.composition_file().empty())) {
    if (const auto warning=remember_loaded();!warning.empty()) startup_notes.push_back(warning);
  }
  auto& bridge=inputs.bridge();
  for (std::uint64_t tick=0;tick<smoke_ticks && bridge.state().result()==Result::Active;++tick) bridge.step();
  SDL_Window* window=SDL_CreateWindow("Clash Battle Engine",1480,900,SDL_WINDOW_RESIZABLE);
  SDL_Renderer* renderer=window?SDL_CreateRenderer(window,nullptr):nullptr;
  if (!renderer) {
    std::fprintf(stderr,"SDL renderer: %s\n",SDL_GetError());
    if (window) SDL_DestroyWindow(window);
    SDL_Quit(); return 1;
  }
  viewer::SpriteAtlas sprites(renderer,CLASH_BATTLE_ENGINE_ASSET_DIR);
  SDL_SetWindowMinimumSize(window,1120,650);
  IMGUI_CHECKVERSION(); ImGui::CreateContext();
  const char* windows_dir=std::getenv("WINDIR");
  const auto system_font=windows_dir
    ? std::filesystem::path(windows_dir)/"Fonts"/"segoeui.ttf"
    : std::filesystem::path{};
  ImFont* ui_font=nullptr;
  if (!system_font.empty() && std::filesystem::exists(system_font))
    ui_font=ImGui::GetIO().Fonts->AddFontFromFileTTF(system_font.string().c_str(),16.0f);
  if (!ui_font) {
    ImFontConfig font_config;
    font_config.SizePixels=16.0f;
    ImGui::GetIO().Fonts->AddFontDefault(&font_config);
  }
  auto& style=ImGui::GetStyle();
  style.WindowPadding=ImVec2(14.0f,14.0f);
  style.ItemSpacing=ImVec2(8.0f,9.0f);
  style.FramePadding=ImVec2(7.0f,5.0f);
  style.WindowRounding=7.0f;
  style.FrameRounding=4.0f;
  ImGui_ImplSDL3_InitForSDLRenderer(window,renderer);
  ImGui_ImplSDLRenderer3_Init(renderer);
  bool running=true;
  int frames=0,window_width=1480,window_height=900,exit_code=0;
  auto previous=SDL_GetTicks();
  char replay_file[512]="replays/session.json";
  char village_file[512]="",composition_file[512]="",actions_file[512]="";
  set_path(village_file,sizeof(village_file),village_path);
  set_path(composition_file,sizeof(composition_file),composition_path);
  set_path(actions_file,sizeof(actions_file),actions_path);
  auto dialog_queue=std::make_shared<DialogQueue>();
  bool dialog_open=false;
  std::optional<GridCell> selected_cell;
  std::optional<GridCell> hovered_cell;
  int selected_troop=0;
  int selected_unlimited=0;
  int troop_mode=start_unlimited?1:0; // 0: Composition, 1: Unlimited
  auto unlimited_troops=available_unlimited_troops();
  auto building_options=viewer::available_building_tests();
  int selected_building=0;
  int selected_building_level=0;
  std::string input_feedback;
  for (const auto& note:startup_notes) {
    if (!input_feedback.empty()) input_feedback+='\n';
    input_feedback+=note;
  }
  bool input_failed=!startup_notes.empty();
  auto load_file=[&](FileKind kind,const std::string& path) {
    const char* label=kind==FileKind::Village?"Village":kind==FileKind::Composition?"Composition":"Actions";
    if (path.empty()) { input_feedback=std::string(label)+" path is empty"; input_failed=true; return; }
    std::string load_error;
    bool loaded=false;
    if (kind==FileKind::Village) loaded=inputs.load_village_file(path,load_error);
    else if (kind==FileKind::Composition) loaded=inputs.load_composition_file(path,load_error);
    else loaded=inputs.load_actions_file(path,load_error);
    input_failed=!loaded;
    if (!loaded) { input_feedback=std::string(label)+": "+load_error; return; }
    if (kind==FileKind::Village) set_path(village_file,sizeof(village_file),path);
    else if (kind==FileKind::Composition) {
      set_path(composition_file,sizeof(composition_file),path); selected_troop=0;
    } else set_path(actions_file,sizeof(actions_file),path);
    selected_cell.reset(); error.clear();
    input_feedback=std::string(label)+" loaded";
    if (kind!=FileKind::Actions) {
      add_loaded_to_catalog(kind,path);
      if (const auto warning=remember_loaded();!warning.empty()) {
        input_feedback+="; "+warning;
        input_failed=true;
      }
    }
  };
  auto generate_building_test=[&]() {
    if (building_options.empty()) {
      input_feedback="No buildings are currently supported by Core";
      input_failed=true; return;
    }
    const auto& option=building_options[static_cast<std::size_t>(selected_building)];
    const int level=option.levels[static_cast<std::size_t>(selected_building_level)];
    if (!inputs.start_building_test(option.source_id,level,error)) {
      input_feedback="Building test: "+error; input_failed=true; return;
    }
    selected_cell.reset(); selected_troop=0;
    if (inputs.composition().empty()) troop_mode=1;
    input_feedback="Testing "+option.name+" level "+std::to_string(level)+" at the board center";
    input_failed=false; error.clear();
  };
  auto rescan_catalogs=[&]() {
    viewer::FileCatalogConfig refreshed=viewer::fallback_file_catalog(project_root);
    std::string scan_error;
    if (!viewer::load_file_catalog(config_path,refreshed,scan_error)) {
      input_feedback="File catalog: "+scan_error+"; keeping current folders";
      input_failed=true;
      return;
    }
    catalog_config=std::move(refreshed);
    village_catalog=viewer::scan_catalog(catalog_config.village_directories,true);
    composition_catalog=viewer::scan_catalog(catalog_config.composition_directories,false);
    add_loaded_to_catalog(FileKind::Village,inputs.village_file());
    add_loaded_to_catalog(FileKind::Composition,inputs.composition_file());
    input_feedback="Found "+std::to_string(village_catalog.size())+" villages and "+
      std::to_string(composition_catalog.size())+" compositions";
    input_failed=false;
  };
  while (running) {
    SDL_GetWindowSize(window,&window_width,&window_height);
    SDL_SetRenderLogicalPresentation(renderer,window_width,window_height,SDL_LOGICAL_PRESENTATION_STRETCH);
    SDL_Event event;
    while (SDL_PollEvent(&event)) {
      ImGui_ImplSDL3_ProcessEvent(&event);
      if (event.type==SDL_EVENT_QUIT) running=false;
      if (event.type==SDL_EVENT_MOUSE_MOTION) {
        SDL_Event board_event=event;
        SDL_ConvertEventToRenderCoordinates(renderer,&board_event);
        const auto viewport=viewer::BoardViewport::for_window(window_width,window_height);
        hovered_cell=viewport.cell_at(board_event.motion.x,board_event.motion.y,bridge.state().board());
      }
      if (event.type==SDL_EVENT_MOUSE_BUTTON_DOWN &&
          (event.button.button==SDL_BUTTON_LEFT || event.button.button==SDL_BUTTON_RIGHT)) {
        SDL_Event board_event=event;
        SDL_ConvertEventToRenderCoordinates(renderer,&board_event);
        const auto viewport=viewer::BoardViewport::for_window(window_width,window_height);
        const auto cell=viewport.cell_at(board_event.button.x,board_event.button.y,bridge.state().board());
        if (cell) {
          selected_cell=cell;
          const bool troop_selected=troop_mode==1?!unlimited_troops.empty():!inputs.composition().empty();
          if (event.button.button==SDL_BUTTON_LEFT && !bridge.replay_loaded() &&
              bridge.state().result()==Result::Active && troop_selected) {
            const int source_id=troop_mode==1
              ?unlimited_troops[static_cast<std::size_t>(selected_unlimited)].source_id
              :inputs.composition()[static_cast<std::size_t>(selected_troop)].source_id;
            const int level=troop_mode==1
              ?unlimited_troops[static_cast<std::size_t>(selected_unlimited)].selected_level
              :inputs.composition()[static_cast<std::size_t>(selected_troop)].level;
            if (!bridge.state().can_deploy_at(*cell)) {
              input_feedback="Deploy at least one tile away from every building";
              input_failed=true;
            } else if ((troop_mode==1
              ?bridge.deploy_unlimited_next_tick(source_id,level,*cell,error)
              :inputs.deploy_next_tick(source_id,level,*cell,error))) {
              bridge.set_paused(false);
              selected_cell.reset();
              input_feedback="Troop queued for the next 16 ms tick";
              input_failed=false;
            } else { input_feedback=error; input_failed=true; }
          }
        }
      }
    }
    std::vector<DialogResult> selected_files;
    {
      std::lock_guard lock(dialog_queue->mutex);
      selected_files.swap(dialog_queue->results);
    }
    for (const auto& selected:selected_files) {
      dialog_open=false;
      if (!selected.error.empty()) {
        input_feedback="File selector: "+selected.error; input_failed=true;
      } else if (!selected.canceled) load_file(selected.kind,selected.path);
    }
    const auto now=SDL_GetTicks();
    bridge.present_elapsed(now-previous);
    previous=now;
    ImGui_ImplSDLRenderer3_NewFrame();
    ImGui_ImplSDL3_NewFrame();
    ImGui::NewFrame();
    const auto viewport=viewer::BoardViewport::for_window(window_width,window_height);
    auto* overlay=ImGui::GetForegroundDrawList();
    overlay->AddText(ImVec2(viewport.x,viewport.y-25.0f),IM_COL32(231,239,230,255),"Battlefield");
    constexpr float left_width=260.0f,right_width=300.0f,margin=16.0f;
    constexpr ImGuiWindowFlags panel_flags=ImGuiWindowFlags_NoDecoration | ImGuiWindowFlags_NoMove
      | ImGuiWindowFlags_NoResize | ImGuiWindowFlags_NoSavedSettings;
    ImGui::SetNextWindowPos(ImVec2(margin,margin),ImGuiCond_Always);
    ImGui::SetNextWindowSize(ImVec2(left_width,static_cast<float>(window_height)-2.0f*margin),ImGuiCond_Always);
    ImGui::SetNextWindowBgAlpha(0.96f);
    ImGui::Begin("Troop composition",nullptr,panel_flags);
    ImGui::TextUnformatted("Troop composition");
    ImGui::Separator();
    ImGui::Text("Composition JSON (%llu found)",
      static_cast<unsigned long long>(composition_catalog.size()));
    const auto composition_preview=inputs.composition_file().empty()
      ?std::string("Select a composition")
      :std::filesystem::path(inputs.composition_file()).filename().string();
    ImGui::SetNextItemWidth(-1.0f);
    if (ImGui::BeginCombo("##composition_catalog",composition_preview.c_str())) {
      if (composition_catalog.empty()) ImGui::TextDisabled("No compatible files found");
      for (const auto& item:composition_catalog) {
        ImGui::PushID(item.path.string().c_str());
        const bool selected=item.path==std::filesystem::path(inputs.composition_file()).lexically_normal();
        if (ImGui::Selectable(item.label.c_str(),selected)) load_file(FileKind::Composition,item.path.string());
        if (ImGui::IsItemHovered()) ImGui::SetTooltip("%s",item.path.string().c_str());
        ImGui::PopID();
      }
      ImGui::EndCombo();
    }
    ImGui::SetNextItemWidth(-1.0f);
    ImGui::InputText("##composition_file",composition_file,sizeof(composition_file));
    if (ImGui::Button("Browse...##composition",ImVec2(106.0f,0.0f)) && !dialog_open) {
      browse_json(window,dialog_queue,FileKind::Composition); dialog_open=true;
    }
    ImGui::SameLine();
    if (ImGui::Button("Load##composition",ImVec2(80.0f,0.0f)))
      load_file(FileKind::Composition,composition_file);
    if (inputs.composition_file().empty()) ImGui::TextDisabled("No composition loaded");
    else ImGui::TextWrapped("Loaded: %s",inputs.composition_file().c_str());
    ImGui::Spacing();
    ImGui::Separator();
    ImGui::TextUnformatted("Troop mode");
    ImGui::RadioButton("Composition",&troop_mode,0);
    ImGui::SameLine();
    ImGui::RadioButton("Unlimited",&troop_mode,1);
    ImGui::Separator();
    const auto& units=inputs.composition();
    if (troop_mode==1) {
      ImGui::TextWrapped("Choose any Core-supported troop and level. Deployments have no quantity limit.");
      for (int index=0;index<static_cast<int>(unlimited_troops.size());++index) {
        auto& troop=unlimited_troops[static_cast<std::size_t>(index)];
        ImGui::PushID(troop.source_id);
        EntityState icon_entity;
        icon_entity.kind=EntityKind::Troop;
        icon_entity.source_id=troop.source_id;
        icon_entity.level=troop.selected_level;
        if (const auto* sprite=sprites.get(icon_entity)) {
          float texture_width=0.0f,texture_height=0.0f;
          SDL_GetTextureSize(sprite->texture,&texture_width,&texture_height);
          ImGui::Image(static_cast<ImTextureID>(reinterpret_cast<std::uintptr_t>(sprite->texture)),
            ImVec2(32.0f,32.0f),
            ImVec2(sprite->crop.x/texture_width,sprite->crop.y/texture_height),
            ImVec2((sprite->crop.x+sprite->crop.w)/texture_width,
              (sprite->crop.y+sprite->crop.h)/texture_height));
          ImGui::SameLine();
        }
        const auto label=troop.name+" L"+std::to_string(troop.selected_level);
        if (ImGui::Selectable(label.c_str(),selected_unlimited==index)) selected_unlimited=index;
        ImGui::Text("Level %d  (%d-%d)",troop.selected_level,troop.levels.front(),troop.levels.back());
        ImGui::SetNextItemWidth(-1.0f);
        int chosen_level=troop.selected_level;
        if (ImGui::SliderInt("##level",&chosen_level,troop.levels.front(),troop.levels.back())) {
          const auto next=std::lower_bound(troop.levels.begin(),troop.levels.end(),chosen_level);
          troop.selected_level=next==troop.levels.end()?troop.levels.back():*next;
          selected_unlimited=index;
        }
        ImGui::Separator();
        ImGui::PopID();
      }
      if (unlimited_troops.empty()) ImGui::TextDisabled("No troop levels are implemented in Core");
      else {
        const auto& troop=unlimited_troops[static_cast<std::size_t>(selected_unlimited)];
        ImGui::Text("Selected: %s L%d",troop.name.c_str(),troop.selected_level);
        ImGui::TextUnformatted("Quantity: unlimited");
      }
      if (bridge.replay_loaded()) ImGui::TextDisabled("Deployment is fixed during replay");
    } else if (units.empty()) ImGui::TextWrapped("Choose a Composition JSON to see available troops.");
    else {
      ImGui::TextWrapped("Choose a troop, then left-click any valid board tile to deploy. Right-click to inspect.");
      ImGui::TextUnformatted("Troops in composition");
      for (int index=0;index<static_cast<int>(units.size());++index) {
        const auto& unit=units[static_cast<std::size_t>(index)];
        const auto* row=GameData::pinned().find(unit.source_id,unit.level);
        const auto remaining=inputs.remaining_count(unit.source_id,unit.level);
        EntityState icon_entity;
        icon_entity.kind=EntityKind::Troop;
        icon_entity.source_id=unit.source_id;
        icon_entity.level=unit.level;
        if (const auto* sprite=sprites.get(icon_entity)) {
          float texture_width=0.0f,texture_height=0.0f;
          SDL_GetTextureSize(sprite->texture,&texture_width,&texture_height);
          ImGui::Image(static_cast<ImTextureID>(reinterpret_cast<std::uintptr_t>(sprite->texture)),
            ImVec2(36.0f,36.0f),
            ImVec2(sprite->crop.x/texture_width,sprite->crop.y/texture_height),
            ImVec2((sprite->crop.x+sprite->crop.w)/texture_width,
              (sprite->crop.y+sprite->crop.h)/texture_height));
          ImGui::SameLine();
        }
        char label[160];
        std::snprintf(label,sizeof(label),"%s L%d  x%llu (%llu left)##unit%d",
          row?row->name.c_str():"Unknown",unit.level,
          static_cast<unsigned long long>(unit.count),static_cast<unsigned long long>(remaining),index);
        if (ImGui::Selectable(label,selected_troop==index)) selected_troop=index;
      }
      if (selected_troop>=static_cast<int>(units.size())) selected_troop=0;
      ImGui::Separator();
      const auto& selected=units[static_cast<std::size_t>(selected_troop)];
      const auto* row=GameData::pinned().find(selected.source_id,selected.level);
      ImGui::Text("Selected: %s L%d",row?row->name.c_str():"Unknown",selected.level);
      ImGui::Text("Remaining: %llu",static_cast<unsigned long long>(
        inputs.remaining_count(selected.source_id,selected.level)));
      ImGui::TextDisabled("Click deployment starts playback; the troop appears next tick.");
      if (bridge.replay_loaded()) ImGui::TextDisabled("Deployment is fixed during replay");
    }
    ImGui::End();

    ImGui::SetNextWindowPos(ImVec2(static_cast<float>(window_width)-right_width-margin,margin),ImGuiCond_Always);
    ImGui::SetNextWindowSize(ImVec2(right_width,static_cast<float>(window_height)-2.0f*margin),ImGuiCond_Always);
    ImGui::SetNextWindowBgAlpha(0.96f);
    ImGui::Begin("Simulation controls",nullptr,panel_flags);
    const auto& state=bridge.state();
    ImGui::TextUnformatted("Simulation");
    ImGui::Separator();
    if (ImGui::Button("Load sample battle",ImVec2(-1.0f,0.0f))) {
      const auto sample_dir=std::filesystem::path(CLASH_BATTLE_ENGINE_ASSET_DIR).parent_path()/
        "tests"/"fixtures"/"replay-inputs";
      const auto village=(sample_dir/"village.json").string();
      const auto composition=(sample_dir/"composition.json").string();
      const auto actions=(sample_dir/"actions.json").string();
      Scenario checked_scenario;
      std::vector<CompositionUnit> checked_units;
      std::vector<Command> checked_commands;
      if (!load_replay_inputs(village,composition,actions,checked_scenario,checked_units,checked_commands,error)) {
        input_feedback="Sample battle: "+error; input_failed=true;
      } else {
        load_file(FileKind::Village,village);
        if (!input_failed) load_file(FileKind::Composition,composition);
        if (!input_failed) load_file(FileKind::Actions,actions);
        if (!input_failed) {
          selected_troop=0; selected_cell.reset(); bridge.set_paused(false);
          input_feedback="Sample replay loaded and playing";
        }
      }
    }
    if (!input_feedback.empty()) {
      ImGui::PushStyleColor(ImGuiCol_Text,input_failed?ImVec4(1.0f,0.45f,0.4f,1.0f):ImVec4(0.55f,0.9f,0.6f,1.0f));
      ImGui::TextWrapped("%s",input_feedback.c_str());
      ImGui::PopStyleColor();
    }
    const auto remaining_ms=std::max<Milliseconds>(0,state.scenario().duration_ms-state.time_ms());
    const auto remaining_seconds=(remaining_ms+999)/1000;
    ImGui::Text("Remaining %lld:%02lld  |  elapsed %lld ms",
      static_cast<long long>(remaining_seconds/60),
      static_cast<long long>(remaining_seconds%60),
      static_cast<long long>(state.time_ms()));
    ImGui::ProgressBar(static_cast<float>(state.time_ms())/
      static_cast<float>(state.scenario().duration_ms),ImVec2(-1.0f,0.0f));
    ImGui::Text("16 ms tick  |  %s",result_name(state.result()));
    const auto active_troops=std::count_if(state.entities().begin(),state.entities().end(),
      [](const EntityState& entity){ return entity.kind==EntityKind::Troop && entity.alive; });
    const auto queued_troops=std::count_if(state.commands().begin(),state.commands().end(),
      [&](const Command& command){ return command.type==CommandType::DeployTroop && command.effective_at_ms>state.time_ms(); });
    ImGui::Text("Troops on board: %llu  |  queued: %llu",
      static_cast<unsigned long long>(active_troops),static_cast<unsigned long long>(queued_troops));
    if (ImGui::Button(bridge.paused()?"Play":"Pause",ImVec2(80.0f,0.0f)))
      bridge.set_paused(!bridge.paused());
    ImGui::SameLine();
    if (ImGui::Button("Step",ImVec2(80.0f,0.0f))) bridge.step();
    ImGui::SameLine();
    if (ImGui::Button("Reset",ImVec2(80.0f,0.0f))) bridge.reset();
    int speed=bridge.speed();
    if (speed==8) ImGui::TextUnformatted("Playback speed  Instant");
    else ImGui::Text("Playback speed  %dx",1 << (speed-1));
    ImGui::SetNextItemWidth(-1.0f);
    if (ImGui::SliderInt("##speed",&speed,1,8,speed==8?"Instant":"%d")) bridge.set_speed(speed);
    if (const auto outcome=state.outcome()) {
      ImGui::Separator();
      ImGui::Text("Outcome: %d stars  |  %.2f%% destroyed",outcome->stars,outcome->destruction_percentage);
      ImGui::Text("Surviving troops: %llu  |  camp: %lld",
        static_cast<unsigned long long>(outcome->remaining_troop_count),
        static_cast<long long>(outcome->remaining_camp_space));
      ImGui::Text("HP-weighted camp: %.4f",outcome->remaining_weighted_camp_value);
      if (outcome->remaining_weighted_camp_ratio)
        ImGui::Text("Army value ratio: %.4f",*outcome->remaining_weighted_camp_ratio);
      else ImGui::TextDisabled("Army value ratio: unavailable (no initial army)");
      if (outcome->time_remaining_on_full_destruction_ms)
        ImGui::Text("Time left at 100%%: %.3f s",
          static_cast<double>(*outcome->time_remaining_on_full_destruction_ms)/1000.0);
      if (ImGui::TreeNode("Survivors by troop type")) {
        for (const auto& type:outcome->remaining_troops_by_type)
          ImGui::Text("%s (#%d): %llu",type.name.c_str(),type.source_id,
            static_cast<unsigned long long>(type.count));
        ImGui::TreePop();
      }
    }
    if (ImGui::Button("New scenario",ImVec2(-1.0f,0.0f))) {
      inputs.new_scenario(); selected_cell.reset(); selected_troop=0;
      error.clear(); input_feedback="New scenario"; input_failed=false;
    }
    ImGui::Spacing();
    ImGui::Separator();
    ImGui::TextUnformatted("Building Test Mode");
    ImGui::TextDisabled(inputs.building_test_active()?"Active: centered test building":"Normal village mode");
    ImGui::TextWrapped("One building at the center. Changing the choice restarts an active test.");
    bool test_selection_changed=false;
    if (building_options.empty()) ImGui::TextDisabled("No supported buildings");
    else {
      const auto& current=building_options[static_cast<std::size_t>(selected_building)];
      ImGui::SetNextItemWidth(-1.0f);
      if (ImGui::BeginCombo("##test_building",current.name.c_str())) {
        for (int index=0;index<static_cast<int>(building_options.size());++index) {
          const auto& option=building_options[static_cast<std::size_t>(index)];
          if (ImGui::Selectable(option.name.c_str(),selected_building==index)) {
            selected_building=index; selected_building_level=0; test_selection_changed=true;
          }
        }
        ImGui::EndCombo();
      }
      const auto& selected=building_options[static_cast<std::size_t>(selected_building)];
      ImGui::SetNextItemWidth(-1.0f);
      const auto level_label="Level "+std::to_string(selected.levels[static_cast<std::size_t>(selected_building_level)]);
      if (ImGui::BeginCombo("##test_building_level",level_label.c_str())) {
        for (int index=0;index<static_cast<int>(selected.levels.size());++index) {
          const auto label="Level "+std::to_string(selected.levels[static_cast<std::size_t>(index)]);
          if (ImGui::Selectable(label.c_str(),selected_building_level==index)) {
            selected_building_level=index; test_selection_changed=true;
          }
        }
        ImGui::EndCombo();
      }
      const auto* test_row=GameData::pinned().find(selected.source_id,
        selected.levels[static_cast<std::size_t>(selected_building_level)]);
      ImGui::Text("HP %lld  |  %lld x %lld tiles",
        static_cast<long long>(GameData::pinned().numeric(*test_row,"Hitpoints")),
        static_cast<long long>(GameData::pinned().numeric(*test_row,"Width")),
        static_cast<long long>(GameData::pinned().numeric(*test_row,"Height")));
      const auto source_dps=GameData::pinned().numeric(*test_row,"DPS");
      if (source_dps>0) ImGui::Text("Source DPS %lld  |  period %lld ms",
        static_cast<long long>(source_dps),
        static_cast<long long>(GameData::pinned().numeric(*test_row,"AttackSpeed")));
      else ImGui::TextDisabled("Passive at this supported level");
      if (selected.source_id==1000001)
        ImGui::TextDisabled("TH 12-17 weapon levels unavailable; TH18 omits Guardian");
      ImGui::TextDisabled("Source ID %d  |  center (%lld, %lld)",selected.source_id,
        static_cast<long long>((state.board().width()-GameData::pinned().numeric(*test_row,"Width"))/2),
        static_cast<long long>((state.board().height()-GameData::pinned().numeric(*test_row,"Height"))/2));
      if (test_selection_changed && inputs.building_test_active()) generate_building_test();
      if (ImGui::Button(inputs.building_test_active()?"Regenerate test village":"Generate test village",
          ImVec2(-1.0f,0.0f))) generate_building_test();
    }
    if (inputs.building_test_active() &&
        ImGui::Button(inputs.village_file().empty()?"Return to normal board":"Restore loaded village",
          ImVec2(-1.0f,0.0f))) {
      if (inputs.restore_loaded_village(error)) {
        selected_cell.reset(); selected_troop=0;
        input_feedback=inputs.village_file().empty()?"Returned to normal board":"Loaded village restored";
        input_failed=false; error.clear();
      } else { input_feedback="Restore village: "+error; input_failed=true; }
    }
    ImGui::Spacing();
    ImGui::Text("Village JSON (%llu found)",
      static_cast<unsigned long long>(village_catalog.size()));
    ImGui::Separator();
    const auto village_preview=inputs.village_file().empty()
      ?std::string("Select a village")
      :std::filesystem::path(inputs.village_file()).filename().string();
    ImGui::SetNextItemWidth(-1.0f);
    if (ImGui::BeginCombo("##village_catalog",village_preview.c_str())) {
      if (village_catalog.empty()) ImGui::TextDisabled("No compatible files found");
      for (const auto& item:village_catalog) {
        ImGui::PushID(item.path.string().c_str());
        const bool selected=item.path==std::filesystem::path(inputs.village_file()).lexically_normal();
        if (ImGui::Selectable(item.label.c_str(),selected)) load_file(FileKind::Village,item.path.string());
        if (ImGui::IsItemHovered()) ImGui::SetTooltip("%s",item.path.string().c_str());
        ImGui::PopID();
      }
      ImGui::EndCombo();
    }
    ImGui::SetNextItemWidth(-1.0f);
    ImGui::InputText("##village_file",village_file,sizeof(village_file));
    if (ImGui::Button("Browse...##village",ImVec2(106.0f,0.0f)) && !dialog_open) {
      browse_json(window,dialog_queue,FileKind::Village); dialog_open=true;
    }
    ImGui::SameLine();
    if (ImGui::Button("Load##village",ImVec2(80.0f,0.0f))) load_file(FileKind::Village,village_file);
    if (inputs.village_file().empty()) ImGui::TextDisabled("No Village file loaded");
    else ImGui::TextWrapped(inputs.building_test_active()?"Saved normal Village: %s":"Loaded: %s",
      inputs.village_file().c_str());
    if (ImGui::Button("Rescan configured folders",ImVec2(-1.0f,0.0f))) rescan_catalogs();
    if (ImGui::IsItemHovered()) ImGui::SetTooltip("%s",config_path.string().c_str());
    ImGui::Spacing();
    ImGui::TextUnformatted("Board");
    ImGui::Separator();
    ImGui::Text("%d x %d tiles",state.board().width(),state.board().height());
    ImGui::Text("%d x %d build area",state.board().width()-2*kHomeVillageDeploymentBorderTiles,
      state.board().height()-2*kHomeVillageDeploymentBorderTiles);
    if (selected_cell) {
      ImGui::Text("Cell (%d, %d)",selected_cell->x,selected_cell->y);
      ImGui::TextUnformatted(state.board().buildable(*selected_cell)?"Build area":"Border");
      bool found_entity=false;
      for (const auto& entity:state.entities()) {
        if (!entity.alive) continue;
        const bool within=entity.kind==EntityKind::Structure
          ? selected_cell->x>=entity.cell.x && selected_cell->x<entity.cell.x+entity.width &&
            selected_cell->y>=entity.cell.y && selected_cell->y<entity.cell.y+entity.height
          : entity.cell==*selected_cell;
        if (!within) continue;
        const auto* source=GameData::pinned().find(entity.source_id,entity.level);
        ImGui::Text("%s L%d  HP %.2f",source?source->name.c_str():"Unknown",entity.level,
          static_cast<double>(entity.hp_fixed100)/100.0);
        found_entity=true;
      }
      if (!found_entity) ImGui::TextDisabled("No active entity in this tile");
    } else ImGui::TextUnformatted("Click a tile to inspect it");
    if (ImGui::CollapsingHeader("Entities")) {
      for (const auto& entity:state.entities()) {
        const auto* source=GameData::pinned().find(entity.source_id,entity.level);
        ImGui::Text("#%llu  %s L%d  HP %.2f  %s",
          static_cast<unsigned long long>(entity.id),source?source->name.c_str():"Unknown",entity.level,
          static_cast<double>(entity.hp_fixed100)/100.0,entity.alive?"active":"destroyed");
      }
    }
    if (ImGui::CollapsingHeader("Commands")) {
      if (ImGui::Button("Wait next tick")) bridge.wait_next_tick(error);
      if (ImGui::Button("End battle")) bridge.end_next_tick(error);
    }
    ImGui::Spacing();
    ImGui::TextUnformatted("Actions JSON");
    ImGui::Separator();
    ImGui::SetNextItemWidth(-1.0f);
    ImGui::InputText("##actions_file",actions_file,sizeof(actions_file));
    if (ImGui::Button("Choose...##actions",ImVec2(106.0f,0.0f)) && !dialog_open) {
      browse_json(window,dialog_queue,FileKind::Actions); dialog_open=true;
    }
    ImGui::SameLine();
    if (ImGui::Button("Load##actions",ImVec2(80.0f,0.0f))) load_file(FileKind::Actions,actions_file);
    if (inputs.actions_file().empty()) ImGui::TextDisabled("No Actions file loaded");
    else ImGui::TextWrapped("Loaded: %s",inputs.actions_file().c_str());
    ImGui::Spacing();
    ImGui::TextUnformatted("Replay file");
    ImGui::Separator();
    ImGui::SetNextItemWidth(-1.0f);
    ImGui::InputText("##replay_file",replay_file,sizeof(replay_file));
    if (ImGui::Button("Save",ImVec2(90.0f,0.0f))) {
      const auto parent=std::filesystem::path(replay_file).parent_path();
      std::error_code filesystem_error;
      if (!parent.empty()) std::filesystem::create_directories(parent,filesystem_error);
      if (filesystem_error) error=filesystem_error.message();
      else save_replay(replay_file,state.scenario(),bridge.commands_for_save(),error);
    }
    ImGui::SameLine();
    if (ImGui::Button("Load",ImVec2(90.0f,0.0f))) {
      if (inputs.load_replay_file(replay_file,error)) { selected_cell.reset(); selected_troop=0; }
    }
    if (bridge.replay_loaded()) ImGui::TextUnformatted("Replay loaded; press Play or Step");
    if (!error.empty()) ImGui::TextWrapped("%s",error.c_str());
    if (ImGui::CollapsingHeader("Diagnostics")) {
      ImGui::Text("Ruleset: %s",state.scenario().ruleset.c_str());
      ImGui::Text("State hash: %llu",static_cast<unsigned long long>(state.state_hash()));
      if (ImGui::TreeNode("Event log")) {
        for (const auto& entry:state.events())
          ImGui::Text("%lld ms  #%llu  %s",static_cast<long long>(entry.time_ms),
            static_cast<unsigned long long>(entry.sequence),entry.detail.c_str());
        ImGui::TreePop();
      }
    }
    ImGui::End();
    ImGui::Render();
    SDL_SetRenderDrawColor(renderer,20,29,30,255);
    SDL_RenderClear(renderer);
    const bool troop_available=troop_mode==1
      ?!unlimited_troops.empty()
      :(!inputs.composition().empty() &&
        inputs.remaining_count(inputs.composition()[static_cast<std::size_t>(selected_troop)].source_id,
          inputs.composition()[static_cast<std::size_t>(selected_troop)].level)>0);
    const bool can_hover_deploy=hovered_cell && !bridge.replay_loaded() &&
      state.result()==Result::Active && troop_available;
    viewer::draw_board(renderer,state.board(),viewport,selected_cell,
      can_hover_deploy?hovered_cell:std::nullopt,
      can_hover_deploy && state.can_deploy_at(*hovered_cell));
    viewer::draw_combat(renderer,state,viewport,sprites);
    ImGui_ImplSDLRenderer3_RenderDrawData(ImGui::GetDrawData(),renderer);
    if (!screenshot_path.empty() && frames==0) {
      SDL_Surface* screenshot=SDL_RenderReadPixels(renderer,nullptr);
      if (!screenshot || !SDL_SaveBMP(screenshot,screenshot_path.c_str())) {
        std::fprintf(stderr,"screenshot: %s\n",SDL_GetError());
        if (screenshot) SDL_DestroySurface(screenshot);
        exit_code=1;
        break;
      }
      SDL_DestroySurface(screenshot);
    }
    SDL_RenderPresent(renderer);
    if (smoke && !sprites.all_loaded()) { exit_code=1; running=false; }
    if (smoke && ++frames>=1) running=false;
  }
  ImGui_ImplSDLRenderer3_Shutdown();
  ImGui_ImplSDL3_Shutdown();
  ImGui::DestroyContext();
  sprites.release();
  SDL_DestroyRenderer(renderer);
  SDL_DestroyWindow(window);
  SDL_Quit();
  return exit_code;
}
