"""Read the supplied level tables for the two local trial modes.

The catalogue uses tiles, milliseconds and unscaled health. A blank entry
inherits the last explicit level. A string "0" overrides it.
"""


def attack_stats(fields):
    profile = {}
    for key, name in (("delay", "AttackSpeed"), ("dps", "DPS"), ("damage", "Damage"),
                      ("burst", "BurstCount"), ("spacing", "BurstDelay"), ("wake", "WakeUpSpeed"),
                      ("deathDamage", "DieDamage"), ("deathDelay", "DieDamageDelay"),
                      ("chains", "ChainAttackDepth"), ("forks", "ChainAttackFactor"),
                      ("reduction", "ChainAttackDamageReductionPercent"),
                      ("second", "DPSLv2"), ("third", "DPSLv3"),
                      ("secondAt", "Lv2SwitchTime"), ("thirdAt", "Lv3SwitchTime")):
        if fields.get(name):
            profile[key] = int(fields[name])
    for key, name in (("splash", "DamageRadius"), ("deathRadius", "DieDamageRadius"),
                      ("chainDistance", "ChainAttackDistance"), ("pierce", "PenetratingRadius"),
                      ("extraRange", "PenetratingExtraRange"), ("range", "AttackRange"),
                      ("min", "MinAttackRange")):
        if fields.get(name):
            profile[key] = int(fields[name]) / 100
    for key, name in (("ground", "GroundTargets"), ("air", "AirTargets"), ("centered", "SelfAsAoeCenter")):
        if fields.get(name):
            profile[key] = fields[name] == "TRUE"
    return profile


def building_stats(rows, trap):
    fields = {}
    levels = []
    for row in rows:
        fields.update({key: value for key, value in row.items() if value})
        profile = attack_stats(fields)
        if trap:
            profile.update(trigger=int(fields["TriggerRadius"]) / 100,
                           minimum=int(fields.get("MinTriggerHousingLimit", 0)),
                           limit=int(fields.get("EjectHousingLimit", 0)),
                           distance=int(fields.get("ThrowDistance", 0)) / 100,
                           targets=int(fields.get("MaxProjectileCount", 1)),
                           reach=int(fields.get("MaxTargetRange", 0)) / 100,
                           actionFrame=int(fields.get("ActionFrame", 0)),
                           radial=int(fields.get("RadialThrowRadius", 0)) / 100,
                           heroReduction=int(fields.get("HeroDamageReductionPercent", 0)),
                           highest=fields.get("TargetHighestHousing") == "TRUE")
        elif fields.get("AltAttackMode") == "TRUE":
            profile["alternate"] = attack_stats({k[3:]: v for k, v in fields.items() if k.startswith("Alt")})
        levels.append(profile)
    return levels
