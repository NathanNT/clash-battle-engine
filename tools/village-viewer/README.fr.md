# Clash Playground

[EN](README.md) · [FR](README.fr.md) · [简体中文](README.zh-CN.md)

Inspecte des plans, crée des villages et teste tes attaques dans le navigateur. L’application complète propose le village principal, la Maison des ouvriers et la Capitale de clan.

## Ouvrir l’aperçu

Depuis la racine du dépôt, exécute la commande suivante avec Python 3.11
ou plus récent. Sous Windows, tu peux utiliser `py -3`.

```sh
python3 tools/village-viewer/preview.py
```

Ouvre [localhost:8788](http://127.0.0.1:8788/?lang=fr). L’aperçu présente un
choix de 15 villages avec des repères géométriques. Tu peux basculer entre
**Isométrique** et **Vue de haut**, inspecter un placement, déplacer la caméra
et zoomer. Ouvre les réglages avec l’engrenage. L’interface démarre en anglais
avec le thème sombre. Tu peux choisir le français et passer de Sombre à Clair,
Clash ou Sobre. Le navigateur conserve tes préférences. Les éditeurs et les
combats sont disponibles dans l’application complète.

## Lancer le mode complet

Utilise Python 3.11 ou plus récent et l’[APK universel 19.32.4 (190032005)](https://www.apkmirror.com/apk/supercell/clash-of-clans/clash-of-clans-19-32-4-release/clash-of-clans-19-32-4-2-android-apk-download/). Son empreinte SHA-256 est indiquée dans le [guide anglais](README.md#start-the-full-application).

Le [démarrage rapide](../clash-replay/README.fr.md#premier-combat) compile le pont et prépare les tables et le moteur. Si tu as déjà compilé un pont compatible séparément, place-le dans le [dossier du worker](../clash-replay/bin/android-x86_64/) et passe `--apk` au lanceur pour préparer le même cache. Le Playground lit les [15 villages inclus](../../examples/villages/) sur le disque. L’application s’ouvre sur [localhost:8788](http://127.0.0.1:8788/?lang=fr).

### Linux x86-64 ou WSL2

Démarre Docker. Si tu as déjà une archive Bionic Android 14 x86-64, passe son chemin au lanceur.

```sh
bash tools/village-viewer/run_linux.sh --apk /chemin/vers/Clash.apk --resident-runtime /chemin/vers/android-api34-x86_64.tar
```

Pour créer cette archive, démarre une VM Android 14 (API 34) Google APIs x86-64 de type userdebug. Active le mode avion et coupe le Wi-Fi. Repère son identifiant avec `adb devices`. Le script utilise le shell `su 0` de la VM pour lire les bibliothèques système et crée une archive locale que le lanceur retrouve automatiquement. Après l’export, Linux peut exécuter le moteur avec la VM éteinte.

```sh
python3 tools/clash-replay/export_bionic.py --android-serial emulator-5554
bash tools/village-viewer/run_linux.sh --apk /chemin/vers/Clash.apk
```

### VM Android x86-64

Garde la VM hors ligne. L’application web tourne sur l’hôte et communique avec le moteur via ADB.

```sh
bash tools/village-viewer/run_linux.sh --apk /chemin/vers/Clash.apk --android-serial emulator-5554
```

Depuis Windows, avec Python et les outils Android installés, lance les commandes équivalentes dans le dépôt.

```sh
python -m pip install jsonschema==4.25.1
python tools/village-viewer/serve.py --apk /chemin/vers/Clash.apk --android-serial emulator-5554
```

Les 15 villages sont disponibles hors ligne dès l’installation. `--prefetch-layouts` vérifie la lecture de tous les plans au démarrage. `--resident-workers` règle le nombre de workers et `--port` change le port du navigateur. Les options `--sprite-archive` et `--rendered-sprites` chargent tes sprites locaux. Le rendu utilise des formes pour les bâtiments sans sprite.

Le lanceur accepte aussi les anciennes archives `rootfs.tar` et `workspace.tar.gz`. Le [guide du moteur](../clash-replay/README.fr.md#runtime-local) détaille les fichiers attendus.

## Créer et tester un village

1. Ouvre **Éditeur de villages → Nouveau**. Choisis le type de village, donne-lui un nom et sélectionne **Terrain vierge** ou **Plan d’exemple**. Règle le niveau de départ puis clique sur **Créer et modifier**.
2. Place les bâtiments et les pièges, puis fais-les glisser pour les déplacer. Sélectionne un bâtiment pour régler son niveau. Avec **Remparts**, fais glisser le pointeur pour tracer une rangée de murs. Utilise **Annuler** et **Rétablir** pour corriger le tracé.
3. Clique sur **Enregistrer** pour retrouver ton plan dans **Jouer → Mes villages** sur ce navigateur. Utilise **Exporter en JSON** pour le transférer sur un autre appareil.
4. Dans l’**Éditeur de compositions**, choisis le même type de village et compose ton armée. Reviens au plan puis sélectionne **Tester**.

Clique sur le nom du plan pour ouvrir la galerie. Elle réunit 15 villages principaux, 15 plans de la Maison des ouvriers (MDO 3 à 10) et 30 plans de la capitale de clan. Les neuf premières cartes de la capitale présentent chacune un district. Filtre par district et par niveau pour retrouver les cinq Sommets (niveaux 6 à 10) et les 25 plans des huit autres districts. Les flèches permettent de passer d’un terrain à l’autre dans la Maison des ouvriers. Les sauvegardes de **Mes villages** restent séparées du catalogue.

Le pont 19.32.4 à jour exécute les trois modes avec `libg.so`. Pour mettre à jour une installation existante, suis le [guide du moteur](../clash-replay/README.fr.md#premier-combat). Si tu lances `python3 tools/village-viewer/serve.py` avec les données préparées mais sans worker, les deux modes expérimentaux utilisent un aperçu simplifié dans le navigateur.

Le résolveur de liens ne récupère pas encore l’état complet d’un district ou d’une base des ouvriers. Les [45 plans](web/public-plans.json) ont été reconstitués à partir d’images publiques, avec la source de chaque plan. Vérifie le terrain, les niveaux, les remparts, les pièges, les orientations et les dégâts déjà subis avant de comparer un essai à une attaque réelle.

### Maison des ouvriers

À la création de la Maison des ouvriers (MCO), choisis les **Camps de départ**. Avec **Les deux villages**, affiche les deux terrains côte à côte. Utilise les flèches pour passer du village des ouvriers à l’avant-poste d’O.T.T.O.

Active **Réglages → Troupes sous le village** pour déplacer les cartes du
panneau d’attaque vers une barre défilante sous la carte dans les trois
villages. Survole une troupe, sélectionne-la au clavier ou fais un appui
long pour consulter ses pouvoirs. Le score, les étoiles et le temps restant
s’affichent sous le sélecteur de village.

Dans le panneau d’attaque et dans l’éditeur, **Compositions proposées**
donne accès à cinq armées pour chaque mode. Les troupes utilisent le niveau
maximal du catalogue local. Une modification s’enregistre comme copie
personnelle. Les [sources des dix compositions](README.md#featured-armies)
détaillent les choix de troupes et de sorts.

Choisis la Machine de combat ou l’Hélicoptère de combat pour chaque village. En **direct**, sélectionne une carte déployée et choisis **Activer le pouvoir**. En mode **Planifié**, règle la seconde et choisis **Programmer le pouvoir**. Les cartes sans ordre de pouvoir conservent leur comportement automatique. Les capacités passives se déclenchent seules. Une fois le premier village détruit, sélectionne **Vers l’avant-poste** pour poursuivre l’attaque avec les troupes survivantes.

### Capitale de clan

Choisis un **District** dans l’éditeur et adapte ton plan au terrain. Les rivières et les ponts influencent le trajet des troupes terrestres. Pendant l’attaque, active **Déploiement** pour voir la zone verte s’étendre à mesure que les bâtiments tombent. S’il en reste, choisis **Assaut suivant** pour poursuivre en conservant les dégâts déjà infligés.

### Animations de combat

Dans les trois modes, passe en vue **Isométrique** et active **Animations** dans la barre d’outils de la carte pour voir les troupes se déplacer, les défenses tirer et les bâtiments s’effondrer. Ce réglage modifie l’affichage en combat et en rejeu sans changer le résultat de la simulation.

Les décors et les boutons se chargent depuis `extracts/derived/village-viewer/reference-sprites/landscapes/` et les animations depuis `extracts/derived/village-viewer/battle-clips/`. Git ignore ces dossiers facultatifs. En leur absence, l’application utilise les commandes standard et des repères colorés.

## Préparer puis jouer l’attaque

Ces étapes concernent le village principal avec le moteur natif en cours d’exécution.

1. Choisis l’HDV et le plan, ou importe un fichier JSON, JCL ou CJSON
   synthétique. Choisis la plage d’HDV et règle séparément la progression des bâtiments et des murs. La surcharge est disponible à partir de l’HDV 18.
2. Ouvre l’inspecteur pour régler les défenses disponibles, par exemple
   l’orientation, le mode de tir, les munitions ou la garnison.
3. Ouvre le panneau **Attaque**. Choisis une composition, importe un lien
   d’armée ou un JSON, ou ouvre l’éditeur pour créer ton armée.
4. Dans **Règles du combat**, **Progression de l’armée** permet d’ajuster
   les troupes, héros, sorts, engins et équipements selon un HDV attaquant.
   Les niveaux suivent les plafonds de l’HDV précédent et de l’HDV choisi.

En mode **Planifié**, choisis une carte, une seconde et une case. Configure
les couches de rendu indépendamment, puis choisis la vitesse et la fréquence
d’affichage. Le mode instantané peut renvoyer le score sans suivi graphique.

Le serveur accepte une attaque en direct à la fois. Avec au moins deux workers, tu peux aussi lancer un rejeu pendant cette attaque.

En mode **En direct**, tu disposes de 30 secondes pour observer le village.
Le premier déploiement accepté lance le chrono. Tu peux jouer à ×1, ×2, ×4,
choisir une vitesse, mettre en pause et reprendre. Le moteur valide les
placements. Avec Rappel, une carte permet de redéployer les unités récupérées.

Le JSON d’une attaque terminée peut être rouvert avec **Ouvrir un fichier
de rejeu**. Il contient le village, l’armée et les ordres horodatés.

### Studio de replay

Ouvre le **Studio de replay** dans le panneau **Attaque** ou sous le score
après un combat du village principal. Le Studio démarre avec une seule attaque.
Déplace le curseur ou sélectionne un événement dans **Analyse** pour accéder
au moment correspondant. Sélectionne un ordre pour le déplacer sur la carte
ou dans le temps. Chaque piste conserve son historique de modifications.

À gauche, **+ Comparer** permet d’ouvrir un deuxième replay ou de dupliquer
le premier. Les deux attaques restent synchronisées. Tu peux exporter la
variante en JSON ou enregistrer un extrait en GIF ou WebM. Le fichier
d’origine reste intact.

Le Studio nécessite un moteur actif qui fournit les données visuelles des
troupes. Les liens fonctionnent sur le même serveur local pendant 24 heures
au maximum et disparaissent à son arrêt.

## Intégration

Les mêmes réglages `armyProgression` servent à l’aperçu, au planifié et au
direct dans `/api/army`, `/api/inference` et `/api/live`.

```json
{"armyProgression":{"townHall":12,"method":"grouped","percent":50,"seed":24}}
```

Les méthodes sont `uniform`, `random` et `grouped`.
Les scripts Python peuvent réutiliser `apply_army_progression` et
`build_replay`. Le [guide anglais](README.md#api) recense les routes et leurs
paramètres. Le [guide du moteur](../clash-replay/README.fr.md) couvre le
lancement, le test de référence et les interfaces Python et C.

## Tests

Avec Python 3.11 ou plus récent et Node.js 24 ou plus récent, lance les [tests du projet](README.md#test). Les cas qui nécessitent les tables locales sont ignorés tant que ces données sont absentes.
