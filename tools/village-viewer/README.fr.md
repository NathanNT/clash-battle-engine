# Clash Playground

[EN](README.md) · [FR](README.fr.md)

Le visualiseur permet d’inspecter un plan et de jouer des attaques dans le navigateur.

## Ouvrir l’aperçu

Depuis la racine du dépôt, exécute la commande suivante avec Python 3.11
ou plus récent. Sous Windows, tu peux utiliser `py -3`.

```sh
python3 tools/village-viewer/preview.py
```

Ouvre [localhost:8788](http://127.0.0.1:8788/?lang=fr). L’aperçu présente un
plan d’exemple original avec des repères géométriques. Tu peux basculer entre
**Isométrique** et **Vue de haut**, inspecter un placement, déplacer la caméra
et zoomer. Les liens **EN** et **FR** choisissent la langue.

## Lancer le mode complet

Utilise Linux x86-64 ou WSL2, Python 3.11 ou plus récent et le runtime
**Clash of Clans 19.32.4 Android x86-64**. Place le `rootfs.tar` local et
son `workspace.tar.gz` dans le même dossier.

```sh
bash tools/village-viewer/run_linux.sh --resident-runtime /chemin/vers/rootfs.tar
```

Le lanceur prépare `jsonschema` si nécessaire, importe le runtime une fois
dans Docker, restaure les données locales et démarre deux workers. Les
conteneurs des workers fonctionnent hors réseau. L’application s’ouvre sur
[localhost:8788](http://127.0.0.1:8788/?lang=fr).

| Option | Usage |
| --- | --- |
| `--resident-data` | Choisir le chemin de `workspace.tar.gz`. |
| `--port` | Choisir un autre port. |
| `--resident-workers` | Régler le nombre de workers. Le direct en occupe un. |
| `--layouts` et `--army-library` | Indiquer des dossiers de layouts et de compositions. |
| `--sprite-archive` et `--rendered-sprites` | Fournir des sprites locaux ou des rendus de référence. |

Lance sur un environnement existant en définissant
`CLASH_PLAYGROUND_PYTHON`. Si Bionic est déjà installé, tu peux lancer
le worker directement sous Linux, éventuellement avec `--resident-bundle`.
Consulte les [fichiers attendus](../clash-replay/README.fr.md#runtime-local).
Sous WSL2, un clone dans le dossier utilisateur Linux accélère la première
restauration du catalogue.
Les captures du README montrent le mode complet avec les sprites locaux.

## Préparer puis jouer l’attaque

1. Choisis l’HDV et le plan, ou importe un fichier JSON, JCL ou CJSON
   synthétique. Le remplissage fixe les niveaux des bâtiments et des murs.
2. Ouvre l’inspecteur pour régler les défenses disponibles, par exemple
   l’orientation, le mode de tir, les munitions ou la garnison.
3. Ouvre le panneau **Attaque**. Choisis une composition, importe un lien
   d’armée ou un JSON, ou ouvre l’éditeur pour créer ton armée.
4. Dans **Règles du combat**, **Progression de l’armée** permet d’ajuster
   les troupes, héros, sorts, engins et équipements selon un HDV attaquant.
   Les niveaux suivent les plafonds de l’HDV précédent et de l’HDV choisi.

En mode **Planifié**, choisis une carte, une seconde et une case. Configure
les couches de rendu indépendamment, puis choisis la vitesse et la fréquence
d’affichage. Le mode instantané peut renvoyer le score sans suivi graphique.

En mode **En direct**, tu disposes de 30 secondes pour observer le village.
Le premier déploiement accepté lance le chrono. Tu peux jouer à ×1, ×2, ×4,
choisir une vitesse, mettre en pause et reprendre. Le moteur valide les
placements. Avec Rappel, une carte permet de redéployer les unités récupérées.

Le JSON d’une attaque terminée peut être rouvert avec **Ouvrir un fichier
de rejeu**. Il contient le village, l’armée et les ordres horodatés.

## Intégration

Les mêmes réglages `armyProgression` servent à l’aperçu, au planifié et au
direct dans `/api/army`, `/api/inference` et `/api/live`.

```json
{"armyProgression":{"townHall":12,"method":"grouped","percent":50,"seed":24}}
```

Les méthodes sont `uniform`, `random` et `grouped`.
Les scripts Python peuvent réutiliser `apply_army_progression` et
`build_replay`. Le [guide anglais](README.md#api) recense les routes et leurs
paramètres. Le [guide du moteur](../clash-replay/README.fr.md) couvre le
lancement, le test de référence et les interfaces Python et C.
