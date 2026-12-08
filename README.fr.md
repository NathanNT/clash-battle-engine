# Clash Battle Engine · Atelier de village

Simulez des combats de Clash of Clans hors ligne pour comparer des stratégies. Le prototype actuel réutilise le moteur de combat natif et avance tick par tick.

L’application web charge un plan du catalogue ou un fichier JSON, attribue les niveaux des bâtiments selon le profil choisi et accepte une composition personnalisée. Pendant le rejeu, elle affiche les déploiements programmés et les points de vie renvoyés par le moteur, puis les étoiles et le pourcentage de destruction dans le panneau latéral.

Les deux captures montrent le village HDV 18 Défense nº 1 au départ, avec le résultat du rejeu à droite.

![Vue isométrique du village initial HDV 18 Défense nº 1](docs/images/village-workshop-isometric.png)

![Vue de haut du village initial HDV 18 Défense nº 1](docs/images/village-workshop-top-down.png)

## État du projet

Le prototype local utilise le moteur Android x86-64 de la version 19.32.4 dans une VM hors ligne, sans APK du jeu ni téléphone. Les processus résidents partagent la même interface et gardent des états de combat indépendants. L’API charge un scénario, avance jusqu’au tick choisi, programme un déploiement, lit l’état courant et réinitialise le combat. Elle sert au rejeu interactif et aux essais d’apprentissage par renforcement. La bibliothèque résidente reste au format `.so` dans l’environnement local.

| Scénario | Latence médiane par requête | Débit avec 4 processus |
| --- | ---: | ---: |
| Rejeu de référence, résultat seul | 3,19 ms | 971 simulations/s |
| Village HDV 19 complet, quatre instantanés | 35,86 ms | 97 simulations/s |

Ces mesures à chaud proviennent d’une VM à quatre cœurs virtuels. Le calcul natif du rejeu de référence prend 1,75 ms. Le village complet comporte 447 bâtiments et 49 pièges. La comparaison exacte avec le résultat ARM64 enregistré couvre le combat de référence et son témoin sans déploiement.

## Lanceur de rejeu public

Le lanceur du dépôt utilise le client Android ARM64 19.32.4 et une connexion Frida Gadget existante. Android 18.600.5 dispose de son propre profil.

Démarrer le client hors ligne, en mode avion avec le Wi-Fi coupé, puis rediriger le port Gadget sur `127.0.0.1:27043` par USB. Compiler le module avec le NDK Android r30 et utiliser un client Python Frida compatible avec Gadget (16.5.9 pour la configuration vérifiée).

```powershell
.\tools\clash-replay\build.ps1 -NdkRoot $ndkPath -ClientBuild '19.32.4'
py tools/clash-replay/inspect_document.py examples/reference-19.32.4/attack.json `
  --build 19.32.4 --run --pid $gamePid --serial $deviceSerial --adb $adbPath `
  --reference examples/reference-19.32.4/result.json
```

L’option `--at-tick` ajoute un instantané des points de vie des bâtiments. Le profil doit correspondre au client et aux fichiers de rejeu.

## Ancien simulateur C++

Le projet a commencé avec un simulateur C++ déterministe. Chaque nouvelle troupe ou bâtiment demandait de reconstruire, d’implémenter et de vérifier ses règles. Un petit écart de timing ou de ciblage pouvait modifier toute la suite du combat. La [branche archive](https://github.com/NathanNT/clash-battle-engine/tree/archive) conserve le moteur et le visualiseur C++ pour qui souhaite les reprendre.

## Projets liés

| Projet | Accès | Rôle |
| --- | --- | --- |
| Clash Battle Engine | Public | Simulations hors ligne et essais de stratégies. |
| [Clash Layout Resolver](https://github.com/NathanNT/clash-layout-resolver) | Privé | Exporte les plans de villages dans un format structuré. |
| [Clash of Clans](https://github.com/NathanNT/clash-of-clans) | Privé | Recherche et données de référence versionnées sur les mécaniques, les données de jeu et les formats. |
| [Clash Layout DB](https://github.com/NathanNT/clash-layout-db) | Public | Catalogue les plans de villages publics et les liens permettant de les copier dans le jeu. |

Ce projet et ses captures sont réalisés de manière indépendante, sans affiliation avec Supercell. [Politique de Supercell sur le contenu de fans](https://supercell.com/en/fan-content-policy/)

[EN](README.md) · [FR](README.fr.md)
