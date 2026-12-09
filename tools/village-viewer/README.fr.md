# Clash Playground

[EN](README.md) · [FR](README.fr.md)

Le visualiseur permet d’inspecter un plan et de jouer des attaques dans le navigateur.

## Ouvrir l’aperçu

Depuis la racine du dépôt, exécute la commande suivante avec Python 3.11
ou plus récent. Sous Windows, tu peux utiliser `py -3`.

```sh
python3 tools/village-viewer/preview.py
```

Ouvre [localhost:8788](http://127.0.0.1:8788/?lang=fr). L’aperçu présente un
plan d’exemple original avec des repères géométriques. Tu peux basculer entre
**Isométrique** et **Vue de haut**, inspecter un placement, déplacer la caméra
et zoomer. Les liens **EN** et **FR** choisissent la langue.

## Lancer le mode complet

Utilise Python 3.11 ou plus récent et l’[APK universel 19.32.4 (190032005)](https://www.apkmirror.com/apk/supercell/clash-of-clans/clash-of-clans-19-32-4-release/clash-of-clans-19-32-4-2-android-apk-download/). Son empreinte SHA-256 est indiquée dans le [guide anglais](README.md#start-the-full-application).

Le [démarrage rapide](../clash-replay/README.fr.md#premier-combat) compile le pont et prépare les tables et le moteur. Si tu as déjà compilé un pont compatible séparément, place-le dans le [dossier du worker](../clash-replay/bin/android-x86_64/) et passe `--apk` au lanceur pour préparer le même cache. Le Playground télécharge le catalogue public puis charge chaque HDV à la demande. L’application s’ouvre sur [localhost:8788](http://127.0.0.1:8788/?lang=fr).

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

`--prefetch-layouts` télécharge tous les plans résolus. Une fois le cache rempli, `--offline-layouts` permet de démarrer sans connexion. `--resident-workers` règle le nombre de workers et `--port` change le port du navigateur. Les options `--sprite-archive` et `--rendered-sprites` chargent tes sprites locaux. Le rendu utilise des formes pour les bâtiments sans sprite.

Le lanceur accepte aussi les anciennes archives `rootfs.tar` et `workspace.tar.gz`. Le [guide du moteur](../clash-replay/README.fr.md#runtime-local) détaille les fichiers attendus.

## Préparer puis jouer l’attaque

1. Choisis l’HDV et le plan, ou importe un fichier JSON, JCL ou CJSON
   synthétique. Le remplissage fixe les niveaux des bâtiments et des murs.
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

En mode **En direct**, tu disposes de 30 secondes pour observer le village.
Le premier déploiement accepté lance le chrono. Tu peux jouer à ×1, ×2, ×4,
choisir une vitesse, mettre en pause et reprendre. Le moteur valide les
placements. Avec Rappel, une carte permet de redéployer les unités récupérées.

Le JSON d’une attaque terminée peut être rouvert avec **Ouvrir un fichier
de rejeu**. Il contient le village, l’armée et les ordres horodatés.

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
