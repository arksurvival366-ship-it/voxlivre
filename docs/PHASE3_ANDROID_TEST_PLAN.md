# Phase 3 — Plan de validation Android

## Avant compilation
- Runtime sherpa-onnx et version verrouillée.
- Bibliothèques JNI disponibles pour `arm64-v8a` et `x86_64` (émulateur).
- Modèle et configuration téléchargés dans le répertoire privé de l'application.
- Vérification SHA-256 avant de marquer le pack installé.
- Vérification de l'espace disque et gestion des téléchargements interrompus.

## Tests fonctionnels
1. Télécharger le pack de base avec Wi-Fi.
2. Couper le réseau et redémarrer l'application.
3. Charger le modèle local et afficher les locuteurs sélectionnés.
4. Générer une phrase de test WAV pour chaque locuteur retenu.
5. Vérifier l'en-tête WAV, la durée, la taille et la lecture effective.
6. Générer un texte long, découpé en segments compatibles avec la mémoire disponible.
7. Annuler une synthèse, puis en lancer une nouvelle.
8. Changer de locuteur entre deux chapitres sans mélanger les réglages.
9. Supprimer un pack et vérifier qu'il disparaît du Studio.
10. Vérifier que le moteur Android TextToSpeech de la phase 2 reste disponible en secours.

## Tests de qualité
- Français de France : liaisons, nombres, dates, abréviations, ponctuation.
- Dialogues et changements de paragraphes.
- Roman long : fatigue auditive, stabilité de timbre et prosodie.
- Comparaison des 20 voix sur exactement la même phrase.
- Mesure du temps de génération et du pic mémoire sur le téléphone cible.

## Critères d'acceptation
- 20 voix féminines françaises réellement distinctes et sélectionnées.
- Toutes les voix annoncées comme installées fonctionnent en mode avion.
- Aucun succès affiché avant l'écriture et la vérification d'un WAV.
- Les packs peuvent être installés, mis à jour et supprimés sans corruption.
- Licences et attributions conservées avec chaque pack.
