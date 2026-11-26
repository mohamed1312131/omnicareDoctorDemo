# OmniCare: doctor dashboard « Paramètres », UI design description

**Version:** 0.1 (design proposal, not approved) · **Date:** 2026-11-16 · **Author:** Claude (UI/UX) · **Owner:** CTO (Mechergui)
**App:** Angular doctor dashboard (`omniCareDash`), route `/doctor/settings`
**Visual reference:** canvas "OmniCare — Paramètres médecin", https://claude.ai/artifact/XpjKwxtx6t8dFsUcYrZNi5 (Profil public, Horaires, Membres et accès)
**Shared language reference:** canvas "OmniCare — Accueil médecin", board « Langage commun », https://claude.ai/artifact/5E32s38UpZeJHTKBALfshk
**Status of this document:** describes the target UI. The list of fields per section is a proposal and **must be reconciled with the read-only inventory of the current Paramètres** before any build (§10). Where the current app has a field this document does not list, the field stays; where this document lists a field the app does not have, it is out of scope until a separate decision.

---

## 1. Goals
1. Make settings **easy to scan, easy to find and safe to change** for a doctor who visits them rarely.
2. Replace 8–9 horizontal tabs with a **grouped side menu + search**.
3. Use **one layout pattern** for every section (setting rows in cards) and **one save model**.
4. Show the doctor **the effect of a change** before saving (patient preview, week summary).
5. **No behaviour change during the migration** (§9): same services, same API calls, same validations.

## 2. Non-goals
- No new backend endpoint, no new data field, no new role or permission introduced by this redesign.
- No change to who can edit what (authorization stays server-side, ADR-003).
- Équipe (G-7) and Salle d'attente (G-8) rules are decided in their own goals; this document only gives them a place and a look.

---

## 3. Page structure

### 3.1 Shell
- Main dashboard sidebar unchanged; « Paramètres » under PILOTAGE is active.
- Page header (shared pattern): title « Paramètres » (28 / 800), one line below: « Votre profil, votre cabinet, votre équipe et votre compte. » (14 / 600, #667085). No action buttons in the page header.
- Below: two columns.
  - **Settings menu** (left, 248 px, white card, radius 20, 1 px #EEF0F3 border), aligned to the top, not sticky on small screens, sticky (top 16 px) on desktop if the section is taller than the window.
  - **Section content** (right, fills the remaining width, content max-width 1100 px).
- At < 1024 px wide the menu becomes a full-width card above the content; at < 640 px it becomes a select-like button « Section : Profil public ▾ » that opens the same list.

### 3.2 Settings menu (information architecture)
Search field at the top, then groups with an uppercase label (11.5 / 800, letter-spacing 0.06em, #667085).

| Group | Entry (French UI) | Route key (`?tab=`) | Icon (stroke) |
|---|---|---|---|
| MON PROFIL | Profil public | `profile` | user |
| | Services et tarifs | `services` | tag |
| MON CABINET | Cabinets | `locations` | map pin |
| | Horaires et disponibilités | `schedule` (**keep: the calendar links to it**) | clock |
| | Salle d'attente | `waiting-room` | chair |
| | Modèles de documents | `documents` | documents |
| ÉQUIPE | Membres et accès | `team` | users |
| COMPTE | Notifications | `notifications` | bell |
| | Sécurité et sessions | `security` | shield |

Rules:
- **Existing `?tab=` values keep working.** If the current app uses other keys, map old → new; never break a link.
- Entry: 40 px min height, icon 17 px, label 13.5 px. Active: background #EDFBF6, text #0F826D / 800, `aria-current="page"`. Hover: #F2F7FA.
- Optional badge on an entry for something to do (e.g. « 75 % » on Profil public while the profile is incomplete): amber chip, never red.
- **Search « Rechercher un réglage »:** filters entries by label and by keywords (accents ignored). Examples: "pause", "créneau", "congé" → Horaires; "secrétaire", "droits" → Membres et accès; "mot de passe" → Sécurité. Empty result: « Aucun réglage trouvé ». Keywords live in a static map in the front (no API).
- Unsaved changes + click on another entry → confirmation dialog (§4.4).

---

## 4. Shared components and behaviour

### 4.1 Section header
- Title 20 / 800 + one description line 13.5 / 600 #667085.
- Optional actions right-aligned (e.g. « Inviter un membre », « Ajouter un cabinet »). Max one filled button.

### 4.2 Settings card and setting row
- Card: white, radius 20, border 1 px #EEF0F3, padding 6 px 22 px, title 15 / 800, optional small text on the right of the title (e.g. « Enregistré automatiquement »).
- **Setting row** (the core pattern):
  - Left (flex 1, min 240 px): label 14 / 700 + help text 12.5 / 600 #667085 (one or two lines max).
  - Right (max 360 px, right-aligned): the control.
  - Rows separated by 1 px #F2F4F7; the last row has none.
  - Below 640 px the control drops under the label, full width.
- Long fields (textarea, tables) take the full card width under their label instead of the right column.

### 4.3 Controls (dashboard shared set)
| Control | Spec |
|---|---|
| Text / number input | 42 px high, radius 12, border #D0D5DD, focus ring 2 px #1FBF9A; unit suffix in a grey block on the right (« TND », « min ») |
| Select with search | Button showing the value + chevron; opens a list (max 260 px high, scroll); type-to-filter when > 8 options; selected item has a check |
| Switch | 44 × 26, on #0F826D, off #D0D5DD, `role="switch"`, `aria-checked`, label via `aria-label` |
| Stepper | − value + (40 px buttons) for small integers (years, minutes) |
| Chip toggles | Pills 34 px, on: #EDFBF6 bg, #1FBF9A border, #0D473D text; `aria-pressed` |
| Segmented | Same as the calendar view switch (Jour / Semaine / Mois) for 2–5 exclusive options |
| Textarea | Grows with content, counter « n / 500 » shown in amber above 90 % |

### 4.4 Save model
Two modes, chosen per control, written in the inventory:
1. **Instant save**: switches and chip toggles that are independent settings (e.g. « Nouveaux patients acceptés »). On change → existing save call → toast « Enregistré » (or a specific message). On error → the switch returns to its previous state + error toast.
   **Migration rule:** in the first migration pass, keep the **current** save behaviour of each control. Instant save is enabled later, per control, as a separate change (§9 phase 4).
2. **Form save**: groups of related fields (profile, week schedule).
   - As soon as a value differs from the saved one, a **save bar** appears at the bottom of the content (sticky, 16 px from the bottom): dark #1D2939, amber dot, « Modifications non enregistrées », buttons « Annuler » (outline) and « Enregistrer » (#1FBF9A, dark text).
   - « Enregistrer » calls the **existing** save function(s) of that section; success toast; bar disappears.
   - « Annuler » restores the last saved values.
   - Leaving the section, or the page, with unsaved changes → dialog « Quitter sans enregistrer ? Vos modifications seront perdues. » [Rester] [Quitter sans enregistrer].
   - Validation errors show inline under the field (red #D92D20 text, 12.5 px) and the save bar says « 2 champs à corriger ».

### 4.5 Feedback
- Toast bottom-centre, dark, max one at a time, auto-hides after 4 s, close button.
- Loading: skeleton rows inside the card (never a full-page spinner).
- Load error: inline card « Impossible de charger cette section. » + « Réessayer ».
- Server error on save: toast « Enregistrement impossible. Réessayez. » + values kept in the form (nothing lost).

### 4.6 Destructive actions
Never a red button in a section header. Destructive actions (révoquer un membre, supprimer un cabinet, déconnecter un appareil) live in a « ⋯ » menu, in red, and open a confirmation dialog that says what will happen.

---

## 5. Sections

> Fields below are the proposal. **Column "Exists today?" is filled by the inventory.**

### 5.1 Profil public
**Purpose:** what patients see in the directory and the patient app.
Layout: completeness strip, then two columns: form (left, flexible) and **patient preview** (right, 320–360 px, sticky).

**Completeness strip** (mint): « Profil complet à 75 % » + progress bar + chips for what is missing (« Ajouter vos langues », « Écrire une présentation »). Computed in the front from the loaded profile; criteria list to confirm (proposal: photo, spécialité, tarif, expérience, ≥ 1 langue, présentation ≥ 40 caractères, ≥ 1 cabinet, horaires définis). At 100 %: « Votre profil est complet » with a check.

**Cards:**
| Card | Row | Control | Notes |
|---|---|---|---|
| Identité | Avatar, full name | read-only | « Nom et photo gérés par votre identité OmniCare » with a lock icon |
| Informations professionnelles | Spécialité | select with search | From the existing list; **free text is replaced by a list** only if the list exists in the backend (else keep current field, inventory decides) |
| | Tarif de consultation | number + « TND » | Help: « Affiché aux patients avant la réservation. » |
| | Années d'expérience | stepper | 0–60 |
| | Langues parlées | chip toggles | If the field exists |
| | Présentation | textarea 500 | Help: « Quelques phrases sur votre pratique. Pas d'information sur des patients. » |
| Prise de rendez-vous | Nouveaux patients acceptés | switch | Help: « Désactivé : seuls vos patients actuels peuvent réserver en ligne. » |
| | Afficher mon tarif | switch | Only if it exists |

**Patient preview card:** avatar, « Dr Prénom Nom », spécialité (green), « n ans d'expérience », language chips, first 140 characters of the presentation, cabinet line, tarif line (hidden when « Afficher mon tarif » is off), next available slot line (only if the data is already available to the dashboard; otherwise omitted), and the patient button: « Prendre rendez-vous » or, when new patients are refused, « Réservé aux patients déjà suivis ». Label above: « CE QUE VOIENT LES PATIENTS »; below: « L'aperçu se met à jour pendant que vous modifiez. » The preview is display only; it never calls the patient app.

### 5.2 Services et tarifs
- Table: Acte · Durée · Prix (TND) · Visible par les patients (switch) · « ⋯ ».
- Inline edit on click; « Ajouter un service » button in the section header.
- Empty state (one line): « Aucun service. Ajoutez vos actes pour les proposer à la réservation. »
- Exists today? To confirm (the current « Services » tab).

### 5.3 Cabinets
- One card per cabinet: name, address, phone, « Principal » badge, photo thumbnails, « ⋯ » (Modifier, Définir comme principal, Supprimer…).
- « Ajouter un cabinet » in the section header; add/edit in a side panel (400 px) using the existing form fields.
- Deleting a cabinet with future appointments: the dialog says how many and blocks or warns as the backend does today (no new rule).

### 5.4 Horaires et disponibilités
**The most sensitive section: the calendar and patient booking depend on it. Migrated last (§9).**
Header chip: « 34,5 h par semaine · 103 créneaux » (computed from the rules shown, display only).

**Card « Semaine type »** (one row per day, Monday first):
- Day switch + day name (greyed when closed).
- Visual track 07:00–20:00 (hour ticks every 2 h): working periods as green bars (#A6EBCF fill, #1FBF9A border), break as grey hatch between periods, « Fermé » hatch when the day is off.
- Under the track: one chip per period « 08:00 – 12:30 » (click = edit start/end in a small popover with two time inputs), and « + Ajouter une plage » if the backend supports more periods.
- Right: « 8,5 h · 25 créneaux » or « Fermé ».
- Card action: « Copier le lundi sur les jours ouvrés ».
- The model must match what `AvailabilityRule` supports today (inspection: one row per weekday with `startTime`, `endTime`, optional `pauseStart/pauseEnd`, `slotDurationMinutes`). **If the backend allows one break per day, the UI shows at most two periods per day.** No new capability in this redesign.

**Card « Créneaux »:** « Durée d'un créneau » segmented 15 / 20 / 30 / 45 min (only the values the backend accepts; inspection says min 5, per weekday). If the current model has a duration per weekday, show it per day row instead.

**Card « Fermetures et congés »:** list of exceptions (date or range, type, motif) with « ⋯ »; « Ajouter une fermeture » opens the existing exception form. Help line: « Avant d'enregistrer une fermeture, la liste des patients qui avaient rendez-vous s'affiche. » (only if that exists; otherwise omit the sentence).

**Behaviour:** form save with the save bar. Saving calls the existing `PUT /appointments/availability/rules`. Changing the week never moves existing appointments (state it in the confirmation if the backend shows a warning today).

### 5.5 Salle d'attente
Owned by **G-8**: layout only here, settings list from G-8 decisions. Proposal of rows: seuils d'attente (15 / 30 min), écran de la salle (on/off), initiales sur l'écran (off by default), numérotation (préfixe, remise à zéro chaque jour), message de retard (texte, aucune information médicale).

### 5.6 Modèles de documents
- Gallery of template cards (thumbnail of the first page, name, type: Ordonnance / Certificat / Compte rendu, last modified).
- Card click → existing template editor (field placement), unchanged.
- « Ajouter un modèle » in the header. Feature author: Ghassen; no change to the editor itself.

### 5.7 Membres et accès
Owned by **G-7**: layout only here, rights list from G-7 decisions.
- Member cards: avatar, name, role chip (Secrétaire…), status line (« Active · connectée aujourd'hui à 08:12 » green dot, or « Invitation envoyée · expire dans 5 jours » amber dot, dashed avatar), « ⋯ » (Renvoyer l'invitation, Révoquer l'accès…).
- « Inviter un membre » primary button in the section header → existing invite flow.
- **Rights table**: rows grouped (Agenda, Salle d'attente, Patients, Dossier médical), one column per member, a switch per cell; the medical-record row is locked « Jamais » with a lock icon (invariant: medical content stays with the doctor). Footer: « Chaque changement est enregistré et tracé. Le dossier médical reste réservé au médecin. » (« tracé » only if the change is audited today; otherwise remove the word).
- No new role is created by this UI (SECRETARY role is an open decision, project invariants).

### 5.8 Notifications
- Table: Événement (rows: nouvelle demande, rendez-vous annulé, patient arrivé, résultat reçu…) × Canal (Dans l'application · E-mail · SMS) with switches; only the events and channels that exist today.
- Optional « Heures calmes » row (if it exists).

### 5.9 Sécurité et sessions
- Card « Connexion »: mot de passe (« Modifier » opens the existing flow), connexion en deux étapes (if it exists).
- Card « Appareils connectés »: one row per active session (appareil, navigateur, dernière activité, « Cet appareil » chip for the current one, « Déconnecter » in « ⋯ »). Help: « Un compte professionnel peut être ouvert sur 2 appareils à la fois. » (project invariant: max 2 concurrent professional sessions). Only if the session list endpoint exists; otherwise the card is omitted.

---

## 6. Copy rules
- 100 % French, no technical words (no « endpoint », « token », « ID »).
- Labels short and concrete; help text answers « what happens if I change this? ».
- Toasts say what happened: « Horaires enregistrés · les patients voient les nouvelles plages », not « Succès ».
- Dates and times Africa/Tunis, `HH:mm`, French day names, capital at the start of a line only.

## 7. Accessibility
- Every control is a real `<button>`, `<input>`, `<select>`/listbox with a label; switches `role="switch"` + `aria-checked`.
- Menu: `<nav aria-label="Sections des paramètres">`, active entry `aria-current="page"`.
- Focus ring only on keyboard focus (`:focus-visible`), 2 px #1FBF9A, never a black box on click.
- Text contrast ≥ 4.5:1 (grey text never lighter than #667085 on white).
- The save bar is announced (`role="region"` + live text change); dialogs trap focus and close on Échap.
- Colour is never the only signal (labels on statuses, « Fermé » text on closed days).

## 8. Visual tokens (dashboard, same as calendar and waiting room)
Font Plus Jakarta Sans · text #1D2939 / #344054 / #667085 · borders #EEF0F3 / #E4E7EC / #D0D5DD · page bg #F4F6F8 · primary #0F826D (hover #0C6F5F) · mint #1FBF9A / #EDFBF6 / #A6EBCF · amber #B54708 / #FFFAEB · red #D92D20 / #FEF3F2 · radius 12 (inputs), 20 (cards), 999 (chips) · spacing 4 / 8 / 12 / 16 / 20 / 24.

---

## 9. Migration plan (no regression)
| Phase | Content | Risk |
|---|---|---|
| 0. Inventory (read-only) | Every tab, field, service, API call, validation, error message, save mode, existing tests, deep links (`?tab=`), components shared with other pages (e.g. `bulk-schedule-editor`) | none |
| 1. Lock behaviour | Tests per section: load → edit → save → **request payload equals today's**; deep-link tests for every `?tab=` | none |
| 2. New frame only | Side menu + search + section header; **current section components mounted unchanged** inside; old `?tab=` links work; behind a front flag `settingsV2` (old Paramètres available) | low |
| 3. Restyle per section | Profil → Notifications → Sécurité → Cabinets → Services → Documents → **Horaires last**; Membres et accès and Salle d'attente only after G-7 / G-8 are stable. Each step: templates and styles only; same services, DTOs, validators, save calls | medium, contained per section |
| 4. New behaviours | Instant save on switches, patient preview, completeness gauge, week summary: one at a time, each using existing save functions | medium |
| 5. Remove the flag | After the checklist passes on the dev server | low |

**Hard rules for every phase:** no git commands by the agents; no change to services, facades, DTOs, API paths, validators or backend; any field the inventory finds and this document does not list is kept as is; anything not covered → stop and report.

## 10. Acceptance criteria
1. Every field listed by the inventory is reachable in the new UI and saves the **same payload** as before (tests from phase 1 pass).
2. Every old `?tab=` link opens the right section (including the calendar's `?tab=schedule`).
3. No black focus box on click; keyboard focus visible.
4. Unsaved changes are never lost silently (save bar + leave dialog).
5. Turning `settingsV2` off restores the old Paramètres.
6. Manual checklist per section on the dev server: open, change, save, reload, value kept.

## 11. Open questions (answered by the inventory or by the CTO)
1. Exact field list per current tab, and which fields exist only in this proposal.
2. Is « Spécialité » backed by a list in the backend, or free text only?
3. Does the backend allow more than one break per day, and a slot duration per weekday or one for all?
4. Do the session list, two-step login and notification channel settings exist today?
5. Are rights changes for team members audited today (to keep or remove « tracé » in the copy)?
6. Which save calls exist per section (one call per section, or per field)?
