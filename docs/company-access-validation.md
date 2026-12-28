# Accès aux entreprises

Dans Administration → Entreprises, activez une entreprise puis ouvrez sa fiche. La section « Accès à l’entreprise » permet d’inviter un administrateur ou un membre avec un rôle et des services, de modifier ses droits et de retirer son accès.

Le destinataire ouvre le lien, se connecte ou crée son compte, confirme son adresse puis accepte l’invitation. Le serveur vérifie l’adresse et consomme le lien à usage unique. Les liens expirent après sept jours. La personne retrouve son espace dans « Mes entreprises ». Un administrateur d’entreprise peut gérer ses membres. Les autres rôles voient les tâches de leurs services et sous-services. Les lecteurs disposent d’un accès en lecture seule.

Le portail permet de créer une tâche simple et de changer son statut. Les tâches avec actions restent consultables dans ce portail. L’aperçu de la console conserve ses données de démonstration séparées des accès réels.

## Envoi des emails

La fonction Edge `send-company-invitation` utilise les secrets `RESEND_API_KEY` et `RESEND_FROM_EMAIL`. L’adresse expéditrice doit être autorisée par Resend. Ajoutez les origines de confiance dans `APP_ALLOWED_ORIGINS` si nécessaire. Configurez aussi les URL de redirection Supabase Auth pour les liens `/invitation/**` de chaque environnement. En cas d’échec de l’envoi, le panneau affiche le lien à transmettre directement. Ne partagez jamais ce lien publiquement.

## Vérification

`node tools/test-company-memberships.mjs` démarre un PostgreSQL local isolé. `PG_TEST_BIN` peut désigner le dossier des exécutables PostgreSQL. Les tests couvrent l’identité, le périmètre, les rôles, la révocation et la suspension.

Les migrations et la fonction Edge ont été installées sur Maat-test. Les contrôles SQL temporaires ont été annulés. Aucun email réel n’a été envoyé pendant les tests. La production reste inchangée.



Les noms des migrations locales sont alignés sur les versions enregistrées par le connecteur dans Maat-test. La correction RLS de account_deletion_config est active. service_role conserve son accès et anon et authenticated restent sans accès direct.
