# VOXLIVRE AI — Phase 2 : synthèse vocale locale Android

Date de préparation : 10 décembre 2026  
Périmètre : fiabilisation du moteur Android TextToSpeech déjà présent dans l'archive.

## Changements réalisés dans le code

1. **Sérialisation des appels TTS** : ajout d'un exécuteur à thread unique pour la découverte des voix et la synthèse. Android `TextToSpeech` est un moteur avec état partagé (voix, débit, hauteur et listener) ; deux synthèses simultanées pouvaient se remplacer les réglages ou les callbacks.
2. **Annulation ciblée** : l'appel `stop()` n'est déclenché que si l'opération annulée est bien l'énoncé actuellement actif. Le traitement TTS étant sérialisé, il ne doit plus interrompre un autre chapitre.
3. **Gestion de l'arrêt Android** : ajout du callback `onStop` afin de libérer l'attente de synthèse au lieu d'attendre le délai maximal.
4. **Nettoyage d'initialisation** : le moteur TTS est arrêté et sa référence libérée en cas d'échec ou de délai d'initialisation.
5. **Détection des voix réellement installées** : le résultat combine la disponibilité de langue Android et l'absence de la caractéristique `KEY_FEATURE_NOT_INSTALLED`. Les voix exigeant le réseau restent exclues.
6. **Nettoyage des opérations** : les entrées de synthèse en attente et l'identifiant actif sont retirés après chaque fin ou erreur.

## Ce que cette phase ne prétend pas faire

- Elle n'intègre pas encore 20 voix féminines françaises.
- Elle n'embarque pas de modèle vocal universel dans l'APK : elle utilise les voix installées dans le moteur TTS Android choisi sur le téléphone.
- Elle ne garantit pas une voix féminine : Android ne fournit pas toujours un indicateur de genre fiable. Le code conserve `gender: unknown`.
- Elle ne fournit pas encore une narration émotionnelle avancée. Le débit et la hauteur sont des réglages simples du moteur.
- Elle n'a pas été compilée ni exécutée sur un appareil dans cet environnement.

## Conditions nécessaires pour un vrai test

- Un appareil Android physique ou un émulateur avec un service TextToSpeech installé.
- Au moins une voix française téléchargée et configurée comme voix hors connexion dans les paramètres Android.
- Une build Android Expo qui inclut le module natif `VoxlivreLocal`. Expo Go standard ne suffit pas.
- Une reconstruction native après modification Kotlin ; un simple rechargement JavaScript ne met pas à jour le module.

## Procédure de validation sur Android

1. Installer une build de développement/release construite depuis cette archive.
2. Dans Android, ouvrir **Paramètres > Système > Langues et saisie > Synthèse vocale** (le chemin varie selon le fabricant), sélectionner le moteur et télécharger une voix française hors connexion.
3. Dans VOXLIVRE AI, actualiser la liste des voix. Vérifier que seules les voix françaises installées et sans réseau requis sont affichées.
4. Générer un court texte de test (par exemple : « Bonjour. Ceci est un essai de narration locale de VOXLIVRE AI. »).
5. Vérifier que la conversion retourne un fichier WAV PCM valide, de taille supérieure à l'en-tête, avec durée non nulle, et que le fichier peut être relu.
6. Refaire le test avec une phrase plus longue, un autre débit et une autre hauteur.
7. Lancer deux opérations de conversion successives et vérifier que les voix/réglages ne se mélangent pas.
8. Annuler une synthèse en cours, puis en lancer une nouvelle : la seconde ne doit pas être interrompue.
9. Activer le mode avion et répéter le test : la synthèse doit réussir si la voix sélectionnée est réellement installée hors connexion.
10. Tester un appareil sans voix française hors connexion : l'application doit expliquer clairement qu'aucune voix locale compatible n'est disponible, sans produire de faux fichier.

## Critères d'acceptation

- `listOfflineVoices` retourne une liste réelle provenant du moteur Android.
- Une synthèse hors connexion crée un WAV lisible et vérifié par `WavTools.inspect`.
- Les opérations concurrentes ne partagent pas leurs réglages ou leurs callbacks.
- L'annulation arrête l'opération demandée sans annuler une synthèse ultérieure.
- Le mode avion fonctionne avec une voix locale installée.
- En l'absence de voix compatible, l'application affiche un état indisponible explicite.

## Validation effectuée dans cette session

- Inspection des appels TTS et de leur orchestration TypeScript.
- Modifications statiques du module Kotlin décrites ci-dessus.
- Vérification textuelle des changements et de la configuration du module.

Non effectués : compilation Gradle/Android, tests instrumentés, exécution sur téléphone, validation acoustique et mesure de qualité audio. Ces étapes nécessitent un environnement Android et un appareil de test.
