# Paramètres médecin: inventaire (phase 0, lecture seule)

Date: 2026-11-16 · Branche: feat/g8-waiting-room · Design: `docs/design/settings/OmniCare_Settings_UI_Design_Spec.md` (le prompt le nomme `settings-ui-design.md`, le fichier réel porte l'autre nom).
Racine code: `src/app/features/doctor/settings/` (page: `settings-page.ts|html|scss`), route `/doctor/settings` (`doctor.routes.ts:180`, `doctorOnly`, `canDeactivate: unsavedChangesGuard`).

## 1. Onglets actuels (`settings-page.ts:73-85`)

| # | `?tab=` (id) | Libellé actuel | Composant monté | Mode de sauvegarde dominant |
|---|---|---|---|---|
| 1 | `profile` (défaut, `?tab` absent) | Profil | `app-professional-profile-section` (+ qualifications) | formulaire unique « Enregistrer le profil » + dialogues formation/certification |
| 2 | `cabinets` | Cabinets | `app-cabinet-settings-section` | dialogue Ajouter/Modifier, suppression confirmée, galerie instantanée |
| 3 | `schedule` | Horaires et disponibilités | **bloc inline dans settings-page.html** + `app-availability-rule-dialog`, `app-bulk-schedule-editor`, `oc-confirm-dialog` | dialogues, puis PUT de la liste complète |
| 4 | `services` | Services | `app-services-settings-section` | 5 boutons « Enregistrer … » indépendants |
| 5 | `documents` | Documents | **bloc inline** (titre) + `app-document-templates-section` | assistant multi-étapes + actions de ligne |
| 6 | `account` | Sécurité | `app-account-security-section` | formulaire mot de passe + actions instantanées après confirmation |
| 7 | `notifications` | Notifications | `app-notification-settings-section` | bouton « Enregistrer » par catégorie |
| 8 | `waiting-room` (si `isDoctorFeatureEnabled('waitingRoom')`, vrai aujourd'hui) | Salle d'attente | `app-waiting-room-settings-section` | formulaire « Enregistrer » |
| 9 | `team` | Équipe | `app-team-page [embedded]=true` | dialogues + commandes POST |

`normalizeTab` (`settings-page.ts:321`): `preferences`→`notifications`; `overview`→`profile`; id valide→lui-même; **tout le reste (y compris `templates`, absent, inconnu)→`profile`**. La liste d'onglets est figée à la construction. Quitter `services` avec une config urgente non enregistrée déclenche un `confirm()` navigateur et ré-écrit `?tab=services`. `beforeunload` protégé de même. `onTabChange` écrit `?tab=<id>` (`null` pour `profile`), `replaceUrl`, `merge`.

## 2. Liens vers `/doctor/settings` dans l'app (hors specs)

| Source | Cible |
|---|---|
| `calendar/calendar-page.ts:1122` (navigate) | `?tab=schedule` |
| `command/command-center-view.html:422` et `:426` (href) | `?tab=schedule` |
| `waiting-room/waiting-room-walk-in-drawer.ts:112` (routerLink) | `?tab=schedule` |
| `urgent-readiness/urgent-readiness-page.ts:17` (navigate) | `?tab=services` |
| `secretary/team/team-detail-page.html:2` (lien retour) | `?tab=team` |
| `doctor-shell.ts:175` (menu latéral) | sans `tab` (→ profil) |
| `settings-page.ts:115,137` (interne) | `services` / `<id>` |

Specs qui figent ces liens: `calendar-day-page.spec.ts:591`, `waiting-room-page.spec.ts:951`. Les routes `team` et `team/:membershipId` existent aussi en autonome (`doctor.routes.ts:44,49`).

## 3. Composants partagés avec d'autres pages

- `DocumentTemplatesSection`: aussi dans `documents/documents-page` (`documents-page.html:6`). **À ne pas modifier côté style/structure.**
- `TeamPage` (embedded) et `WaitingRoomSettingsSection`: composants d'autres goals (G-7, G-8), montés tels quels.
- Services d'API partagés (non composants): `PracticeLocationApiService` (calendrier, secrétaire, salle d'attente…), `CareCapabilityApiService` (urgent-readiness), `ProfessionalProfileApiService` (doctor-shell), `DocumentTemplateApiService` (consultation).
- Aucun composant enfant de Profil/Services/Cabinets/Notifications/Sécurité n'est importé hors de `settings/`.
- `ProfessionalReadinessOverview`: **non monté nulle part** (code mort).

## 4. Specs existants
Voir les annexes A, B, C (par section). Constat important: **`settings-page.spec.ts` échoue déjà aujourd'hui** (test « uses only current production tabs… » attend 6 onglets, la page en a 9; ordre aussi différent). Les autres tests de ce fichier sont cohérents avec le code.

## 5. Réponses aux questions ouvertes (§11)

1. **Liste exacte des champs par onglet**: annexes A, B, C ci-dessous (champ, contrôle, validation, message, mode de sauvegarde, appel exact).
2. **« Spécialité »**: **texte libre** (`<input type=text maxlength=100>`), aucune liste côté backend ni côté front (`professional-profile-section.html:75-87`). Le design ne peut donc pas la remplacer par une liste (règle §5.1: on garde le champ actuel).
3. **Pauses et durée**: **une seule pause par jour** (`pauseStart`/`pauseEnd`); **durée de créneau par jour** (`slotDurationMinutes` par règle), valeurs acceptées **15, 20, 30, 45, 60** (`availability-rule-dialog.ts:51`). Écarts avec le design §5.4: il cite 15/20/30/45 (60 existe) et « min 5 » (le front n'accepte pas moins de 15).
4. **Existence**: liste des sessions **oui** (+ déconnexion d'un appareil, « Tout déconnecter »); connexion en deux étapes **statut en lecture seule** (pas d'activation/désactivation); canaux de notification **oui mais seulement Push et SMS**, par catégorie (9 catégories, pas d'événements fins, pas d'e-mail ni « dans l'application »); « Ne pas déranger » (heures calmes) **existe par catégorie**.
5. **Droits des membres audités**: **oui côté backend** (`DoctorStaffAuditService`, événement `DOCTOR_STAFF_PERMISSIONS_CHANGED` avec avant/après; cabinets idem; invitation, suspension, réactivation, fin aussi). **Aucune trace visible côté front** (la fiche affiche seulement des dates de cycle de vie). Le mot « tracé » est donc exact; il décrit le backend, pas un écran.
6. **Appels de sauvegarde**: **par bloc, pas par champ, sauf exceptions**: Profil = 1 PATCH (champs modifiés + `expectedRevision`) + appels séparés formation/certification; Services = 5 PUT indépendants; Cabinets = POST/PATCH/DELETE par cabinet + média; Horaires = 1 PUT de la liste complète; Notifications = 1 PUT par catégorie; Sécurité = POST mot de passe, POST par appareil, POST logout-all; Salle d'attente = 1 PUT; Équipe = commandes par membre; Documents = écritures multiples avec `Idempotency-Key`.

## 6. Champs présents aujourd'hui mais absents du design (ils restent tels quels)
Profil: sous-spécialités, domaines de soins, expertises, motifs de consultation, tranches d'âge, modalités de consultation, biographie **5 000 car.** (le design dit 500), formations et certifications, bloc « Informations administrées » (licence, gouvernorat, vérifié le, exercice indépendant). Services: modes de prise en charge (3 interrupteurs), configuration urgente (tarif domicile, distance max, tarif cabinet), préparation urgences (lecture seule), matériel mobile, matériel et couverture/paiement par cabinet. Cabinets: gouvernorat, ville, coordonnées GPS, PMR, instructions, galerie photos (max 10), limite 10 cabinets, géolocalisation. Horaires: copier vers…, sélection multiple, édition en masse, jour fermé = règle supprimée, planning commun à tous les cabinets. Notifications: catégories et « Ne pas déranger » par catégorie. Sécurité: bloc Compte (e-mail, téléphone), mot de passe, MFA en lecture seule, appareils. Documents: assistant 5 étapes, versions PDF, aperçu. Salle d'attente: ordre de file, seuils d'attente.

## 7. Champs du design qui n'existent pas aujourd'hui (hors périmètre)
« Afficher mon tarif »; aperçu patient; jauge de complétude; résumé de semaine (« 34,5 h · 103 créneaux »); tableau Services (Acte/Durée/Prix/Visible/⋯: l'onglet « Services » actuel n'a **aucun acte ni prix**, seulement modes de prise en charge, urgences et matériel); « Fermetures et congés » dans Paramètres (vit dans le **calendrier**); séparation « plages multiples par jour » (impossible: une pause par jour); galerie de modèles avec vignettes; tableau des droits par membre (aujourd'hui: dialogue de 8 permissions par secrétaire; pas de ligne « dossier médical »); statut « connectée aujourd'hui à 08:12 »; tableau Notifications Événement × Canal avec e-mail/in-app; connexion en deux étapes activable; sauvegarde instantanée et barre d'enregistrement (phases 3-4).

## 8. Écarts de clés `?tab=` entre le design (§3.2) et le code
| Design | Code actuel | Traitement phase 2 |
|---|---|---|
| `profile` | `profile` | identique |
| `services` | `services` | identique |
| `locations` | `cabinets` | alias: les deux ouvrent Cabinets |
| `schedule` | `schedule` | identique |
| `waiting-room` | `waiting-room` | identique (entrée masquée si le feature flag est faux, comme aujourd'hui) |
| `documents` | `documents` | identique |
| `team` | `team` | identique |
| `notifications` | `notifications` | identique |
| `security` | `account` | alias: les deux ouvrent Sécurité |
| (anciens) | `preferences`, `overview` | conservés |

---

# Annexe A: Profil, Services, Cabinets

Root: `omniCareDash/src/app/features/doctor/settings/` (all paths below relative to it). API base = `RUNTIME_CONFIG.apiBaseUrl` (prefix `/api/v1` in specs). Read-only inventory, no repo edits.

Mount tree (settings-page.html:19 `app-professional-profile-section`, :23 `app-cabinet-settings-section`, :170 `app-services-settings-section`, :171 `(urgentConfigurationDirtyChange)="urgentConfigurationDirty.set($event)"`).

Quick answers
- « Spécialité » = FREE TEXT. Plain `<input type="text" maxlength="100">` (professional-profile-section.html:75-87); no backend list/lookup, no select, no suggestions. Validated only by length (profile-form.ts:155).
- Langues = YES, a field: free-text tag list `languages` (html:206-226, form.ts:8,23). Not a backend-backed list.
- « Nouveaux patients acceptés » = YES, an OcSwitch bound to `acceptingNewPatients` (html:138-154), saved with the main form button (NOT instant).
- « Afficher mon tarif » = NO such field. There is only « Tarif de consultation » (`consultationPriceTnd`, text input, TND) (html:90-116). No show/hide-price toggle anywhere in these three sections.
- ProfessionalReadinessOverview (`professional-readiness-overview.ts`) is NOT mounted anywhere (grep of src: only its own .ts and .spec.ts). Not inside Profil.
- CareCapabilitiesSettings, UrgentCareConfigurationSettings, UrgentCareReadinessSettings, MobileEquipmentSettings, CabinetServiceConfig (-> CabinetEquipmentSettings, CabinetCoverageSettings) are all mounted inside **Services** (services-settings-section.html:9,15,25,64,119 and cabinet-service-config.html:39-40), NOT inside Cabinets.
- Cabinets section mounts: CabinetCard (-> CabinetGallery, cabinet-card.html:83), CabinetFormDialog (cabinet-settings-section.html:82).

---------------------------------------------------------------------

## 1. PROFIL = `professional-profile-section` (+ qualifications)

Files: professional-profile-section.ts/.html, professional-profile-form.ts, professional-profile-api.service.ts/.models.ts, professional-profile-errors.ts, professional-qualifications-section.ts/.html, professional-qualification-dialog.ts/.html.

### Save mode
ONE explicit form: `<form (ngSubmit)="save()">` (html:11) with button « Enregistrer le profil » `type=submit [loading]=saving [disabled]=conflict` (html:423-428). No instant-save; every field edit only mutates a local `draft` signal (section.ts:119-135) and clears saved/saveError (markDirty, ts:295-298). Qualifications (education/certification) are a SEPARATE sub-component with own dialog + own explicit save/delete (below).
No dirty-change output: ProfessionalProfileSection has no `output()`; it emits nothing to parent.

### Load call
`ProfessionalProfileApiService.getProfile()` -> `GET {api}/me/professional-profile` (api.service.ts:23-25). Called from constructor via `loadProfile()` (section.ts:99-117, loadProfile at ~103). Response `MeProfessionalProfileResponse` (models.ts:1-31; includes `revision`).
Load errors (section.ts:231-245): 401/403 -> authError « Votre session n’est plus valide. Reconnectez-vous pour continuer. » (+ button « Se reconnecter ») ; 404 -> « Profil professionnel introuvable pour votre compte. » ; status 0 -> « Connexion impossible. Vérifiez votre réseau puis réessayez. » ; else « Impossible de charger le profil professionnel. » (empty-state « Profil indisponible » + « Réessayer », html:456-459). Loading = skeleton (html:432-448).

### Save call
`ProfessionalProfileApiService.updateProfile(patch)` -> `PATCH {api}/me/professional-profile` (api.service.ts:27-30), invoked section.ts:~162 (`this.api.updateProfile(patch)`).
Payload = `UpdateProfessionalProfileRequest` (models.ts:34-47), built by `buildProfessionalProfilePatch(draft, baseline)` (form.ts:107-148): ONLY CHANGED fields + `expectedRevision = baseline.revision` (added only if patch non-empty, form.ts:143-145). Keys: `specialty?: string` (trimmed), `consultationPriceTnd?: number`, `experienceYears?: number`, `acceptingNewPatients?: boolean`, `subSpecialties|languages|areasOfCare|expertise|visitReasons|patientAgeGroups|consultationTypes?: string[]` (sent whole; `[]` clears), `biography?: string` (trimmed), `expectedRevision`. Quirks: empty price/experience input => omitted (cannot clear a number, form.ts:117-125); tag lists compared order-insensitively (sorted) so reorder alone is not a change (form.ts:131-137); specialty/biography emptied => sends `''` (form.ts:113-115,139-141).
No-op: if patch empty -> no HTTP, message « Aucune modification a enregistrer. » (section.ts:~153).
Success: `applyProfile(response)` (re-seeds draft/baseline/revision) + `saved` = « Profil mis à jour. » (role=status, html:37-41).
Pre-submit validation fail: saveError « Corrigez les erreurs indiquees avant d'enregistrer. » (section.ts:~146).
Save errors (section.ts:247-270): 401/403 -> authError (re-login); 409 + code `RESOURCE_STATE_CONFLICT` -> `conflict=true`, « Votre profil a été modifié depuis son ouverture. » + button « Recharger les données » (html:24-33), submit disabled until reload; 404 -> « Profil professionnel introuvable. Veuillez contacter le support. » ; 400 (code null/VALIDATION_ERROR/VALIDATION_FAILED/INVALID_INPUT) -> « Données invalides. Corrigez les champs puis réessayez. » and `fieldErrors` from backend merged for known editable keys only (ts:274-283); status 0 -> « Connexion impossible. Vérifiez votre réseau puis réessayez. » ; else « Impossible d’enregistrer le profil. Réessayez. ».

### Cards and fields (professional-profile-section.html)
Page header « Profil » (h2) html:2-8.

**Card « Identité »** (html:43-66, subtitle « Identité officielle associée à votre compte OmniCare », badge « Identité OmniCare »). READ-ONLY: avatar/photoUrl, displayName, legal name (firstName lastName), note « Le nom et la photo sont gérés depuis votre identité OmniCare et ne sont pas modifiables ici. » No inputs.

**Card « Informations professionnelles »** (html:68-156, subtitle « Informations principales présentées aux patients dans l’annuaire »):
| Field | Label | Control | Constraints / validators | Inline error text |
|---|---|---|---|---|
| specialty | « Spécialité » (html:74) | `<input type=text id=pp-specialty maxlength=100>` ngModel, placeholder « Ex. Cardiologie » | length <= 100 (form.ts:155) | « 100 caracteres max. » (form.ts:156) |
| consultationPriceTnd | « Tarif de consultation », hint « Montant en dinars tunisiens (TND). » (html:90-95) | `<input type=text inputmode=decimal id=pp-price>` + « TND » affix, placeholder « 60 » | empty allowed; else regex `^\d{1,10}(\.\d{1,2})?$` (form.ts:195-199; dot decimal only, no comma) | « Tarif invalide. Format : 0 a 9999999999,99. » (form.ts:160) |
| experienceYears | « Années d’expérience » (html:118-122) | `<input type=text inputmode=numeric id=pp-experience>`, placeholder « Ex. 12 » | empty allowed; `^\d+$` and <= 1000 (form.ts:201-205) | « Annees d'experience invalide. Entier 0 ou plus. » (form.ts:164) |
| acceptingNewPatients | « Nouveaux patients acceptés », desc « Autorisez les nouvelles demandes de consultation. » (html:138-154) | `oc-switch` (checked/checkedChange -> updateBoolean) | boolean, default true if absent (form.ts:94) | none |

**Card « Expertise & prise en charge »** (html:158-374; guidance « Saisissez une valeur puis appuyez sur Entrée. Vous pouvez aussi coller une liste séparée par des virgules. »). Seven `oc-tag-input` (free-text chips, ngModel -> `updateList`). Common validators (form.ts:171-179): max 50 items, each item <= 100 chars. Errors: « 50 elements max. » ; « Element trop long (100 caracteres max). » (second overrides first).
| key | Label | Hint | Placeholder |
|---|---|---|---|
| subSpecialties | Sous-spécialités | Vos spécialisations complémentaires. | Ajouter une sous-spécialité |
| languages | Langues | Langues utilisées en consultation. | Ajouter une langue |
| areasOfCare | Domaines de soins | Pathologies ou parcours de soins suivis. | Ajouter un domaine de soins |
| expertise | Expertises | Techniques ou compétences distinctives. | Ajouter une expertise |
| visitReasons | Motifs de consultation | Demandes fréquemment prises en charge. | Ajouter un motif |
| patientAgeGroups | Tranches d’âge | Publics que vous recevez. | Ajouter une tranche d’âge |
| consultationTypes | Modalités de consultation | « Information descriptive affichée aux patients. Ces éléments n’activent aucun service et ne modifient ni la disponibilité ni l’éligibilité aux demandes. » | Ajouter une modalité |
(html:171-372). consultationTypes is descriptive free text only; it is NOT the care-capability switch set (that lives in Services).

**Card « Biographie »** (html:376-402): « Présentation professionnelle », hint « Rédigez une présentation claire et concise. 5 000 caractères maximum. », `oc-textarea rows=5 maxLength=5000 showCount`. Validator: length <= 5000 -> « 5000 caracteres max. » (form.ts:167-169).

**Card « Informations administrées »** (html:404-421, badge « Géré par OmniCare »): READ-ONLY `<dl>`: Numéro de licence, Gouvernorat, Vérifié le (slice(0,10)), Exercice indépendant (Oui/Non) (section.ts:51-56, 184-197). Note « Pour corriger une information administrée, contactez l’équipe OmniCare. »

Footer note (html:424): « Les formations et certifications se gèrent séparément ci-dessous. »

### Child: `app-professional-qualifications-section` (html:431, inside @if(profile()), AFTER the form)
Explicit per-item saves via dialog; no output events to parent. Files: professional-qualifications-section.ts/.html, professional-qualification-dialog.ts/.html. Two oc-cards « Formation » (subtitle « Diplômes et parcours académique présentés sur votre profil », empty « Aucune formation renseignée ») and « Certifications » (subtitle « Accréditations et certifications utiles à votre activité », empty « Aucune certification renseignée »).
Load (ts:93-121, independent): `GET /me/professional-profile/education` (listEducation) and `GET /me/professional-profile/certifications` (listCertifications) (api.service.ts:34-37,60-64). Load errors: « Impossible de charger les formations. » / « Impossible de charger les certifications. » / network « Connexion impossible. Vérifiez votre réseau puis réessayez. » / 401-403 re-login.
Dialog fields (dialog.ts:62-80; html):
- Education: « Diplôme ou qualification » (required, max 200) ; « Établissement » (required, max 200) ; « Domaine d’études » (optional, max 200) ; « Année d’obtention » (optional, text 4 digits, 1900-2100, hint « Facultatif · 1900 à 2100 »).
- Certification: « Nom de la certification » (required, max 200) ; « Organisme émetteur » (optional, max 200) ; « Année de délivrance » (same year rule) ; « Date d’expiration » (`type=date`, optional, hint « Facultatif »).
Errors (dialog.ts:163-166): « Ce champ est obligatoire. » ; « 200 caractères maximum. » ; « Année comprise entre 1900 et 2100. » ; « Valeur invalide. » ; group error « La date d’expiration ne peut pas précéder l’année de délivrance. » (html:97). Dialog buttons « Annuler » / « Enregistrer » (disabled when form invalid/submitting/conflict). Dialog title « Ajouter/Modifier une formation|certification ».
Save calls (section.ts:138-181; api.service.ts:39-75):
- Create education: `POST /me/professional-profile/education` body `{institution, qualification, fieldOfStudy: string|null, completionYear: number|null, displayOrder}` (displayOrder = nextDisplayOrder, max 999).
- Update education: `PATCH /me/professional-profile/education/{id}` body `{institution, qualification, fieldOfStudy: string ('' if null), completionYear? (omitted if null), displayOrder, expectedRevision}` (ts:363-375). NOTE: a cleared year cannot be sent (omitted).
- Delete education: `DELETE .../education/{id}?expectedRevision=n`.
- Create certification: `POST /me/professional-profile/certifications` `{name, issuer|null, issuedYear|null, expiryDate|null, displayOrder}`; update `PATCH .../certifications/{id}` `{name, issuer ('' if null), issuedYear?, expiryDate?, displayOrder, expectedRevision}` (ts:377-389); delete `DELETE .../certifications/{id}?expectedRevision=n`.
Success msgs: « Formation ajoutée. » / « Formation mise à jour. » / « Formation supprimée. » / « Certification ajoutée. » / « Certification mise à jour. » / « Certification supprimée. ». Mutation errors (ts:332-360): 401/403 re-login; 409 RESOURCE_STATE_CONFLICT -> « Cette information a été modifiée depuis son ouverture. » + dialog « Recharger les données » ; 400 -> « Certaines informations sont invalides. Vérifiez le formulaire. » ; 409 QUALIFICATION_LIMIT_REACHED -> « Le nombre maximal d’éléments est atteint. » ; network -> « Connexion impossible. Vérifiez votre réseau puis réessayez. » ; else « Impossible d’enregistrer cette information. Réessayez. ». Delete (confirm dialog, ts:200-253): conflict -> « Cette qualification a été modifiée ailleurs. Rechargez les données avant de la supprimer. » ; else « La suppression a échoué. Réessayez. ».

### Shared with other pages
- No Profil child COMPONENT is imported outside settings/ (grep of src). Shared UI kit only: OcTagInput etc. from `shared/ui` (OcTagInput not used by any other feature page).
- `ProfessionalProfileApiService` + `MeProfessionalProfileResponse` are imported by `features/doctor/doctor-shell.ts:39-40` (reads profile for shell). Error helpers (`professional-profile-errors.ts`) are reused by cabinets, services, urgent config, gallery.

### Specs asserting payloads / titles
- `professional-profile-form.spec.ts` (pure builder, no HTTP): 'maps every editable field without importing legacy location authority' ; 'defaults acceptingNewPatients to true and list fields to empty arrays' ; 'produces a blank but boolean-initialized draft' ; 'emits an empty body when nothing changed' ; 'sends only the changed fields' ; 'treats an emptied list as a real change (empty array clears)' ; 'omits untouched list fields entirely' ; 'omits empty number inputs (leave unchanged)' ; 'sends an explicit price when the value changes' ; 'sends the acceptingNewPatients toggle only when toggled' ; 'normalizes scalar strings before sending' ; validateDraft: 'accepts a populated valid draft', 'rejects malformed pricing', 'rejects invalid experience values', 'rejects oversized lists and list elements', 'rejects an oversized biography', 'allows empty scalar numbers (leave unchanged)'.
- `professional-profile-section.spec.ts` (HTTP-level body asserts at :216, :230, :241): 'saves only changed fields with the expected revision and adopts the response revision' -> `{specialty:'Cardiologie', expectedRevision:7}` ; 'sends an emptied list as an empty array and leaves other lists untouched' -> `{languages:[], expectedRevision:7}` ; 'saves the acceptingNewPatients toggle when toggled' -> `{acceptingNewPatients:false, expectedRevision:7}`. Other titles: renders header/order, skeleton, loads profile, read-only identity, legacy location controls removed, administered fields, affiliation, 'keeps the specialty editable while province is only displayed', switch draft, tag-entry, seven expertise domains, biography surface, 'short-circuits when nothing changed without calling the API', 'blocks the save when client-side validation fails', 'surfaces the backend message on a 400 response', 'maps backend field errors back onto the form fields', 'shows a re-login prompt when the save is rejected with 403', 'preserves local input and requires an intentional reload after a stale revision', 'shows a graceful error when the profile cannot be found'.
- `professional-profile-api.service.spec.ts`: 'loads the self professional profile with the access token' ; 'patches only the provided fields with the access token' (PATCH body toEqual {specialty, languages, expectedRevision}) ; 'forwards a 400 error to the subscriber' ; 'supports education list, create, revision-aware update, and delete' ; 'supports certification list, create, revision-aware update, and delete' (method+URL+body+expectedRevision param).
- `professional-qualifications-section.spec.ts`: payload asserts use `toMatchObject` (partial): create education `{displayOrder:0, completionYear:2018}` (:116); update education `{expectedRevision:3, completionYear:2019}` (:138); update certification `{expectedRevision:2, expiryDate:'2028-12-31'}` (:189); delete asserts `expectedRevision` param (:206,:219). Titles: 'creates an education entry with deterministic display order', 'updates education with the resource revision and adopts the returned revision', 'keeps the qualification dialog open on a stale revision and reloads only intentionally', 'creates and revision-updates certifications', 'requires an explicit confirmation before deleting and updates the list on success', 'keeps a stale-delete item visible and reloads only after an intentional action' (+ 4 render/skeleton/empty-state tests).
- `professional-qualification-dialog.spec.ts`: 'requires the education qualification and institution' ; 'normalizes an education form and emits deterministic ordering' (asserts emitted submission, not HTTP) ; 'rejects a certification expiry date before its issue year'.

### Profil save paths with NO (or weak) payload-asserting spec
- HTTP-level section spec never asserts a PATCH body containing `consultationPriceTnd`, `experienceYears` or `biography`, nor sub-specialties/areasOfCare/expertise/visitReasons/patientAgeGroups/consultationTypes (only builder-level coverage in form.spec; the form spec has price test but number->body path through the component is untested).
- Education/certification update bodies are only partially asserted (`toMatchObject`); the `fieldOfStudy: ''` / `issuer: ''` clear-semantics and omitted-null-year behaviour (qualifications-section.ts:363-389) are not asserted.
- Backend field-error key mapping is tested (title 'maps backend field errors...'), but conflict(409) path for qualification update is asserted at UI level only.

---------------------------------------------------------------------

## 2. SERVICES = `services-settings-section`

Files: services-settings-section.ts/.html, care-capabilities-settings.*, urgent-care-configuration-settings.*, urgent-care-configuration-form.ts, urgent-care-readiness-settings.*, mobile-equipment-settings.*, cabinet-service-config.*, cabinet-equipment-settings.*, cabinet-coverage-settings.*, professional-services-api.service/.models.ts, urgent-care-configuration-api.service/.models.ts, exact-json-decimal.ts, services-settings-errors.ts.

Section header (html:2-7): « Services » — « Configurez vos modes de prise en charge, vos équipements et les informations de couverture. »

### Events/outputs to parent
- `urgentConfigurationDirtyChange = output<boolean>()` (services-settings-section.ts:53), forwarded from child `(dirtyChange)` (html:21). The child emits `dirtyChange` on every form valueChange (urgent-config-settings.ts:93, `this.dirty()`), on load (:166, true if merged draft != canonical) and after successful save (applyCanonical :204 -> false). Parent settings-page stores it in `urgentConfigurationDirty` (settings-page.html:171).
- Cross-child orchestration inside the section: `capabilitiesChange` -> `capabilities.set` (html:11); `revisionCommitted` of capabilities -> `onCapabilityRevisionCommitted` (ts:137-140: `urgentSettings.adoptSharedRevision(rev)` + `urgentReadiness.refresh()`); urgent `revisionCommitted` -> `onUrgentRevisionCommitted` (ts:142-145: `capabilitiesSettings.adoptSharedRevision(rev)` + readiness refresh). Capabilities share one revision counter with urgent config (sharedRevisionFloor).
- Section-owned loads: `PracticeLocationApiService.list()` -> `GET /me/practice-locations` (ts:91-110) and `MedicalEquipmentApiService.getOverview()` -> `GET /me/equipment` (ts:112-131). `activeCabinetStatus` computed (loading|unknown|available|none, ts:80-84). Failure copy via `mapServicesSettingsFailure` (domains 'cabinets' / 'mobile-equipment'; fallbacks « Impossible de charger vos cabinets. », « Impossible de charger le catalogue et votre matériel mobile. »). Buttons « Se reconnecter » / « Réessayer ».

### Block A: `app-care-capabilities-settings` « Modes de prise en charge » (html:9-13)
Sub: « Choisissez les types de prise en charge que vous proposez durablement. » Context: « Ces réglages ne représentent ni vos horaires, ni votre disponibilité actuelle, ni votre statut en ligne pour les urgences. »
Fields = 3 `oc-switch` toggles (ts:37-62 options; html:94-100): `CABINET` « Consultation au cabinet » (requires active cabinet) ; `URGENT_HOME` « Urgence à domicile » (no cabinet needed) ; `URGENT_CABINET` « Urgence au cabinet » (requires active cabinet). (`HOME_VISIT` exists in type but is hidden; preserved in full-replacement.)
Save mode: toggle only edits draft (toggle(), ts:78-89, also emits capabilitiesChange for live UI); explicit button « Enregistrer les modes » (`[disabled]=!dirty || hasUnavailableCabinetSelection`, html:119-127). Hint texts: « Modifications non enregistrées. » / success « Modes de prise en charge enregistrés. ».
Constraints: cabinet-requiring switches disabled (unless already selected) when no active cabinet; blocking message « Un mode au cabinet reste sélectionné alors qu’aucun cabinet actif n’est disponible. Désactivez ce mode ou ajoutez un cabinet actif avant d’enregistrer. » ; guidance « Ajoutez d’abord un cabinet actif pour proposer une consultation ou une urgence au cabinet. » (status none) / « La présence d’un cabinet actif n’a pas pu être vérifiée. Les modes au cabinet ne peuvent pas être ajoutés pour le moment. » (unknown).
Load: `CareCapabilityApiService.get()` -> `GET /me/care-capabilities` -> `{revision, capabilities[]}` (professional-services-api.service.ts:22-24).
Save: `CareCapabilityApiService.replace()` -> `PUT /me/care-capabilities` body `{expectedRevision, capabilities: CareCapability[]}` (api.service.ts:26-28; component ts:105-106 i.e. care-capabilities-settings.ts:142). Full replacement.
Errors via mapServicesSettingsFailure (services-settings-errors.ts:17-84): 401/403 « Votre session n’est plus valide. Reconnectez-vous pour continuer. » ; network load « Connexion impossible. Vérifiez votre réseau puis réessayez. » / save « Connexion impossible. Vos modifications sont conservées. » ; 409 RESOURCE_STATE_CONFLICT « Cette configuration a été modifiée ailleurs. Vos choix sont conservés. » (+ « Recharger les données ») ; CARE_CAPABILITY_REQUIRES_ACTIVE_CABINET « Ajoutez d’abord un cabinet actif pour proposer ce mode de prise en charge. » ; CARE_CAPABILITY_CONFLICT « Cette combinaison de modes de prise en charge ne peut pas être enregistrée. » ; PROFESSIONAL_PROFILE_NOT_FOUND « Votre profil professionnel est introuvable. Contactez l’assistance OmniCare. » ; 400 « La configuration envoyée est invalide. Vérifiez vos choix puis réessayez. » ; fallbacks « Impossible de charger vos modes de prise en charge. » / « Impossible d’enregistrer cette configuration. Vos modifications sont conservées. ».
Emits: `capabilitiesChange(CareCapability[])`, `revisionCommitted(number)`.

### Block B: `app-urgent-care-configuration-settings` « Configuration permanente des urgences » (html:15-23)
Sub: « Définissez les paramètres HOME et CABINET sans modifier votre disponibilité actuelle. » Context note: values only prepare selected urgent modes; real-time availability/offers stay in the mobile app.
Inputs: `capabilities` (draft), `committedCapabilities`, `capabilitySelectionLoaded`, `capabilitySelectionUnavailable`, `activeCabinetStatus`. Fieldsets shown only when capability selected (`homeEnabled` / `cabinetEnabled`); if selected but not yet saved -> badge « À enregistrer » + message « Enregistrez d’abord « Urgence à domicile » dans les modes de prise en charge. La configuration sera ensuite modifiable. » (and save blocked: `capabilityChangesPending`, footer « Enregistrez d’abord les modes de prise en charge. »).
Reactive form (ts:52-59), `FormControl<string>` x3, all optional (blank = null = « non configuré »):
| control | Label | Hint | Validator | Placeholder |
|---|---|---|---|---|
| homeFeeTnd | « Tarif de consultation à domicile » (html:99) | « TND, jusqu’à 3 décimales. Laissez vide pour non configuré ; 0 est un tarif configuré. » | `feeDecimalValidator` = exactDecimal(maxInt 8, maxFrac 3, zeroAllowed) (form.ts:9,50-67) | « Ex. 75.000 » |
| maxHomeTravelKm | « Distance maximale d’intervention » (html:125) | « Kilomètres par trajet routier, jusqu’à 6 décimales. Laissez vide pour non configuré. » | `distanceDecimalValidator` = exactDecimal(12, 6, zero NOT allowed) (form.ts:10) | « Ex. 20.5 » |
| cabinetFeeTnd | « Tarif de consultation urgente au cabinet » (html:182) | same as home fee | feeDecimalValidator | « Ex. 60.000 » |
Inline errors (ts:179-191; shown only when touched): negative « Saisissez une valeur positive ou nulle. » ; positive (distance =0) « La distance doit être strictement supérieure à zéro. » ; fractionDigits « Utilisez au maximum 6 chiffres après la virgule. » (distance) / « ... 3 chiffres ... » (fees) ; integerDigits « Cette valeur dépasse la limite autorisée. » ; default « Saisissez uniquement un nombre décimal, avec un point comme séparateur. ».
Save mode: explicit button « Enregistrer la configuration urgente » `type=submit` (html:221-236; disabled when !dirty, invalid, loading, saving, conflict, or capabilityChangesPending). Footer states: success « Configuration urgente enregistrée. » / « Modifications non enregistrées. » / « Révision N · Configuration enregistrée ».
Load: `UrgentCareConfigurationApiService.get()` -> `GET /me/care-capabilities/urgent-configuration` as TEXT parsed by `parseUrgentConfigurationJson` (exact-decimal, no float) (urgent-care-configuration-api.service.ts:21-25). Response `{revision, home:{consultationFeeTnd, feeConfigured, maxTravelKm, maxTravelDistanceConfigured}, cabinet:{consultationFeeTnd, feeConfigured}}` (models.ts:3-15). `load(preserveDraft)` merges untouched fields on conflict reload.
Save: `UrgentCareConfigurationApiService.replace()` -> `PUT /me/care-capabilities/urgent-configuration`, header Content-Type application/json, responseType text (api.service.ts:27-36). Body is hand-serialized string by `serializeUrgentConfigurationRequest` (exact-json-decimal.ts:31-38): `{"expectedRevision":N,"homeFeeTnd":<decimal|null>,"cabinetFeeTnd":<decimal|null>,"maxHomeTravelKm":<decimal|null>}` — ALWAYS all three (hidden/unselected-mode values preserved from baseline; decimals as unquoted JSON numbers). Component call urgent-care-configuration-settings.ts:118-124.
Errors (ts:207-238): 401/403 re-login ; code RESOURCE_STATE_CONFLICT|URGENT_CONFIGURATION_CONFLICT -> « Cette configuration a été modifiée ailleurs. Vos saisies sont conservées : réconciliez-les avec la version actuelle. » (+ « Recharger » -> load(true)) ; network load « Connexion impossible. La configuration n’a pas été chargée. » / save « Connexion impossible. Vos modifications sont conservées. » ; INVALID_URGENT_FEE « Un tarif urgent est invalide. Vérifiez les deux montants. » ; INVALID_HOME_TRAVEL_DISTANCE « La distance maximale à domicile est invalide. » ; PROFESSIONAL_NOT_ELIGIBLE « Votre profil professionnel ne permet pas cette modification actuellement. » ; fallbacks « Impossible de charger la configuration urgente. » / « Impossible d’enregistrer. Vos modifications sont conservées. ».
Emits: `dirtyChange(boolean)`, `revisionCommitted(number)`.

### Block C: `app-urgent-care-readiness-settings` « Préparation actuelle aux urgences » (html:25) — READ-ONLY
`GET /me/care-capabilities/urgent-configuration/readiness` (urgent-care-configuration-api.service.ts:38-40) -> `UrgentCareReadinessResponse`. Refresh button; failure kinds session-expired(401)/access-denied(403)/unavailable. No save, no emits. Presentation helpers: urgent-care-readiness-presentation.ts.

### Block D: `app-mobile-equipment-settings` « Matériel mobile » (html:64-67; sub « Équipements que vous pouvez emporter lors de vos déplacements. »)
Input `overview` (from section), output `reloadRequested` (-> section.loadEquipmentOverview). Context « Sélection de disponibilité uniquement — aucun stock, quantité ou suivi d’inventaire. » Fields: one `oc-checkbox` per PORTABLE catalog item (label = backend displayName, desc « Matériel portable » [+ « · Indisponible pour une nouvelle sélection » if inactive]). Empty: « Aucun matériel portable n’est actuellement disponible dans le catalogue. »
Save mode: explicit button « Enregistrer le matériel mobile » (disabled when !dirty), footer « Modifications non enregistrées. » / « Matériel mobile enregistré. ».
Load: via parent `GET /me/equipment` -> `{catalog[], mobile:{revision, equipment[]}}`.
Save: `MedicalEquipmentApiService.replaceMobile()` -> `PUT /me/equipment/mobile` body `{expectedRevision, equipmentCodes: string[]}` (api.service.ts:42-44; component mobile-equipment-settings.ts:85). Errors via mapServicesSettingsFailure('mobile-equipment'): EQUIPMENT_NOT_FOUND « Un matériel sélectionné n’est plus disponible. Rechargez le catalogue. » ; EQUIPMENT_NOT_PORTABLE « Seul le matériel indiqué comme portable peut être ajouté au matériel mobile. » (both conflict => « Recharger les données ») + common ones above.

### Block E: « Configuration des cabinets » -> per-cabinet `app-cabinet-service-config` (html:70-126; sub « Le matériel et la couverture sont configurés séparément pour chaque cabinet. »; empty « Aucun cabinet actif » / « Ajoutez ou activez un cabinet pour configurer son matériel et sa couverture. »)
Collapsible per cabinet (`expanded`), lazy-mounts when expanded (cabinet-service-config.html:39-40):
- `app-cabinet-equipment-settings` « Matériel disponible » (« Indiquez uniquement la disponibilité du matériel, sans quantité ni suivi de stock. »): checkboxes of full catalog; button « Enregistrer le matériel »; Load `GET /me/practice-locations/{id}/equipment`; Save `PUT /me/practice-locations/{id}/equipment` body `{expectedRevision, equipmentCodes[]}` (api.service.ts:46-60; component ts:102-105). Success « Matériel du cabinet enregistré. ». Domain 'cabinet-equipment' load fallback « Impossible de charger le matériel de ce cabinet. ».
- `app-cabinet-coverage-settings` « Couverture & paiement » (« Déclarez les modalités acceptées dans ce cabinet. »): 3 `oc-radio-group` (NOT_DECLARED « Non renseigné » / ACCEPTED « Accepté » / NOT_ACCEPTED « Non accepté ») for « CNAM », « Assurance privée », « Paiement direct »; truth note « Informations déclarées par le professionnel. Elles ne constituent ni une attestation de conventionnement CNAM, ni une vérification OmniCare, ni une garantie de remboursement. » Save mode: explicit button « Enregistrer la couverture » (disabled when !form.dirty). Load `GET /me/practice-locations/{id}/coverage`; Save `PUT /me/practice-locations/{id}/coverage` body `{expectedRevision, cnamAcceptance, privateInsuranceAcceptance, selfPayAcceptance}` (api.service.ts:68-82; component ts:96-101). Success « Couverture et paiement enregistrés. ». Conflict text « La couverture de ce cabinet a été modifiée ailleurs. Vos choix sont conservés. ». Fallback « Impossible de charger la couverture de ce cabinet. ». Other mapped codes: PRACTICE_LOCATION_NOT_FOUND « Ce cabinet n’existe plus ou n’est plus accessible. Rechargez vos cabinets. », COVERAGE_CONFIGURATION_CONFLICT.

### Shared with other pages
- No Services child COMPONENT used outside settings/. Services (not components) shared: `CareCapabilityApiService` is imported by `features/doctor/urgent-readiness/urgent-readiness-capability-reader.service.ts:5` (and its spec); `PracticeLocationApiService` widely (see Cabinets). `professional-services-api.models` types only used within settings + that reader.

### Specs
- `services-settings-section.spec.ts` (no payload asserts of PUT bodies; asserts request URLs/lazy loading): 'loads top-level aggregates separately and lazy-loads each expanded cabinet without bleed' ; 'retire les anciens services statiques et indique le vrai état sans cabinet' ; 'distinguishes selected capability drafts from the canonical backend set' ; 'refreshes readiness after either save without replacing a dirty urgent draft' (covers the cross-child revision sharing; does include saves).
- `care-capabilities-settings.spec.ts`: PUT body toEqual at :67 and :117. Titles: 'renders only the three V1 capabilities and explains capability is not availability' ; 'preserves a historical hidden HOME_VISIT during a full-replacement save' (body) ; 'preserves selections on a stale conflict and reloads only intentionally' ; 'prevents adding cabinet modes when there is no active cabinet' ; 'allows URGENT_HOME without HOME_VISIT or an active Cabinet' (body) ; 'uses a scoped skeleton while capability state is loading'.
- `urgent-care-configuration-settings.spec.ts`: raw-string body asserts `toBe(...)` at :74, :120, :135. Titles: 'loads canonical HOME and CABINET values and presents permanent, non-runtime context' ; 'shows only selected mode cards while preserving hidden canonical values in replacement' ; 'hides the detailed form when no urgent mode is selected without clearing stored values' ; 'marks a newly selected unsaved mode and blocks configuration mutation' ; 'sends one complete replacement without losing untouched fields and adopts canonical values' ; 'preserves null, supports explicit zero, and avoids a same-value mutation' ; 'preserves edits on conflict and reconciles untouched fields with the latest server version' ; 'adopts a successful capability revision without clearing a dirty configuration draft' ; 'keeps canonical values visible when a refresh fails' ; 'explains the mobile GPS authority without exposing coordinates, offers, or runtime controls'.
- `urgent-care-configuration-api.service.spec.ts`: 'uses the self-owned P4-03A paths and exact text transport' ; 'reads readiness from the exact Doctor-self endpoint without a request body'. `urgent-care-configuration-form.spec.ts`: 'keeps blank distinct from explicitly configured zero' ; 'rejects negative, excessive fee scale, and invalid distance scale' ; 'compares equivalent decimals without a floating-point conversion'. Also exact-json-decimal.spec.ts, urgent-care-readiness-settings.spec.ts, urgent-care-readiness-presentation.spec.ts, services-settings-errors.spec.ts.
- `mobile-equipment-settings.spec.ts`: body at :57 `{expectedRevision:5, equipmentCodes:['PORTABLE_X']}`. Titles: 'renders backend display names and excludes nonportable catalog equipment' ; 'saves the complete portable set with the mobile revision' ; 'updates the mobile draft through the accessible checkbox control' ; 'preserves the draft and requests an intentional parent reload after conflict' ; 'shows a real empty state for an empty portable catalog'.
- `cabinet-equipment-settings.spec.ts`: body at :61 `{expectedRevision:3, equipmentCodes:['CABINET_X']}`. Titles: 'loads the correct cabinet scope and renders the server catalog without quantities' ; 'saves the complete set with this cabinet revision and adopts the response revision' ; 'preserves selections on stale conflict and reloads only this equipment aggregate'.
- `cabinet-coverage-settings.spec.ts`: body at :71. Titles: 'renders all acceptance states with truthful CNAM, insurance, and self-pay wording' ; 'saves all three values with expectedRevision and adopts the server response' ; 'updates the typed reactive form through the Spartan radio group' ; 'preserves coverage choices on conflict and reloads intentionally'.
- `professional-services-api.service.spec.ts`: 'gets and complete-set replaces care capabilities' ; 'uses the overview and mobile replacement endpoints' ; 'scopes cabinet equipment requests to the exact cabinet' ; 'gets and replaces all coverage declarations for one cabinet'.

### Services save paths with NO payload-asserting spec
- None of the six PUT paths is completely uncovered; gaps are: (a) the urgent config HTTP body is asserted but the 'urgent + capability shared-revision' PUT sequencing in services-settings-section.spec is not body-asserted; (b) `HOME_VISIT`-hidden preservation is only tested in care-capabilities (not in combination with urgent); (c) mobile equipment PUT with an inactive-but-assigned item (mergeDefinitions) is not body-asserted; (d) no spec asserts the `Content-Type: application/json` header/encoded decimal-as-number on the real PUT except via api.service spec (:10 title above).

---------------------------------------------------------------------

## 3. CABINETS = `cabinet-settings-section`

Files: cabinet-settings-section.ts/.html, cabinet-card.ts/.html, cabinet-form-dialog.ts/.html, cabinet-gallery.ts/.html, practice-location-api.service/.models.ts, practice-location.service.ts (geolocation).
NOT inside Cabinets (they live in Services): cabinet-service-config, cabinet-equipment-settings, cabinet-coverage-settings.

Header (html:2-12): « Cabinets » — « Gérez vos lieux de consultation indépendants et les informations visibles par vos patients. » + button « Ajouter un cabinet » (disabled at limit; `PRACTICE_LOCATION_LIMIT = 10`, models.ts:60; message « Vous avez atteint la limite de 10 cabinets. »).
Empty state: « Aucun cabinet » / « Ajoutez votre premier lieu de consultation pour le rendre visible aux patients. ».

### Save mode
Add/Edit through a modal `app-cabinet-form-dialog` with explicit submit « Enregistrer » (button `type=submit form=cabinet-form`, html:275-279) / « Annuler ». Delete = confirm alert dialog « Supprimer ce cabinet ? » (confirmLabel « Supprimer »; message `« {name} » ainsi que ses informations publiques et sa galerie seront définitivement supprimés.`). Gallery photos: instant per-action (upload on file select, delete after confirm). No in-card inline editing.
Events: CabinetSettingsSection has no outputs. CabinetCard outputs `editRequested`, `deleteRequested`, `galleryChange` (card.ts:19-21); CabinetFormDialog outputs `dismissed`, `submitted(CabinetFormSubmission)`, `refreshRequested` (dialog.ts:51-53); CabinetGallery output `mediaChange` (gallery.ts:39).

### Load call
`PracticeLocationApiService.list()` -> `GET {api}/me/practice-locations` (api.service.ts:19-21); section.ts:68-81. Sorted primary first, then createdAt, id (ts:353-362). Errors: 401/403 re-login ; network « Connexion impossible. Vérifiez votre réseau puis réessayez. » ; else « Impossible de charger vos cabinets. » (+ « Réessayer »).

### Cabinet card (read-only display + actions)
Badges « Cabinet principal », « Actif »/« Inactif »; place `{city}, {governorate}`; details Adresse, Téléphone public, Accessibilité, patientInstructions; « Modifier » button; overflow action menu (« Plus d’actions pour {name} ») with delete; embeds `app-cabinet-gallery`.

### Form dialog fields (cabinet-form-dialog.ts:58-97; html)
Dialog title « Ajouter un cabinet » / « Modifier le cabinet »; desc « Ces informations publiques aident les patients à trouver votre lieu de consultation. » Sections: « Informations générales » (« Identité et adresse affichées aux patients. »), « Localisation » (« Utilisée pour situer précisément le cabinet. »), contact/instructions, « Options » (« Visibilité et caractéristiques de ce lieu. »).
| control | Label | Control | Validators | Errors |
|---|---|---|---|---|
| name | « Nom du cabinet » | input text maxlength 160 | required, maxLength(160) | « Ce champ est obligatoire. » / « 160 caractères maximum. » |
| governorate | « Gouvernorat » | input text maxlength 100 (FREE TEXT, not a select) | required, maxLength(100) | idem (100) |
| city | « Ville » | input text maxlength 100 | required, maxLength(100) | idem (100) |
| address | « Adresse complète » | input text maxlength 500 | required, maxLength(500) | idem (500) |
| latitude | « Latitude » | input text inputmode=decimal | required + coordinateValidator(-90,90) | « Coordonnée hors de la plage autorisée. » |
| longitude | « Longitude » | input text inputmode=decimal | required + coordinateValidator(-180,180) | idem |
| publicPhone | « Téléphone public du cabinet », hint « Affiché aux patients si renseigné. » | input type=tel maxlength 32 | maxLength(32), pattern `^$|^\+?[0-9][0-9 ()-]{5,30}$` (dialog.ts:33) | « Saisissez un numéro de téléphone valide. » |
| patientInstructions | « Instructions pour les patients », hint « Informations publiques d’accès ou d’arrivée. N’ajoutez pas d’informations médicales. » | oc-textarea rows 3, maxLength 1000, count | maxLength(1000) | « 1000 caractères maximum. » |
| wheelchairAccessible | « Accessible PMR » (« Le cabinet accueille les personnes à mobilité réduite. ») | oc-switch | - | - |
| primary | « Cabinet principal » (« Mis en avant sur votre profil. ») | oc-switch | group validator primaryMustBeActive | « Un cabinet principal doit rester actif. » (html:251-252) |
| active | « Cabinet actif » (« Visible par les patients. ») | oc-switch (default true) | - | - |
Extra button « Utiliser ma position actuelle » (browser geolocation via PracticeLocationService; fills lat/lon toFixed(6)); failure « Position indisponible. Autorisez la géolocalisation ou saisissez les coordonnées. » Generic error: « Valeur invalide. ». Conflict block: « Rechargez les données du cabinet avant de reprendre la modification. » + « Recharger les données ».

### Save calls
- Create: `PracticeLocationApiService.create()` -> `POST /me/practice-locations` body `CreatePracticeLocationRequest` = `{type:'CABINET', name, governorate, city, address (all trimmed), latitude:number, longitude:number, publicPhone: string|null, wheelchairAccessible, patientInstructions: string|null, primary, active}` (dialog.ts:141-158; models.ts:30-43). Success « Cabinet ajouté. ».
- Update: `update(id, body)` -> `PATCH /me/practice-locations/{id}` body `UpdatePracticeLocationRequest` = `{name, governorate, city, address, latitude, longitude, publicPhone: string ('' if null), wheelchairAccessible, patientInstructions: string ('' if null), primary, active, expectedRevision}` (section.ts:311-329; no `type`). Success « Cabinet mis à jour. »; if saved is primary and another was primary, list is re-fetched (ts:194-215; error « Le cabinet est enregistré, mais la liste complète n’a pas pu être actualisée. »).
- Delete: `delete(id, revision)` -> `DELETE /me/practice-locations/{id}?expectedRevision=n` (api.service.ts:38-42). Success « Cabinet supprimé. ».
- Gallery: upload `POST /me/practice-locations/{id}/media?displayOrder=n` multipart FormData field `file` (api.service.ts:44-56); delete `DELETE /me/practice-locations/{id}/media/{mediaId}`. Client rules (gallery.ts:57-75): max 10 photos « La galerie est limitée à 10 photos. » ; JPEG/PNG only « Sélectionnez une image JPEG ou PNG. » ; <= 8 Mo « L’image doit peser au maximum 8 Mo. » ; success « Photo ajoutée. » / « Photo supprimée. »; hint « JPEG ou PNG · 8 Mo max. · la première photo est principale. »; backend errors (gallery.ts:146-163): PRACTICE_MEDIA_LIMIT_REACHED « La galerie contient déjà le nombre maximal de photos. » ; INVALID_PRACTICE_MEDIA/VALIDATION_FAILED « Cette image est invalide. Utilisez un fichier JPEG ou PNG de 8 Mo maximum. » ; OBJECT_STORAGE_UNAVAILABLE « Impossible d’envoyer l’image pour le moment. Réessayez plus tard. » ; PRACTICE_MEDIA_NOT_FOUND « Cette photo n’existe plus. Rechargez la liste des cabinets. » ; 401/403 session msg ; network ; 5xx « Le service d’images est indisponible. Réessayez plus tard. » ; fallbacks « Impossible d’ajouter la photo. Réessayez. » / « Impossible de supprimer la photo. Elle reste dans la galerie. ».
Save errors (section.ts:229-276): 401/403 re-login; 409 RESOURCE_STATE_CONFLICT « Ce cabinet a été modifié depuis son ouverture. Vos saisies sont conservées. » ; CARE_CAPABILITY_REQUIRES_ACTIVE_CABINET « Impossible de désactiver ce cabinet. Les services Cabinet ou Urgence au cabinet sont encore activés. Désactivez d’abord ces services. » ; PRACTICE_LOCATION_LIMIT_REACHED « Vous avez atteint la limite de 10 cabinets. » ; PRACTICE_LOCATION_PRIMARY_CONFLICT « Le cabinet principal a changé ailleurs. Rechargez les données avant de réessayer. » ; PRACTICE_LOCATION_NOT_FOUND « Ce cabinet n’existe plus. Rechargez les données. » ; 400 « Certaines informations sont invalides. Vérifiez le formulaire. » ; network « Connexion impossible. Vos saisies sont conservées. » ; else « Impossible d’enregistrer ce cabinet. Réessayez. ». Delete errors (ts:278-308): conflict « Ce cabinet a été modifié ailleurs. Rechargez les données avant de le supprimer. » ; CARE_CAPABILITY_REQUIRES_ACTIVE_CABINET « Impossible de supprimer ce cabinet. Les services Cabinet ou Urgence au cabinet sont encore activés. Désactivez d’abord ces services. » ; NOT_FOUND « Ce cabinet n’existe plus. Rechargez la liste. » ; network « Connexion impossible. Le cabinet n’a pas été supprimé. » ; else « Impossible de supprimer le cabinet. Il reste dans votre liste. ».

### Shared with other pages
- No Cabinets child COMPONENT is imported outside settings/. `PracticeLocationApiService` and `PracticeLocationResponse` are heavily shared: calendar/quick-booking.gateway.ts:11-12, quick-booking-drawer.ts:55, secretary/secretary-booking.gateway.ts:7, secretary/team/cabinets-dialog.ts:5, invite-dialog.ts:7, urgent-readiness-capability-reader.service.ts:4, waiting-room/waiting-room-practice-resolver.ts:4 (+ specs, consultation-harness.ts:10). Changing the response/endpoint shape affects those.

### Specs
- `cabinet-settings-section.spec.ts`: 'renders the real empty state and multiple readable cabinets without internal values' ; 'keeps delete in the overflow menu and emits the selected cabinet' ; 'renders the polished cabinet hierarchy and keeps every action discoverable' ; 'creates with the form payload and adds the returned cabinet' (POST body toEqual full createRequest, :113) ; 'updates with expectedRevision, adopts the server revision and reloads primary state' (PATCH, asserts ONLY `body.expectedRevision` === 2, :134) ; 'preserves the edit state on stale revision and reloads only intentionally' ; 'maps the last-active-cabinet capability conflict to actionable French' ; 'confirms deletion, does not remove optimistically, and keeps a stale item visible' (asserts `expectedRevision` param '4').
- `cabinet-form-dialog.spec.ts`: 'validates required fields, coordinate ranges, phone and primary-active consistency' ; 'emits the exact create payload and does not substitute a private phone' (asserts emitted `submitted` payload, :67, not HTTP) ; 'uses geolocation only after an explicit action and limits displayed precision' ; 'renders the four form sections and accessible switch controls'.
- `cabinet-gallery.spec.ts`: 'rejects unsupported client MIME types without making a request' ; 'blocks an upload when the gallery has reached the backend limit' ; 'uploads backend-backed media and emits the returned URL without a local preview' (asserts body instanceof FormData only, :68) ; 'maps storage failure safely and never displays backend detail' ; 'requires confirmation and keeps media until delete succeeds' ; 'uses an accessible fallback instead of broken image chrome' ; 'bounds the card preview and exposes the remaining photo count' ; 'integrates the upload action into the gallery grid' ; 'keeps primary media and destructive photo actions explicit and accessible'.
- `practice-location-api.service.spec.ts`: 'lists and gets doctor-owned practice locations' ; 'creates and revision-updates a cabinet with typed JSON payloads' (POST body toEqual; PATCH asserts only `expectedRevision`, :60) ; 'sends delete concurrency as the backend query parameter' ; 'uploads a binary multipart file and deletes media through the exact endpoints' (asserts `displayOrder` param '3', FormData 'file') ; 'preserves RFC 9457 problem details for the feature mapper'. Also practice-location.service.spec.ts (geolocation).

### Cabinets save paths with NO full payload-asserting spec
- PATCH update body: no spec asserts the full `UpdatePracticeLocationRequest` (only `expectedRevision`). Key untested behaviours: `publicPhone: ''` / `patientInstructions: ''` clear-semantics via `updateRequest()` (section.ts:311-329) and that `type` is omitted on PATCH.
- Gallery upload at component level asserts only `FormData` type, not the `file` part or `displayOrder` query (`nextDisplayOrder()`, gallery.ts:130-135); the api.service spec covers displayOrder=3 only at service level.
- Delete media: no spec asserts the DELETE URL at component level beyond UI behaviour.

# Annexe B: Notifications, Sécurité, Documents
Settings files in `settings/`, docs files in `documents/`. API base = RUNTIME_CONFIG.apiBaseUrl (specs use `/api/v1`).
Hosting: settings-page.html:184 `<app-document-templates-section/>` (tab documents), :189 account-security, :193 notification-settings. Documents also hosted at documents/documents-page.html:6. No other importers of the 3 sections.

## 1. Notification settings  (settings/notification-settings-section.{ts,html}, notification-preference-api.{service,models}.ts)
**Cards**: one `oc-card` "Notifications" (html:1-3, subtitle "Choisissez vos canaux préférés pour chaque catégorie de notification."), info note html:5-8 ("Ces réglages expriment vos préférences de réception. Ils ne garantissent pas l’envoi d’un SMS pour chaque événement."). Inside: states loading (skeleton x3, html:10-16), error (html:17-21 "Impossible de charger vos préférences de notification." + "Réessayer"), empty (html:22-27 "Aucune préférence disponible" / "Le serveur n’a retourné aucune catégorie…" + "Actualiser"), else one `<section>` PER CATEGORY (html:30-165).
**Events/categories** (models.ts:1-11, presentation :38-84; sorted by that order, ts:61-66; unknown server category -> "Autres notifications" :92-96):
CONSULTATION (Consultations, push REQUIRED), APPOINTMENT (Rendez-vous), KINE (Kinésithérapie), NURSE (Soins infirmiers), MEDICATION (Médicaments), PASSPORT (Passeport médical), MESSAGE (Messages et appels, push REQUIRED), CLINIC_OPS (Activité des cliniques), ADMIN (Administration). Categories only; NO finer per-event toggles. 
**Channels**: push, SMS only (no email, no in-app toggle). 
**Quiet hours: YES** = "Ne pas déranger" (DND) per category: dndEnabled + dndStart/dndEnd (html:91-147). Local Tunisian time, may cross midnight (hint html:138-140).
**Per-category fields** (all oc-switch except times):
- Notifications push: oc-switch, disabled when `metadata.pushRequired` (CONSULTATION, MESSAGE; text "Toujours actives pour les informations critiques de cette catégorie.") or saving (html:59-66). Draft only.
- SMS: oc-switch (html:81-88). Description "Autoriser le SMS comme canal préféré lorsque la politique d’envoi le permet."
- Ne pas déranger: oc-switch (html:103-110).
- Début / Fin: `<input type="time">`, shown only if dndEnabled (html:113-137); aria-invalid when empty; empty -> null (ts:92-95). Only validator: hasValidDndWindow (ts:114-117) = !dndEnabled || (start && end). Inline error (html:141-145, role=alert): "Indiquez une heure de début et une heure de fin."
**Save mode**: EXPLICIT per-category button "Enregistrer" (html:154-163), disabled unless isDirty && valid (:159); toggles only mutate local draft (ts:87-95).
**Save call**: `NotificationPreferenceApiService.update(category, req)` -> `PUT {api}/notifications/preferences/{encodeURIComponent(category)}` (service.ts:20-28). Payload `{pushEnabled:boolean, smsEnabled:boolean, dndEnabled:boolean, dndStart:string|null("HH:mm"), dndEnd:string|null}` (ts:123-129; models.ts:24-30). Response (times may be "HH:mm:ss", sliced to 5 chars ts:169-171) replaces local row (ts:139-144). NB: DND times are sent even when dndEnabled=false (preserved window).
**Load call**: `getAll()` -> `GET {api}/notifications/preferences` -> `NotificationPreferenceResponse[]` (service.ts:16-18), on ngOnInit (ts:47-73).
**Messages**: success = none visible (button just becomes disabled/not dirty). Error: "Les modifications n'ont pas été enregistrées." (ts:152, per-category role=alert html:150-152), draft reverted to authoritative (ts:146-149). Load error text above.
**Shared children**: OcButton, OcCard, OcSkeleton, OcSwitch from shared/ui (generic UI kit). No feature-specific child components.
**Specs asserting payloads**:
- notification-preference-api.service.spec.ts: 'loads the authenticated user notification preferences' (GET /api/v1/notifications/preferences, :27); 'updates one category with the exact backend request body' (PUT .../CLINIC_OPS, body toEqual, :34-47).
- notification-settings-section.spec.ts (api mocked, asserts `update` args, not HTTP): 'saves push, SMS and overnight DND using the exact category request' (:121); 'can disable DND while preserving the authoritative time window' (:170); 'requires both DND times before mutation' (:158, asserts NOT called); 'restores authoritative state and reports a scoped mutation failure' (:194). Others: loading/render/mapping/empty/retry.
**No payload-asserting spec**: none missing for the single save path. Gaps: no template/DOM-level test of toggle -> button enabling; pushRequired lock is only asserted via presentation mapping spec (:72), not that save sends pushEnabled=true for CONSULTATION/MESSAGE.

## 2. Account & security (settings/account-security-section.{ts,html}, account-security-api.{service,models}.ts)
**Existence answers**: Session/device list YES (card "Appareils et sessions"); Two-step login (MFA) READ-ONLY status only, no enable/disable (html:172-187); Password change YES (form); email/phone read-only; no account deletion, no email/phone change, no session-expiry settings.
**Cards**:
A) Loading/error card "Compte & sécurité" (html:2-17; error "Impossible de charger les informations du compte." + Réessayer -> loadSummary()).
B) "Compte" (html:19-50): dl rows Type de compte (DOCTOR->"Médecin" else "Compte professionnel", ts:139-141), Email + badge Vérifié/Non vérifié, Téléphone + badge; all read-only; note "L’email et le téléphone sont affichés en lecture seule. Leur modification nécessite un parcours de vérification dédié qui n’est pas disponible ici."
C) "Mot de passe" (html:52-170): warning notice if mustChangePassword ("Modification requise" / "Votre mot de passe actuel doit être remplacé avant de poursuivre son utilisation."); success `passwordSuccess`; if !hasPassword -> notice "Aucun mot de passe local configuré / L’ajout d’un mot de passe nécessite une nouvelle vérification Google…" ; else button "Modifier le mot de passe" opening form (form auto-opens if mustChangePassword&&hasPassword, ts:116-118).
   Form fields (ts:83-99, reactive FormGroup, type=password inputs, html:83-148):
   - "Mot de passe actuel" (required) : Validators.required, maxLength(128); autocomplete current-password
   - "Nouveau mot de passe" (required, hint "12 caractères minimum.") : required, minLength(12), maxLength(128)
   - "Confirmer le nouveau mot de passe" (required) : required, maxLength(128) + group validator `matchingPasswords` (ts:41-45, error key passwordMismatch)
   Errors shown only when touched (ts:168-179): "Ce champ est requis." ; "Le mot de passe doit contenir au moins 12 caractères." ; "Ce champ ne peut pas dépasser 128 caractères." ; confirmation only: "Les mots de passe ne correspondent pas." No complexity rule, no "new != current" check client-side.
   Save mode: explicit submit button "Enregistrer le mot de passe" (html:164); "Annuler" hidden when mustChangePassword (html:155).
   Save call: `AccountSecurityApiService.changePassword(req)` -> `POST {api}/auth/password/change` body `{currentPassword, newPassword}` (service.ts:25-27; models:22-25; section ts:185-190). Success: form reset+closed, "Votre mot de passe a été modifié." (ts:199), summary.mustChangePassword=false. Error: currentPassword field reset; server `error.message` if non-empty string else "Impossible de modifier le mot de passe." (ts:204-209, helper ts:271-275) shown role=alert.
D) "Authentification à deux facteurs" (html:172-187): shows mfaLabel (TOTP "Application d’authentification", SMS_OTP "Code à usage unique par SMS", NONE "Non configurée", else "Méthode configurée") + badge Configurée/Non configurée. Note: "Cette information est en lecture seule. Aucun parcours sécurisé d’activation, de désactivation ou de récupération MFA n’est disponible actuellement." NO save.
E) "Appareils et sessions" (html:190-255), independent of summary load. Rows: label||"Appareil sans nom", badge "Session actuelle", platform (WEB "Navigateur web", ANDROID "Android", IOS "iPhone ou iPad", else "Autre appareil"), "Dernière activité le dd/MM/yyyy, HH:mm"/"non disponible" · N session(s) active(s). Per non-current row button "Déconnecter" -> confirm dialog "Déconnecter cet appareil" / "Déconnecter {label} de votre compte ?" (html:257-269). "Déconnexion globale" block + destructive "Tout déconnecter" -> confirm dialog "Déconnecter tous les appareils" / "Toutes les sessions seront révoquées, y compris celle utilisée actuellement. Vous serez redirigé vers la connexion." (html:271-281).
   Load states: error "Impossible de charger les appareils actifs." + Réessayer; empty "Aucun appareil actif n’a été retourné par le serveur." + Actualiser.
   Save calls (instant after confirm, no form):
   - Revoke one: `AccountSecurityApiService.logoutDevice(deviceId)` -> `POST {api}/auth/devices/{encodeURIComponent(deviceId)}/logout` body `{}` (service.ts:29-34); then reloads devices (ts:238). Error: server message or "Impossible de déconnecter cet appareil." (ts:243). Not allowed for device.current (ts:214,225).
   - Logout all: `AuthService.logoutAll()` (core/auth/auth.service.ts:148-156) -> `POST {api}/auth/logout-all` body `{}`, then client terminate('EXPLICIT_LOGOUT'). Error: server message or "Impossible de déconnecter toutes les sessions." (ts:264).
**Load calls**: `getSummary()` GET `{api}/me/account-security` -> {accountType,email,emailVerified,phone,phoneVerified,hasPassword,mustChangePassword,mfaMethod}; `getDevices()` GET `{api}/auth/devices` -> [{deviceId,label,platform,current,lastSeenAt,activeSessionCount,revokedAt}] (service.ts:17-23). Both in ngOnInit (ts:101-104).
**Shared children** (shared/ui): OcButton, OcCard, OcConfirmDialog, OcField, OcSkeleton, OcStatusBadge; AuthService (core). Section itself used only by settings-page.
**Specs asserting payloads**:
- account-security-api.service.spec.ts: 'loads the curated authenticated Doctor account summary' (:27), 'loads safe device summaries' (:34), 'changes the password with only the backend contract fields' (:41, POST /api/v1/auth/password/change body), 'logs out one owned device without putting an identity in the body' (:54, POST /api/v1/auth/devices/device-1/logout body {}).
- account-security-section.spec.ts (mocked api): 'sends the exact password contract and clears every password field after success' (:143, changePassword called with {currentPassword,newPassword} only); 'rejects mismatched confirmation without sending credentials' (:126); 'revokes only another device and refreshes…' (:242, logoutDevice(deviceId)); 'states that logout-all includes the current session and delegates full auth cleanup' (:281, auth.logoutAll called once). Also :168 error path, :267 revoke failure.
**No payload-asserting spec**: `AuthService.logoutAll` HTTP (POST /auth/logout-all body {}) is not asserted in these specs (section mocks it); core/auth/auth.service.spec.ts references auth/logout-all (see that file for its assertions). MFA has no save path.

## 3. Document templates (documents/document-templates-section.{ts,html,scss}, document-template-api.{service,models}.ts, document-template-errors.ts, document-template-editor-wizard.{ts,html})
**Scope**: Not a form page; a template manager for "Arrêt maladie" (SICK_LEAVE, only type) PDF templates. Section styles reuse documents-page.static-demo.scss(+responsive) (ts:23-27).
**Blocks (html)**: hidden file input #document-version-input (:4-9, label "Choisir un nouveau PDF…"); top actions "Téléverser un PDF" (openWizard(2)) and "Ajouter un modèle" (openWizard()) (:14-18); "Comment ça marche ?" workflow (:25-33); status banner / action error banner (dismissible, :39-53); states loading / error ("Impossible de charger vos documents", "Vos modèles n’ont pas pu être préparés. Aucun document n’a été modifié." + Réessayer :63-68) / empty (OcEmptyState "Aucun modèle configuré" + "Ajouter mon premier modèle" :70-84); ready: card "Mes modèles" (:91 list/table w/ status badges, default marker, row actions by status :169-230: DRAFT -> activate/continue; ACTIVE & !default -> "set default"; ACTIVE -> deactivate; non-ACTIVE -> delete), card "Mes documents PDF" (:260; "Téléverser", per-row download PDF :281 and "new version" :287), card "Prévisualisation" (:327; `<select aria-label="Modèle à prévisualiser">` :330, OcTabs Aperçu/Champs :341, page pager :344-358, unresolved/missing-required notices :375-378, page image w/ error "Impossible d’afficher ce PDF" :388, fullscreen toggle :439); wizard (:456) and OcConfirmDialog (:467-476).
**Fields/controls & constraints**
- File picker (version upload, section): validatePdf ts:432-440: must be application/pdf or *.pdf -> "Format non pris en charge. Sélectionnez un fichier PDF."; size > 10 MiB -> "Ce fichier dépasse la limite de 10 Mo." (shown in action banner).
- Wizard (app-document-template-editor-wizard, 5 steps: type -> file -> name -> position fields -> preview/finish):
  - Type radio SICK_LEAVE fixed (wizard html:40).
  - PDF file input (:73): same format/size checks, errors "Format non pris en charge. Sélectionnez un fichier PDF." (wizard ts:220) / "Ce PDF dépasse la taille maximale autorisée de 10 Mo." (:225); "Sélectionnez un fichier PDF avant de continuer." (:563).
  - "Nom du modèle": text, maxlength=80, canContinue requires trim length >= 3 (ts:~157; no inline error text, Continue just disabled); hint "Exemple : Arrêt maladie — Cabinet Lac 2".
  - Checkbox "Définir comme modèle par défaut".
  - Field inspector per placed zone (html:301-460): X,Y number 0-100; width 8-100 min? (html:353-354 min 8 max 100), height min 3 max 100; nudge arrows; font size range 8-18 (text zones only); alignment left/center/right; remove field; reset fields. Palette adds catalog fields; QR_CODE/SIGNATURE_AREA zones have no text settings.
  - Step 4 gate: >=1 field AND no missing required catalog fields (+ date range or duration, models.ts:155-169). Error "Champs obligatoires manquants : …." (wizard ts:600).
**Save mode**: explicit, multi-step button flow (Continuer / Enregistrer finish). Row actions in section are instant (after confirm for deactivate/delete).
**Save calls** (DocumentTemplateApiService, base `{api}/me/document-templates`; every write adds header `Idempotency-Key: document-template-<action>:<uuid>` and query `expectedRevision` on existing templates; service.ts:17-19):
- create(file,name): POST base, multipart FormData{file}, query `name` (:39-43) – wizard ensureDraft ts:~570 (step 3->4).
- saveDraft(id, {name, makeDefault, fields[]}, rev): PUT `/{id}/draft?expectedRevision` JSON (:45-53). fields[] = DocumentFieldInput {fieldKey,label,valueSource,fieldType,required,pageNumber,xPercent,yPercent,widthPercent,heightPercent,fontFamily,fontSize,alignment,formatPattern,sampleValue,detectionSource?,confidence?} (models.ts:70-94; wizard draftRequest ts:688-694). Called at step 4->5 (ts:~600-625) and again in finish() (ts:463).
- activate(id, makeDefault, rev): POST `/{id}/activate?makeDefault&expectedRevision`, null body (:63-71) – wizard finish() (ts:470-471) and section.activate (section ts:209).
- setDefault(id, rev): POST `/{id}/default?expectedRevision` (:73-77) – section.setDefault ts:187.
- deactivate(id, rev): POST `/{id}/deactivate?expectedRevision` (:79-83) – confirm dialog.
- delete(id, rev): DELETE `/{id}?expectedRevision` (:85-89) – confirm dialog.
- createVersion(id,file,rev): POST `/{id}/versions?expectedRevision` multipart (:55-61) – section.onVersionFile ts:296, then opens wizard step 4.
- preview(id,{fields,values}): POST `/{id}/preview` blob (:104-108) – wizard step 5.
**Load calls**: list() GET base; fieldCatalog() GET base/field-catalog (forkJoin in section.load ts:121-125); pageImage() GET `/{id}/versions/{vid}/pages/{n}` blob; source() GET `/{id}/versions/{vid}/source` blob (download); get(id) GET `/{id}` (unused by section).
**Messages**: success (ts): "Le modèle « X » est actif[ et défini par défaut]." / "Le modèle « X » a été enregistré." (:173-177); "« X » est maintenant le modèle par défaut."; "Le modèle « X » est maintenant actif."; "Le modèle a été supprimé."; "Le modèle a été désactivé. Ses versions historiques sont conservées."; "Le nouveau PDF a été ajouté comme version en brouillon. Vérifiez la position des champs." Confirm dialogs: "Supprimer ce modèle ?" / "Le brouillon et son PDF source seront supprimés définitivement."; "Désactiver ce modèle ?" / "Le modèle ne sera plus proposé pendant les consultations. Ses versions historiques restent conservées." Errors via documentTemplateErrorMessage (document-template-errors.ts; error-code catalog in French, server text never shown, e.g. RESOURCE_STATE_CONFLICT "Ce modèle a été modifié entre-temps…", TOO_MANY_PAGES "Le modèle ne peut pas dépasser 10 pages.", FILE_TOO_LARGE, INVALID_PDF, RATE_LIMITED...) with fallbacks: setDefault "Le modèle par défaut n’a pas pu être modifié."; activate "Le modèle ne peut pas être activé. Vérifiez que les champs obligatoires sont placés."; confirm "Cette action n’a pas pu être effectuée."; version "Le nouveau PDF n’a pas pu être importé."; download "Le PDF source n’a pas pu être téléchargé."; wizard: "Impossible d’enregistrer le modèle. Vérifiez votre connexion puis réessayez.", "Le PDF n’a pas pu être importé. Vérifiez qu’il s’agit bien d’un PDF valide de moins de 10 Mo.", "Les champs n’ont pas pu être enregistrés. Vérifiez les positions puis réessayez.", "Le modèle est enregistré en brouillon mais n’a pas pu être activé. …", "L’aperçu du document n’a pas pu être généré." Page-image error "Impossible d’afficher ce PDF".
**Shared children / reuse**: DocumentTemplatesSection is used by BOTH documents-page (documents/documents-page.ts:4, html:6) and settings-page (settings-page.ts:30,56; html:184). Wizard `DocumentTemplateEditorWizard` used only by this section. A separate older `DocumentTemplateWizard` (document-template-wizard.ts) is used only by documents-page.static-demo (static demo, not real API). DocumentTemplateApiService also imported by consultation/sick-leave-template-picker.ts, consultation harness, document-preview.ts, identity-warning.spec. UI kit: OcButton, OcConfirmDialog, OcEmptyState, OcIcon, OcSkeleton, OcStatusBadge, OcTabs, CdkMenuModule, NzIconModule.
**Specs asserting payloads**:
- document-template-api.service.spec.ts: 'sends a fresh Idempotency-Key on every write and the expected revision on an existing template' (:23) – asserts count (7), Idempotency-Key prefix/uniqueness, expectedRevision=3 param; does NOT assert URL, HTTP verb, or body.
- document-template-editor-wizard.spec.ts: 'saves the QR code and signature zones with their types' (:147) – asserts saveDraft(templateId, request.fields[...], revision) args (template-1, rev 4, QR/signature geometry); (other tests are editor-geometry: :102,:110,:121,:131,:140).
- document-template-errors.spec.ts: message mapping only.
**No payload-asserting spec**: NO spec file exists for document-templates-section itself. Unasserted: create (multipart + `name` query), saveDraft body `name`/`makeDefault` and text-field attributes (fontSize/alignment/formatPattern), wizard finish() activate(makeDefault), section setDefault/activate/deactivate/delete/createVersion calls and URL/verb paths, preview request body, 10 MiB/PDF validation, status/error banners.

# Annexe C: Horaires, Salle d'attente, Équipe
Root: omniCareDash/src/app/features/doctor (D/). Backend: OmniCare-BackEnd/src/main/java/com/omnicare/app (B/). Read-only.

## 0. Cross-cutting

### Links to /doctor/settings (non-spec src)
- D/calendar/calendar-page.ts:1122 router.navigate(['/doctor/settings'], {queryParams:{tab:'schedule'}})
- D/command/command-center-view.html:422 and :426 href="/doctor/settings?tab=schedule" (twice)
- D/waiting-room/waiting-room-walk-in-drawer.ts:112 routerLink ['/doctor/settings'] queryParams {tab:'schedule'}
- D/urgent-readiness/urgent-readiness-page.ts:17 navigate(['/doctor/settings'], {queryParams:{tab:'services'}})
- D/secretary/team/team-detail-page.html:2 routerLink="/doctor/settings" [queryParams]="{tab:'team'}" (back link)
- D/settings/settings-page.ts:115 and :137 (self: tab=services restore; onTabChange writes tab=<id>, null for 'profile', replaceUrl, merge)
- D/doctor-shell.ts:175 sidebar item route '/doctor/settings' (no tab -> profile)
- Route: D/doctor.routes.ts:180 (path 'settings', doctorOnly, canDeactivate unsavedChangesGuard); static demo D/doctor.routes.static-demo.ts:153
- Specs asserting links: calendar-day-page.spec.ts:591, waiting-room-page.spec.ts:951.
- Team routes still exist standalone: doctor.routes.ts:44 'team', :49 'team/:membershipId' (detail page is NOT embedded in settings; only list is).

### normalizeTab (settings-page.ts:321-325)
'preferences' -> 'notifications'; 'overview' -> 'profile'; else if value matches an id in tabs() -> that id; else 'profile'. tabs() computed once at construction (signal initial, :73-85), so 'waiting-room' is valid only if isDoctorFeatureEnabled('waitingRoom') (flag true in doctor-features.ts:9; static demo always true). Unknown/undefined/'templates' -> 'profile'. Queryparam subscription at :106; leaving 'services' with dirty urgent config prompts confirm (:108-120) and navigates back to tab=services.
Tabs (:73-85): profile, cabinets, schedule, services, documents, account, notifications, [waiting-room if flag], team = 9 with flag, 8 without.

### settings-page.spec.ts: does it pass?
NO, it fails today (by reading). settings-page.spec.ts:36-43 expects tabs toEqual exactly ['profile','cabinets','schedule','services','account','notifications'] (6). Actual tabs() has 'documents' (page.ts:78), 'waiting-room' (flag true), 'team' (:84) -> 9 ids in a different order (documents between services and account). toEqual fails on the first test. Even with flag off it would be 8. Other tests (dirty services guard, load error, saveRules called with [TUESDAY], duplicate block, server authority, openCalendar) look consistent with the code and likely pass; but note createPage() provides only AppointmentApiService/ActivatedRoute/Router and instantiates the class via runInInjectionContext, so child sections are not rendered (no extra providers needed). Fix = update expected list to the 9 ids (or 8 under flag) in order: profile, cabinets, schedule, services, documents, account, notifications, waiting-room, team. Not executed.
Note settings-page.html:200-202 has mis-indented @if (team) block (cosmetic).

## 1. Schedule tab (settings-page.html:26-167)

### Model (D/appointment-api.models.ts:18-28)
AvailabilityRuleDto { id?, doctorId?, dayOfWeek: DayOfWeekDto, active: boolean, startTime: string, endTime: string, pauseStart: string|null, pauseEnd: string|null, slotDurationMinutes: number }
- ONE rule per weekday; ONE optional pause (pauseStart/pauseEnd pair) per day => NO, model does not allow more than 1 break/day. mergeScheduleRules dedups by day (bulk-schedule-editor.ts:35-38, first wins); removeScheduleDay likewise (:55-66).
- Slot duration is PER RULE, i.e. per weekday in the model (slotDurationMinutes on each day's rule). UI: individual dialog edits one day's duration; bulk editor applies one duration to all selected days. There is no global setting. Display per day "{n} min" (settings-page.html:121).
- Allowed values: only 15, 20, 30, 45, 60 (availability-rule-dialog.ts:51 supportedSlotDurationValidator; <select> options in availability-rule-dialog.html ~:104-108 and bulk-schedule-editor.html:182-186). Default 30. No free numeric min/max beyond that set (min 15, max 60).
- Time format: "HH:mm" emitted (substring(0,5) on load); server may answer "HH:mm:ss" (spec settings-page.spec.ts:111). Display via wallClockMinute.
- Whole schedule is "planning commun à tous vos cabinets" (settings-page.html:33-39; dialog contextLabel :210). No per-cabinet rules.

### Controls
- Page: per-day checkbox (multi-select), "Configurer mes horaires" (empty state -> setup mode, Mon-Fri preselected, settings-page.ts:169-177), "Modifier la sélection" (bulk edit), per-day Modifier / Copier vers… / Marquer fermé, link "Ouvrir le calendrier" (exceptions live in Calendar).
- Individual dialog AvailabilityRuleDialog (availability-rule-dialog.ts): oc-time-field startTime, endTime, pauseStart, pauseEnd; <select> slotDurationMinutes. Form FormGroup (:74-92). Emits rule with active:true, id of existing rule (:116-125).
- Bulk editor BulkScheduleEditor (bulk-schedule-editor.ts:80-210; html): modes setup|edit|copy; 7 day oc-checkbox; startTime(default 09:00)/endTime(17:00) oc-time-field with allowClear=false; includePause checkbox (togglePause defaults 13:00-14:00, :170-178); pause fields; slot select. Copy mode: source day disabled, copies source times; emits active = source.active. Emits {days, rule} (:197-208).

### Validators (availability-rule-dialog.ts:32-54)
scheduleWindowValidator (group level): workingWindowOrder (start >= end), pausePair (only one of pauseStart/pauseEnd), pauseOrder (pauseStart >= pauseEnd), pauseOutsideWindow (pauseStart <= start OR pauseEnd >= end; strict, so pause cannot touch the boundaries). supportedSlotDurationValidator -> unsupportedSlotDuration. Dialog start/end: Validators.required. Bulk: atLeastOneDayValidator -> requiredDay (bulk-schedule-editor.ts:68-71). String comparison of "HH:mm". Note: bulk start/end have no required validator (allowClear=false); in individual dialog pause fields are clearable.
Errors only shown when form.touched.

### French error messages
- "L'heure de début doit précéder l'heure de fin." (dialog.html:49; bulk.html:89)
- "Renseignez les deux heures de pause ou aucune." (dialog.html:86; bulk.html:159)
- "Le début de pause doit précéder sa fin." (dialog.html:90; bulk.html:162)
- "La pause doit être entièrement comprise dans la plage de travail." (dialog.html:94; bulk.html:165)
- Dialog duration: "Choisissez une durée de créneau prise en charge." (dialog.html:~115); Bulk: "Choisissez une durée de consultation prise en charge." (bulk.html:191)  [wording inconsistency]
- "Sélectionnez au moins un jour." (bulk.html:36)
- Page: load "Impossible de charger les horaires habituels." (settings-page.ts:290); save "Les horaires n'ont pas pu être enregistrés." (:299); close-day "Le jour n'a pas pu être marqué comme fermé." (:266); success "Horaires enregistrés." (:314); empty "Horaires indisponibles". Confirm dialog "Marquer ce jour comme fermé"... "Les rendez-vous existants restent inchangés."
- Server error codes are NOT mapped: any save failure yields the generic message.

### Save mode and exact call
Explicit save per dialog/confirm (not autosave), but ALWAYS full-list replace: saveFullSchedule (settings-page.ts:296-319) -> AppointmentApiService.saveRules(rules) (D/appointment-api.service.ts:25-27): PUT `${apiBase}/appointments/availability/rules` (/api/v1/appointments/availability/rules), body = whole readonly AvailabilityRuleDto[] (merged list sorted Mon..Sun; closed day via markDayClosed REMOVES the rule from the list rather than sending active:false). Response array replaces availabilityRules (server authority). Load: listRules GET same path (:21-23). Duplicate submits blocked by ruleSaving (:301). No version/If-Match.
 - onRuleSaved: mergeScheduleRules(current,[day],rule) (:245-248); onBulkScheduleSaved merges template into selected days keeping each day's id/doctorId (:218-225, merge keeps `...template` incl. active/times/pause/slot).

### Shared components
oc-card, oc-button, oc-empty-state, oc-page-header, oc-tabs, oc-confirm-dialog, oc-dialog (bulk), oc-checkbox, oc-time-field (shared/ui); individual dialog uses NzModalModule directly.

### Existing specs and gaps
- appointment-api.service.spec.ts:29-53 asserts PUT body toEqual rules + GET.
- settings-page.spec.ts: saveRules called with [TUESDAY] after close (:90); dup-block; server authority; BUT tabs test stale (fails). No spec on mergeScheduleRules payload for onBulkScheduleSaved copy mode, no spec of PUT after bulk apply through page.
- bulk-schedule-editor.spec.ts:39-53 asserts emitted payload for Mon-Fri; :93 merge/replace/dedupe; :55 preserve input on failure; :65 time field.
- availability-rule-dialog.spec.ts: validator unit tests (:36-78), wording (:80). Gaps: no test of emitted payload of dialog onSave (id, active:true), no test that pause errors render, no test for pause equal to boundary, no multi-break (model can't), no mapping of server errors (400 invalid), no test that closed day sends rule removal rather than active:false.

## 2. Waiting room settings (D/waiting-room/waiting-room-settings-section.ts, tab 'waiting-room')

### Fields / controls
- queueOrder radio group (template-driven ngModel): 'APPOINTMENT_TIME' ("Ordre des rendez-vous", default) | 'ARRIVAL' ("Premier arrivé, premier servi") (:46-53, type WaitingRoomQueueOrder waiting-room.models.ts:6)
- warning (waitWarningMinutes) number input min 5 max 120 step 1, default 15 (:59-65)
- alertAfter (waitAlertMinutes) number input min 6 max 240, default 30 (:66-72)
- Constants waiting-room.models.ts:212-214: WAIT_WARNING_MIN 5, WAIT_WARNING_MAX 120, WAIT_ALERT_MAX 240.
- Components: oc-card (2 cards: "Ordre de la file", "Seuils d’attente"), oc-button, oc-field (label, hint, error). Hints: "Entre 5 et 120 minutes"; "Supérieur au premier seuil, 240 minutes maximum".

### Validators (hand-written methods, no Angular validators; :145-162)
- warningError: non-integer -> "Saisissez un nombre entier de minutes."; <5 or >120 -> "Le seuil doit être compris entre 5 et 120 minutes."
- alertError: non-integer -> "Saisissez un nombre entier de minutes."; alert <= warning -> "Le seuil « trop longue » doit être supérieur au seuil « à surveiller »."; >240 -> "Le seuil « trop longue » ne peut pas dépasser 240 minutes."
- Save button disabled when validation() !== null. Server errors: waitingRoomErrorMessage (waiting-room-errors.ts:35+; 403 -> "Vous n’avez pas le droit d’effectuer cette action."; load error shown with "Réessayer"). Load: "Chargement des paramètres…".

### Save mode and call
Explicit "Enregistrer" button (submit, form wrs-form), toast "Paramètres enregistrés." 4 s (:172). save() (:164-178) -> WAITING_ROOM_API.saveSettings({queueOrder, waitWarningMinutes:Number(warning), waitAlertMinutes:Number(alertAfter)}). HTTP impl D/waiting-room/waiting-room-api.ts:128-130: PUT `${base}/settings` body = WaitingRoomSettings, returns void. GET :124-126. Abstract at :40-41; mock impl waiting-room-mock.api.ts.
Cabinet/practice scope: not in this payload (settings are per doctor).

### Specs and gaps
waiting-room-settings-section.spec.ts: load/render (:38), card layout (:49), suffix/hints (:62), PUT payload via saveSettings toHaveBeenCalledWith {ARRIVAL,10,25} (:72-90), it.each invalid values never call API (:92-110), limits 5/6 and 120/240 (:112+). waiting-room-api.spec.ts:148 'reads and saves the settings' (HTTP). Gaps: no test of server error (403/422) message on save, no test of load-error retry (may exist further down, not read beyond :120), no dirty/unsaved-changes guard (settings-page only guards services tab), no check of ngModel string->Number for decimal "10.5".

## 3. Team (Équipe tab embeds TeamPage embedded=true, settings-page.html:200-202)

### Components/services
- D/secretary/team/team-page.ts(+html): list via SecretaryApiService.list(); card per member: status chip, permissions, cabinets, date line (invited/active/suspended/ended); embedded mode shows oc-card "Mon équipe" with "Inviter une secrétaire" (team-page.html:1-17). Each card links to /doctor/team/:membershipId (standalone routes, not settings tab).
- team-detail-page.ts(+html): detail, "Historique" card (dates only: invitation sent, expires, activated, suspended, ended; team-detail-page.html:60-73), actions card.
- invite-dialog.ts, permissions-dialog.ts, cabinets-dialog.ts, team-dialogs.scss; shared pickers secretary-pickers.ts (SecretaryPermissionPicker, SecretaryCabinetPicker, isCabinetChoiceValid); secretary-page-utils.ts (labels, error messages); secretary-toast.ts.

### API (D/secretary/secretary-api.service.ts, base `${apiBaseUrl}/me/secretaries`; no doctor id sent)
- list GET /me/secretaries; detail GET /me/secretaries/{id}
- invite POST /me/secretaries/invitations body {email (trimmed), firstName|null, lastName|null, permissions[], allPracticeLocations, practiceLocationIds ([] when all)} (invite-dialog.ts:408-415)
- replacePermissions PATCH /{id}/permissions body {permissions[], version} (permissions-dialog.ts:503); full replacement, min 1 permission
- replaceLocations PATCH /{id}/practice-locations {allPracticeLocations, practiceLocationIds, version}
- resendInvitation POST /{id}/invitation/resend {}; suspend POST /{id}/suspension {}; reactivate POST /{id}/reactivation {}; end (revoke) POST /{id}/end {} (command() :61-63)

### Invite flow
Dialog calls API itself, stays open until response; fields: firstName/lastName optional maxLength 80, email required + Validators.email; permission picker (default VIEW_AGENDA, CREATE_APPOINTMENT, VIEW_PATIENT_CONTACT, MANAGE_CHECK_IN, secretary-api.models.ts:35); cabinets "Tous les cabinets" default or specific active ones (>=1). Errors FR: "Le prénom est trop long (80 caractères maximum).", "Le nom est trop long (80 caractères maximum).", "Saisissez une adresse e-mail valide.", "Accordez au moins une permission.", cabinets load failure "Vos cabinets n’ont pas pu être chargés. Vous pouvez inviter pour « Tous les cabinets »."; SECRETARY_EMAIL_ALREADY_REGISTERED -> under email field "Cette adresse e-mail est déjà utilisée par un autre compte."; other codes in banner (messages table secretary-page-utils.ts:21-29: REQUEST_INVALID, NOT_FOUND, VERSION_CONFLICT "Les informations ont changé, page mise à jour.", STATE_CONFLICT, RESEND_TOO_SOON "Patientez 5 minutes...", generic "La demande n’a pas pu être effectuée. Veuillez réessayer."). Success toast "Invitation envoyée à {email}." then reload list. Hint: medical records/consultations/prescriptions/documents never delegated.
### Rights (8 permissions, secretary-api.models.ts:6-14)
VIEW_AGENDA, CREATE_APPOINTMENT, RESCHEDULE_APPOINTMENT, CANCEL_APPOINTMENT, VIEW_PATIENT_CONTACT, MANAGE_CHECK_IN, CREATE_PATIENT, MANAGE_BOOKING_REQUESTS. Edited via PermissionsDialog (PATCH with optimistic-lock `version`; 409 SECRETARY_VERSION_CONFLICT -> toast + refetch). Success toast "Permissions enregistrées." / "Cabinets enregistrés.".
### Revoke / lifecycle (team-detail-page.ts:125-147)
Confirm dialogs: suspend ("Suspendre cette secrétaire ?" sessions closed), reactivate, end "Mettre fin à son accès ?" (definitive; destructive; re-invite needed). Toasts "Secrétaire suspendue." / "Secrétaire réactivée." / "Accès retiré." Status gating by canSuspend/canReactivate/canEnd/canResendInvitation (secretary-page-utils).

### Frontend audit mention?
None. The only "audit" hit in the team UI is none; the detail page "Historique" card (team-detail-page.html:60-73) lists only lifecycle timestamps from the item (invitedAt, invitationExpiresAt, activatedAt, suspendedAt, endedAt). No who/when of permission or cabinet changes, no audit log view, no audit copy in dialogs. (Settings account tab has separate account-security; not examined for team.)

### Backend audit (grep only)
YES audited server-side: B/secretary/application/DoctorStaffAuditService.java emits via AuditService after commit: DOCTOR_STAFF_INVITED (:58), DOCTOR_STAFF_INVITATION_RESENT (:69), DOCTOR_STAFF_ONBOARDING_ACTIVATED (:93), lifecycle events via recordLifecycleAfterCommit (:100-108; suspend/reactivate/end), DOCTOR_STAFF_PERMISSIONS_CHANGED with permissionsBefore/permissionsAfter payload (:111-128) and also for cabinet scope change with allPracticeLocations/practiceLocationIds (:134-139, same event type). Payload includes doctorUserId, targetMembershipId, targetUserId, previous/resulting status, requestId. Called from DoctorStaffManagementService (imports AuditEventType). Also ClinicStaffAuditService for clinic staff (separate). Conclusion: permission changes are audited in the backend; the frontend exposes no audit trail.

### Specs and gaps
- secretary-api.service.spec.ts: invite body (:30-35), PATCH permissions {permissions, version:3} (:38-42), PATCH locations (:46-48), POST commands method (:59-60) -- payload/verb asserted.
- invite-dialog.spec.ts: contract body via api.invite toHaveBeenCalledWith (:116-130), validation cases, e-mail error, stays-open, footer.
- team-page.spec.ts, team-detail-page.spec.ts exist (not read in detail). 
- Gaps: no spec of permissions-dialog payload at the component level (only service spec) unless inside team-detail spec (not verified); no test that embedded TeamPage inside settings works (settings-page spec doesn't render children); no frontend surface for audit; detail page unreachable from the settings tab except via link to /doctor/team/:id which leaves the tab (back link restores tab=team).
