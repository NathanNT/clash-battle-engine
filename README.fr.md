# Clash Battle Engine

Clash Playground permet de jouer et de rejouer des attaques de Clash of Clans en local. Charge un plan de village, règle les niveaux et les défenses, puis crée ou importe une armée. L’attaque peut se jouer en direct ou être programmée et calculée à pleine vitesse.

![Clash Playground en vue isométrique sur le plan Défense n° 1 HDV 18 avec une armée prête à être déployée](docs/images/clash-playground-isometric.png)

![Le même village en vue de haut avec son quadrillage, ses remparts et ses bâtiments](docs/images/clash-playground-top-down.png)

## Lancer l’application

Explore un village d’exemple dans le navigateur avec Python 3.11 ou plus récent.

```sh
python3 tools/village-viewer/preview.py
```

Pour jouer un combat, fournis l’[APK universel 19.32.4 (190032005)](https://www.apkmirror.com/apk/supercell/clash-of-clans/clash-of-clans-19-32-4-release/clash-of-clans-19-32-4-2-android-apk-download/) et une copie locale compatible du pont `libclash_sim.so`. Le lanceur vérifie les fichiers et prépare le moteur et les tables localement. Le Playground récupère le [catalogue public Clash Layout DB](https://github.com/NathanNT/clash-layout-db) et met les fichiers en cache par HDV.

```sh
# Linux x86-64 ou WSL2 avec Docker et une archive système Android locale
bash tools/village-viewer/run_linux.sh --apk /chemin/vers/Clash.apk --resident-runtime /chemin/vers/android-api34-x86_64.tar

# Exécuter le moteur dans une VM Android x86-64 hors ligne via ADB
bash tools/village-viewer/run_linux.sh --apk /chemin/vers/Clash.apk --android-serial emulator-5554
```

Ouvre [Clash Playground](http://127.0.0.1:8788/?lang=fr). Le [guide de Clash Playground](tools/village-viewer/README.fr.md#lancer-le-mode-complet) explique comment exporter l’environnement Linux, lancer l’application depuis Windows et mettre le catalogue en cache pour jouer hors ligne.

## Simulation et rejeux

Le worker charge le moteur natif une fois et avance chaque combat tick par tick. Les modes direct et planifié partagent la même simulation. Tu peux exporter un combat terminé pour retrouver son village et rejouer ses ordres. Les interfaces Python et C pilotent aussi des simulations par lots, l’avancement pas à pas et la collecte d’état pour la recherche de stratégies. [Guide du moteur résident](tools/clash-replay/README.fr.md)

Le dépôt contient les sources du pont et l’exécutable du worker. Le mode complet utilise des copies locales de `libclash_sim.so` et de `libg.so`, les bibliothèques Android et les données de jeu correspondantes.

## Projets liés

| Projet | Accès | Rôle |
| --- | --- | --- |
| [Clash Layout DB](https://github.com/NathanNT/clash-layout-db) | Public | Catalogue de plans de villages et liens de copie. |
| [Clash Layout Resolver](https://github.com/NathanNT/clash-layout-resolver) | Privé | Exporte les liens de partage sous forme de plans structurés. |
| [Clash of Clans](https://github.com/NathanNT/clash-of-clans) | Privé | Recherche et données de référence versionnées sur le jeu, ses ressources et ses formats. |

Le projet a commencé avec un simulateur C++ déterministe. Chaque nouvelle unité ou défense demandait de réimplémenter et de vérifier ses règles, et des écarts de timing pouvaient changer l’issue du combat. Le moteur C++, son visualiseur et sa capture sont disponibles dans la [branche archive](https://github.com/NathanNT/clash-battle-engine/tree/archive).

Le code original est sous [licence MIT](LICENSE). Clash Playground et ses captures sont du contenu de fans non officiel. [Politique de contenu de fans de Supercell](https://supercell.com/en/fan-content-policy/fr/)

[EN](README.md) · [FR](README.fr.md)
