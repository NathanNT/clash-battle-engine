# Bibliothèque de simulation résidente

[EN](README.md) · [FR](README.fr.md) · [简体中文](README.zh-CN.md)

Le pont charge le moteur Clash of Clans Android x86-64 19.32.4. Chaque
worker garde ses tables en mémoire et exécute un combat à la fois.
Le serveur web et les intégrations Python utilisent la même interface.

## Premier combat

Utilise Python 3.11 ou plus récent, le NDK Android r30 et
l’[APK universel compatible](../village-viewer/README.fr.md#lancer-le-mode-complet).
Sous Linux x86-64 ou WSL2, lance Docker et fournis l’archive système Android.

```sh
python3 -B tools/clash-replay/verify_reference.py \
  --apk /chemin/vers/Clash.apk --ndk /chemin/vers/android-ndk-r30 \
  --resident-runtime /chemin/vers/android-api34-x86_64.tar
```

Pour une VM Android x86-64 hors ligne, remplace `--resident-runtime` par
`--android-serial emulator-5554`. Sous Windows, utilise `py -3` et des
chemins Windows. Le premier lancement compile le pont et le worker dans
`.tools/game-runtime/`, prépare les tables et vérifie le combat de référence.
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

Les anciennes archives du pipeline RL restent compatibles.

- `rootfs.tar` fournit Bionic, les bibliothèques système et la
  bibliothèque de jeu x86-64 19.32.4, avec ses dépendances et ses tables.
  Le bundle est attendu sous `/data/local/tmp/clash-bundle/`.
- `workspace.tar.gz` fournit les données du visualiseur sous
  `extracts/derived/`, notamment la base de jeu 19.32.4, les tables décodées
  et le modèle natif de rejeu. Les layouts, métadonnées et compositions
  peuvent également être restaurés depuis cette archive.

Les chemins précis sont dans le [contrat des archives](README.md#local-runtime).
Quand tu fournis un bundle préparé par le démarrage rapide, Docker charge
son pont et son worker. Pour une archive plus ancienne, Docker peut utiliser un pont et un worker
compatibles placés dans le dépôt. Utilise un bundle compilé depuis les
sources actuelles pour disposer des fonctions récentes.

## Vérifier et piloter le moteur

```sh
python3 -B tools/clash-replay/verify_reference.py --resident-runtime /chemin/vers/rootfs.tar
```

Le test contrôle trois exécutions du rejeu de référence, puis le scénario
sans déploiement. Il compare le score au résultat enregistré.

`ReplayPool.run` calcule un rejeu, `run_many` traite un lot et
`session` réserve un worker pour approfondir un combat. `live_step`
envoie les ordres au tick courant et renvoie les observations demandées.
Les positions sont en 1/512 de case. Un tick dure 16 ms. Le moteur peut
renvoyer uniquement le score ou relever les bâtiments, unités, projectiles,
sorts et états de défense.

La [référence Python](README.md#python) fournit un exemple complet.
L’interface C est déclarée dans [`clash_sim.h`](clash_sim.h).

## Mesures

Une fois les données restaurées par le lanceur web, les commandes
suivantes mesurent la latence et le débit, puis exécutent un petit exemple
d’apprentissage avec deux environnements.

```sh
python3 -B tools/clash-replay/benchmark.py --resident-runtime /chemin/vers/rootfs.tar --workers 1 2 4
python3 -B tools/clash-replay/rl_example.py --resident-runtime /chemin/vers/rootfs.tar
```

Pour recompiler le pont à partir des sources, consulte la
[commande NDK](README.md#build-the-bridge).
Les [mesures publiées](../../docs/performance.md) donnent aussi la commande
pour un bundle et une archive système préparés séparément.
