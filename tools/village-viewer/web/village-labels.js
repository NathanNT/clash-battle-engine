const buildings = {
  "Town Hall":"Hôtel de ville","Builder Hall":"Maison des ouvriers","OTTOs Outpost":"Avant-poste d’O.T.T.O",
  "Capital Hall":"Hôtel de capitale","District Hall":"Hôtel de district","Clan Castle":"Château de clan",
  "Gold Storage":"Réserve d’or","Elixir Storage":"Réservoir d’élixir","Dark Elixir Storage":"Réservoir d’élixir noir",
  "Gold Mine":"Mine d’or","Elixir Collector":"Extracteur d’élixir","Dark Elixir Drill":"Foreuse d’élixir noir",
  "Army Camp":"Camp militaire","Laboratory":"Laboratoire","Barracks":"Caserne","Dark Barracks":"Caserne noire",
  "Spell Factory":"Usine de sorts","Dark Spell Factory":"Usine de sorts noirs","Siege Workshop":"Atelier",
  "Hero Hall":"Hall des héros","Pet House":"Animalerie","Blacksmith":"Forge","Builders Hut":"Cabane d’ouvrier",
  "BOBs Hut":"Cabane de B.O.B","Helper Hut":"Cabane des assistants","Wall":"Rempart","Cannon":"Canon",
  "Archer Tower":"Tour d’archères","Mortar":"Mortier","Air Defense":"Défense antiaérienne","Wizard Tower":"Tour de sorciers",
  "Hidden Tesla":"Tesla camouflée","Air Sweeper":"Propulseur d’air","Bomb Tower":"Tour à bombes","X-Bow":"Arc-X",
  "Inferno Tower":"Tour de l’enfer","Eagle Artillery":"Aigle artilleur","Scattershot":"Catapulte","Spell Tower":"Tour de sorts",
  "Monolith":"Monolithe","Multi Archer Tower":"Tour multi-archères","Ricochet Cannon":"Canon à ricochet",
  "Multi Gear Tower":"Tour multi-équipement","Firespitter":"Cracheur de feu","Revenge Tower":"Tour de vengeance",
  "Super Wizard Tower":"Tour de super sorciers","Crafting Station":"Atelier de fabrication","EmptyHeroFlag":"Bannière de héros",
  "Barbarian King Altar":"Autel du roi","Archer Queen Altar":"Autel de la reine","Grand Warden Altar":"Autel du gardien",
  "Royal Champion Altar":"Autel de la championne","Guardian Building":"Bâtiment du gardien","Squad Barracks":"Caserne d’escouade",
  "Spiky Tower":"Tour à piques","Firecracker Tower":"Tour d’artificière","Bomb":"Bombe","Spring Trap":"Piège à ressort",
  "Air Bomb":"Bombe aérienne","Giant Bomb":"Bombe géante","Seeking Air Mine":"Mine chercheuse","Skeleton Trap":"Piège squelettique",
  "Tornado Trap":"Piège à tornade","Giga Bomb":"Giga bombe","Reinforcement Camp":"Camp de renforts",
  "Star Laboratory":"Laboratoire astral","Healing Hut":"Cabane de guérison","BOB Control":"Centre de B.O.B",
  "Gem Mine":"Mine de gemmes","Clock Tower":"Tour de l’horloge","Battle Machine Altar":"Autel de la machine de combat",
  "Battle Copter Altar":"Autel de l’hélicoptère","Double Cannon":"Double canon","Firecrackers":"Pétards",
  "Crusher":"Broyeur","Guard Post":"Poste de garde","Air Bombs":"Bombes aériennes","Multi Mortar":"Multi-mortier",
  "Roaster":"Rôtissoire","Giant Cannon":"Canon géant","Mega Tesla":"Méga Tesla","Lava Launcher":"Lance-lave",
  "Push Trap":"Piège à poussée","Mine":"Mine","Mega Mine":"Méga mine","Log Trap":"Piège à bûches",
  "Zap Trap":"Piège électrique","Spear Trap":"Piège à lances","Player House":"Maison de clan","Spell Storage":"Réserve de sorts",
  "Spear Thrower":"Lanceur de lances","Multi Cannon":"Multi-canon","Rapid Rockets":"Roquettes rapides",
  "Rocket Artillery":"Artillerie à roquettes","Blast Bow":"Arc explosif","Super Giant Post":"Poste de super géant",
  "Siege Cart Post":"Poste de charrette","Super Dragon Post":"Poste de super dragon","Small Cabin":"Petite cabane",
  "Small Hut":"Petite hutte","Slanted House":"Maison penchée","Thatched Hut":"Hutte de chaume","Wooden House":"Maison en bois",
  "Wooden Cabin":"Cabane en bois","Large House":"Grande maison","Large House2":"Grande maison II",
  "Mini-Minion Hive":"Ruche à gargouilles","Reflector":"Réflecteur","Goblin Thrower":"Lance-gobelins",
  "Goblin Hut":"Hutte gobeline","Goblin Post":"Poste gobelin","Goblin Hall":"Hôtel gobelin",
};
const barracks = {"Super Barbarian":"super barbares","Sneaky Archer":"archères furtives","Super Giant":"super géants",
  "Battle Ram":"béliers","Minion":"gargouilles","Super Wizard":"super sorciers","Rocket Balloon":"ballons à propulsion",
  "Skeleton Barrel":"fûts squelette","Flying Fortress":"forteresses volantes","Raid Cart":"charrettes de raid",
  "Super PEKKA":"super P.E.K.K.A","Hog Rider":"cochons","Super Dragon":"super dragons","Mountain Golem":"golems",
  "Inferno Dragon":"dragons de l’enfer","Mega Sparky":"méga Zappy","Super Miner":"super mineurs"};
const spells = {"Heal":"soin","Jump":"saut","Lightning":"foudre","Rage":"rage","Frost":"gel","Graveyard":"cimetière","Endless Haste":"hâte infinie"};
for (const [k,v] of Object.entries(barracks)) buildings[k+" Barracks"]="Caserne · "+v;
for (const [k,v] of Object.entries(spells)) buildings[k+" Spell Factory"]="Usine · "+v;
const districts = {
  CapitalPeakDistrict:["Sommet de la capitale","Capital Peak"],BarbarianCampDistrict:["Camp barbare","Barbarian Camp"],
  WizardValleyDistrict:["Vallée des sorciers","Wizard Valley"],BalloonLagoonDistrict:["Lagon des ballons","Balloon Lagoon"],
  BuilderWorkshopDistrict:["Atelier des ouvriers","Builder’s Workshop"],DragonCliffDistrict:["Falaises des dragons","Dragon Cliffs"],
  GolemQuarryDistrict:["Carrière des golems","Golem Quarry"],SkeletonParkDistrict:["Parc des squelettes","Skeleton Park"],
  GoblinMinesDistrict:["Mines des gobelins","Goblin Mines"],
};
const englishNames = {
  "OTTOs Outpost":"O.T.T.O’s Outpost", "Builders Hut":"Builder’s Hut", "BOBs Hut":"B.O.B’s Hut",
  "BOB Control":"B.O.B Control", EmptyHeroFlag:"Hero Banner", "Large House2":"Large House II",
  InfernoDragon:"Inferno Dragon", UndeadWrestler:"Undead Wrestler", FireGoat:"Fire Goat",
  BagOfFrostmites:"Bag of Frostmites", AngrySpell:"Angry Spell", ElectroAttack:"Electro Attack",
  Birthday2017:"Birthday 2017", "Santas Surprise":"Santa’s Surprise",
};
export function englishName(key) {
  return Object.hasOwn(englishNames,key) ? englishNames[key] : key;
}

// Older imported army lists include a French hall prefix and a source in
// parentheses. Translate those display labels only, leaving save keys intact.
export function armyLabel(name,lang) {
  if(lang!=="en" || !/^HDV \d{2} - .+ \(.+\)$/.test(name)) return name;
  return name.replace(/^HDV /,"TH ")
    .replace("dérivée de la liste HDV 10 ClanWarden","adapted from the TH 10 ClanWarden list")
    .replace("Super Yétis","Super Yetis").replace("Ballons fusée","Rocket Balloons");
}
export function label(key,lang) {
  return districts[key]?.[lang==="fr"?0:1] ?? (lang==="fr" ? buildings[key] : null) ?? englishName(key);
}
