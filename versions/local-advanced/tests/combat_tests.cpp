#include "clash_battle_engine/core.hpp"
#include <array>
#include <cassert>
#include <cstdio>
#include <cstdlib>
#include <stdexcept>
#include <string>
#include <utility>
#undef assert
#define assert(condition) do { if (!(condition)) { std::fprintf(stderr, "combat assertion failed: %s at line %d\n", #condition, __LINE__); std::abort(); } } while (false)
using namespace clash_battle_engine;

static Scenario combat(std::vector<StructurePlacement> structures,Milliseconds duration=16000) {
  Scenario s; s.ruleset=kCombatRulesetId; s.duration_ms=duration; s.structures=std::move(structures); return s;
}
static const EntityState& by_id(const BattleState& battle,std::uint64_t id) {
  for (const auto& entity:battle.entities()) if (entity.id==id) return entity;
  std::abort();
}
static int events(const BattleState& battle,EventType type) {
  int count=0; for (const auto& event:battle.events()) if (event.type==type) ++count; return count;
}
int run_tests() {
  const auto& data=GameData::pinned();
  const auto* barbarian=data.find(4000000,1);
  const auto* archer=data.find(4000001,1);
  const auto* wizard=data.find(4000006,1);
  const auto* giant=data.find(4000003,1);
  const auto* balloon=data.find(4000005,1);
  const auto* cannon=data.find(1000008,1);
  const auto* tower=data.find(1000009,1);
  const auto* townhall=data.find(1000001,1);
  assert(barbarian && archer && wizard && giant && balloon && cannon && tower && townhall);
  assert(barbarian->source_table=="characters.csv" && barbarian->csv_row==3);
  assert(archer->csv_row==16 && wizard->csv_row==81 && giant->csv_row==30 && balloon->csv_row==68);
  assert(cannon->csv_row==282 && tower->csv_row==303 && townhall->csv_row==3);
  assert(data.numeric(*barbarian,"Hitpoints")==45 && data.numeric(*barbarian,"AttackSpeed")==1000);
  assert(data.numeric(*wizard,"DamageRadius")==30);
  assert(data.projectile(wizard->raw.at("Projectile"))->raw.at("DontTrackTarget")=="TRUE");
  assert(data.numeric(*data.find(4000000,13),"Hitpoints")==310);
  assert(data.numeric(*data.find(4000001,14),"DPS")==46);
  assert(data.find(4000006,14)->raw.at("Projectile").empty());
  assert(data.numeric(*data.find(1000008,21),"DPS")==160);
  assert(data.numeric(*data.find(1000009,21),"Hitpoints")==1800);
  const std::array<std::int64_t,18> town_hall_hp={400,800,1600,2000,2400,2800,3300,3900,
    4600,5500,6800,7500,8200,8900,9600,10000,10400,10800};
  const std::array<std::int64_t,19> wall_hp={100,200,400,800,1200,1800,2400,3000,
    3500,4000,5000,7000,8000,9000,10000,11000,12000,13000,14000};
  for (int level=1;level<=18;++level) {
    const auto* hall=data.find(1000001,level);
    assert(hall && hall->csv_row==level+2 &&
      data.numeric(*hall,"Hitpoints")==town_hall_hp[static_cast<std::size_t>(level-1)] &&
      data.numeric(*hall,"Width")==4 && data.numeric(*hall,"Height")==4);
  }
  assert(townhall->raw.at("SecondaryTargetingClass")=="Resource" &&
    townhall->raw.at("ActivatedCombatAddBuildingClass")=="Defense");
  const auto* resource_class=data.named_row("building_classes.csv","Resource",0);
  const auto* defense_class=data.named_row("building_classes.csv","Defense",0);
  assert(resource_class && resource_class->csv_row==3 &&
    resource_class->source_sha256=="1cf0037b3ff354433f9d4b1cf9aef4b86bc59b4b1b3870d86826eb4b1224834e");
  assert(defense_class && defense_class->csv_row==5 &&
    defense_class->source_sha256=="f90003f630629d1d918d4363566a08b74acc096c0373f98430df6c8a985c79c3");
  for (int level=12;level<=17;++level) {
    const auto* hall=data.find(1000001,level);
    assert(hall->raw.at("SecondaryTargetingClass").empty() &&
      hall->raw.at("ActivatedCombatAddBuildingClass").empty());
  }
  const std::array<std::string,6> hall_weapon_names={
    "Townhall12","Townhall13","Townhall14","Townhall15","Townhall16","Townhall17"};
  const std::array<int,6> hall_weapon_rows={3,5,6,8,22,23};
  const std::array<std::string,6> hall_weapon_dps={"140","220","280","300","300","40"};
  for (int index=0;index<6;++index) {
    const int hall_level=index+12;
    const auto* hall=data.find(1000001,hall_level);
    const auto* weapon=data.named_row("weapons.csv",hall_weapon_names[index],1);
    assert(hall && hall->raw.at("Weapon")==hall_weapon_names[index]);
    assert(hall->raw.at("CombatActivationDelay")=="500" &&
      hall->raw.at("ActivateCombatOnDamageTaken")== (hall_level<17?"1":"0") &&
      hall->raw.at("ActivateAfterSeconds")== (hall_level==17?"1":"0"));
    assert(weapon && weapon->csv_row==hall_weapon_rows[index] &&
      weapon->raw.at("DPS")==hall_weapon_dps[index] &&
      weapon->raw.at("MultiTargets")=="TRUE" &&
      weapon->raw.at("NumMultiTargets")=="4" &&
      weapon->raw.at("AttackCenterOnDeath").empty() &&
      weapon->source_record.find("weapons/")==0 && weapon->source_sha256.size()==64);
    assert(data.weapon_boolean(1000001,hall_level,0,"MultiTargets"));
    assert(data.structure_weapon_row(1000001,hall_level,0)==weapon);
    if (hall_level<17) assert(!data.structure_weapon_row(1000001,hall_level,1));
  }
  const std::array<std::string,5> death_damage={"500","700","1000","1000","1100"};
  const std::array<std::string,5> death_radius={"400","400","400","450","450"};
  const std::array<std::int64_t,5> death_fixed100={50000,70000,100000,100000,110000};
  const std::array<std::int64_t,5> death_radius_native={2048,2048,2048,2304,2304};
  for (int index=0;index<5;++index) {
    const auto* weapon=data.named_row("weapons.csv",hall_weapon_names[index],1);
    assert(weapon->raw.at("DieDamage")==death_damage[index] &&
      weapon->raw.at("DieDamageRadius")==death_radius[index] &&
      weapon->raw.at("DieDamageDelay")=="1600");
    assert(std::stoll(weapon->raw.at("DieDamage"))*100==death_fixed100[index] &&
      std::stoll(weapon->raw.at("DieDamageRadius"))*512/100==death_radius_native[index]);
  }
  const std::array<std::string,5> th17_dps={"40","45","50","55","60"};
  for (int level=1;level<=5;++level) {
    const auto* weapon=data.named_row("weapons.csv","Townhall17",level);
    assert(weapon && weapon->csv_row==level+22 &&
      weapon->raw.at("DPS")==th17_dps[static_cast<std::size_t>(level-1)] &&
      weapon->raw.at("Projectile")==
        (level==1?"TH17CannonProjectile":""));
    assert(weapon->raw.at("MultiTargets")== (level==1?"TRUE":"") &&
      weapon->raw.at("MultiHitsTarget")== (level==1?"TRUE":""));
    assert(data.structure_weapon_row(1000001,17,level-1)==weapon);
    assert(data.weapon_numeric(1000001,17,level-1,"DPS")==
      std::stoll(th17_dps[static_cast<std::size_t>(level-1)]));
    assert(data.weapon_numeric(1000001,17,level-1,"AttackSpeed")==3500 &&
      data.weapon_numeric(1000001,17,level-1,"CoolDownOverride")==3000 &&
      data.weapon_numeric(1000001,17,level-1,"NumMultiTargets")==4);
    assert(data.weapon_boolean(1000001,17,level-1,"MultiTargets") &&
      data.weapon_boolean(1000001,17,level-1,"MultiHitsTarget"));
    assert(data.weapon_projectile_name(1000001,17,level-1)=="TH17CannonProjectile");
  }
  for (int level=12;level<=16;++level)
    assert(data.weapon_projectile_name(1000001,level,0).empty());
  // libg+D75060..D75100: positive DPS takes the 1500 fallback for a blank
  // CoolDownOverride; guarded subtraction clamps these sub-1500 speeds to 0.
  const std::array<std::int64_t,5> hall_initial_phase={500,128,128,128,128};
  for (int level=12;level<=16;++level) {
    const auto* weapon=data.structure_weapon_row(1000001,level,0);
    const auto speed=data.weapon_numeric(1000001,level,0,"AttackSpeed");
    const auto dps=data.weapon_numeric(1000001,level,0,"DPS");
    assert(weapon && weapon->raw.at("CoolDownOverride").empty() && dps>0);
    assert(speed==hall_initial_phase[static_cast<std::size_t>(level-12)] && speed<1500);
    const auto override=speed>1500?speed-1500:0;
    assert(override==0 && speed-override==hall_initial_phase[static_cast<std::size_t>(level-12)]);
  }
  assert(data.weapon_numeric(1000001,17,0,"AttackSpeed")-
         data.weapon_numeric(1000001,17,0,"CoolDownOverride")==500);
  bool rejected_missing_weapon=false;
  try { (void)data.weapon_numeric(1000001,17,5,"DPS"); }
  catch (const std::invalid_argument&) { rejected_missing_weapon=true; }
  assert(rejected_missing_weapon);
  bool rejected_non_boolean=false;
  try { (void)data.weapon_boolean(1000001,17,0,"DPS"); }
  catch (const std::invalid_argument&) { rejected_non_boolean=true; }
  assert(rejected_non_boolean);
  assert(!data.structure_weapon_row(1000001,17,-1));
  assert(!data.structure_weapon_row(1000001,17,5));
  assert(!data.structure_weapon_row(1000001,11,0));
  assert(!data.structure_weapon_row(1000010,1,0));
  assert(!data.named_row("weapons.csv","Townhall17",6));
  const auto* th17_weapon=data.named_row("weapons.csv","Townhall17",1);
  assert(th17_weapon->typed_links.at("Projectile")=="TH17CannonProjectile");
  assert(th17_weapon->raw.at("MultiHitsTarget")=="TRUE");
  assert(th17_weapon->raw.at("DieDamage").empty() &&
    th17_weapon->raw.at("DieDamageRadius").empty() &&
    th17_weapon->raw.at("DieDamageDelay").empty() &&
    th17_weapon->raw.at("DieDamageSpell").empty());
  assert(data.named_row("weapons.csv","Townhall17",5)->raw.at("Projectile").empty());
  const auto* th17_projectile=data.projectile("TH17CannonProjectile");
  assert(th17_projectile && th17_projectile->csv_row==358 &&
    th17_projectile->source_sha256=="750c5c350abfe2f81ace597816b5b7608f58f6e3d609f9a913496ed5d6eabea6" &&
    th17_projectile->raw.at("Speed")=="600" &&
    th17_projectile->raw.at("FixedTravelTime")=="0" &&
    th17_projectile->raw.at("DamageDelay")=="0" &&
    th17_projectile->raw.at("IsBallistic")=="TRUE" &&
    th17_projectile->raw.at("RetargetRadius")=="35" &&
    th17_projectile->raw.at("RetargetTimer")=="750" &&
    th17_projectile->raw.at("HitSpell")=="TH17WeaponAreaDamage" &&
    th17_projectile->raw.at("HitSpellLevel")=="1" &&
    th17_projectile->raw.at("SpellsBoostedByParent")=="TRUE" &&
    th17_projectile->raw.at("HitSpellInheritAffectType")=="FALSE" &&
    std::stoll(th17_projectile->raw.at("HitSpellLevel"))-1==0);
  const auto* th17_area=data.named_row("spells.csv","TH17WeaponAreaDamage",1);
  assert(th17_area && th17_area->source_id==26000099 && th17_area->csv_row==498 &&
    th17_area->raw.at("Radius")=="250" &&
    th17_area->raw.at("NumberOfHits")=="17" &&
    th17_area->raw.at("TimeBetweenHitsMS")=="400" &&
    th17_area->raw.at("HitTimeMS")=="0" &&
    th17_area->raw.at("PoisonDPS")=="75" &&
    th17_area->raw.at("BoostDefenders")=="TRUE" &&
    th17_area->raw.at("BoostTimeMS")=="500" &&
    th17_area->raw.at("HeroDamageMultiplier").empty() &&
    th17_area->raw.at("ImmunitySiegeMachines").empty() &&
    th17_area->raw.at("ImmunityTH_CC")=="TRUE" &&
    th17_area->raw.at("ImmunityStorages")=="TRUE" &&
    th17_area->raw.at("ImmunityWalls")=="TRUE" &&
    th17_area->raw.at("ImmunityOtherBuildings")=="TRUE" &&
    std::stoll(th17_area->raw.at("Radius"))*512/100==1280 &&
    std::stoll(th17_area->raw.at("PoisonDPS"))*100==7500);
  const std::array<std::string,4> death_spells={
    "TH13 Frost","TH14 Poison","TH15 Poison","TH15 Poison"};
  for (int index=0;index<4;++index) {
    const auto* weapon=data.named_row("weapons.csv",hall_weapon_names[index+1],1);
    assert(weapon->typed_links.at("DieDamageSpell")==death_spells[index]);
    assert(data.named_row("spells.csv",death_spells[index],1));
  }
  const auto* frost=data.named_row("spells.csv","TH13 Frost",1);
  assert(frost && frost->source_id==26000032 && frost->csv_row==248 &&
    frost->raw.at("Radius")=="500" && frost->raw.at("NumberOfHits")=="1" &&
    frost->raw.at("HitTimeMS")=="400" && frost->raw.at("FreezeTimeMS")=="8000" &&
    frost->raw.at("FreezeOuterTimeMS")=="8000" && frost->raw.at("FreezePercent")=="50" &&
    frost->raw.at("BoostDefenders").empty() &&
    frost->raw.at("ImmunityWalls").empty() &&
    std::stoll(frost->raw.at("Radius"))*512/100==2560);
  for (const auto& [name,row_number] : std::array<std::pair<std::string,int>,2>{{
         {"TH14 Poison",259},{"TH15 Poison",273}}}) {
    const auto* poison=data.named_row("spells.csv",name,1);
    assert(poison && poison->csv_row==row_number && poison->raw.at("Radius")=="400" &&
      poison->raw.at("NumberOfHits")=="30" &&
      poison->raw.at("TimeBetweenHitsMS")=="400" &&
      poison->raw.at("HitTimeMS")=="400" &&
      poison->raw.at("PoisonDPS")=="180" &&
      poison->raw.at("SpeedBoost")=="-50" &&
      poison->raw.at("AttackSpeedBoost")=="-50" &&
      poison->raw.at("BoostLinkedToPoison")=="TRUE" &&
      poison->raw.at("PoisonAffectAir")=="TRUE" &&
      poison->raw.at("BoostDefenders")=="TRUE" &&
      poison->raw.at("BoostTimeMS")=="500" &&
      poison->raw.at("HeroDamageMultiplier")=="100" &&
      poison->raw.at("ImmunitySiegeMachines")=="TRUE" &&
      poison->raw.at("ImmunityTH_CC")=="TRUE" &&
      poison->raw.at("ImmunityStorages")=="TRUE" &&
      poison->raw.at("ImmunityWalls")=="TRUE" &&
      poison->raw.at("ImmunityOtherBuildings")=="TRUE" &&
      std::stoll(poison->raw.at("Radius"))*512/100==2048 &&
      std::stoll(poison->raw.at("PoisonDPS"))*100==18000);
  }
  for (int level=1;level<=19;++level) {
    const auto* wall=data.find(1000010,level);
    assert(wall && wall->csv_row==level+262 &&
      data.numeric(*wall,"Hitpoints")==wall_hp[static_cast<std::size_t>(level-1)] &&
      data.numeric(*wall,"Width")==1 && data.numeric(*wall,"Height")==1 &&
      data.record_value(*wall,"BuildingClass")=="Wall");
  }
  assert(data.find(1000001,18)->raw.at("HousesGuardians")=="TRUE");
  assert(data.find(1000010,1)->raw.at("WallCornerPieces")=="None");
  assert(data.find(1000010,9)->raw.at("WallCornerPieces")=="Looping");
  assert(data.find(1000010,13)->raw.at("WallCornerPieces")=="Synced");
  for (int level=1;level<=18;++level) {
    if (level>=12 && level<=17) continue;
    BattleState supported_hall(combat({{1,1000001,level,{3,20}}}));
    assert(by_id(supported_hall,1).hp_fixed100==
      town_hall_hp[static_cast<std::size_t>(level-1)]*100);
  }
  for (int level=1;level<=19;++level) {
    BattleState supported_wall(combat({{1,1000001,1,{3,20}},
      {2,1000010,level,{20,20}}}));
    assert(by_id(supported_wall,2).hp_fixed100==wall_hp[static_cast<std::size_t>(level-1)]*100);
  }
  assert(townhall->raw.at("Weapon").empty());
  assert(tower->raw.at("DefenderCharacter")=="Archer" && tower->raw.at("DefenderCount")=="1");
  assert(tower->raw.at("AltProjectile")=="Tower Arrow");
  assert(data.projectile(archer->raw.at("Projectile"))->csv_row==13);
  for (int level=1;level<=13;++level) assert(data.find(4000000,level));
  for (int level=1;level<=14;++level) {
    assert(data.find(4000001,level) && data.find(4000003,level));
    assert(data.find(4000006,level));
  }
  for (int level=1;level<=13;++level) assert(data.find(4000005,level));
  for (int level=1;level<=21;++level) {
    assert(data.find(1000008,level) && data.find(1000009,level));
    assert(data.projectile(data.find(1000008,level)->raw.at("Projectile")));
    assert(data.projectile(data.find(1000009,level)->raw.at("Projectile")));
  }
  for (const auto& row:data.rows()) {
    if (row.source_id==4000006 && row.level>12) continue;
    assert(data.numeric(row,"Hitpoints")>0);
    if (row.source_id!=1000001 && row.source_id!=1000010) {
      assert(data.numeric(row,"DPS")>0 && data.numeric(row,"AttackSpeed")>0);
      if (!row.raw.at("Projectile").empty()) {
        const auto* p=data.projectile(row.raw.at("Projectile"));
        assert(p && p->raw.at("FixedTravelTime")=="0" && p->raw.at("DamageDelay")=="0" && p->raw.at("HitSpell").empty());
      }
    }
  }
  assert(cannon->projectile_join=="policy-home-village-projectiles");
  assert(data.find(1000008,6)->projectile_join=="exact-projectiles");

  std::string error;
  Scenario scenario=combat({{1,1000001,1,{3,20}}},8000);
  BattleState melee(scenario);
  assert(melee.can_deploy_at({0,0}) && melee.can_deploy_at({1,20}) &&
    melee.can_deploy_at({8,20}) && melee.can_deploy_at({20,20}));
  assert(!melee.can_deploy_at({2,19}) && !melee.can_deploy_at({2,20}) &&
    !melee.can_deploy_at({3,20}) && !melee.can_deploy_at({7,24}));
  BattleState multiple_exclusions(combat({{1,1000001,1,{3,20}},
    {9,1000008,1,{20,20}}},8000));
  assert(!multiple_exclusions.can_deploy_at({19,19}) &&
    !multiple_exclusions.can_deploy_at({19,20}) &&
    multiple_exclusions.can_deploy_at({18,20}));
  assert(!melee.deploy(4000000,1,{2,20},16,error));
  assert(!melee.deploy(4000000,1,{1,20},0,error));
  assert(!melee.deploy(4000000,1,{1,20},17,error));
  assert(melee.deploy(4000000,1,{1,20},16,error));
  assert(!melee.deploy(4000006,13,{1,21},16,error));
  assert(!melee.deploy(4000006,14,{1,21},16,error));
  BattleState full_length(combat({{1,1000001,1,{3,20}}},kHomeVillageAttackDurationMs));
  assert(full_length.advance_to(kHomeVillageAttackDurationMs-kTickMs,error));
  assert(full_length.result()==Result::Active);
  full_length.advance_ticks(1);
  assert(full_length.time_ms()==kHomeVillageAttackDurationMs && full_length.result()==Result::TimedOut);
  BattleState hall_12(combat({{1,1000001,12,{3,20}}}));
  assert(by_id(hall_12,1).hp_fixed100==750000 && !by_id(hall_12,1).weapon_activated);
  BattleState hall_11(combat({{1,1000001,11,{3,20}}}));
  assert(by_id(hall_11,1).hp_fixed100==680000);
  assert(by_id(hall_11,1).weapon_level_index==0);
  bool invalid_passive_weapon=false;
  try { (void)BattleState(combat({{1,1000001,11,{3,20},1}})); }
  catch (const std::invalid_argument& failure) {
    invalid_passive_weapon=std::string(failure.what())=="unsupported structure weapon level index";
  }
  assert(invalid_passive_weapon);
  bool invalid_th17_index=false;
  try { (void)BattleState(combat({{1,1000001,17,{3,20},5}})); }
  catch (const std::invalid_argument& failure) {
    invalid_th17_index=std::string(failure.what())=="unsupported structure weapon level index";
  }
  assert(invalid_th17_index);
  const Scenario selected_th17=combat({{1,1000001,17,{3,20},4}});
  BattleState hall_17(selected_th17);
  assert(by_id(hall_17,1).hp_fixed100==1040000 &&
    by_id(hall_17,1).weapon_level_index==4 && by_id(hall_17,1).weapon_activated &&
    by_id(hall_17,1).weapon_warmup_remaining_ms==1024);
  const auto selected_scenario_json=scenario_json(selected_th17);
  assert(selected_scenario_json.find("\"wp_lvl\":4")!=std::string::npos);
  Scenario parsed_selected_scenario;
  assert(parse_scenario(selected_scenario_json,parsed_selected_scenario,error));
  const auto selected_replay_json=replay_json(selected_th17,{});
  std::vector<Command> parsed_selected_commands;
  assert(parse_replay(selected_replay_json,parsed_selected_scenario,parsed_selected_commands,error));
  const Scenario th17_slice=combat({{1,1000001,17,{20,20},4}},16000);
  BattleState th17_one(th17_slice);
  assert(th17_one.deploy(4000003,14,{17,21},16,error));
  assert(th17_one.advance_to(1600,error));
  int th17_launches=0;
  for (const auto& event:th17_one.events())
    if (event.type==EventType::Launched && event.entity_id==1 &&
        event.detail=="TH17CannonProjectile" && event.target_id==2) ++th17_launches;
  assert(th17_launches==4 && th17_one.projectiles().size()==4);
  const auto th17_mid_hash=th17_one.state_hash();
  const auto th17_snapshot=th17_one.snapshot();
  BattleState th17_restored(th17_slice);
  assert(th17_restored.restore(th17_snapshot,error) &&
    th17_restored.state_hash()==th17_mid_hash);
  assert(th17_one.advance_to(4000,error) && th17_restored.advance_to(4000,error));
  assert(th17_one.state_hash()==th17_restored.state_hash() &&
    !th17_one.area_effects().empty() &&
    by_id(th17_one,2).hp_fixed100<300000);
  BattleState th17_two(combat({{1,1000001,17,{20,20},0}},6000));
  assert(th17_two.deploy(4000003,14,{17,20},16,error));
  assert(th17_two.deploy(4000003,14,{17,22},16,error));
  assert(th17_two.advance_to(1600,error));
  int first_target_launches=0,second_target_launches=0;
  for (const auto& event:th17_two.events())
    if (event.type==EventType::Launched && event.entity_id==1) {
      first_target_launches+=event.target_id==2;
      second_target_launches+=event.target_id==3;
    }
  assert(first_target_launches==2 && second_target_launches==2);
  BattleState th12_activation(combat({{1,1000001,12,{20,20}}},16000));
  assert(!by_id(th12_activation,1).weapon_activated);
  assert(th12_activation.deploy(4000003,14,{17,21},16,error));
  assert(th12_activation.advance_to(8000,error));
  assert(by_id(th12_activation,1).weapon_activated &&
    by_id(th12_activation,1).weapon_activation_damage_fixed100>=100);
  bool th12_fired=false;
  for (const auto& event:th12_activation.events())
    if (event.type==EventType::Launched && event.entity_id==1 &&
        event.detail=="Townhall12 beam") th12_fired=true;
  assert(th12_fired);
  for (int hall_level=12;hall_level<=16;++hall_level) {
    const Scenario death_scenario=combat({{1,1000001,hall_level,{20,20}}},30000);
    BattleState death_battle(death_scenario);
    for (int troop=0;troop<80;++troop)
      assert(death_battle.deploy(4000003,14,{17,21},16,error));
    assert(death_battle.advance_to(30000,error));
    Milliseconds destroyed_at=-1,death_at=-1;
    for (const auto& event:death_battle.events()) {
      if (event.type==EventType::Destroyed && event.entity_id==1) destroyed_at=event.time_ms;
      if (event.type==EventType::DeathDamage && event.entity_id==1) death_at=event.time_ms;
    }
    assert(destroyed_at>=0 && death_at==destroyed_at+1664);
    assert(death_battle.result()==Result::Ended && death_battle.outcome() &&
      death_battle.outcome()->time_remaining_on_full_destruction_ms==
        death_scenario.duration_ms-destroyed_at);
    const auto hash=death_battle.state_hash();
    BattleState death_restored(death_scenario);
    assert(death_restored.restore(death_battle.snapshot(),error) &&
      death_restored.state_hash()==hash);
    if (hall_level==13 || hall_level==14) {
      BattleState spell_battle(death_scenario);
      for (int troop=0;troop<80;++troop)
        assert(spell_battle.deploy(4000003,14,{17,21},16,error));
      assert(spell_battle.advance_to(death_at+400,error));
      const auto& effects=spell_battle.area_effects();
      if (hall_level==13) {
        assert(effects.empty()); // one Frost hit has already resolved
        bool slowed=false;
        for (const auto& entity:spell_battle.entities())
          if (entity.kind==EntityKind::Troop && entity.alive &&
              entity.movement_speed_percent==50 && entity.attack_speed_percent==50)
            slowed=true;
        assert(slowed);
      } else {
        assert(effects.size()==1 && effects.front().source_name=="TH14 Poison" &&
          effects.front().remaining_pulses==29 &&
          effects.front().damage_per_pulse_fixed100==7200);
      }
    }
  }
  BattleState th17_destroyed(combat({{1,1000001,17,{20,20},4}},30000));
  for (int troop=0;troop<80;++troop)
    assert(th17_destroyed.deploy(4000003,14,{17,21},16,error));
  assert(th17_destroyed.advance_to(30000,error));
  assert(!by_id(th17_destroyed,1).alive &&
    th17_destroyed.result()==Result::Ended &&
    events(th17_destroyed,EventType::DeathDamage)==0);
  BattleState hall_18_without_guardian(combat({{1,1000001,18,{3,20}}}));
  assert(by_id(hall_18_without_guardian,1).hp_fixed100==1080000);
  assert(hall_18_without_guardian.deploy(4000000,1,{1,20},16,error));
  assert(hall_18_without_guardian.advance_to(1600,error));
  assert(events(hall_18_without_guardian,EventType::Launched)>0);
  assert(!by_id(hall_18_without_guardian,1).target_id);
  BattleState wall_only(combat({{1,1000010,1,{20,20}}},8000));
  assert(wall_only.deploy(4000000,13,{17,20},16,error));
  assert(wall_only.advance_to(8000,error));
  assert(wall_only.result()==Result::Ended && !by_id(wall_only,1).alive);
  assert(wall_only.outcome()->destruction_percentage==100.0 && wall_only.outcome()->stars==0);
  Scenario wall_scenario=combat({{1,1000001,1,{20,20}},{2,1000010,19,{19,20}}},16000);
  BattleState wall_path(wall_scenario);
  assert(by_id(wall_path,2).hp_fixed100==1400000);
  assert(!wall_path.can_deploy_at({18,20}) && wall_path.can_deploy_at({17,20}));
  assert(wall_path.deploy(4000000,13,{17,20},16,error));
  assert(wall_path.advance_to(3008,error));
  assert(by_id(wall_path,2).hp_fixed100==1400000);
  assert(by_id(wall_path,3).y_native!=20*512+256);
  const auto wall_snapshot=wall_path.snapshot();
  BattleState wall_restored(wall_scenario);
  assert(wall_restored.restore(wall_snapshot,error) && wall_restored.state_hash()==wall_path.state_hash());
  assert(wall_path.advance_to(16000,error) && wall_restored.advance_to(16000,error));
  assert(wall_restored.state_hash()==wall_path.state_hash());
  assert(melee.advance_to(1600,error));
  assert(by_id(melee,1).hp_fixed100<40000);
  assert(events(melee,EventType::Moved)>0 && events(melee,EventType::Hit)>0);
  const auto snap=melee.snapshot();
  BattleState restored(scenario);
  assert(restored.restore(snap,error));
  assert(restored.state_hash()==melee.state_hash());
  melee.advance_to(8000,error); restored.advance_to(8000,error);
  assert(restored.state_hash()==melee.state_hash());
  assert(restored.events()==melee.events());
  Scenario replay_scenario; std::vector<Command> replay_commands;
  assert(parse_replay(replay_json(scenario,melee.commands()),replay_scenario,replay_commands,error));
  BattleState played(replay_scenario);
  assert(played.replay_commands(replay_commands,8000,error));
  assert(played.state_hash()==melee.state_hash());
  std::vector<Milliseconds> melee_launches;
  for (const auto& event:melee.events())
    if (event.type==EventType::Launched && event.entity_id==2) melee_launches.push_back(event.time_ms);
  assert(melee_launches.size()>=2 && melee_launches[1]-melee_launches[0]==1024);

  BattleState archer_battle(scenario);
  assert(archer_battle.deploy(4000001,1,{1,20},16,error));
  archer_battle.advance_to(1600,error);
  assert(events(archer_battle,EventType::Launched)>0);
  assert(by_id(archer_battle,1).hp_fixed100<40000);

  BattleState visible_projectile(combat({{1,1000008,1,{3,20}},{2,1000001,1,{8,20}}},1600));
  assert(visible_projectile.deploy(4000001,1,{1,20},16,error));
  assert(visible_projectile.advance_to(832,error));
  assert(visible_projectile.projectiles().size()==1 &&
    visible_projectile.projectiles()[0].source_name=="Cannonball");

  BattleState balloon_battle(combat({{1,1000008,1,{3,20}},{2,1000001,1,{8,20}}},8000));
  assert(balloon_battle.deploy(4000005,1,{1,20},16,error));
  assert(balloon_battle.advance_to(6000,error));
  assert(by_id(balloon_battle,1).hp_fixed100<30000);
  assert(by_id(balloon_battle,2).hp_fixed100==40000);

  BattleState cannon_air(combat({{1,1000008,1,{3,20}}},2512));
  assert(cannon_air.deploy(4000005,1,{1,20},16,error));
  cannon_air.advance_to(2400,error);
  assert(by_id(cannon_air,2).hp_fixed100==15000);
  BattleState tower_air(combat({{1,1000009,1,{3,20}}},16000));
  assert(tower_air.deploy(4000005,1,{1,20},16,error));
  tower_air.advance_to(15008,error);
  assert(by_id(tower_air,2).hp_fixed100==0);
  const auto death_time=[&] {
    for (const auto& event:tower_air.events())
      if (event.type==EventType::Destroyed && event.entity_id==2) return event.time_ms;
    return Milliseconds{-1};
  }();
  assert(death_time>0);
  bool delayed=false;
  for (const auto& event:tower_air.events())
    if (event.type==EventType::DeathDamage && event.entity_id==2 && event.time_ms==death_time+416) delayed=true;
  assert(delayed);
  assert(by_id(tower_air,1).hp_fixed100<38000);
  BattleState tie(combat({{1,1000009,1,{3,20}}},1600));
  assert(tie.deploy(4000000,1,{1,20},16,error));
  assert(tie.deploy(4000000,1,{1,20},16,error));
  tie.advance_to(16,error);
  assert(by_id(tie,1).target_id==2);

  BattleState giant_path(combat({{1,1000001,1,{3,20}},{2,1000008,1,{10,20}}},16000));
  assert(giant_path.deploy(4000003,1,{1,20},16,error));
  giant_path.advance_to(12000,error);
  assert(by_id(giant_path,3).y_native!=20*512+256);
  assert(by_id(giant_path,2).hp_fixed100<30000);

  BattleState balloon_area(combat({{1,1000008,1,{3,20}},{2,1000001,1,{3,23}}},8000));
  assert(balloon_area.deploy(4000005,1,{1,23},16,error));
  balloon_area.advance_to(5008,error);
  assert(by_id(balloon_area,1).hp_fixed100<30000);
  assert(by_id(balloon_area,2).hp_fixed100<40000);

  BattleState destruction(combat({{1,1000001,1,{3,20}}},8000));
  assert(destruction.deploy(4000003,14,{1,20},16,error));
  destruction.advance_to(8000,error);
  assert(destruction.result()==Result::Ended && !by_id(destruction,1).alive);
  BattleState walls_do_not_block_victory(combat({{1,1000001,1,{3,20}},
    {2,1000010,1,{20,20}}},8000));
  assert(walls_do_not_block_victory.deploy(4000003,14,{1,20},16,error));
  assert(walls_do_not_block_victory.advance_to(8000,error));
  assert(walls_do_not_block_victory.result()==Result::Ended && by_id(walls_do_not_block_victory,2).alive);
  assert(walls_do_not_block_victory.outcome()->stars==3 &&
    walls_do_not_block_victory.outcome()->destruction_percentage==100.0);

  std::vector<StructurePlacement> ring{{1,1000001,1,{20,20}}};
  std::uint64_t wall_id=2;
  for (int x=19;x<=24;++x) {
    ring.push_back({wall_id++,1000010,1,{x,19}});
    ring.push_back({wall_id++,1000010,1,{x,24}});
  }
  for (int y=20;y<=23;++y) {
    ring.push_back({wall_id++,1000010,1,{19,y}});
    ring.push_back({wall_id++,1000010,1,{24,y}});
  }
  const Scenario breach_scenario=combat(ring,12000);
  BattleState wall_breach(breach_scenario);
  assert(wall_breach.deploy(4000000,13,{16,21},16,error));
  assert(wall_breach.advance_to(6000,error));
  bool broken_wall=false;
  for (const auto& entity:wall_breach.entities())
    if (entity.source_id==1000010 && !entity.alive) broken_wall=true;
  assert(broken_wall);
  Scenario breached_replay_scenario;
  std::vector<Command> breached_commands;
  assert(parse_replay(replay_json(breach_scenario,wall_breach.commands()),
    breached_replay_scenario,breached_commands,error));
  BattleState breached_replay(breached_replay_scenario);
  assert(breached_replay.replay_commands(breached_commands,wall_breach.time_ms(),error));
  assert(breached_replay.state_hash()==wall_breach.state_hash());

  BattleState wizard_battle(combat({{1,1000001,1,{3,20}}},5008));
  assert(wizard_battle.deploy(4000006,1,{1,20},16,error));
  wizard_battle.advance_to(4000,error);
  assert(by_id(wizard_battle,1).hp_fixed100<40000);
  assert(events(wizard_battle,EventType::Launched)>0);
  return 0;
}
int main() {
  try { return run_tests(); }
  catch (const std::exception& error) { std::fprintf(stderr,"combat exception: %s\n",error.what()); return 2; }
}
