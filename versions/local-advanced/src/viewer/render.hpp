#pragma once
#include "board_layout.hpp"
#include "sprite_assets.hpp"
#include <SDL3/SDL.h>
#include <SDL3_image/SDL_image.h>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <filesystem>
#include <map>
#include <optional>
#include <string>
namespace clash_battle_engine::viewer {
inline void draw_board(SDL_Renderer* renderer,const Board& board,const BoardViewport& viewport,
                       const std::optional<GridCell>& selected,
                       const std::optional<GridCell>& hovered={},bool hover_deployable=false) {
  const float tile=viewport.side/static_cast<float>(board.width());
  const SDL_FRect ground{viewport.x,viewport.y,viewport.side,viewport.side};
  SDL_SetRenderDrawBlendMode(renderer,SDL_BLENDMODE_BLEND);
  SDL_SetRenderDrawColor(renderer,29,45,39,255);
  SDL_RenderFillRect(renderer,&ground);
  constexpr float border=static_cast<float>(kHomeVillageDeploymentBorderTiles);
  const SDL_FRect build_area{
    viewport.x+tile*border,viewport.y+tile*border,
    viewport.side-2.0f*tile*border,viewport.side-2.0f*tile*border
  };
  SDL_SetRenderDrawColor(renderer,55,81,60,255);
  SDL_RenderFillRect(renderer,&build_area);
  for (int i=0;i<=board.width();++i) {
    const bool major=i%5==0;
    SDL_SetRenderDrawColor(renderer,144,174,145,major?75:38);
    const float x=viewport.x+tile*static_cast<float>(i);
    SDL_RenderLine(renderer,x,viewport.y,x,viewport.y+viewport.side);
  }
  for (int i=0;i<=board.height();++i) {
    const bool major=i%5==0;
    SDL_SetRenderDrawColor(renderer,144,174,145,major?75:38);
    const float y=viewport.y+tile*static_cast<float>(i);
    SDL_RenderLine(renderer,viewport.x,y,viewport.x+viewport.side,y);
  }
  SDL_SetRenderDrawColor(renderer,165,199,164,190);
  SDL_RenderRect(renderer,&ground);
  SDL_SetRenderDrawColor(renderer,186,214,157,160);
  SDL_RenderRect(renderer,&build_area);
  if (selected && board.contains(*selected)) {
    const SDL_FRect cell{
      viewport.x+tile*static_cast<float>(selected->x),
      viewport.y+tile*static_cast<float>(selected->y),tile,tile
    };
    SDL_SetRenderDrawColor(renderer,255,218,95,90);
    SDL_RenderFillRect(renderer,&cell);
    SDL_SetRenderDrawColor(renderer,255,218,95,255);
    SDL_RenderRect(renderer,&cell);
  }
  if (hovered && board.contains(*hovered)) {
    const SDL_FRect cell{
      viewport.x+tile*static_cast<float>(hovered->x),
      viewport.y+tile*static_cast<float>(hovered->y),tile,tile
    };
    if (hover_deployable) SDL_SetRenderDrawColor(renderer,92,225,145,125);
    else SDL_SetRenderDrawColor(renderer,247,106,91,150);
    SDL_RenderFillRect(renderer,&cell);
    if (hover_deployable) SDL_SetRenderDrawColor(renderer,92,225,145,255);
    else SDL_SetRenderDrawColor(renderer,247,106,91,255);
    SDL_RenderRect(renderer,&cell);
  }
}
class SpriteAtlas {
 public:
  struct Sprite {
    SDL_Texture* texture{};
    SDL_FRect crop{};
  };
  SpriteAtlas(SDL_Renderer* renderer,std::filesystem::path asset_root)
    : renderer_(renderer),asset_root_(std::move(asset_root)) {}
  ~SpriteAtlas() { release(); }
  SpriteAtlas(const SpriteAtlas&)=delete;
  SpriteAtlas& operator=(const SpriteAtlas&)=delete;
  bool all_loaded() const { return all_loaded_; }
  void release() {
    for (auto& [path,sprite]:textures_) if (sprite.texture) SDL_DestroyTexture(sprite.texture);
    textures_.clear();
  }
  const Sprite* get(const EntityState& entity) { return get_path(sprite_path(entity,asset_root_)); }
  const Sprite* get(const ProjectileState& projectile) { return get_path(sprite_path(projectile,asset_root_)); }
 private:
  const Sprite* get_path(const std::filesystem::path& path) {
    if (path.empty()) { all_loaded_=false; return nullptr; }
    const auto key=path.string();
    if (auto found=textures_.find(key);found!=textures_.end()) return found->second.texture?&found->second:nullptr;
    Sprite sprite;
    SDL_Surface* loaded=IMG_Load(key.c_str());
    SDL_Surface* rgba=loaded?SDL_ConvertSurface(loaded,SDL_PIXELFORMAT_RGBA32):nullptr;
    if (loaded) SDL_DestroySurface(loaded);
    if (rgba) {
      int left=rgba->w,top=rgba->h,right=0,bottom=0;
      const auto* pixels=static_cast<const std::uint8_t*>(rgba->pixels);
      for (int y=0;y<rgba->h;++y) {
        const auto* row=pixels+static_cast<std::size_t>(y)*static_cast<std::size_t>(rgba->pitch);
        for (int x=0;x<rgba->w;++x) {
          if (row[static_cast<std::size_t>(x)*4+3]<=8) continue;
          left=std::min(left,x); top=std::min(top,y);
          right=std::max(right,x+1); bottom=std::max(bottom,y+1);
        }
      }
      if (left==rgba->w) { left=0; top=0; right=rgba->w; bottom=rgba->h; }
      sprite.crop={static_cast<float>(left),static_cast<float>(top),
        static_cast<float>(right-left),static_cast<float>(bottom-top)};
      sprite.texture=SDL_CreateTextureFromSurface(renderer_,rgba);
      SDL_DestroySurface(rgba);
    }
    if (!sprite.texture) {
      all_loaded_=false;
      std::fprintf(stderr,"viewer sprite %s: %s\n",key.c_str(),SDL_GetError());
    } else SDL_SetTextureScaleMode(sprite.texture,SDL_SCALEMODE_LINEAR);
    auto [inserted,_]=textures_.emplace(key,sprite);
    return inserted->second.texture?&inserted->second:nullptr;
  }
  SDL_Renderer* renderer_{};
  std::filesystem::path asset_root_;
  std::map<std::string,Sprite> textures_;
  bool all_loaded_{true};
};

inline void draw_hp(SDL_Renderer* renderer,const EntityState& entity,float x,float y,float width) {
  const auto* row=GameData::pinned().find(entity.source_id,entity.level);
  if (!row) return;
  const auto maximum=GameData::pinned().numeric(*row,"Hitpoints")*100;
  if (maximum<=0 || entity.hp_fixed100>=maximum) return;
  const float ratio=std::clamp(static_cast<float>(entity.hp_fixed100)/static_cast<float>(maximum),0.0f,1.0f);
  const SDL_FRect track{x,y,width,4.0f};
  const SDL_FRect fill{x,y,width*ratio,4.0f};
  SDL_SetRenderDrawColor(renderer,25,27,29,230); SDL_RenderFillRect(renderer,&track);
  SDL_SetRenderDrawColor(renderer,112,217,101,255); SDL_RenderFillRect(renderer,&fill);
}

inline void draw_town_hall_beams(SDL_Renderer* renderer,const BattleState& state,
                                const BoardViewport& viewport,float tile) {
  constexpr Milliseconds visible_ms=112;
  const auto now=state.time_ms();
  const auto find_entity=[&](std::uint64_t id) -> const EntityState* {
    for (const auto& entity:state.entities()) if (entity.id==id) return &entity;
    return nullptr;
  };
  for (auto it=state.events().rbegin();it!=state.events().rend();++it) {
    if (it->time_ms>now) continue;
    const auto age=now-it->time_ms;
    if (age>visible_ms) break;
    if (it->type!=EventType::Launched || it->target_id==0 ||
        it->detail.find(" beam")==std::string::npos) continue;
    const auto* source=find_entity(it->entity_id);
    const auto* target=find_entity(it->target_id);
    if (!source || !target || source->source_id!=1000001 ||
        source->level<12 || source->level>16) continue;
    const bool tesla=source->level==12;
    const float start_x=viewport.x+tile*(source->cell.x+source->width*0.5f);
    const float start_y=viewport.y+tile*(source->cell.y+source->height*0.45f);
    const float end_x=viewport.x+tile*static_cast<float>(target->x_native)/512.0f;
    const float end_y=viewport.y+tile*static_cast<float>(target->y_native)/512.0f;
    const float dx=end_x-start_x,dy=end_y-start_y;
    const float length=std::hypot(dx,dy);
    if (length<1.0f) continue;
    const float normal_x=-dy/length,normal_y=dx/length;
    const auto alpha=static_cast<Uint8>(160+95*(visible_ms-age)/visible_ms);
    if (tesla) {
      constexpr int segments=9;
      const float amplitude=std::clamp(tile*0.19f,2.0f,8.0f);
      float previous_x=start_x,previous_y=start_y;
      const int phase=static_cast<int>((it->time_ms/kTickMs+it->target_id)%2);
      for (int segment=1;segment<=segments;++segment) {
        const float fraction=static_cast<float>(segment)/segments;
        const float offset=segment==segments?0.0f:
          ((segment+phase)%2?amplitude:-amplitude);
        const float next_x=start_x+dx*fraction+normal_x*offset;
        const float next_y=start_y+dy*fraction+normal_y*offset;
        SDL_SetRenderDrawColor(renderer,40,145,255,alpha/2);
        SDL_RenderLine(renderer,previous_x+1.5f,previous_y+1.5f,next_x+1.5f,next_y+1.5f);
        SDL_SetRenderDrawColor(renderer,188,237,255,alpha);
        SDL_RenderLine(renderer,previous_x,previous_y,next_x,next_y);
        previous_x=next_x; previous_y=next_y;
      }
    } else {
      SDL_SetRenderDrawColor(renderer,244,80,108,alpha/3);
      for (int offset=-4;offset<=4;++offset)
        SDL_RenderLine(renderer,start_x+normal_x*offset,start_y+normal_y*offset,
                       end_x+normal_x*offset,end_y+normal_y*offset);
      SDL_SetRenderDrawColor(renderer,255,135,118,alpha);
      for (int offset=-2;offset<=2;++offset)
        SDL_RenderLine(renderer,start_x+normal_x*offset,start_y+normal_y*offset,
                       end_x+normal_x*offset,end_y+normal_y*offset);
      SDL_SetRenderDrawColor(renderer,255,221,172,alpha);
      SDL_RenderLine(renderer,start_x,start_y,end_x,end_y);
    }
    const float impact_radius=std::clamp(tile*0.12f,2.0f,5.0f);
    const SDL_FRect impact{end_x-impact_radius,end_y-impact_radius,
                           impact_radius*2.0f,impact_radius*2.0f};
    SDL_SetRenderDrawColor(renderer,tesla?183:255,tesla?235:198,
                           tesla?255:150,alpha);
    SDL_RenderFillRect(renderer,&impact);
  }
}

inline void draw_combat(SDL_Renderer* renderer,const BattleState& state,const BoardViewport& viewport,
                        SpriteAtlas& sprites) {
  const float tile=viewport.side/static_cast<float>(state.board().width());
  SDL_SetRenderDrawBlendMode(renderer,SDL_BLENDMODE_BLEND);
  for (const auto& effect:state.area_effects()) {
    const float x=viewport.x+tile*static_cast<float>(effect.x_native)/512.0f;
    const float y=viewport.y+tile*static_cast<float>(effect.y_native)/512.0f;
    const float radius=tile*static_cast<float>(effect.radius_native)/512.0f;
    SDL_SetRenderDrawColor(renderer,effect.damage_per_pulse_fixed100>0?219:122,
                           effect.damage_per_pulse_fixed100>0?115:183,117,160);
    constexpr int segments=32;
    constexpr double two_pi=6.28318530717958647692;
    for (int segment=0;segment<segments;++segment) {
      const double first=two_pi*segment/segments;
      const double second=two_pi*(segment+1)/segments;
      SDL_RenderLine(renderer,x+radius*static_cast<float>(std::cos(first)),
                      y+radius*static_cast<float>(std::sin(first)),
                      x+radius*static_cast<float>(std::cos(second)),
                      y+radius*static_cast<float>(std::sin(second)));
    }
  }
  for (const auto& entity:state.entities()) {
    if (!entity.alive || entity.kind!=EntityKind::Structure) continue;
    const SDL_FRect footprint{viewport.x+tile*static_cast<float>(entity.cell.x),
      viewport.y+tile*static_cast<float>(entity.cell.y),
      tile*static_cast<float>(entity.width),tile*static_cast<float>(entity.height)};
    const bool wall=entity.source_id==1000010;
    const bool active_hall=entity.source_id==1000001 && entity.level>=12 &&
                           entity.level<=17 && entity.weapon_activated;
    if (active_hall) {
      const SDL_FRect aura{footprint.x-4.0f,footprint.y-4.0f,
                           footprint.w+8.0f,footprint.h+8.0f};
      SDL_SetRenderDrawColor(renderer,entity.level==12?55:230,
                             entity.level==12?154:76,entity.level==12?246:103,75);
      SDL_RenderFillRect(renderer,&aura);
    }
    const SDL_Color ground=wall?SDL_Color{94,100,106,255}
      :active_hall?(entity.level==12?SDL_Color{26,63,89,190}:SDL_Color{80,38,54,190})
      :SDL_Color{39,31,25,140};
    SDL_SetRenderDrawColor(renderer,ground.r,ground.g,ground.b,ground.a);
    SDL_RenderFillRect(renderer,&footprint);
    const SDL_Color edge=wall?SDL_Color{177,185,194,200}
      :active_hall?(entity.level==12?SDL_Color{135,210,255,245}:SDL_Color{255,170,106,245})
      :SDL_Color{242,193,120,200};
    SDL_SetRenderDrawColor(renderer,edge.r,edge.g,edge.b,edge.a);
    SDL_RenderRect(renderer,&footprint);
    if (!wall) {
      if (const auto* sprite=sprites.get(entity)) {
        const float width=std::max(footprint.w,footprint.h)*0.84f;
        const float height=width*sprite->crop.h/sprite->crop.w;
        const SDL_FRect image{footprint.x+(footprint.w-width)*0.5f,
          footprint.y+footprint.h-height+tile*0.16f,width,height};
        SDL_RenderTexture(renderer,sprite->texture,&sprite->crop,&image);
      }
    }
    if (active_hall) {
      SDL_SetRenderDrawColor(renderer,entity.level==12?130:255,
                             entity.level==12?211:180,entity.level==12?255:124,220);
      SDL_RenderRect(renderer,&footprint);
    }
    draw_hp(renderer,entity,footprint.x,footprint.y-6.0f,footprint.w);
  }
  for (const auto& entity:state.entities()) {
    if (!entity.alive || entity.kind!=EntityKind::Troop) continue;
    const float x=viewport.x+tile*static_cast<float>(entity.x_native)/512.0f;
    const float y=viewport.y+tile*static_cast<float>(entity.y_native)/512.0f;
    const float width=std::max(14.0f,tile*1.05f);
    const SDL_FRect base{x-tile*0.28f,y+tile*0.18f,tile*0.56f,tile*0.20f};
    SDL_SetRenderDrawColor(renderer,38,125,209,190);
    SDL_RenderFillRect(renderer,&base);
    if (const auto* sprite=sprites.get(entity)) {
      const float height=width*sprite->crop.h/sprite->crop.w;
      const SDL_FRect image{x-width*0.5f,y+tile*0.28f-height,width,height};
      SDL_RenderTexture(renderer,sprite->texture,&sprite->crop,&image);
    } else {
      const SDL_FRect marker{x-6.0f,y-6.0f,12.0f,12.0f};
      SDL_SetRenderDrawColor(renderer,104,181,232,255);
      SDL_RenderFillRect(renderer,&marker);
    }
    draw_hp(renderer,entity,x-width*0.4f,y-width*0.65f,width*0.8f);
  }
  draw_town_hall_beams(renderer,state,viewport,tile);
  for (const auto& projectile:state.projectiles()) {
    const float x=viewport.x+tile*static_cast<float>(projectile.x_native)/512.0f;
    const float y=viewport.y+tile*static_cast<float>(projectile.y_native)/512.0f;
    if (const auto* sprite=sprites.get(projectile)) {
      const float longest=std::clamp(tile*0.72f,7.0f,14.0f);
      const float scale=longest/std::max(sprite->crop.w,sprite->crop.h);
      const float width=sprite->crop.w*scale,height=sprite->crop.h*scale;
      const SDL_FRect image{x-width*0.5f,y-height*0.5f,width,height};
      const double dx=static_cast<double>(projectile.target_x_native-projectile.x_native);
      const double dy=static_cast<double>(projectile.target_y_native-projectile.y_native);
      const double angle=std::atan2(dy,dx)*180.0/3.14159265358979323846+90.0;
      SDL_RenderTextureRotated(renderer,sprite->texture,&sprite->crop,&image,angle,nullptr,SDL_FLIP_NONE);
    } else {
      const float dx=static_cast<float>(projectile.target_x_native-projectile.x_native);
      const float dy=static_cast<float>(projectile.target_y_native-projectile.y_native);
      const float length=std::hypot(dx,dy);
      const float tail=std::clamp(tile*0.5f,5.0f,11.0f);
      const float back_x=length>0.0f?x-dx/length*tail:x;
      const float back_y=length>0.0f?y-dy/length*tail:y;
      SDL_SetRenderDrawColor(renderer,255,172,61,135);
      SDL_RenderLine(renderer,back_x-1.0f,back_y-1.0f,x-1.0f,y-1.0f);
      SDL_SetRenderDrawColor(renderer,255,237,151,255);
      SDL_RenderLine(renderer,back_x,back_y,x,y);
      const SDL_FRect tip{x-2.5f,y-2.5f,5.0f,5.0f};
      SDL_RenderFillRect(renderer,&tip);
    }
  }
}
} // namespace clash_battle_engine::viewer
