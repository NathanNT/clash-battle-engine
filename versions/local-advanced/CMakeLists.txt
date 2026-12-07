cmake_minimum_required(VERSION 3.23)
project(ClashBattleEngine VERSION 0.2.0 LANGUAGES CXX)
if(MSVC)
  add_compile_options(/FS)
  set(CMAKE_MSVC_DEBUG_INFORMATION_FORMAT "$<$<CONFIG:Debug,RelWithDebInfo>:Embedded>")
endif()
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
option(CLASH_BATTLE_ENGINE_BUILD_VIEWER "Build the SDL3/ImGui viewer" ON)
option(CLASH_BATTLE_ENGINE_BUILD_PYTHON "Build the Python adapter" OFF)
option(CLASH_BATTLE_ENGINE_BUILD_TESTS "Build infrastructure tests" ON)
add_library(clash_battle_engine_core STATIC
  src/core/combat.cpp
  src/core/core.cpp
  src/core/detail/json_reader.cpp
  src/core/game_data.cpp
  src/core/movement.cpp
  src/core/replay_inputs.cpp
  src/core/scenario_io.cpp
  src/core/snapshot.cpp)
target_include_directories(clash_battle_engine_core PUBLIC $<BUILD_INTERFACE:${CMAKE_CURRENT_SOURCE_DIR}/include>)
set_target_properties(clash_battle_engine_core PROPERTIES POSITION_INDEPENDENT_CODE ON)
if(MSVC)
  target_compile_options(clash_battle_engine_core PRIVATE /W4 /permissive-)
else()
  target_compile_options(clash_battle_engine_core PRIVATE -Wall -Wextra -Wpedantic)
endif()
add_executable(clash_battle_engine src/cli/main.cpp)
target_link_libraries(clash_battle_engine PRIVATE clash_battle_engine_core)
if(CLASH_BATTLE_ENGINE_BUILD_TESTS)
  enable_testing()
  find_package(Python3 COMPONENTS Interpreter REQUIRED)
  add_test(NAME clash_battle_engine_game_database_import
    COMMAND ${Python3_EXECUTABLE} ${CMAKE_CURRENT_SOURCE_DIR}/tests/test_game_database_import.py)
  add_test(NAME clash_battle_engine_pinned_combat_source
    COMMAND ${Python3_EXECUTABLE} ${CMAKE_CURRENT_SOURCE_DIR}/tools/generate_combat_source.py --check)
  add_test(NAME clash_battle_engine_projectile_sprites
    COMMAND ${Python3_EXECUTABLE} ${CMAKE_CURRENT_SOURCE_DIR}/tools/import_projectile_sprites.py --check)
  add_executable(clash_battle_engine_tests tests/engine_tests.cpp)
  target_link_libraries(clash_battle_engine_tests PRIVATE clash_battle_engine_core)
  add_test(NAME clash_battle_engine_tests COMMAND clash_battle_engine_tests)
  add_executable(clash_battle_engine_combat_tests tests/combat_tests.cpp)
  target_link_libraries(clash_battle_engine_combat_tests PRIVATE clash_battle_engine_core)
  add_test(NAME clash_battle_engine_combat_tests COMMAND clash_battle_engine_combat_tests)
  add_executable(clash_battle_engine_replay_inputs_tests tests/replay_inputs_tests.cpp)
  target_link_libraries(clash_battle_engine_replay_inputs_tests PRIVATE clash_battle_engine_core)
  add_test(NAME clash_battle_engine_replay_inputs_tests COMMAND clash_battle_engine_replay_inputs_tests
    ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/replay-inputs/village.json
    ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/replay-inputs/composition.json
    ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/replay-inputs/actions.json)
  add_test(NAME clash_battle_engine_default_cli COMMAND clash_battle_engine simulate ${CMAKE_CURRENT_SOURCE_DIR}/scenarios/default.json --until 1600)
  add_test(NAME clash_battle_engine_unsupported_schema COMMAND clash_battle_engine validate ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/unsupported-schema.json)
  set_tests_properties(clash_battle_engine_unsupported_schema PROPERTIES WILL_FAIL TRUE)
  add_executable(clash_battle_engine_viewer_bridge_tests tests/viewer_bridge_tests.cpp)
  target_include_directories(clash_battle_engine_viewer_bridge_tests PRIVATE ${CMAKE_CURRENT_SOURCE_DIR}/src/viewer)
  target_compile_definitions(clash_battle_engine_viewer_bridge_tests PRIVATE CLASH_BATTLE_ENGINE_ASSET_DIR="${CMAKE_CURRENT_SOURCE_DIR}/assets")
  target_link_libraries(clash_battle_engine_viewer_bridge_tests PRIVATE clash_battle_engine_core)
  add_test(NAME clash_battle_engine_viewer_bridge_tests COMMAND clash_battle_engine_viewer_bridge_tests)
  add_executable(clash_battle_engine_viewer_input_session_tests tests/viewer_input_session_tests.cpp)
  target_include_directories(clash_battle_engine_viewer_input_session_tests PRIVATE ${CMAKE_CURRENT_SOURCE_DIR}/src/viewer)
  target_link_libraries(clash_battle_engine_viewer_input_session_tests PRIVATE clash_battle_engine_core)
  add_test(NAME clash_battle_engine_viewer_input_session_tests COMMAND clash_battle_engine_viewer_input_session_tests
    ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/replay-inputs/village.json
    ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/replay-inputs/composition.json
    ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/replay-inputs/actions.json
    ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/replay-inputs/village-alt.json
    ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/replay-inputs/composition-alt.json
    ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/replay-inputs/malformed.json
    ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/replay-inputs/actions-alt.json)
  add_test(NAME clash_battle_engine_cli_roundtrip COMMAND ${CMAKE_COMMAND}
    -Dexe=$<TARGET_FILE:clash_battle_engine>
    -Dscenario=${CMAKE_CURRENT_SOURCE_DIR}/scenarios/default.json
    -Doutput=${CMAKE_CURRENT_BINARY_DIR}
    -P ${CMAKE_CURRENT_SOURCE_DIR}/tests/cli_roundtrip.cmake)
  add_test(NAME clash_battle_engine_combat_cli_roundtrip COMMAND ${CMAKE_COMMAND}
    -Dexe=$<TARGET_FILE:clash_battle_engine>
    -Dscenario=${CMAKE_CURRENT_SOURCE_DIR}/scenarios/combat-smoke.json
    -Doutput=${CMAKE_CURRENT_BINARY_DIR}
    -P ${CMAKE_CURRENT_SOURCE_DIR}/tests/combat_cli_roundtrip.cmake)
  add_test(NAME clash_battle_engine_replay_inputs_cli COMMAND ${CMAKE_COMMAND}
    -Dexe=$<TARGET_FILE:clash_battle_engine>
    -Dvillage=${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/replay-inputs/village.json
    -Dcomposition=${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/replay-inputs/composition.json
    -Dactions=${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/replay-inputs/actions.json
    -Doutput=${CMAKE_CURRENT_BINARY_DIR}
    -P ${CMAKE_CURRENT_SOURCE_DIR}/tests/replay_inputs_cli.cmake)
endif()
if(CLASH_BATTLE_ENGINE_BUILD_VIEWER)
  include(FetchContent)
  FetchContent_Declare(sdl3
    GIT_REPOSITORY https://github.com/libsdl-org/SDL.git
    GIT_TAG f6864924f76e1a0b4abaefc76ae2ed22b1a8916e
    GIT_SHALLOW TRUE)
  FetchContent_Declare(imgui_source
    GIT_REPOSITORY https://github.com/ocornut/imgui.git
    GIT_TAG f5befd2d29e66809cd1110a152e375a7f1981f06
    GIT_SHALLOW TRUE)
  # The existing viewer art has WebP payloads, including files named .png.
  # The pinned projectile renders are true PNGs; SDL_image's stb backend loads them.
  set(SDLIMAGE_VENDORED ON CACHE BOOL "" FORCE)
  set(SDLIMAGE_DEPS_SHARED OFF CACHE BOOL "" FORCE)
  foreach(format AVIF BMP GIF JPG JXL LBM PCX PNM QOI SVG TGA TIF XCF XPM XV)
    set(SDLIMAGE_${format} OFF CACHE BOOL "" FORCE)
  endforeach()
  set(SDLIMAGE_WEBP ON CACHE BOOL "" FORCE)
  set(SDLIMAGE_PNG ON CACHE BOOL "" FORCE)
  set(SDLIMAGE_PNG_LIBPNG OFF CACHE BOOL "" FORCE)
  set(SDLIMAGE_SAMPLES OFF CACHE BOOL "" FORCE)
  set(SDLIMAGE_TESTS OFF CACHE BOOL "" FORCE)
  FetchContent_Declare(sdl3_image
    GIT_REPOSITORY https://github.com/libsdl-org/SDL_image.git
    GIT_TAG 11154afb7855293159588b245b446a4ef09e574f
    GIT_SHALLOW TRUE)
  FetchContent_MakeAvailable(sdl3 imgui_source sdl3_image)
  add_library(clash_battle_engine_imgui STATIC
    ${imgui_source_SOURCE_DIR}/imgui.cpp
    ${imgui_source_SOURCE_DIR}/imgui_draw.cpp
    ${imgui_source_SOURCE_DIR}/imgui_tables.cpp
    ${imgui_source_SOURCE_DIR}/imgui_widgets.cpp
    ${imgui_source_SOURCE_DIR}/backends/imgui_impl_sdl3.cpp
    ${imgui_source_SOURCE_DIR}/backends/imgui_impl_sdlrenderer3.cpp)
  target_include_directories(clash_battle_engine_imgui PUBLIC ${imgui_source_SOURCE_DIR} ${imgui_source_SOURCE_DIR}/backends)
  target_link_libraries(clash_battle_engine_imgui PUBLIC SDL3::SDL3)
  add_executable(clash_battle_engine_viewer src/viewer/main.cpp)
  target_link_libraries(clash_battle_engine_viewer PRIVATE clash_battle_engine_core clash_battle_engine_imgui SDL3::SDL3 SDL3_image::SDL3_image)
  target_compile_definitions(clash_battle_engine_viewer PRIVATE CLASH_BATTLE_ENGINE_ASSET_DIR="${CMAKE_CURRENT_SOURCE_DIR}/assets")
  add_custom_command(TARGET clash_battle_engine_viewer POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy_if_different $<TARGET_FILE:SDL3::SDL3> $<TARGET_FILE_DIR:clash_battle_engine_viewer>
    COMMAND ${CMAKE_COMMAND} -E copy_if_different $<TARGET_FILE:SDL3_image::SDL3_image> $<TARGET_FILE_DIR:clash_battle_engine_viewer>)
  if(CLASH_BATTLE_ENGINE_BUILD_TESTS)
    add_test(NAME clash_battle_engine_viewer_startup COMMAND clash_battle_engine_viewer --smoke-test)
    set_tests_properties(clash_battle_engine_viewer_startup PROPERTIES ENVIRONMENT "SDL_VIDEODRIVER=dummy")
    add_test(NAME clash_battle_engine_viewer_combat_startup COMMAND clash_battle_engine_viewer
      --smoke-test --scenario ${CMAKE_CURRENT_SOURCE_DIR}/scenarios/combat-smoke.json)
    set_tests_properties(clash_battle_engine_viewer_combat_startup PROPERTIES ENVIRONMENT "SDL_VIDEODRIVER=dummy")
    add_test(NAME clash_battle_engine_viewer_json_startup COMMAND clash_battle_engine_viewer
      --smoke-test --smoke-ticks 1
      --village ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/replay-inputs/village.json
      --composition ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/replay-inputs/composition.json
      --actions ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/replay-inputs/actions.json)
    set_tests_properties(clash_battle_engine_viewer_json_startup PROPERTIES ENVIRONMENT "SDL_VIDEODRIVER=dummy")
    add_test(NAME clash_battle_engine_viewer_projectile_startup COMMAND clash_battle_engine_viewer
      --smoke-test --smoke-ticks 52
      --village ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/replay-inputs/village-projectile.json
      --composition ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/replay-inputs/composition-projectile.json
      --actions ${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures/replay-inputs/actions-projectile.json)
    set_tests_properties(clash_battle_engine_viewer_projectile_startup PROPERTIES ENVIRONMENT "SDL_VIDEODRIVER=dummy")
  endif()
endif()
if(CLASH_BATTLE_ENGINE_BUILD_PYTHON)
  set(PYBIND11_FINDPYTHON ON)
  find_package(pybind11 CONFIG REQUIRED)
  pybind11_add_module(_clash_battle_engine bindings/module.cpp)
  target_link_libraries(_clash_battle_engine PRIVATE clash_battle_engine_core)
endif()
