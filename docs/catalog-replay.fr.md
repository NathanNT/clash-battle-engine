# Rejouer une attaque sur un village du catalogue

[English](catalog-replay.md) · [简体中文](catalog-replay.zh-CN.md) · [Présentation du projet](README.fr.md)

Lance le [Playground en local avec le moteur de combat](README.fr.md#éditeurs-et-combats).
Cet exemple utilise un village de niveau HDV 7 et huit dragons de niveau 1.
Le script déploie un dragon par seconde, de la première à la huitième seconde.

Laisse le serveur en marche. Dans un autre terminal, place-toi à la racine
du dépôt et lance cette commande avec Python 3.11 ou plus récent.

```sh
python3 examples/catalog_replay.py examples/villages/th7-0482fd0344714c78.json --output attack-replay.json
```

Tu peux remplacer le fichier du village par [un autre plan fourni](../examples/villages/).
Si le serveur utilise le port 8789, par exemple, ajoute `--server http://127.0.0.1:8789`.

Le script envoie le plan et les ordres à `POST /api/inference`. Il appelle ensuite
`POST /api/replay` pour vérifier que les étoiles, le taux de destruction et le
dernier tick correspondent aux valeurs enregistrées.

Dans Clash Playground, clique sur **Ouvrir un fichier de rejeu**, sélectionne
`attack-replay.json` et choisis la vitesse de lecture.
