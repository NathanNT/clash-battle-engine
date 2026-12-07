#pragma once
#include "clash_battle_engine/core.hpp"
#include "../core/detail/json_reader.hpp"
#include <algorithm>
#include <cctype>
#include <filesystem>
#include <set>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace clash_battle_engine::viewer {
struct FileCatalogConfig {
  std::filesystem::path default_village;
  std::filesystem::path default_composition;
  std::vector<std::filesystem::path> village_directories;
  std::vector<std::filesystem::path> composition_directories;
};
struct LastFiles {
  std::filesystem::path village;
  std::filesystem::path composition;
};
struct CatalogEntry {
  std::filesystem::path path;
  std::string label;
};
inline std::filesystem::path resolve_catalog_path(const std::filesystem::path& base,const std::string& value) {
  const auto path=std::filesystem::u8path(value);
  return (path.is_absolute()?path:base/path).lexically_normal();
}
inline FileCatalogConfig fallback_file_catalog(const std::filesystem::path& project_root) {
  const auto fixtures=project_root/"tests"/"fixtures"/"replay-inputs";
  return {fixtures/"village.json",fixtures/"composition.json",{fixtures},{fixtures}};
}
inline bool load_file_catalog(const std::filesystem::path& path,FileCatalogConfig& config,std::string& error) {
  try {
    std::string contents;
    if (!load_text(path.string(),contents,error)) return false;
    const auto root=json::parse(contents);
    root.keys({"format_version","default_village","default_composition",
      "village_directories","composition_directories"});
    if (root.at("format_version").integer()!=1) throw std::runtime_error("unsupported viewer file catalog format");
    FileCatalogConfig parsed;
    const auto base=path.parent_path();
    parsed.default_village=resolve_catalog_path(base,root.at("default_village").string());
    parsed.default_composition=resolve_catalog_path(base,root.at("default_composition").string());
    auto read_directories=[&](const char* key,std::vector<std::filesystem::path>& output) {
      const auto& list=root.at(key);
      if (list.type!=json::Value::Type::Array) throw std::runtime_error(std::string(key)+" must be an array");
      for (const auto& item:list.array) output.push_back(resolve_catalog_path(base,item.string()));
    };
    read_directories("village_directories",parsed.village_directories);
    read_directories("composition_directories",parsed.composition_directories);
    config=std::move(parsed); error.clear(); return true;
  } catch (const std::exception& failure) { error=failure.what(); return false; }
}
inline bool load_last_files(const std::filesystem::path& path,LastFiles& files,std::string& error) {
  try {
    if (!std::filesystem::exists(path)) { error.clear(); return false; }
    std::string contents;
    if (!load_text(path.string(),contents,error)) return false;
    const auto root=json::parse(contents);
    root.keys({"format_version","village","composition"});
    if (root.at("format_version").integer()!=1) throw std::runtime_error("unsupported saved Viewer selection");
    LastFiles parsed;
    const auto village=root.at("village").string();
    const auto composition=root.at("composition").string();
    if (!village.empty()) parsed.village=std::filesystem::u8path(village);
    if (!composition.empty()) parsed.composition=std::filesystem::u8path(composition);
    files=std::move(parsed); error.clear(); return true;
  } catch (const std::exception& failure) { error=failure.what(); return false; }
}
inline bool save_last_files(const std::filesystem::path& path,const LastFiles& files,std::string& error) {
  if (path.empty()) { error="Viewer preference path is unavailable"; return false; }
  json::Value root;
  root.type=json::Value::Type::Object;
  json::Value version;
  version.type=json::Value::Type::Number; version.scalar="1";
  root.object.emplace("format_version",std::move(version));
  auto add_path=[&](const char* key,const std::filesystem::path& value) {
    json::Value item;
    item.type=json::Value::Type::String;
    item.scalar=value.empty()?std::string{}:value.string();
    root.object.emplace(key,std::move(item));
  };
  add_path("village",files.village);
  add_path("composition",files.composition);
  std::error_code filesystem_error;
  if (!path.parent_path().empty())
    std::filesystem::create_directories(path.parent_path(),filesystem_error);
  if (filesystem_error) { error=filesystem_error.message(); return false; }
  return save_text(path.string(),json::stringify(root)+"\n",error);
}
inline std::vector<CatalogEntry> scan_catalog(const std::vector<std::filesystem::path>& directories,bool village) {
  std::vector<CatalogEntry> found;
  std::set<std::filesystem::path> visited;
  for (const auto& directory:directories) {
    std::error_code error;
    std::filesystem::recursive_directory_iterator iter(directory,
      std::filesystem::directory_options::skip_permission_denied,error),end;
    if (error) continue;
    while (iter!=end) {
      const auto path=iter->path().lexically_normal();
      const bool regular=iter->is_regular_file(error);
      if (!error && regular && visited.insert(path).second) {
        auto extension=path.extension().string();
        std::transform(extension.begin(),extension.end(),extension.begin(),
          [](unsigned char ch){ return static_cast<char>(std::tolower(ch)); });
        if (extension==".json") {
          std::string contents,validation_error;
          if (load_text(path.string(),contents,validation_error)) {
            bool compatible=false;
            if (village) {
              Scenario scenario;
              compatible=parse_village(contents,scenario,validation_error);
            } else {
              std::vector<CompositionUnit> units;
              compatible=parse_composition(contents,units,validation_error);
            }
            if (compatible) found.push_back({path,path.filename().string()+"  ("+path.parent_path().filename().string()+")"});
          }
        }
      }
      error.clear();
      iter.increment(error);
      if (error) break;
    }
  }
  std::sort(found.begin(),found.end(),[](const CatalogEntry& left,const CatalogEntry& right) {
    return left.label==right.label?left.path.string()<right.path.string():left.label<right.label;
  });
  return found;
}
} // namespace clash_battle_engine::viewer
