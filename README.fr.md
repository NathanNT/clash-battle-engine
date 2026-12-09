# Clash Battle Engine

Clash Playground permet de jouer et de rejouer des attaques de Clash of Clans en local. Charge un plan de village, règle les niveaux et les défenses, puis crée ou importe une armée. L’attaque peut se jouer en direct ou être programmée et calculée à pleine vitesse.

![Clash Playground en vue isométrique sur le plan Défense n° 1 HDV 18 avec une armée prête à être déployée](docs/images/clash-playground-isometric.png)

![Le même village en vue de haut avec son quadrillage, ses remparts et ses bâtiments](docs/images/clash-playground-top-down.png)

## Lancer l’application

Explore un village d’exemple dans le navigateur avec Python 3.11 ou plus récent.

```sh
python3 tools/village-viewer/preview.py
```

Pour le combat en direct, les attaques planifiées et l’import de rejeux, utilise le runtime local Android x86-64 19.32.4 et les données correspondantes sous Linux ou WSL2. Place `rootfs.tar` et `workspace.tar.gz` dans le même dossier, puis lance la commande suivante.

```sh
bash tools/village-viewer/run_linux.sh --resident-runtime /chemin/vers/rootfs.tar
```

Ouvre [Clash Playground](http://127.0.0.1:8788/?lang=fr). Le lanceur prépare la dépendance Python, restaure les données locales et charge le pont fourni dans le runtime. Les prérequis, chemins et erreurs courantes sont détaillés dans le [guide de Clash Playground](tools/village-viewer/README.fr.md).

## Simulation et rejeux

Le worker charge le moteur natif une fois et avance chaque combat tick par tick. Les modes direct et planifié partagent la même simulation. Tu peux exporter un combat terminé pour retrouver son village et rejouer ses ordres. Les interfaces Python et C pilotent aussi des simulations par lots, l’avancement pas à pas et la collecte d’état pour la recherche de stratégies. [Guide du moteur résident](tools/clash-replay/README.fr.md)

Le dépôt contient le pont original `libclash_sim.so`, son exécutable et leurs sources. Le mode complet utilise une copie locale de `libg.so`, des bibliothèques Android et des données de jeu correspondantes.

## Projets liés

| Projet | Accès | Rôle |
| --- | --- | --- |
| [Clash Layout DB](https://github.com/NathanNT/clash-layout-db) | Public | Catalogue de plans de villages et liens de copie. |
| [Clash Layout Resolver](https://github.com/NathanNT/clash-layout-resolver) | Privé | Exporte les liens de partage sous forme de plans structurés. |
| [Clash of Clans](https://github.com/NathanNT/clash-of-clans) | Privé | Recherche et données de référence versionnées sur le jeu, ses ressources et ses formats. |

Le projet a commencé avec un simulateur C++ déterministe. Chaque nouvelle unité ou défense demandait de réimplémenter et de vérifier ses règles, et des écarts de timing pouvaient changer l’issue du combat. Le moteur C++, son visualiseur et sa capture sont disponibles dans la [branche archive](https://github.com/NathanNT/clash-battle-engine/tree/archive).

Le code original est sous [licence MIT](LICENSE). Clash Playground et ses captures sont du contenu de fans non officiel. [Politique de contenu de fans de Supercell](https://supercell.com/en/fan-content-policy/fr/)

[EN](README.md) · [FR](README.fr.md)
