# VOXLIVRE AI

Application mobile Expo / React Native / TypeScript, interface française sombre violet et mauve. Le projet comprend une bibliothèque locale, un Studio, un parcours d'analyse et de conversion, un lecteur audio et des outils d'export. Les traitements de livres et la synthèse sont conçus pour rester locaux ; les fournisseurs vocaux en ligne ne sont pas requis par le socle actuel.

## Architecture

| Dossier | Responsabilité |
| --- | --- |
| `app/(tabs)` | Bibliothèque, Studio, Conversions, Écoute et Exports |
| `components/vox` | Identité visuelle et composants partagés |
| `domain` | Modèles, extraction EPUB, narration, traitement PCM/WAV/MP3 et règles métier |
| `services/files.ts` | Import de livres et fichiers audio, conservation locale et partage |
| `services/book-extraction.ts` | Orchestration de l'extraction EPUB/PDF |
| `services/pdf.ts` et `modules/voxlivre-local` | Extraction PDF Android et OCR local ML Kit |
| `services/android-tts.ts` et `modules/voxlivre-local` | Découverte des voix Android hors ligne et synthèse WAV native |
| `services/conversion.ts` | Conversion chapitre par chapitre, suivi, annulation et reprise des chapitres terminés |
| `services/audio-exports.ts` | Décodage, export WAV/MP3, découpage et création ZIP |
| `services/repository.ts` | Persistance versionnée des métadonnées et paramètres |
| `state/app-context.tsx` | État partagé, orchestration, lecteur audio et progression |
| `tests` | Tests automatisés du domaine, de l'audio, de l'EPUB et du dépôt local |

## Fonctions implémentées dans le code

- Import de livres EPUB et PDF, avec copie dans le stockage privé Android.
- Extraction des chapitres EPUB en local.
- Extraction du texte PDF sur Android ; OCR local des pages insuffisamment lisibles avec ML Kit et moteur latin.
- Détection des voix françaises Android hors connexion disponibles sur l'appareil.
- Synthèse Android locale vers des fichiers WAV, lorsqu'une voix française hors connexion est installée et que l'application est construite avec le module natif VOXLIVRE.
- Orchestration des chapitres, suivi de progression, annulation et conservation des chapitres déjà générés.
- Import et lecture de fichiers audio, sauvegarde de la position et réglage de vitesse via Expo Audio.
- Export WAV et MP3, création d'archives ZIP et partage des fichiers.
- Sauvegarde locale des livres, audios, paramètres, tâches et progression.

## Limites à connaître

La présence de code ne certifie pas son fonctionnement sur tous les téléphones. Le moteur TTS s'appuie sur les voix Android installées : le projet ne fournit pas encore vingt modèles féminins français distincts. Le genre annoncé par Android est actuellement inconnu et ne permet pas de garantir une sélection féminine. La qualité expressive, les dialogues et les émotions dépendent du moteur vocal système et ne sont pas encore assurés par un modèle neural VOXLIVRE dédié.

L'OCR intégré utilise les options latines de ML Kit ; les langues et la qualité de reconnaissance doivent être validées sur des PDF scannés réels. Les PDF chiffrés ne sont pas pris en charge. La lecture en arrière-plan et les commandes d'écran verrouillé sont configurées dans le code Expo Audio, mais doivent être testées sur un appareil Android physique.

L'aperçu web et Expo Go ne chargent pas automatiquement le module Android personnalisé. Il faut une build Android de développement ou de production intégrant `modules/voxlivre-local` pour tester le TTS, l'extraction PDF/OCR et le décodage natif.

## Vérification

Le dépôt contient des tests Vitest et une commande TypeScript `pnpm check`. Dans l'environnement d'audit utilisé pour cette révision, les dépendances ne sont pas installées et l'accès au registre npm est indisponible : les tests et la compilation TypeScript n'ont donc pas pu être exécutés ici. Aucun test sur téléphone Android physique n'a été réalisé dans cette révision.

Commandes prévues après installation des dépendances :

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm test
```

La compilation et les essais Android doivent ensuite être effectués avec une build native contenant le module VOXLIVRE. Ne pas considérer une fonction native comme validée sur la seule base de l'aperçu web.

## Phase 2 — synthèse vocale locale Android

La phase 2 fiabilise l'accès au moteur Android TextToSpeech : les appels sont sérialisés, les voix réseau/non installées sont écartées, les arrêts Android et les annulations sont traités, et chaque résultat WAV reste inspecté avant validation. Voir `docs/PHASE2_TTS_IMPLEMENTATION.md` pour les limites, conditions et tests sur appareil.

Important : cette intégration exploite les voix réellement installées sur le téléphone. Elle ne contient pas encore vingt voix féminines françaises intégrées et ne peut pas être déclarée validée avant compilation et essais sur Android.


## Phase 3 — catalogue vocal neuronal

La phase 3 prépare l’intégration de sherpa-onnx/Piper et le catalogue des 20 voix féminines françaises. Le modèle `fr_FR-mls-medium` est enregistré comme candidat technique ; les 20 locuteurs doivent encore être écoutés, identifiés dans `speaker_id_map` et validés. Aucun modèle n’est téléchargé ou embarqué dans cette archive. Voir `docs/PHASE3_IMPLEMENTATION.md`, `docs/PHASE3_VOICE_CATALOG.md` et `docs/PHASE3_ANDROID_TEST_PLAN.md`.


## Phase 3B — moteur neuronal Android

Le projet inclut maintenant le runtime sherpa-onnx Android, le gestionnaire de packs et deux packs français initiaux (Siwis et Jessica/UPMC). Les modèles sont téléchargés à la demande et stockés localement. Voir `docs/PHASE3B_ANDROID_INTEGRATION.md`. La compilation et les tests sur appareil restent à effectuer ; la cible de 20 voix n’est pas encore atteinte.
