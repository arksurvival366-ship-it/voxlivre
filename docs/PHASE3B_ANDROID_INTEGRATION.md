# VOXLIVRE AI — Phase 3B : intégration Android des voix neuronales

## Ce qui est ajouté au code

- Runtime natif `sherpa-onnx` Android, version 1.13.8, via JitPack.
- Gestionnaire de packs neuronaux téléchargés à la demande dans le stockage privé de l'application.
- Extraction des archives `.tar.bz2` avec contrôle des chemins pour éviter les traversées de répertoires.
- Vérification de présence du modèle ONNX, de `tokens.txt` et du dossier `espeak-ng-data` avant de déclarer un pack installé.
- Cache du moteur `OfflineTts` par pack, génération locale WAV, validation par le vérificateur WAV déjà présent.
- Conservation de TextToSpeech Android comme solution de secours.
- Interface Studio pour télécharger/supprimer les packs et sélectionner les voix installées.
- Désactivation du réglage de hauteur pour les voix neuronales Piper : leur timbre est fourni par le modèle, tandis que la vitesse reste réglable.

## Packs français initiaux

| Pack | Voix féminine exposée | Locuteurs dans le modèle | Qualité / fréquence |
|---|---|---:|---|
| `fr-siwis-medium` | Siwis | 1 | Medium / 22 050 Hz |
| `fr-upmc-medium` | Jessica (speaker ID 0) | 2 au total, Pierre non exposé dans le catalogue féminin | Medium / 22 050 Hz |

Le modèle Siwis pèse environ 63,2 Mo et le modèle UPMC environ 76,8 Mo, avant les fichiers auxiliaires de chaque archive. Prévoir davantage de données pour le téléchargement complet. Les deux archives sont publiées dans les releases de sherpa-onnx :
- `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-fr_FR-siwis-medium.tar.bz2`
- `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-fr_FR-upmc-medium.tar.bz2`

PiperHub recense 18 modèles français et 162 locuteurs, dont des profils féminins et masculins ; les fiches de Siwis et UPMC identifient les profils Siwis et Jessica comme féminins d'après les échantillons. Les cartes de modèles Piper indiquent le français de France, la fréquence 22 050 Hz et les licences de datasets CC-BY 4.0. Les fichiers de modèles sont publiés dans le dépôt `rhasspy/piper-voices` sous licence MIT. Garder les attributions et les licences dans la distribution finale.

## Limite importante : les 20 voix

Cette intégration ne livre pas encore 20 voix féminines distinctes. Elle ajoute deux profils initiaux confirmés à la sélection technique, ainsi que l'infrastructure permettant d'ajouter d'autres packs. Il reste à rechercher, écouter et valider 18 voix supplémentaires ; ne pas créer de fausses voix en variant seulement la hauteur ou la vitesse.

Le modèle MLS français à 125 locuteurs est une piste de curation, mais il n'est pas activé dans cette première intégration. Il faut préparer et valider son export sherpa-onnx et écouter ses échantillons avant de le proposer.

## Sécurité et téléchargement

- Téléchargement HTTPS depuis les releases sherpa-onnx.
- Taille d'archive limitée à 220 Mio et contenu extrait à 500 Mio.
- Vérification de l'archive et de la structure requise avant installation atomique.
- Les modèles restent dans `filesDir/voxlivre-voices/` et ne sont pas inclus dans l'APK.
- Une connexion est nécessaire uniquement pour télécharger un pack. Après installation, la synthèse est locale.

Note : la livraison actuelle vérifie les fichiers requis et les tailles, mais ne dispose pas encore d'une empreinte SHA-256 de référence publiée pour chaque archive. Ne pas présenter cela comme une vérification cryptographique de provenance.

## Vérifications requises avant publication

1. Générer le projet natif avec `npx expo prebuild --platform android`.
2. Vérifier que le plugin local ajoute JitPack à `dependencyResolutionManagement.repositories`.
3. Compiler `./gradlew :app:assembleDebug` et résoudre toute incompatibilité JitPack/AGP/JNI.
4. Installer sur un appareil ARM64 réel.
5. Télécharger Siwis, passer en mode avion, générer et écouter un WAV.
6. Répéter avec Jessica ; vérifier `sid=0` et le timbre attendu.
7. Tester annulation, changement de voix, suppression et réinstallation d'un pack.
8. Tester un chapitre long et mesurer RAM, temps de génération et température.

## Statut de cette archive

Le code d'intégration et l'interface sont ajoutés au projet. La compilation Android et les essais sur téléphone n'ont pas été exécutés dans cet environnement (aucun SDK Android/Gradle ni appareil connecté). Le moteur doit être considéré comme intégré au code, mais non encore certifié fonctionnel tant que les tests ci-dessus ne sont pas passés.

Échantillons à écouter avant installation : https://piperhub.org/voices/language/fr/ et https://piperhub.org/fr/model/upmc-french-fr-medium/.
