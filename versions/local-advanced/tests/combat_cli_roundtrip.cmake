set(replay "${output}/combat-roundtrip-replay.json")
set(snapshot "${output}/combat-roundtrip-snapshot.json")
execute_process(COMMAND "${exe}" simulate "${scenario}" --deploy 4000000:1:1:20:16 --until 1600 --save-replay "${replay}" --save-snapshot "${snapshot}"
  RESULT_VARIABLE first_result OUTPUT_VARIABLE first_output ERROR_VARIABLE first_error)
if(NOT first_result EQUAL 0)
  message(FATAL_ERROR "combat simulate failed: ${first_error}")
endif()
execute_process(COMMAND "${exe}" replay "${replay}"
  RESULT_VARIABLE replay_result OUTPUT_VARIABLE replay_output ERROR_VARIABLE replay_error)
execute_process(COMMAND "${exe}" resume "${scenario}" "${snapshot}"
  RESULT_VARIABLE resume_result OUTPUT_VARIABLE resume_output ERROR_VARIABLE resume_error)
if(NOT replay_result EQUAL 0 OR NOT resume_result EQUAL 0 OR NOT replay_output STREQUAL resume_output)
  message(FATAL_ERROR "combat replay and restored snapshot differ: ${replay_error} ${resume_error}")
endif()
string(FIND "${first_output}" "\"hp_fixed100\":39100" first_hit)
string(FIND "${replay_output}" "\"time_ms\":8000" finished)
if(first_hit EQUAL -1 OR finished EQUAL -1)
  message(FATAL_ERROR "combat round trip lost the level-1 hit or duration")
endif()
