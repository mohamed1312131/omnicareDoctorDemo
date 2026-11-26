# G-7 Secrétaire — Phase 1 (frontend)

Repo `omniCareDash`, branche `feat/g8-waiting-room`. Aucun commit/add/push/merge/stash/reset.

## Ce qui a été construit
- **Modèles, erreurs, API** : `secretary-api.models.ts` (8 permissions, portée cabinet, `DoctorStaffItem`), `secretary-page-utils.ts` (libellés FR, chips, messages par code d'erreur), `secretary-api.service.ts` (médecin + `/secretary/me`, `/secretary/patients`), `secretary-agenda-api.service.ts` (jours Tunis, créneaux avec `practiceLocationId`, déplacement `{startTime,endTime,practiceLocationId,version}`, annulation `{reason,version}`, réservation).
- **Mock dev** : `secretary-mock.interceptor.ts` (tous les endpoints du contrat, en mémoire), activé uniquement par `window.__OMNICARE_CONFIG__.secretaryMock === true` (désactivé par défaut), chargé en lazy pour ne pas peser sur le bundle initial. Fixtures : `testing/secretary.fixtures.ts`.
- **Équipe (médecin)** : dialogue d'invitation refait avec les composants standard (libellé au-dessus, champs bordurés, e-mail requis, prénom/nom optionnels, 8 permissions avec défauts, ≥1 requise, « Tous les cabinets » / cabinets précis, indice supprimé, pied « Annuler » + « Envoyer l'invitation » à droite, reste ouvert jusqu'à la réponse, erreurs FR dans le dialogue). Liste : `hasMembers()` corrigé, noms, chips (Invitée, Invitation expirée, Active, Suspendue, Terminée), carte sans chevauchement. Détail : éditeur de permissions et de cabinets (dialogues dédiés, `version`), actions par statut avec confirmations (Renvoyer + message de délai 429, Suspendre, Réactiver, Mettre fin), toasts, conflit de version → rechargement + « Les informations ont changé, page mise à jour. ».
- **Secrétaire** : `SecretaryContextStore` (`/secretary/me`, « Agenda du Dr X », `can()`), shell, agenda en français (fenêtres de jour Tunis, sans notes ni prix, filtre cabinet si >1, Déplacer/Annuler/Nouveau rendez-vous masqués selon permissions, dialogues déplacer/annuler avec motif), 401 → déconnexion existante, message `SECRETARY_ACCESS_REVOKED` sur la page de connexion.
- **Réservation** : tiroir « Nouveau rendez-vous » du médecin réutilisé via `QUICK_BOOKING_GATEWAY` ; recherche `/secretary/patients` (≥2 car.), « Nouveau patient » seulement avec CREATE_PATIENT, uniquement ses cabinets.
- **Nettoyage** : specs d'équipe réécrites (tsc propre), `.bak` supprimés, fautes FR corrigées.

## Tests
- `npx tsc --noEmit -p tsconfig.spec.json` : propre. `ngc` : propre.
- Specs (waiting-room, calendar, secretary, auth.service) sous 4 fuseaux (aucun, America/New_York, Asia/Tokyo, UTC) : **39 fichiers / 861 tests, tous verts dans chaque fuseau**.
- Builds : production OK (initial 996,89 kB, sous le plafond de 1 MB ; avertissements de budget préexistants), static-demo OK.
- Échecs préexistants (hors G-7, prouvés sur Development) : doctor-sidebar, settings-page.

## Écarts / hypothèses sur le contrat (à confirmer avec le backend)
- `/secretary/me` ne donne pas le nom de la secrétaire → le profil reste « Secrétaire ».
- Nom du champ téléphone de la liste de RDV non spécifié → aucun téléphone affiché.
- Format du `reason` d'annulation non spécifié → texte libre trimé ≤500.
- Paramètres de `slots` (doctorId, practiceLocationId, from, to) supposés ; corps de `secretary-bookings` et `Idempotency-Key` supposés.
- Corps de réponse des PATCH/POST non spécifiés → les pages relisent l'élément.
- Prénom/nom d'invitation vides envoyés en `''`.
- Pas de « patients récents » pour la secrétaire ; `getPatient` servi depuis la dernière recherche.

## Noté, non touché
- `first-login-page.ts` entièrement en anglais (recommandé Phase 2) ; `oc-dialog` a des aria en anglais (nz-modal utilisé) ; `admin-page-utils` garde « Secretary ».
- Hors Phase 1 : salle d'attente secrétaire (Phase 3), demandes de RDV (Phase 2), refonte visuelle.
- Particularité du bundler de tests : constantes exportées `undefined` quand des specs partagent un module → valeurs lues via fonctions.

## Path to deliver G-7
1. Brancher le backend et lancer sans `secretaryMock` ; vérifier les 7 hypothèses ci-dessus.
2. Parcours manuel : invitation → activation → agenda → réservation/déplacement/annulation → suspension (message de connexion).
3. Phase 2 (refonte + demandes de RDV + first-login FR), puis Phase 3 (salle d'attente secrétaire).
