# Bibliothèque de simulation résidente

[EN](README.md) · [FR](README.fr.md)

Le pont charge le moteur Clash of Clans Android x86-64 19.32.4. Chaque
worker garde ses tables en mémoire et exécute un combat à la fois.
Le serveur web et les intégrations Python utilisent la même interface.

## Runtime local

Le pont `libclash_sim.so` et son exécutable `replay-worker` se trouvent
dans [`bin/android-x86_64/`](bin/android-x86_64/). Le [lanceur](../village-viewer/README.fr.md#lancer-le-mode-complet)
prépare les tables et le moteur localement à partir de l’APK universel. Les clients Python peuvent préparer les mêmes fichiers.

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
Docker charge le pont du dépôt. Une installation locale de Bionic charge
le pont et l’exécutable de son bundle. Utilise un bundle compilé depuis
ce dépôt pour disposer des fonctions actuelles.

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
