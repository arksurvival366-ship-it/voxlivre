# VOXLIVRE AI — audit initial de stabilisation (phase 1)

Date : 10 décembre 2026
Source : archive `code.zip` fournie dans la conversation.

## Résultat de l'inspection statique

Le code contient déjà plusieurs fonctionnalités au-delà de ce que décrivait l'ancien README :

- extraction EPUB (`domain/epub.ts`) ;
- extraction PDF et OCR Android (`modules/voxlivre-local/.../PdfExtraction.kt`) ;
- découverte et synthèse TTS Android (`services/android-tts.ts`, `VoxlivreLocalModule.kt`) ;
- orchestration de conversion par chapitre (`services/conversion.ts`) ;
- conversion audio PCM, WAV et MP3, segmentation et ZIP (`domain/audio.ts`, `services/audio-exports.ts`).

Le README a donc été réécrit pour refléter les fonctionnalités présentes dans le code, tout en séparant explicitement implémentation et validation sur appareil.

## Points de vigilance identifiés

1. **Dépendances et compilation non vérifiées** : `node_modules` est absent. `tsc --noEmit` échoue immédiatement parce que `expo/tsconfig.base`, `expo/types`, `nativewind/types` et les types Node ne sont pas disponibles. L'installation avec Corepack échoue car le registre npm est inaccessible depuis cet environnement.
2. **TTS Android** : le moteur utilise les voix du moteur Android configuré sur le téléphone. Il ne livre pas vingt voix féminines françaises intégrées ; le code renvoie actuellement `gender: unknown` pour les voix détectées.
3. **OCR** : le module natif s'appuie sur ML Kit Latin. Les résultats doivent être testés sur des PDF scannés en français, notamment avec colonnes, polices anciennes et pages inclinées.
4. **Studio** : le code transmet le `bookId` choisi à `app.prepare(book, draft)`. La sélection du livre est donc reliée à la préparation dans le code inspecté ; le parcours reste à valider à l'exécution.
5. **Audio et arrière-plan** : le lecteur configure Expo Audio et les commandes d'écran verrouillé. La fiabilité dépend des versions Android, autorisations, codecs et politiques d'économie d'énergie ; tests physiques requis.
6. **Exports** : les encodeurs WAV/MP3 et la création ZIP sont présents. Les limites mémoire, les fichiers longs et les formats d'entrée non-WAV doivent être testés sur appareil.

## Vérifications réellement effectuées

- Inventaire de l'archive et inspection des principaux fichiers TypeScript/Kotlin.
- Vérification de l'absence de `node_modules`.
- Tentative `tsc --noEmit` : bloquée par les dépendances/types absents.
- Tentative de résolution de pnpm via Corepack : bloquée par l'indisponibilité réseau du registre npm.

## Vérifications non effectuées

- Suite Vitest complète.
- Compilation Expo/Android ou génération APK/AAB.
- Exécution du module natif sur un téléphone.
- Import réel, OCR, synthèse vocale, lecture en arrière-plan et exports sur appareil.

## Suite de stabilisation

1. Installer les dépendances exactement depuis `pnpm-lock.yaml` dans un environnement avec accès au registre.
2. Exécuter `pnpm check` et `pnpm test`, corriger les erreurs reproductibles.
3. Construire une build Android de développement intégrant le module natif.
4. Tester successivement import EPUB, PDF texte, PDF scanné, voix locale, conversion multi-chapitres, annulation/reprise, lecture arrière-plan, MP3/WAV et ZIP.
5. Ne déclarer les éléments terminés qu'après résultats observables et reproductibles.
