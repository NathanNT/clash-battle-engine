#pragma once
#include "clash_battle_engine/core.hpp"
#include <filesystem>
#include <string>

namespace clash_battle_engine::viewer {
// Visual identity is keyed by the same source ID used by Core. This mapping
// does not select combat data or imply that other archived art is supported.
inline std::filesystem::path sprite_relative_path(const EntityState& entity) {
  const char* category=nullptr;
  const char* slug=nullptr;
  if (entity.kind==EntityKind::Troop) {
    category="troops";
    switch (entity.source_id) {
      case 4000000: slug="barbarian"; break;
      case 4000001: slug="archer"; break;
      case 4000003: slug="giant"; break;
      case 4000005: slug="balloon"; break;
      case 4000006: slug="wizard"; break;
      default: return {};
    }
  } else {
    switch (entity.source_id) {
      case 1000001: return std::filesystem::path("images")/"home"/"town-hall"/"normal"/
        ("level-"+std::to_string(entity.level)+".png");
      case 1000008: category="defenses"; slug="cannon"; break;
      case 1000009: category="defenses"; slug="archer-tower"; break;
      default: return {};
    }
  }
  return std::filesystem::path("images")/"home"/category/slug/"normal"/
    ("level-"+std::to_string(entity.level)+".png");
}

inline std::filesystem::path sprite_path(const EntityState& entity,const std::filesystem::path& asset_root) {
  const auto relative=sprite_relative_path(entity);
  if (relative.empty()) return {};
  auto path=asset_root/relative;
  if (std::filesystem::exists(path)) return path;
  // The source art archive omits a few visual levels. Use the level-1 image
  // for display only; the entity's level and all combat data stay unchanged.
  path=path.parent_path()/"level-1.png";
  return std::filesystem::exists(path)?path:std::filesystem::path{};
}

inline std::filesystem::path sprite_path(const ProjectileState& projectile,const std::filesystem::path& asset_root) {
  if (projectile.source_name.empty() ||
      projectile.source_name.find_first_not_of("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_ -")
        !=std::string::npos) return {};
  const auto path=asset_root/"images"/"projectiles"/"18.600.5"/(projectile.source_name+".png");
  return std::filesystem::exists(path)?path:std::filesystem::path{};
}
} // namespace clash_battle_engine::viewer
