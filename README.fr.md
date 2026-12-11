# Clash Battle Engine

Clash Playground permet de jouer et de rejouer des attaques de Clash of Clans en local. Charge un plan de village, règle les niveaux et les défenses, puis crée ou importe une armée. L’attaque peut se jouer en direct ou être programmée et calculée à pleine vitesse.

![Clash Playground rejoue une attaque RC Walk Root Riders HDV 17 jouée par un script de stratégie, des premiers déploiements jusqu’à trois étoiles et 100 %](docs/images/clash-playground-attack.gif)

![La même attaque en vue de haut, avec les sorts d’invisibilité et de croissance au cœur du village](docs/images/clash-playground-top-down.png)

## Lancer l’application

Explore un village d’exemple dans le navigateur avec Python 3.11 ou plus récent.

```sh
python3 tools/village-viewer/preview.py
```

Suis le [démarrage rapide du moteur](tools/clash-replay/README.fr.md#premier-combat). Il compile le pont localement avec le NDK Android r30, prépare les données depuis l’APK compatible et vérifie un combat de référence. Lance ensuite l’interface avec le runtime préparé.

```sh
# Linux x86-64 ou WSL2 avec Docker et une archive système Android locale
bash tools/village-viewer/run_linux.sh --resident-runtime /chemin/vers/android-api34-x86_64.tar

# Exécuter le moteur dans une VM Android x86-64 hors ligne via ADB
bash tools/village-viewer/run_linux.sh --android-serial emulator-5554
```

Ouvre [Clash Playground](http://127.0.0.1:8788/?lang=fr). Le [guide de Clash Playground](tools/village-viewer/README.fr.md#lancer-le-mode-complet) explique comment exporter l’environnement Linux, lancer l’application depuis Windows et mettre le catalogue en cache pour jouer hors ligne.

## Simulation et rejeux

Le worker charge le moteur natif une fois et avance chaque combat tick par tick. Les modes direct et planifié partagent la même simulation. Tu peux exporter un combat terminé pour retrouver son village et rejouer ses ordres. Les interfaces Python et C pilotent aussi des simulations par lots, l’avancement pas à pas et la collecte d’état pour la recherche de stratégies. [Guide du moteur résident](tools/clash-replay/README.fr.md)

Le dépôt contient les sources du pont et l’exécutable du worker. Le mode complet utilise des copies locales de `libclash_sim.so` et de `libg.so`, les bibliothèques Android et les données de jeu correspondantes.

L’[exemple de rejeu](docs/catalog-replay.md) part d’un layout du catalogue, lance le combat par API et produit un fichier à ouvrir dans le Playground. Les [benchmarks reproductibles](docs/performance.md) indiquent le temps de démarrage, la latence à chaud, le débit et la mémoire des workers.

## Projets liés

| Projet | Accès | Rôle |
| --- | --- | --- |
| [Clash Layout DB](https://github.com/NathanNT/clash-layout-db) | Public | Catalogue de plans de villages et liens de copie. |
| [Clash Layout Resolver](https://github.com/NathanNT/clash-layout-resolver) | Privé | Exporte les liens de partage sous forme de plans structurés. |
| [Clash of Clans](https://github.com/NathanNT/clash-of-clans) | Privé | Recherche et données de référence versionnées sur le jeu, ses ressources et ses formats. |
| Clash RL | Bientôt | Modèle d’apprentissage par renforcement qui joue des attaques sur ce moteur. En cours de développement. |

Le projet a commencé avec un simulateur C++ déterministe. Chaque nouvelle unité ou défense demandait de réimplémenter et de vérifier ses règles, et des écarts de timing pouvaient changer l’issue du combat. Le moteur C++, son visualiseur et sa capture sont disponibles dans la [branche archive](https://github.com/NathanNT/clash-battle-engine/tree/archive).

Le code original est sous [licence MIT](LICENSE). Clash Playground et ses captures sont du contenu de fans non officiel. [Politique de contenu de fans de Supercell](https://supercell.com/en/fan-content-policy/fr/)

[EN](README.md) · [FR](README.fr.md)
