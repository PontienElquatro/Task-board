# Revue du ZIP Ma’at

## Écrans et parcours

| Vue | État local |
| --- | --- |
| Accueil, présentation, à propos | Présentation et navigation du ZIP intégrées |
| Contact entreprise | Formulaire préparant un courriel intégré |
| Tableau et tableau de flux | Présentation, horizons et création rapide intégrés |
| Focus et tableau Kanban | Vues intégrées |
| Détail de tâche | Explorateur réglable, actions imbriquées, commentaires et réactions, description et documents |
| Documents | PDF, Word, feuilles, texte, images et vidéo sur cet appareil |
| Projets, calendrier, paramètres | Vues du site existant conservées, harmonisation partielle |
| Administration | Console existante conservée, section entreprises ajoutée |
| Entreprises | Répertoire et aperçus de la console raccordés à une migration Supabase locale, réservés au principal |
| Invitation entreprise | Aperçu local uniquement, invitation serveur à réaliser |
| Recherche et commandes | Palette accessible depuis la barre et Ctrl+K |
| Collaboration | Équipes Supabase existantes conservées, activité du ZIP encore locale |
| Création et rôles des comptes | Gestion sécurisée existante conservée, formulaire du ZIP non raccordé |

## Écarts à traiter

Le détail conserve le modèle de tâche existant. Les commentaires sont inclus dans la sauvegarde du tableau personnel. Le panneau et l’explorateur restent une adaptation de la disposition du ZIP.

Le répertoire et les aperçus de la console disposent d’une migration additive et de révisions serveur. Les invitations et l’accès autonome des membres nécessitent encore un parcours sécurisé côté serveur. Les rôles simulés dans l’aperçu ne donnent aucun accès aux comptes réels. Les anciens brouillons du navigateur ne sont pas importés automatiquement. Une migration de ces données demanderait une validation explicite.

Le mode de connexion simulé du ZIP est exclu. L’authentification Supabase existante reste active.

Le build de production et la vérification TypeScript passent. Les 226 tests de 41 fichiers passent dans Chromium. Les pages publiques et la connexion ont été ouvertes en 1 366 et 390 pixels sans erreur JavaScript ni débordement horizontal. Le rendu de l’accueil a été inspecté après correction des styles. Le budget initial atteint 820,80 Ko pour un seuil de 500 Ko. Le chargement différé de la palette a réduit le poids initial de 45 Ko avant ajout des styles manquants. Les avertissements Angular et CommonJS restent présents.

La migration n’a pas été appliquée à Supabase. Les parcours authentifiés des entreprises, leurs permissions et les invitations restent à vérifier et à intégrer. La comparaison visuelle exhaustive des écrans authentifiés reste à effectuer.
