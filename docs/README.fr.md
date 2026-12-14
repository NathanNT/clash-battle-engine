<h1 align="center">
  <img src="../tools/village-viewer/web/playground-logo.svg" width="56" height="56" align="absmiddle" alt="">
  Clash Battle Engine
</h1>

<p align="center">
  <picture>
    <source media="(max-width: 720px)" srcset="images/clash-playground-attack-mobile.gif">
    <img src="images/clash-playground-attack.gif" width="100%" alt="Clash Playground rejoue une attaque RC Walk Root Riders à trois étoiles sur un village HDV 17">
  </picture>
</p>

<p align="center">
  <a href="media/clash-playground-v1-demo.gif"><strong>Démo (GIF)</strong></a>
  · <a href="media/clash-playground-v1-en.mp4" title="Démo complète en anglais avec son, 1 min, 21 Mo">MP4 1080p</a>
  · <a href="#lancer-lapplication">Démarrer</a>
  · <a href="../README.md">English</a>
</p>

Crée ta base dans l’[éditeur de villages](../tools/village-viewer/README.fr.md#créer-et-tester-un-village) de **Clash Playground**, teste-la en direct ou en mode planifié, puis regarde le [rejeu animé](../tools/village-viewer/README.fr.md#animations-de-combat) pour repérer les failles de tes défenses. Les trois modes utilisent le moteur natif du jeu avec le pont 19.32.4 à jour. La [Maison des ouvriers](../tools/village-viewer/README.fr.md#maison-des-ouvriers) et la [Capitale de clan](../tools/village-viewer/README.fr.md#capitale-de-clan) restent expérimentales.

## Lancer l’application

### Aperçu hors ligne

L’[aperçu](../tools/village-viewer/README.fr.md#ouvrir-laperçu) permet d’explorer les 15 plans du village principal, de l’HDV 7 à l’HDV 19. Python 3.11 ou plus récent suffit.

```sh
python3 tools/village-viewer/preview.py
```

### Éditeurs et combats

Suis le [guide du mode complet](../tools/village-viewer/README.fr.md#lancer-le-mode-complet) pour Linux ou Windows. Une fois la base de données du jeu prête, lance `python3 tools/village-viewer/serve.py` pour accéder aux éditeurs, à la Maison des ouvriers et à la Capitale de clan.

Pour simuler un combat, suis le [démarrage rapide du moteur](../tools/clash-replay/README.fr.md#premier-combat). Il compile le pont localement avec le NDK Android r30, prépare les données depuis l’APK compatible et vérifie un combat de référence. Lance ensuite l’interface avec le runtime préparé.

```sh
# Linux x86-64 ou WSL2 avec Docker et une archive système Android locale
bash tools/village-viewer/run_linux.sh --resident-runtime /chemin/vers/android-api34-x86_64.tar

# Exécuter le moteur dans une VM Android x86-64 hors ligne via ADB
bash tools/village-viewer/run_linux.sh --android-serial emulator-5554
```

Ouvre [Clash Playground](http://127.0.0.1:8788/?lang=fr). La galerie hors ligne comprend [15 villages principaux](../examples/villages/), 15 plans de la Maison des ouvriers et 30 plans de la capitale de clan répartis entre les neuf districts. Tu peux filtrer les plans par district et par niveau. Les deux dernières séries ont été reconstituées à partir d’images publiques. Le terrain, les pièges, les remparts et les niveaux des bâtiments sont estimés. La vidéo utilise des graphismes locaux facultatifs. Les ressources et les tables extraites du jeu restent sur ta machine.

## Simulation et rejeux

Pour le village principal, le worker charge le moteur natif une fois et avance chaque combat tick par tick. Les modes direct et planifié partagent la même simulation. Tu peux exporter un combat terminé pour retrouver son village et rejouer ses ordres. Les interfaces Python et C pilotent aussi des simulations par lots, l’avancement pas à pas et la collecte d’état pour la recherche de stratégies. [Guide du moteur résident](../tools/clash-replay/README.fr.md)

Le dépôt contient les sources du pont et l’exécutable du worker. Le mode complet utilise des copies locales de `libclash_sim.so` et de `libg.so`, les bibliothèques Android et les données de jeu correspondantes.

L’[exemple de rejeu](catalog-replay.md) part d’un layout du catalogue, lance le combat par API et produit un fichier à ouvrir dans le Playground. Les [benchmarks reproductibles](performance.md) indiquent le temps de démarrage, la latence à chaud, le débit et la mémoire des workers.

<details>
<summary>Projets internes et historique</summary>

| Projet | Rôle |
| --- | --- |
| Clash Layout DB | Notre catalogue compte environ 5 000 plans, classés par HDV et par type de base. Les [15 plans du village principal](../examples/villages/) fournis avec Clash Playground en sont issus. |
| Clash Layout Resolver | Cet outil interne utilise une session de jeu authentifiée pour récupérer des plans à partir de liens de partage. Le résolveur connecté fonctionne séparément du simulateur. Seuls les [outils de traitement hors ligne des plans enregistrés](../tools/share-link-resolver/) figurent dans ce dépôt. |
| Visual Layout Resolver | La vision par ordinateur permet de reconstituer des villages à partir de captures d’écran sans se connecter au jeu. C’est ainsi que nous avons obtenu les [15 plans de la Maison des ouvriers et les 30 plans de la capitale de clan](../tools/village-viewer/web/public-plans.json). |
| Scripts de stratégie | Nos scripts s’exécutent uniquement dans des simulations hors ligne. Nous développons des stratégies pour environ 80 compositions d’armée afin de tester où déployer les troupes et quand lancer les sorts. Retrouve l’attaque RC Walk Root Riders à l’HDV 17 en [vue isométrique](images/clash-playground-attack.gif) ou en [vue de haut](images/clash-playground-top-down.png). |
| Clash of Clans | Notre projet de recherche documente les mécaniques de combat, les formats de fichiers et les ressources du jeu. Les données de référence sont conservées par version du client. |
| Clash RL | Nous entraînons un modèle d’apprentissage par renforcement sur des combats simulés pour explorer le coaching assisté par IA. Sa publication est prévue. |

Le projet a commencé avec un simulateur C++ déterministe. Chaque nouvelle unité ou défense demandait de réimplémenter et de vérifier ses règles, et des écarts de timing pouvaient changer l’issue du combat. Le moteur C++, son visualiseur et sa capture sont disponibles dans la [branche archive](https://github.com/NathanNT/clash-battle-engine/tree/archive).

</details>

Ce contenu n’est pas officiel et n’a pas reçu le soutien de Supercell. Pour en savoir plus, consulte le [règlement de Supercell sur les contenus créés par les fans](https://supercell.com/en/fan-content-policy/fr/).

[Avertissement complet](DISCLAIMER.fr.md) · [Licence MIT du code original](../LICENSE)
