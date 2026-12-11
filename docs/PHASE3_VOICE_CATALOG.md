# Catalogue de voix — Phase 3

## Candidat de départ : Piper MLS français medium

| Champ | Valeur |
|---|---|
| Identifiant | `fr_FR-mls-medium` |
| Langue | Français de France (`fr_FR`) |
| Architecture | Piper / VITS ONNX multi-speaker |
| Nombre total de locuteurs | 125 |
| Fréquence | 22 050 Hz |
| Taille du modèle ONNX | environ 76,7 Mo |
| Licence affichée pour le modèle | MIT |
| Licence indiquée pour le dataset MLS | CC-BY 4.0 |
| Statut VOXLIVRE | Candidat technique, pas encore intégré |

Fichiers requis :
- `fr_FR-mls-medium.onnx`
- `fr_FR-mls-medium.onnx.json`

Sources :
- https://huggingface.co/rhasspy/piper-voices/tree/main/fr/fr_FR/mls/medium
- https://huggingface.co/rhasspy/piper-voices/blob/main/fr/fr_FR/mls/medium/MODEL_CARD
- https://piperhub.org/model/mls-french-fr-medium/

## Curation des 20 profils

Ne pas remplir les 20 profils par simple variation de pitch ou de vitesse. Chaque profil final doit correspondre à un `speaker_id` du modèle et avoir passé les contrôles suivants :

- échantillon écouté et intelligibilité en français de France ;
- voix perçue comme féminine, sans déduire une identité personnelle ;
- timbre distinct des autres profils sélectionnés ;
- prononciation, stabilité et qualité adaptées aux livres audio ;
- attribution et licence documentées.

Les IDs visibles dans le catalogue doivent être copiés exactement depuis la table `speaker_id_map` et liés à leur numéro `sid` (0 à 124). Ne jamais supposer que le nom de locuteur est égal au numéro `sid`.

## Packs communautaires à ne pas distribuer sans autorisation

- Fuze French Multi High : 14 locuteurs, fiche marquée féminine/narration/expressive ; licence affichée « SandBlock Studios ».
  https://piperhub.org/fr/model/fuze-french-fr-multi-high/
- ItsRealFortune French Multi High : 7 locuteurs, fiche marquée féminine/narration/expressive ; licence affichée « Fortune's Café ».
  https://piperhub.org/fr/model/itsrealfortune-french-fr-multi-high/

Ces deux modèles sont des pistes d'écoute et d'évaluation uniquement tant que les droits de redistribution et d'utilisation dans une application publique ne sont pas confirmés.
