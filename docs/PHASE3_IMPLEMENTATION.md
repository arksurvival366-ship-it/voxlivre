# VOXLIVRE AI — Phase 3 : catalogue de 20 voix féminines françaises

Date de préparation : 10 décembre 2026

## Objectif

Ajouter à VOXLIVRE AI un moteur neuronal Android indépendant du moteur TextToSpeech du téléphone, afin que les voix téléchargées fonctionnent ensuite sans réseau.

L'objectif produit reste 20 voix féminines françaises distinctes, sélectionnables dans le Studio, avec téléchargement individuel, suppression des packs et génération locale WAV.

## Architecture recommandée

- Runtime natif : sherpa-onnx `OfflineTts` pour Android.
- Format de modèle prioritaire : Piper/VITS ONNX.
- Modèles et fichiers de configuration stockés dans le stockage privé de l'application.
- Catalogue JSON versionné avec provenance, licence, empreintes SHA-256, taille, paramètres d'inférence et identifiants de locuteurs.
- Téléchargement uniquement lors de l'installation d'un pack ; aucune requête réseau pendant la synthèse.
- Moteur Android TextToSpeech de la phase 2 conservé comme solution de secours.

Le Kotlin sherpa-onnx expose `OfflineTts`, `OfflineTtsConfig`, `GenerationConfig`, `numSpeakers()` et `generate(text, sid, speed)`. Les fichiers de modèles sont chargés depuis un chemin local. Le runtime natif Android et les bibliothèques JNI doivent être intégrés à la build Expo/Gradle.

## Modèle de départ étudié

`fr_FR-mls-medium` est le candidat de base :
- français de France ;
- 125 locuteurs dans un modèle multi-speaker ;
- qualité medium, 22 050 Hz ;
- modèle ONNX annoncé à environ 76,7 Mo ;
- licence du modèle publiée comme MIT ; fiche du dataset MLS indiquant CC-BY 4.0.

Le catalogue public distingue des locuteurs féminins et masculins, mais ne fournit pas dans ses métadonnées consultées une liste prête à intégrer de 20 IDs féminins validés. Il faut écouter et vérifier les échantillons, conserver la correspondance exacte `speaker_id`, puis attribuer les noms d'affichage VOXLIVRE.

## Pourquoi les 20 voix ne sont pas déclarées déjà prêtes

Un modèle multi-speaker de 125 locuteurs ne garantit pas que 125 timbres soient féminins. Le genre estimé par un catalogue d'échantillons n'est pas une métadonnée d'identité fiable. Il faut écouter chaque candidat, vérifier qu'il s'agit d'une voix féminine en français de France, comparer les timbres et vérifier les conditions de redistribution et d'usage commercial.

Les packs communautaires Fuze (14 locuteurs) et ItsRealFortune (7 locuteurs) sont intéressants pour l'expressivité, mais leurs fiches indiquent respectivement les licences « SandBlock Studios » et « Fortune's Café ». Ils ne doivent pas être intégrés/distribués avant clarification écrite des droits. En outre, les speaker IDs peuvent représenter des états expressifs, pas nécessairement 21 identités vocales indépendantes.

## Étapes de réalisation

1. Ajouter le runtime sherpa-onnx Android et les bibliothèques JNI pour les ABI cibles.
2. Implémenter un gestionnaire de packs : téléchargement reprenable, contrôle SHA-256, espace disque, suppression et état installé.
3. Implémenter l'adaptateur natif `sherpa-onnx` et la synthèse WAV avec `sid`.
4. Ajouter le catalogue et les métadonnées de voix dans le Studio.
5. Écouter les 125 extraits MLS et sélectionner au moins 20 locuteurs féminins réellement distincts.
6. Ajouter les 20 profils finalisés, leurs noms, descriptions et exemples audio.
7. Tester sur téléphone Android : temps de chargement, mémoire, débit de génération, mode avion, fichiers WAV et longs chapitres.
8. Conserver le moteur Android natif en fallback et la synthèse en ligne comme option distincte.

## État de cette livraison

Cette livraison prépare le cahier technique, le manifeste de modèle de départ et les critères de sélection. Elle n'intègre pas encore le runtime sherpa-onnx, ne télécharge aucun modèle ONNX et ne déclare pas les 20 voix installées. Une compilation Android et des essais sur téléphone sont indispensables avant de qualifier le moteur de fonctionnel.
