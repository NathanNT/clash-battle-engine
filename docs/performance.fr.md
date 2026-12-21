# Performances du moteur résident

[English](performance.md) · [简体中文](performance.zh-CN.md) · [Présentation du projet](README.fr.md)

Les mesures ont été réalisées sur un Intel Core i5-14600K. Ubuntu 24.04 sous WSL2
disposait de 15 processeurs logiques. Docker 29.1.3 exécutait un worker Android
x86-64 hors ligne par conteneur. Le bundle du jeu avait été préparé localement
avec le NDK Android r30.

| Workers | Démarrage du pool (ms) | Requête à chaud p50 (ms) | Requête à chaud p95 (ms) | Moteur natif p50 (ms) | Simulations parallèles/s | RSS totale (Mio) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1 593,0 | 2,510 | 3,123 | 1,366 | 377,1 | 138,0 |
| 2 | 1 565,7 | 2,946 | 3,788 | 1,617 | 702,2 | 276,0 |
| 4 | 1 874,5 | 3,441 | 3,914 | 1,982 | 1 042,1 | 552,1 |

Le démarrage du pool comprend la création des conteneurs et l’initialisation
des workers. L’image Docker est déjà en cache et le bundle est prêt.
La latence à chaud inclut le traitement Python et les communications entre
processus. Le temps natif couvre la lecture des données, la préparation du
terrain et les ticks de combat. La RSS totale est la somme des mémoires
résidentes des workers après chargement.

La colonne p50 donne la médiane. La colonne p95 indique le temps que
95 % des requêtes ne dépassent pas.

La latence à chaud est mesurée sur [l’attaque de référence de 1 316 ticks](../examples/reference-19.32.4/attack.json).
Pour mesurer le débit, le test alterne cette attaque et le même scénario sans
déploiement. Il vérifie la répétabilité des scores sans enregistrer d’instantanés.
Ces chiffres concernent ce petit scénario. La taille du village, la durée de
la bataille et la capture d’état peuvent modifier les temps mesurés.

## Reproduire les mesures

Suis le [guide du premier combat](../tools/clash-replay/README.fr.md#premier-combat).
Depuis la racine du dépôt, lance la commande suivante avec la même archive
système Android. Adapte le chemin à ton installation.

```sh
python3 -B tools/clash-replay/benchmark.py \
  --resident-runtime /path/to/android-api34-x86_64.tar \
  --bundle .tools/game-runtime/19.32.4 \
  --workers 1 2 4 --samples 128 --warmup 24 --stress 512 \
  --output .tools/benchmark-docker.json
```

Le JSON indique aussi les percentiles de latence, les durées des étapes du
moteur natif, les temps de réinitialisation et d’avancement pas à pas en mode
interactif, la latence des requêtes parallèles, le temps CPU et la RSS par worker.
Ajoute `--frames` pour mesurer le coût de quatre captures de l’état des bâtiments.
