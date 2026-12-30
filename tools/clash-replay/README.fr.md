# Bibliothèque de simulation résidente

[EN](README.md) · [FR](README.fr.md) · [简体中文](README.zh-CN.md)

Le pont charge le moteur Clash of Clans Android x86-64 19.32.4 ou 19.32.21.
La version de la bibliothèque est reconnue à partir de sa propre signature au
chargement de `libg.so`, donc le même worker sert les deux versions.
Chaque worker garde ses tables en mémoire et exécute un combat à la fois.
Le serveur web et les intégrations Python utilisent la même interface.
Utilise la bibliothèque et les tables de la même version ; elles doivent
provenir de ta propre copie du jeu.

## Premier combat

Utilise Python 3.11 ou plus récent, le NDK Android r30 et
l’[APK universel compatible](../village-viewer/README.fr.md#lancer-le-mode-complet).
Sous Linux x86-64 ou WSL2, lance Docker et fournis l’[archive système Android](../village-viewer/README.fr.md#linux-x86-64-ou-wsl2).

```sh
python3 -B tools/clash-replay/verify_reference.py \
  --apk /chemin/vers/Clash.apk --ndk /chemin/vers/android-ndk-r30 \
  --resident-runtime /chemin/vers/android-api34-x86_64.tar
```

Pour une VM Android x86-64 hors ligne, remplace `--resident-runtime` et son chemin par
`--android-serial emulator-5554`. Sous Windows, utilise `py -3` et des
chemins Windows. Si nécessaire, précise le chemin d’ADB avec `--adb /chemin/vers/adb`.

Le premier lancement compile le pont et le worker dans `.tools/game-runtime/`,
prépare les tables et vérifie trois fois le [combat de référence](../../examples/reference-19.32.4/result.json).
Chaque exécution doit donner 3 étoiles, 100 % de destruction et un dernier
tick à 1316. Le script vérifie aussi le même scénario sans déploiement.

Pour mettre à jour un moteur existant, arrête le serveur puis relance cette commande avec `--ndk`. Elle recompile le pont et le worker en conservant les tables locales. Sans `--ndk`, le lanceur réutilise le cache.

## Variantes de l’HDV 19

Pour le plan par défaut du village principal (emplacement `0`), la ligne de
l’HDV dans `level.buildings` utilise `"lvl": 18` et
`"building_variant": {"0": 119000001}` pour la variante archers.
Le moteur attend un objet par plan et ignore un identifiant numérique seul.
Conserve les clés de plan des replays enregistrés.

Le défenseur doit remplir les conditions de la variante. Pour un replay de test,
ajoute un laboratoire de niveau 17 (`data: 1000007`, `lvl: 16`) au village
et des archers de niveau 15 (`{"id": 4000001, "cnt": 14}`) dans
`defender.unit_upgrades`. Le moteur fait sortir les archers quand une troupe
admissible entre à portée.

Pour recompiler un pont en cache, relance la première commande avec `--apk`
et `--ndk`. Elle vérifie aussi un replay HDV 19 avec et sans la variante.
Pour répéter le contrôle sur un moteur déjà préparé, ajoute `--check-variants`
aux arguments habituels de `verify_reference.py`.

## Maison des ouvriers et Capitale de clan

Dans [native_trial.py](../village-viewer/native_trial.py), `simulate` prépare le terrain, les troupes et les ordres. [replay_document.c](replay_document.c) charge cet état dans le moteur. Le worker annonce `districtReplayVersion: 1` quand il prend en charge ces modes.

Pour tester les 45 plans du catalogue après la préparation, définis `CLASH_TRIAL_RUNTIME` avec le chemin de l’archive système Android sous Linux ou `CLASH_TRIAL_SERIAL` avec le numéro de série de la VM Android hors ligne. Lance ensuite `python3 -B -m unittest discover -s tools/village-viewer -p test_native_trial.py`.

## Runtime local

L’exécutable `replay-worker` se trouve dans [`bin/android-x86_64/`](bin/android-x86_64/).
Place une copie locale compatible de `libclash_sim.so` dans le même dossier.
Le [lanceur](../village-viewer/README.fr.md#lancer-le-mode-complet)
prépare le moteur à partir de ce pont et de l’APK universel.

```sh
python3 tools/clash-replay/prepare_game.py --apk /chemin/vers/Clash.apk
python3 tools/clash-replay/verify_reference.py --android-serial emulator-5554
```

Sous Linux, utilise l’archive système Android locale décrite dans le guide du lanceur.

```sh
python3 tools/clash-replay/verify_reference.py --resident-runtime /chemin/vers/android-api34-x86_64.tar
```

Le lanceur accepte aussi les deux anciennes archives d’entraînement.
`rootfs.tar` fournit Bionic et les bibliothèques système Android x86-64.
Le moteur du jeu 19.32.4 se trouve dans `/data/local/tmp/clash-bundle/lib/libg.so`,
ses dépendances dans le même dossier et ses tables sous `/data/local/tmp/clash-bundle/assets/`.
Le lanceur restaure les données du visualiseur depuis `workspace.tar.gz`.
Les chemins suivants sont relatifs à la racine de cette archive.

| Chemin | Contenu |
| --- | --- |
| `extracts/derived/game-data-19.32.4/game_database/` et `release.json` | Entités du jeu et informations sur la version. |
| `extracts/derived/game-data-19.32.4/decoded/` | Tables décodées pour la configuration et la progression. |
| `extracts/derived/offline-replay-19.32.4/th19-yeti9-local.json` | Modèle de rejeu de la même version pour construire une attaque. |
| `extracts/derived/layout-resolution-catalog/layouts/` | Villages du catalogue, facultatifs pour les imports individuels. |
| `extracts/derived/clash-layout-db/data/` | Métadonnées facultatives du catalogue. |
| `extracts/derived/village-viewer/compositions/` | Compositions enregistrées, facultatives. |

Quand tu fournis un bundle préparé par le démarrage rapide, Docker charge
son pont et son worker. Pour une archive plus ancienne, Docker peut utiliser un pont et un worker
compatibles placés dans le dépôt. Utilise un bundle compilé depuis les
sources actuelles pour disposer des fonctions récentes.

## Vérifier et piloter le moteur

```sh
python3 -B tools/clash-replay/verify_reference.py --resident-runtime /chemin/vers/rootfs.tar
```

Cette commande effectue les mêmes contrôles que le premier combat avec le
moteur de l’archive.

### Python

Ajoute `tools/clash-replay/` au chemin de recherche des modules Python.
Depuis la racine du dépôt, adapte le chemin de `rootfs.tar` dans cet exemple.

```python
import json
from pathlib import Path

from clash_sim import ReplayPool
from linux_runtime import linux_worker_command

command = linux_worker_command(archive=Path("/path/to/rootfs.tar"))
document = json.loads(Path("examples/reference-19.32.4/attack.json").read_bytes())
first_tick = document["cmd"][0]["c"]["base"]["t"]

with ReplayPool(2, worker_command=command) as pool:
    score = pool.run(document)
    batch = pool.run_many([document, {**document, "cmd": []}])
    with pool.session({**document, "cmd": []}) as battle:
        battle.live_step(first_tick, buildings=False, actors=False)
        observation = battle.live_step(first_tick + 1, document["cmd"], actor_health=True)
        battle.reset()
```

`run` simule un rejeu et `run_many` en traite plusieurs. Chaque document peut
être fourni sous forme d’objet Python ou d’octets UTF-8. Les paramètres
`ticks` et `actor_ticks` désignent les instants de capture des bâtiments et
des unités. Chacun accepte jusqu’à 512 ticks absolus, triés et sans doublon.
Selon le worker, `actor_health`, `projectiles`, `spells` et `defenses` ajoutent
des observations sur les points de vie, les projectiles, les sorts et les défenses.

Une session réserve un worker. `step_to` avance jusqu’au tick demandé et
peut déployer une troupe. `live_step` enregistre les ordres au tick courant,
puis avance vers le tick demandé. Pour un seul ordre, `commandApplied` indique
le résultat observé. La valeur `null` signifie que le moteur n’a pas pu
confirmer le résultat immédiatement. Avec un worker compatible, `recalls=True`
permet de suivre les groupes récupérés par le sort de Rappel.

Un tick dure 16 ms et une case correspond à 512 unités de coordonnées.
Pour mesurer les performances du calcul du score seul, désactive les observations
visuelles. `reset` recharge le scénario et conserve les tables en mémoire.
`pool.memory()` indique la mémoire résidente et le temps CPU des workers.

### Compiler le pont

Le NDK Android r30 permet de recompiler les deux binaires à partir des sources.

```sh
python3 -B tools/clash-replay/clash_sim.py \
  --worker-dir tools/clash-replay/bin/android-x86_64 --ndk /path/to/android-ndk-r30
```

Les fonctions de l’interface C sont déclarées dans [`clash_sim.h`](clash_sim.h).
Passe les chemins de la bibliothèque et des données à `clash_initialize`.
Utilise `clash_run` pour un rejeu complet ou `clash_load`, `clash_live_step`,
`clash_state` et `clash_close` pour une session interactive. Libère les tampons
d’observation avec les fonctions prévues à cet effet.

L’ancien outil de référence assisté par le client ARM64 conserve son propre
profil dans [`build.ps1`](build.ps1) et [`inspect_document.py`](inspect_document.py).

## Mesures

Une fois les données restaurées par le lanceur web, les commandes
suivantes mesurent la latence et le débit, puis exécutent un petit exemple
d’apprentissage avec deux environnements.

```sh
python3 -B tools/clash-replay/benchmark.py --resident-runtime /chemin/vers/rootfs.tar --workers 1 2 4
python3 -B tools/clash-replay/rl_example.py --resident-runtime /chemin/vers/rootfs.tar
```

Le test vérifie la répétabilité des résultats et mesure le démarrage à froid,
la latence du moteur résident (p50, p95 et p99), le débit en parallèle et la mémoire.
Les [mesures publiées](../../docs/performance.fr.md) donnent aussi la commande
pour un bundle et une archive système préparés séparément.
L’[exemple d’apprentissage](rl_example.py) calcule une récompense à partir des
points de vie des bâtiments et des étoiles obtenues.
