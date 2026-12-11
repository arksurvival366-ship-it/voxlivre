# VOXLIVRE AI — Phase 2 : développement et stabilisation

Le projet existant et son identité noir/violet/lavande sont conservés. Les fonctions opérationnelles de phase 1 ne sont pas supprimées. Toute fonction native développée mais non testée sur Android reste explicitement indiquée comme non certifiée.

- [ ] **Stabilisation** : corriger le changement de livre dans Studio et les erreurs de génération/lecture audio ; vérifier l’import EPUB/PDF ; le livre sélectionné doit être celui converti ; préserver les cinq onglets ; sauvegarder automatiquement les paramètres et la progression.
- [ ] **Moteur local** : développer le chemin TTS hybride hors connexion, utilisant des modèles vocaux locaux sans compte fournisseur, clé API, abonnement ni quota. Les voix réellement disponibles doivent être détectées. La demande de 20 voix féminines françaises doit rester ouverte tant que 20 modèles/locutrices distinctes compatibles et leurs licences ne sont pas intégrés et testés ; ne pas remplacer ce besoin par 20 réglages fictifs. Narration naturelle/expressive, ponctuation, dialogues, émotions, pauses, vitesse, ton et intonation doivent être distingués des possibilités réellement offertes par chaque moteur.
- [ ] **Livres** : conversion EPUB, PDF texte et PDF scanné avec OCR hors connexion ; conserver chapitres, paragraphes et dialogues autant que possible ; lecture par chapitre et reprise automatique.
- [ ] **Lecteur** : lecture/pause, retour/avance, navigation entre chapitres, vitesse, barre de progression, sauvegarde de position ; lecture en arrière-plan et commandes dans les notifications Android. Le support natif et la vérification sur appareil doivent être distingués.
- [ ] **Exports** : MP3 et WAV réels, pistes par chapitre, segments de 15 à 30 minutes, ZIP téléchargeable, conservation des fichiers dans le stockage Android ; aucune réussite fictive ni simple changement d’extension.
- [ ] **Voix en ligne facultatives** : espace permettant d’ajouter des fournisseurs et packs ; les fournisseurs restent facultatifs et ne conditionnent pas le moteur local ; aucune intégration annoncée avant fonctionnement réel.
- [ ] **Qualité** : tests persistants des règles et des parcours existants ; tests Android nécessaires pour import, sélection Studio, conversion complète, génération, lecture sans Internet, arrière-plan, MP3/WAV et ZIP. Pas d’appareil Android accessible : ces essais ne doivent pas être marqués réalisés.
- [ ] **Bilan** : fournir les fonctionnalités réellement opérationnelles, les erreurs/limites restantes et les étapes pour obtenir un APK installable ; ne pas présenter une maquette ou un bouton sans effet comme terminé. Vérifier l’architecture avant les changements importants et sauvegarder le projet existant.


## Phase 3B — intégration du moteur neuronal Android (code ajouté, non certifié)

- [x] Ajouter le runtime sherpa-onnx Android et le dépôt JitPack au build natif.
- [x] Ajouter le gestionnaire de téléchargement/extraction sécurisé des packs Piper compatibles sherpa-onnx.
- [x] Ajouter deux packs français initiaux : Siwis et Jessica (UPMC, speaker ID 0).
- [x] Relier les voix neuronales au Studio et au moteur de conversion WAV ; conserver Android TextToSpeech en secours.
- [ ] Compiler l'APK Android et valider la résolution Gradle/JNI sur ARM64.
- [ ] Télécharger les packs sur un téléphone, activer le mode avion et générer/écouter des WAV.
- [ ] Mesurer les performances sur un chapitre long et vérifier l'annulation, la suppression et la réinstallation.
- [ ] Identifier, écouter, vérifier les licences et ajouter 18 autres voix féminines distinctes pour atteindre la cible de 20.
