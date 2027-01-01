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
  · <a href="#contribuer">Contribuer</a>
  · <a href="../README.md">English</a>
  · <a href="README.zh-CN.md">简体中文</a>
</p>

Crée ta base dans l’[éditeur de villages](../tools/village-viewer/README.fr.md#créer-et-tester-un-village) de **Clash Playground**, teste-la en direct ou en mode planifié, puis regarde le [rejeu animé](../tools/village-viewer/README.fr.md#animations-de-combat) pour repérer les failles de tes défenses. Les trois modes utilisent le moteur natif du jeu avec le pont 19.32.4 à jour, qui exécute aussi la bibliothèque 19.32.21. La [Maison des ouvriers](../tools/village-viewer/README.fr.md#maison-des-ouvriers) et la [Capitale de clan](../tools/village-viewer/README.fr.md#capitale-de-clan) restent expérimentales.

**Un réseau de neurones apprend à attaquer avec ce moteur**, d’abord en copiant, puis avec ses propres combats. Le papier, les résultats et les outils d’examen sont dans [AI play Clash](https://github.com/NathanNT/AI-play-clash/blob/main/README.fr.md).

## Lancer l’application

### Aperçu hors ligne

Depuis la racine du dépôt, lance l’aperçu avec Python 3.11 ou plus récent. Sous Windows, remplace `python3` par `py -3`.

```sh
python3 tools/village-viewer/preview.py
```

Une fois le serveur lancé, ouvre [l’HDV 17 Guerre n° 132 en vue isométrique](http://127.0.0.1:8788/?layout=th17-76f4e8ad7e7993e8&lang=fr) ou [l’HDV 19 Défense n° 10 en vue de haut](http://127.0.0.1:8788/?layout=th19-2f03efe41b696c5f&view=plan&lang=fr). Clique sur un bâtiment pour l’inspecter. Ajoute la page à tes favoris pour retrouver le même village sous le même angle.

L’[aperçu](../tools/village-viewer/README.fr.md#ouvrir-laperçu) présente 15 villages principaux, de l’HDV 7 à l’HDV 19, avec des repères géométriques. La [démo complète](media/clash-playground-v1-demo.gif) montre les combats avec les graphismes locaux facultatifs.

### Éditeurs et combats

1. Choisis ton [environnement d’exécution](../tools/village-viewer/README.fr.md#lancer-le-mode-complet) et vérifie la version de l’APK compatible. Utilise Docker avec une archive système Android locale sous Linux ou WSL2, ou connecte une VM Android x86-64 hors ligne via ADB.
2. Suis le [guide du moteur](../tools/clash-replay/README.fr.md#premier-combat) pour compiler le pont avec le NDK Android r30 et préparer la base de données du jeu. Le [combat de référence](../examples/reference-19.32.4/result.json) doit donner **3 étoiles, 100 % de destruction et un dernier tick à 1316** trois fois de suite.
3. Si l’aperçu tourne encore, arrête-le avec `Ctrl+C` pour libérer le port 8788.

**Éditeurs seuls.** Une fois la base de données prête, exécute ces deux commandes dans le même environnement Python.

```sh
python3 -m pip install jsonschema==4.25.1
python3 tools/village-viewer/serve.py
```

**Éditeurs et combats.** Utilise l’une des commandes Linux ci-dessous ou suis les [instructions pour Windows](../tools/village-viewer/README.fr.md#vm-android-x86-64). Le lanceur Linux installe `jsonschema` si nécessaire.

```sh
# Linux x86-64 ou WSL2 avec Docker et une archive système Android locale
bash tools/village-viewer/run_linux.sh --resident-runtime /chemin/vers/android-api34-x86_64.tar

# Exécuter le moteur dans une VM Android x86-64 hors ligne via ADB
bash tools/village-viewer/run_linux.sh --android-serial emulator-5554
```

Ouvre [Clash Playground](http://127.0.0.1:8788/?lang=fr). La galerie hors ligne comprend [15 villages principaux](../examples/villages/), 15 plans de la Maison des ouvriers et 30 plans de la capitale de clan répartis entre les neuf districts. Tu peux filtrer les plans par district et par niveau. Les deux dernières séries ont été reconstituées à partir d’images publiques. Le terrain, les pièges, les remparts et les niveaux des bâtiments sont estimés. Les ressources et les tables extraites du jeu restent sur ta machine.

## Simulation et rejeux

Pour le village principal, le worker charge le moteur natif une fois et avance chaque combat tick par tick. Les modes direct et planifié partagent la même simulation. Tu peux exporter un combat terminé pour retrouver son village et rejouer ses ordres. Les interfaces Python et C pilotent aussi des simulations par lots, l’avancement pas à pas et la collecte d’état pour la recherche de stratégies. [Guide du moteur résident](../tools/clash-replay/README.fr.md)

Le dépôt contient les sources du pont et l’exécutable du worker. Le mode complet utilise des copies locales de `libclash_sim.so` et de `libg.so`, les bibliothèques Android et les données de jeu correspondantes.

L’[exemple de rejeu](catalog-replay.fr.md) part d’un plan du catalogue, lance le combat par API et produit un fichier à ouvrir dans le Playground. Les [mesures de performance](performance.fr.md) indiquent le temps de démarrage, la latence à chaud, le débit et la mémoire des workers.

<details>
<summary>Projets internes et historique</summary>

| Projet | Rôle |
| --- | --- |
| [AI play Clash](https://github.com/NathanNT/AI-play-clash/blob/main/README.fr.md) | Nous entraînons un modèle d’apprentissage par renforcement sur des combats simulés pour explorer le coaching assisté par IA. Le papier, les résultats et les outils d’examen sont publics. La chaîne d’entraînement complète et les poids du modèle restent privés. |
| Scripts de stratégie | Nos scripts s’exécutent uniquement dans des simulations hors ligne. Nous développons des stratégies pour environ 80 compositions d’armée afin de tester où déployer les troupes et quand lancer les sorts. Retrouve l’attaque RC Walk Root Riders à l’HDV 17 en [vue isométrique](images/clash-playground-attack.gif) ou en [vue de haut](images/clash-playground-top-down.png). |
| video-to-sim | Recherche à ses débuts. La vision par ordinateur nous sert à reconstituer une attaque filmée dans le simulateur hors ligne, avec le village, l’armée et l’ordre des poses. L’outil ne se connecte jamais au jeu. |
| Clash of Clans | Notre projet de recherche documente les mécaniques de combat, les formats de fichiers et les ressources du jeu. Les données de référence sont conservées par version du client. |
| Clash Layout DB | Notre catalogue compte environ 5 000 plans, classés par HDV et par type de base. Les [15 plans du village principal](../examples/villages/) fournis avec Clash Playground en sont issus. |
| Visual Layout Resolver | La vision par ordinateur permet de reconstituer des villages à partir de captures d’écran sans se connecter au jeu. C’est ainsi que nous avons obtenu les [15 plans de la Maison des ouvriers et les 30 plans de la capitale de clan](../tools/village-viewer/web/public-plans.json). |
| Clash Layout Resolver | Cet outil interne utilise une session de jeu authentifiée pour récupérer des plans à partir de liens de partage. Le résolveur connecté fonctionne séparément du simulateur. Seuls les [outils de traitement hors ligne des plans enregistrés](../tools/share-link-resolver/) figurent dans ce dépôt. |

Le projet a commencé avec un simulateur C++ déterministe. Chaque nouvelle unité ou défense demandait de réimplémenter et de vérifier ses règles, et des écarts de timing pouvaient changer l’issue du combat. Le moteur C++, son visualiseur et sa capture sont disponibles dans la [branche archive](https://github.com/NathanNT/clash-battle-engine/tree/archive).

</details>

## Contribuer

Tu peux signaler un bug, proposer une traduction, corriger la documentation ou améliorer le simulateur et le Playground.

1. **Signaler un bug ou proposer une idée.** Consulte les [issues existantes](https://github.com/NathanNT/clash-battle-engine/issues) ou [ouvre une issue](https://github.com/NathanNT/clash-battle-engine/issues/new). Pour un bug, précise ton système d’exploitation, le mode utilisé, les étapes pour reproduire le problème, le résultat attendu et celui que tu obtiens.
2. **Proposer une modification.** [Crée un fork](https://github.com/NathanNT/clash-battle-engine/fork), crée une branche dans ta copie et pousse tes modifications sur cette branche. Sur GitHub, clique sur **Compare & pull request** et choisis `NathanNT/clash-battle-engine:main` comme cible. Explique ce que tu as changé et ajoute un lien vers l’issue si elle existe.
3. **Indiquer tes vérifications.** Pour la documentation, vérifie les liens dans les langues modifiées. Pour le code, lance les [tests du Playground](../tools/village-viewer/README.fr.md#tests) ou le [combat de référence](../tools/clash-replay/README.fr.md#premier-combat) selon le changement. Précise ce que tu n’as pas pu tester.

Ne joins pas d’APK, de bibliothèques propriétaires du jeu, de ressources extraites ou de données personnelles aux issues et aux pull requests. Pour signaler un écart de simulation, privilégie un exemple minimal sur un [village fourni](../examples/villages/).

---

Ce contenu n’est pas officiel et n’a pas reçu le soutien de Supercell. Pour en savoir plus, consulte le [règlement de Supercell sur les contenus créés par les fans](https://supercell.com/en/fan-content-policy/fr/).

[Avertissement complet](DISCLAIMER.fr.md) · [Licence MIT du code original](../LICENSE)
