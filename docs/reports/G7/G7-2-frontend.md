# G7-2 — Frontend: the secretary on the doctor's own screens

Repo `omniCareDash`, branch `feat/g7-secretary-phase2`. Contract v1 (Phase 2). No git other than status/diff.
Principle: every check is the server's; the UI mirrors it and fails closed.

## What was built (parts 1–8)
1. **One capability service** — `features/doctor/workspace-capabilities.ts`. DOCTOR → every capability true (role short-circuit, no async input). SECRETARY → from `/secretary/me` permissions; loading, error or missing → false. `has()` is strict (routes); `allows()` is the screen check (only a secretary is ever restricted, so doctor screens never depend on an async value). Clinical capabilities (`startConsultation`, `openPatientFile`, `seeMotif`) are never true for her. `capability.guard.ts` guards routes (waits for her context, `/forbidden` otherwise); `secretary-landing.guard.ts` lands her on the first allowed screen.
2. **Routes / shell / sidebar** — `calendar` (viewAgenda), `waiting-room` (checkIn), `settings` (editSchedule or configureWaitingRoom), new `profile` (secretary only). Her sidebar: Calendrier, Salle d'attente (badge), Paramètres, Mon profil, each only if allowed. Old « Agenda du… » page, its spec, and the helpers only it used (`list`/`listSlots`, `agendaErrorMessage`, `secretaryCancelReasons`) are deleted.
3. **Mon profil** (`/doctor/profile`) — identity, doctor, cabinets, permissions (French, read-only), fee with VIEW_PRICES, existing account-security section.
4. **Membres et accès** — 11 permissions with the contract labels in invite dialog and editor; new defaults (the 8, not the 3 new ones).
5. **Per-user preferences** — Mode discret and shortcuts keyed `<key>.<userId>` and re-read on user change; the waiting-room view/cabinet keys were already per user.
6. **Calendrier** — hours/exception/day-menu/« Rouvrir »/« Prolonger » need MANAGE_SCHEDULE; N and « Nouveau rendez-vous » need CREATE_APPOINTMENT (role-aware booking gateway, her booking route); requests MANAGE_BOOKING_REQUESTS; « Marquer absent » MANAGE_CHECK_IN; cancel CANCEL_APPOINTMENT through `secretary-cancel` (adds « Demande du patient »); phone VIEW_PATIENT_CONTACT (row hidden, never « Non renseigné »); never Démarrer / Voir le dossier / motif. She reads `secretary-detail`, never `GET /appointments/{id}`. Action table in `CalendarPage.requiredCapability` blocks stray events.
7. **Salle d'attente** — Faire entrer / Rappeler / Annuler l'appel with MANAGE_CHECK_IN; never Démarrer, Voir le dossier, motif; settings link (MANAGE_WAITING_ROOM_SETTINGS); walk-in needs MANAGE_CHECK_IN + CREATE_APPOINTMENT, « Nouveau patient » CREATE_PATIENT; « Annulé par le patient » via her cancel route; phone row hidden; her cabinets come from `/secretary/me`; Tableau rules take `canCall`/`canStart` (doctor output proven identical).
8. **Verification** — below.

## Verification
- Doctor specs: **no existing doctor spec was changed** to make it pass. Specs edited were secretary-only: `doctor.routes.spec` (the « only agenda » test), `invite-dialog.spec` and `secretary-page-utils.spec` (8→11 permissions/defaults), `secretary-agenda-api.service.spec` (removed methods).
- New specs: capabilities (doctor always true, 11-permission mapping, fail closed), guards, landing, per-user preferences, shell navigation, profile, settings tabs, calendar page / day / month / toolbar / panel per permission (present/absent), scheduled-care API (no doctor-only call), waiting-room page / panel / board rules / api / resolver.
- Full run (local zone): see result lines in the chat summary. `ngc` clean; production build OK (2 existing budget warnings).
- Zones UTC, America/New_York, Asia/Tokyo, Europe/Paris (doctor folder): **same 8 failures in each zone, all pre-existing (listed below); every new and every other doctor spec passes in all four** (1797 passed / 8 failed of 1805, per zone). Full run, local zone: 2278 passed, 9 failed before my last spec fix (the 5 shell specs, now fixed, + the same pre-existing 4).

### Pre-existing failures (not caused by this work)
- `doctor-sidebar.spec` (known since G7-1).
- 3 `calendar-page.spec` tests hard-code the week of 16–22 Nov 2026; they fail only while the real date is in that week.
- `document-templates-section.render.spec` (4 tests) fails when the doctor folder is run alone (known test-bundler quirk with exported constants); it passed in the full run.

## Contract gaps / assumptions (backend to confirm)
1. ~~Price field name~~ — resolved in the Alignment section (`price`, TND, only with VIEW_PRICES).
2. `doctor.consultationFee` read from `/secretary/me`.
3. A secretary with MANAGE_SCHEDULE but not VIEW_AGENDA cannot read rules/exceptions (VIEW_AGENDA); with MANAGE_WAITING_ROOM_SETTINGS but not MANAGE_CHECK_IN she cannot read settings (GET needs MANAGE_CHECK_IN). The UI shows the server's refusal; suggest granting them together.
4. Patient create/duplicate/edit use the doctor endpoints directly (contract opens them), so the booking gateway was not extended.
5. « Déplacer » (RESCHEDULE_APPOINTMENT) still has no UI, as stated.
6. `calendar-summary` « Journée » card on the waiting room is skipped without VIEW_AGENDA.

## Dev mock
`secretaryMock: true` (off by default) now also answers `secretary-detail`, `/doctor/scheduled-care`, rules/exceptions reads and `/secretary/me` with 11 permissions and a fee. `calendar-summary`, `day-slots` and waiting-room are not mocked.

## Path to deliver G-7 Phase 2
1. Backend confirms the price field name and the read-endpoint behaviour (items 1, 3 above).
2. Run the app with a real secretary, each permission on/off, then the doctor regression pass.
3. Fix the date-bound `calendar-page.spec` tests and the sidebar spec as a separate small task.
4. Ship.

## Alignment (against G7-2-backend.md, Appendix A and section 3)

Differences fixed:
1. **Price:** `price` (TND, only with VIEW_PRICES) replaces the guessed `quotedPriceTnd` in the model, mapper, mock and spec.
2. **`GET /secretary/patients`:** `SecretaryPatientHit` now carries the CREATE_PATIENT superset (firstName, lastName, dateOfBirth, approximateAgeYears, sex, practiceIdentifier, `contactVersion`, `editable`) and email/address with VIEW_PATIENT_CONTACT. Phone is read only when present.
3. **Error codes:** `NOT_FOUND`, `VALIDATION_ERROR`, `PATIENT_CONTACT_VERSION_CONFLICT` added, with French messages.
4. **Booking requests:** kept out of the agenda, the summary and the Accueil counters unless MANAGE_BOOKING_REQUESTS (`calendar-page.ts` filters on `allows('manageRequests')`; spec added).
5. **Closure reason:** shown only with MANAGE_SCHEDULE; without it the server sends none and the calendar falls back to the time label.
6. **Patient edit:** new `SecretaryPatientEdit` (walk-in drawer, « Modifier » per hit, CREATE_PATIENT). `PATCH /patients/{id}/contact` with `expectedVersion = contactVersion`, an Idempotency-Key, only changed fields. Phone/e-mail/address are neither shown nor sent without VIEW_PATIENT_CONTACT. A 409 shows « modifié ailleurs » and re-searches for a fresh `contactVersion`. Not added to the quick-booking drawer.
7. **Membres et accès (editor and invite dialog):** `togglePermission()` applies the dependencies (any permission ticks VIEW_AGENDA; MANAGE_WAITING_ROOM_SETTINGS ticks MANAGE_CHECK_IN; unticking a required one unticks its dependents) with a short French hint. A remaining 400 shows the backend's own message.
8. **Schedule changes:** no live event exists; screens reload on next open. No realtime code added.
9. **Dev mock:** `price`, patient extras and the contact PATCH updated (still off by default).

Verification: doctor calendar, waiting-room and settings specs unchanged. New specs: permission dependencies, patient edit, request visibility. Remaining failures are the pre-existing, clock/folder-bound ones (doctor-sidebar, calendar-page date tests, document-templates render) plus calendar-day-page « + Ajouter » and calendar-search « Suivi à venir », which also depend on today's date (2026-11-16) and are in untouched doctor files.
