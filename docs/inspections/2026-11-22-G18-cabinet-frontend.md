# G-18 deliverable 1 — « Urgence au cabinet » — Angular doctor dashboard inspection

Date: 2026-11-22 · Scope: `OmniCare-FrontEnd` (Angular), working tree as found. I also read the Spring controllers and DTOs to check contracts.
Method: read-only code reading with file:line evidence. I ran the urgent-related specs and the production build in an isolated copy (rsync to the scratchpad, `node_modules` symlinked). No code, branch, format or git command touched the real repo.
Paths: `FE/` = `OmniCare-FrontEnd/src/app/features/doctor/` unless stated. `BE/` = `OmniCare-BackEnd/src/main/java/com/omnicare/app/`.
"Unverified" marks anything I inferred without proof.

---

## 0. Verdict

1. **The build is not broken.** `ng build --configuration production` succeeds (two budget warnings only). The 24 urgent-related spec files pass: 188 of 188 tests (§G).
2. **What is "broken" is a contract and product mismatch, not a compile error.** The only Angular urgent screen (`/doctor/urgent-requests`) calls the **legacy** Spring routes `/api/v1/urgent-requests/*`. In every non-development environment Spring answers those with `404 "Resource not found."` (`LEGACY_URGENT_UNAVAILABLE`), because the legacy mode defaults to `DISABLED` and production hard-disables it (§B.1). So that page can never work in production.
3. **That page is also an orphan.** No menu entry, link or notification opens it (§H). The route exists, but nobody can reach it except by typing the URL.
4. **Angular has no screen for the new cabinet flow's doctor decisions.** There is no inbox of targeted requests, no accept, no decline, no arrival check (§C, §E). The Angular « Préparation aux urgences » page says so openly: replies to offers stay in the mobile Doctor app (`FE/urgent-readiness/urgent-readiness-page.html:18-21`). The doctor's bell shows « URGENT_CABINET_REQUEST_TARGETED » but clicking it goes nowhere (`FE/doctor-notification-routes.ts:42-44`).
5. **What does work in Angular for the new flow:** the doctor sees an arrived patient on the home page (« Urgence au cabinet prête ») and can start the consultation with `POST /doctor/consultations/start` (`sourceType: 'URGENT_CABINET'`). The contract for the commitment list matches the backend field for field (§B.2). The consultation, finish and « Demander l'accès » panel are source-agnostic and should work (§D, unverified end to end).
6. **Symptoms are fetched but never shown.** `UrgentCabinetClinicalStore` loads `bodyAreaCodes`, `painScore`, `shortDescription` and stores them, but nothing reads them (`FE/urgent-cabinet-clinical.store.ts:88-91`; grep of templates: no consumer). The home card says « Les détails restent protégés dans le parcours d’urgence. » (`FE/command/command-center-page.ts:399`).
7. **No alert at all.** No sound, no browser notification, no badge, no banner for urgent requests (§C.3). The old banner styles are dead CSS.
8. **SAMU 190 / 197 / 198: zero real hits in this repo.** No emergency number appears anywhere in `src/`, `e2e/`, `public/` or `tools/` (§I). "SAMU 190 always reachable" is a new requirement for Angular, not a regression.
9. **The target design is a different engine from everything here.** Angular's legacy page is a "broadcast then select" shape (patient picks among accepted offers) but on the old tables. The new backend cabinet flow is "patient picks one doctor first" (discovery then targeted request). The CTO target (broadcast to all, doctor gives a delay, patient picks, others released) exists in neither. The Angular side must follow whichever backend engine G-18 builds (§J).

---

## A. What exists: urgent screens and services

| Item | File:line | What it is | Status |
|---|---|---|---|
| Queue page « Demandes urgentes » | `FE/urgent-requests/urgent-requests-page.ts:60`, route `FE/doctor.routes.ts:130-138` | Tabs « À traiter » / « En cours » / « Historique », filters Toutes / À domicile / Cabinet, drawer, accept, refuse with reason | Orphan, legacy API, dead in prod |
| Data source (API) | `FE/urgent-requests/urgent-requests-api.data-source.ts:9-32` | `GET incoming` + `GET availability`, accept, decline | Legacy API |
| Doctor urgent API | `FE/doctor-urgent-api.service.ts:14-66` | availability GET/PATCH, incoming, accept, decline, `request(id)`, `arrive(id)`, `pushLocation` | Legacy API; `toggle()`, `request()`, `arrive()` have no caller outside the unused detail panel |
| Shared detail panel | `FE/shared/urgent-request-detail-panel.ts:12` (accept `:156`, decline `:174`, arrive `:192`) | Accept, decline, « arrivé » on a legacy offer | Never rendered: selector `app-urgent-request-detail-panel` has no use in any template (grep) |
| GPS push | `FE/doctor-location-push.service.ts:15`, `FE/active-matched-request.store.ts:12` | Pushes doctor position to `PATCH /urgent-requests/{id}/location` | Dead: neither class is injected anywhere outside its own file and specs (grep) |
| Cabinet clinical API | `FE/urgent-cabinet-clinical-api.service.ts:16-26` | `GET /me/urgent-cabinet/commitments?limit=20`, `GET /me/urgent-cabinet/targeted-requests/{requestId}` | New flow, live |
| Cabinet clinical store | `FE/urgent-cabinet-clinical.store.ts:16-114` | Lists commitments, computes `actionable` (arrived, ready to start) and `waiting` (arrived, doctor busy), loads the protected intake | New flow, live |
| Home card + start | `FE/command/command-center-page.ts:126-129, 226-231, 263-277, 395-420` | « Urgence au cabinet prête » + « Démarrer la consultation » | New flow, live |
| Start consultation | `FE/active-consultation-api.service.ts:55-71`, `FE/active-consultation.store.ts:104-109` | `POST /doctor/consultations/start` body `{sourceType, sourceId, expectedSourceVersion}` + `Idempotency-Key` | Live, source-agnostic |
| Urgent config (fees) | `FE/settings/urgent-care-configuration-api.service.ts:19`, model `urgent-care-configuration-api.models.ts:1-17` | `GET/PUT /me/care-capabilities/urgent-configuration`: home fee, home max km, cabinet fee | Live (settings « Services ») |
| Capability toggle | `FE/settings/care-capabilities-settings.ts:53-58` | « Urgence au cabinet » switch (`URGENT_CABINET`) — « Permet de configurer l’accueil rapide de patients dans l’un de vos cabinets. » | Live |
| Readiness (computed by Spring) | `FE/settings/urgent-care-readiness-settings.html:172-179`, `FE/settings/urgent-care-configuration-api.models.ts:28-58` | Shows `blockingReasons` per mode | Live, read-only |
| « Préparation urgences » page | `FE/urgent-readiness/urgent-readiness-page.html:1-26`, route `FE/doctor.routes.ts:139-144` | Info page pointing to Settings > Services | Hidden by flag |
| Availability toggle (runtime) | none | `GET/PUT /me/urgent-runtime` is not called anywhere in Angular (grep) | **Missing** |

There is no "availability toggle" on any Angular screen. The old `toggle()` (`FE/doctor-urgent-api.service.ts:23-25`) has no caller. The new `/me/urgent-runtime` (`BE/professionalcare/api/MeDoctorUrgentRuntimeController.java:38-55`) is not consumed.

---

## B. What is "broken": build, runtime, contract

### B.1 Runtime: the screen's API is switched off by design

| Check | Evidence |
|---|---|
| Legacy routes are fail-closed | `BE/urgentrequest/config/LegacyUrgentAccessPolicy.java:15-19`: any mode other than `DEVELOPMENT_FULL` throws `LEGACY_URGENT_UNAVAILABLE` |
| That error is a plain 404 | `BE/shared/error/ErrorCode.java:24-27`: message "Resource not found.", `HttpStatus.NOT_FOUND` |
| Default is DISABLED | `BE/../resources/application.yaml:101`, prod `application-prod.yaml:23` (`DISABLED`), prod latch forced `false` (`application-prod.yaml:25`) |
| Every legacy controller method calls the policy | `BE/urgentrequest/controller/DoctorAvailabilityController.java:37,45,56`; the doctor routes `incoming/accept/decline/arrive/location` are in `UrgentRequestController.java:48-126` (policy call not re-read for each; security rules at `BE/auth/config/AuthWebSecurityConfig.java:286-305`) |
| What the user sees | `FE/urgent-requests/urgent-requests-page.ts:373-378`: `'Impossible de charger les demandes urgentes.'` with a « Réessayer » button; the 404 is also treated as « n'est plus disponible » on accept/decline (`:413-420`) |

So on production configuration the page shows an error on load, every time.

### B.2 Contract: the new cabinet routes Angular already calls (match)

`GET /api/v1/me/urgent-cabinet/commitments` (`BE/professionalcare/api/MeDoctorUrgentCabinetCommitmentController.java:32-37`) returns `DoctorUrgentCabinetCommitmentResponse` (`BE/professionalcare/api/dto/DoctorUrgentCabinetCommitmentResponse.java`).

| Angular field (`FE/urgent-cabinet-clinical.models.ts:8-23`) | Backend field | Match |
|---|---|---|
| `commitmentId, requestId, practiceLocationId` | same | yes |
| `status: ACTIVE / CANCELLED / INVALIDATED / COMPLETED` | `UrgentCabinetCommitmentState` = `ACTIVE, COMPLETED, CANCELLED` + one more (enum read to line 6 only) | **partial**: `INVALIDATED` is unverified; the enum has a 4th value I did not read |
| `revision, arrivalVerifiedAt, consultationId, clinicalStartedAt, completedAt, evaluatedAt, clinicalStartReady` | same | yes |
| `capacityBinding: EXCLUSIVE_CAPACITY / DEFERRED_CLINICAL_BUSY` | `String capacityBinding` | yes (free string; values unverified) |
| `consultationStatus: IN_PROGRESS / FINALIZING / COMPLETED` | `String consultationStatus` | yes (values unverified) |
| `allowedActions: VERIFY_ARRIVAL / START_CONSULTATION` | `List<String> allowedActions` | yes (values unverified) |
| not mapped | `quotedFeeTnd, currency, quoteConfigurationRevision, committedAt, terminalAt, updatedAt` | Angular ignores them (harmless) |

`GET /api/v1/me/urgent-cabinet/targeted-requests/{requestId}` returns `DoctorUrgentCabinetTargetedRequestResponse` (`BE/professionalcare/api/dto/DoctorUrgentCabinetTargetedRequestResponse.java`). Angular reads only `requestId`, `bodyAreaCodes`, `painScore`, `shortDescription` (`FE/urgent-cabinet-clinical.models.ts:25-30`). Names match. `bodyAreaCodes` is `List<SyntheticBodyAreaCode>` on the backend and `string[]` in Angular (fine).

Security: both route families require `DOCTOR` (`BE/auth/config/AuthWebSecurityConfig.java:127-135`).

### B.3 Contract: the legacy routes Angular calls (names match, but they are off)

| Angular call | Backend route | Names match? |
|---|---|---|
| `GET /urgent-requests/availability` (`FE/doctor-urgent-api.service.ts:20`) | `DoctorAvailabilityController.java:42` | yes: `UrgentAvailabilityStatusDto` (`FE/appointment-api.models.ts:81-89`) = `AvailabilityStatusResponse` |
| `PATCH /urgent-requests/availability` (`:24`) | `DoctorAvailabilityController.java:32` | yes: `UrgentAvailabilityToggleDto` (`:91-96`) = `AvailabilityToggleRequest` |
| `GET /urgent-requests/incoming` (`:28`) | `UrgentRequestController.java:48` | yes: `UrgentOfferDto` (`:102-115`) = `UrgentOfferResponse` (12 fields, all same names) |
| `PATCH /urgent-requests/offers/{id}/accept` and `/decline` (`:35,42`) | `UrgentRequestController.java:56,65` | yes (verb PATCH, no body) |
| `GET /urgent-requests/{id}` (`:49`) | `UrgentRequestController.java:124` | `UrgentRequestSummaryDto` (`:68-74`) is a subset of `UrgentRequestResponse` |
| `PATCH /urgent-requests/{id}/arrive` (`:55`), `/location` (`:61`) | `UrgentRequestController.java:94,112` | yes |
| enums `UrgentOfferStatusDto`, `UrgentRequestStatusDto`, `UrgentVisitPreferenceDto` (`FE/appointment-api.models.ts:98-100`) | `UrgentOfferStatus`, `UrgentRequestStatus`, `VisitPreference` (BE enums read in full) | identical values |

Gaps even if the legacy engine were switched on:
- The refusal reason the doctor picks (« Indisponible », « Trop loin », « Hors de mon champ de compétence », « Autre ») is collected (`FE/urgent-requests/urgent-requests-page.ts:43-48, 252`) but `decline(offerId)` sends no body (`FE/doctor-urgent-api.service.ts:40-45`). The reason is silently dropped.
- The mapper drops the patient's symptoms: only the free-text `notes` is available (`FE/urgent-requests/urgent-requests-api.data-source.ts:38-40`). Body areas and pain do not exist on the legacy DTO.

### B.4 Build

Production build succeeds. Warnings only: initial bundle over budget (998.45 kB vs 750 kB) and one SCSS file over budget by 955 bytes (`waiting-room-page.static-demo.scss`). A polyfill path warning (`src/polyfills/global.ts` not in the TS program). None relates to urgent.

---

## C. Accept / decline / start consultation, and how the doctor is alerted

### C.1 Accept and decline

| Flow | Where | State |
|---|---|---|
| Legacy accept/decline | `FE/urgent-requests/urgent-requests-page.ts:201-286` (messages « Demande acceptée », « Demande refusée », « Cette demande n'est plus disponible. », « La demande n'a pas pu être acceptée. Réessayez. », « Le refus n’a pas pu être transmis. Réessayez. ») | Orphan page, dead API |
| New cabinet accept: `POST /me/urgent-cabinet/targeted-requests/{id}/accept` and `/decline` with `Idempotency-Key` and body `{expectedRequestRevision}` (`BE/professionalcare/api/MeDoctorUrgentCabinetTargetedRequestController.java:54-70`, `BE/professionalcare/api/dto/UrgentCabinetDoctorDecisionRequest.java`) | **Not called by Angular at all** (grep: no `/accept` for targeted-requests in `src/`) | Missing |
| New cabinet inbox `GET /me/urgent-cabinet/targeted-requests` (`...Controller.java:40`) | Not called | Missing |

The new accept body has no delay field. The CTO target (« Dès votre arrivée » / 15 / 30 / 60 min) needs a backend change first.

### C.2 Start consultation

Works and is wired: `START_URGENT` → `startUrgentCabinetConsultation` → `POST /doctor/consultations/start` (`FE/command/command-center-page.ts:226-231, 263-277`; `FE/active-consultation-api.service.ts:55-71`). The button shows only when the commitment is `ACTIVE`, `arrivalVerifiedAt` is set, no consultation exists, `clinicalStartReady` is true and `allowedActions` includes `START_CONSULTATION` (`FE/urgent-cabinet-clinical.store.ts:31-37`). If the doctor is already busy, the card shows « En attente · aucun démarrage automatique » (`FE/command/command-center-page.ts:412-421`). There is no auto-start (by design, see the store spec `urgent-cabinet-clinical.store.spec.ts:58-68`).

French errors on start (`FE/active-consultation.store.ts:150-163`):
- « Une autre consultation est déjà en cours. Le rendez-vous sélectionné n’a pas été démarré. » — says « rendez-vous » even for an urgent start (wording bug for urgent).
- « Le dossier médical de ce patient est encore en préparation. Réessayez dans un instant. »
- « Impossible de démarrer la consultation. Réessayez. »

Finish: the generic finish flow (`FE/consultation/consultation-finish.flow.ts`, polls until `COMPLETED`, 2 minutes max, `:226`) is source-agnostic. The completed-history page labels the source « Urgence au cabinet » (`FE/history/completed-consultation-page.ts:96`).

### C.3 Alerting the doctor

| Channel | Present? | Evidence |
|---|---|---|
| STOMP urgent queue | Subscribed for `PATIENT` and `DOCTOR` | `src/app/core/realtime/realtime.service.ts:199-203`, queue `/user/queue/urgent-requests` (`live-event.models.ts:11`) |
| Who listens to it | Only the orphan queue page (reload on any event) and two patient pages | `FE/urgent-requests/urgent-requests-page.ts:143-145`; `features/patient/patient-page.ts:411`, `features/patient/urgent-request-tracking-page.ts:84` |
| Events it understands | `NEW_OFFER, OFFER_ACCEPTED, OFFER_DECLINED, REQUEST_MATCHED, REQUEST_EXPIRED, REQUEST_CANCELLED, DOCTOR_ARRIVED, DOCTOR_LOCATION_UPDATE` (`realtime.service.ts:52-61`) — all legacy names | Legacy only |
| Does the new cabinet flow publish on that queue? | **No.** `BE/urgentcabinetrequest/` has no `LiveEventService` or `convertAndSend` call (grep). It writes inbox notifications (`UrgentCabinetNotificationEvents.java:11-16`) | Mismatch |
| Bell (inbox) | Yes, via `/user/queue/notifications` → refresh unread count (`FE/doctor-shell.ts:240-250`; `realtime.service.ts:208`) | Works for any notification type |
| Click on the cabinet notification | Goes nowhere: `['URGENT_CABINET_REQUEST_TARGETED', null]` → « Cette destination n’est pas disponible. » (`FE/doctor-notification-routes.ts:5, 42-44`) | Dead end |
| Notification priority | `URGENT_CABINET_REQUEST_TARGETED` is `CRITICAL` (`BE/notification/enums/NotificationType.java:28`) but Angular has no priority-based treatment (grep of `priority` in the notification files: none) | Gap |
| Scheduled-care queue | Cabinet commitments refresh on `CONSULTATION` events (`FE/urgent-cabinet-clinical.store.ts:56-58, 111-113`), plus on tab focus and visibility (`:59-69`) | Works after arrival, not before |
| Sound, vibration, browser Notification API, service worker, push | **None** (grep of `Audio`, `Notification(`, `vibrate`, `serviceWorker`, `.mp3`, `.wav`: no hit in `src/`) | Missing |
| Badge on a menu item | Only the waiting-room badge (`FE/doctor-shell.ts:142, 168`) | Missing for urgent |
| Banner | Dead styles `.urgent-banner`, `.urgent-toggle-error` (`FE/doctor-shell.scss:157, 181`) with no template use (grep of `doctor-shell.html`: none) | Dead CSS |

---

## D. « Demander l'accès » in an urgent-cabinet consultation

### D.1 Angular

- Panel: `FE/patient-chart/access-request-panel.ts:43-158`. Shown in the consultation « Dossier médical » card when the doctor cannot read the context and the consultation is `IN_PROGRESS` with an `accessRequest` object (`FE/consultation/sections/medical-context-card.ts:28-34, 155-158`). Also on the patient chart (`FE/patient-chart/patient-chart-page.html:115`).
- Calls: `POST /doctor/consultations/{id}/access-requests` and `.../{requestId}/cancel` with `Idempotency-Key` (`FE/active-consultation-api.service.ts:140-154`). Backend: `BE/accessrequest/api/DoctorAccessRequestController.java`.
- Live update: `CLINICAL_ACCESS_CHANGED` on the scheduled-care queue (`FE/consultation/consultation-session.store.ts:338`).

### D.2 Does it work for `URGENT_CABINET`?

Backend side: yes in principle, unverified end to end.
- `DoctorAccessRequestService.create` checks only: the doctor owns the consultation; the subject is not a `PRACTICE_PATIENT` and has a `requesterUserId`; status `IN_PROGRESS`; access not already `ACTIVE`; no pending request; under the limit of 3 (`BE/accessrequest/application/DoctorAccessRequestService.java:64-99`, `AccessRequestPolicy.java`). It never reads `sourceType` (grep of `BE/accessrequest/` for `sourceType`/`URGENT`: no hit). So an urgent-cabinet consultation qualifies if Spring fills `requesterUserId` and `subjectType` on it. The commitment carries both (`BE/consultation/application/UrgentCabinetClinicalSourceStore.java:24-25, 208-209`), so it very likely does. **Unverified:** I found no test that creates an access request on a `URGENT_CABINET` consultation.
- What the patient receives: an inbox notification `ACCESS_REQUESTED` with `request_id` (`BE/accessrequest/application/AccessRequestEffects.java:39, 107-110`), and the item in the patient list (`BE/accessrequest/api/dto/PatientAccessRequestItem.java`: request id, status, consultation id, subject, doctor name and specialty). No appointment data.

### D.3 Doctor states while waiting, approved, refused

| State | UI | Copy (exact) |
|---|---|---|
| Can request | Button | Title « Accès requis »; « Les données médicales de ce patient sont chiffrées. Demandez l’accès : le patient répond depuis son application OmniCare. »; button « Demander l’accès » |
| Pending | Spinner-less message + cancel | « Demande envoyée… »; « Le patient répond depuis son application OmniCare. Cette page se met à jour automatiquement. »; button « Annuler la demande » |
| Refused | Message + re-request | « Le patient a refusé l’accès. »; « Vous pouvez redemander l’accès si nécessaire. »; button « Redemander » |
| Revoked/expired | Message | « Accès retiré »; « Votre accès au dossier médical de ce patient a été retiré. » |
| Limit | Message | « Vous avez atteint le nombre maximal de demandes d’accès pour cette consultation. » |
| Approved | Panel disappears; the workspace loads (`canReadContext`) | no explicit "approved" message |

Copy comes from `FE/patient-chart/access-request-panel.ts:11-33, 105-123`.

**Wording bug for urgent:** while pending the panel adds « Le patient peut accepter depuis son application, dans « Mes rendez-vous ». » (`FE/patient-chart/access-request-panel.ts:51`). An urgent patient has no appointment. Under the target design (toggle on the form, QR consent) this hint should be rewritten for urgent consultations.

---

## E. Arrival code field or scanner

None, as expected.
- No `arrival` call in Angular: `POST /me/urgent-cabinet/commitments/{id}/arrival-verifications` (`BE/professionalcare/api/MeDoctorUrgentCabinetArrivalController.java:34-41`) is not called (grep). Its body is `{token (max 2048), expectedCommitmentRevision}`; response `{commitmentId, requestId, commitmentRevision, arrivalVerifiedAt, consultationStarted, mrsAccessGranted, replayed, evaluatedAt}` (`BE/professionalcare/api/dto/UrgentCabinetArrivalVerification*.java`).
- No scanner, no camera code, no 6-character input anywhere in `src/` (grep of `BarcodeDetector`, `getUserMedia`, `qr`: none for this purpose).
- Today a commitment shows on the home page only after the **phone** has verified arrival (`FE/urgent-cabinet-clinical.store.ts:33`).
- The legacy `arrive(id)` (`FE/doctor-urgent-api.service.ts:53-58`) is unrelated: it is the old « I arrived » button on the unused detail panel.
- Backend dependency: the target is a 6-character code. The current token field allows up to 2048 chars and is built for a QR token (`BE/urgentcabinetrequest/UrgentCabinetArrivalTokenCodec.java`, not read in detail). A short-code path needs a backend contract (unverified whether one exists).

---

## F. What the secretary sees of urgent requests

Nothing.
- The secretary menu is calendar, waiting room, settings, « Mon profil » only (`FE/doctor-shell.ts:126-148`). No urgent entry.
- `/doctor/urgent-requests` and `/doctor/urgent-readiness` are `doctorOnly` (`FE/doctor.routes.ts:11-13, 130-144`).
- The new cabinet backend routes are `DOCTOR` only (`BE/auth/config/AuthWebSecurityConfig.java:121-135`); the secretary is not allowed (no secretary rule on them).
- The secretary never loads the cabinet store: it keeps its owner only for `role === 'DOCTOR'` (`FE/urgent-cabinet-clinical.store.ts:46-48`).
- The calendar has an unused projection for urgent events (`FE/calendar/calendar-event.adapter.ts:235-290`), called nowhere (grep).
- Unverified: whether an arrived urgent patient appears in the waiting room for the secretary. I found no urgent reference in the waiting-room code or in the backend waiting-room package list I checked.
- Decision needed: should a secretary see that an urgent patient is arriving? Not in the CTO brief.

---

## G. Test and build results

Isolated copy: `/private/tmp/claude-501/-Users-rouge-Desktop-omnicare/cda17a02-a940-4e7a-b141-b41b73748a58/scratchpad/frontend-build/` (rsync, excluding `node_modules`, `dist`, `.angular`; `node_modules` symlinked). No half-written file from another session broke compilation, so I added no `@ts-nocheck`.

- `npx ng test --watch=false` with `--include` for these folders and files only: `features/doctor/urgent-requests/**`, `urgent-*.spec.ts`, `doctor-urgent-api.service.spec.ts`, `doctor-location-push.service.spec.ts`, `active-consultation*.spec.ts`, `urgent-readiness/**`, `settings/urgent-*.spec.ts`, `settings/care-capabilities-settings.spec.ts`, `patient-chart/*access*.spec.ts`, `notification-navigation.spec.ts`, `doctor-notification-*.spec.ts`, `doctor-features.spec.ts`, `doctor.routes.spec.ts`, `core/realtime/**`.
  Result: **24 files passed, 188 tests passed, 0 failed** (9 s).
- `npx ng build --configuration production`: **exit 0**. Warnings: initial bundle 998.45 kB over the 750 kB budget by 248.45 kB; `waiting-room-page.static-demo.scss` over its 18 kB budget by 955 bytes; polyfill file not in the TS program.
- Not run: Playwright e2e (needs a browser and a running app). The only urgent e2e is static-demo: `e2e/doctor-urgent-requests-static-demo.spec.ts`, `e2e/urgent-readiness.spec.ts`. No e2e covers the production flow.

Specs that pin the legacy API (they will need to change if it is replaced): `FE/doctor-urgent-api.service.spec.ts:40-112`, `FE/doctor-location-push.service.spec.ts:82-115`, `FE/urgent-requests/*.spec.ts`.

---

## H. Routes, menu, flags, guards, real-time

| Item | Evidence | Finding |
|---|---|---|
| `/doctor/urgent-requests` | `FE/doctor.routes.ts:130-138` | Guard: `doctorOnly` (role only). No feature flag. Provides `UrgentRequestsApiDataSource` (real API). Reachable by URL only |
| Static demo variant | `FE/doctor.routes.static-demo.ts:99-104` | Uses the fixtures data source; `APP_MODE.staticDemo` shows hidden features (`FE/doctor-features.ts:36-40`) |
| Menu entry for urgent requests | `FE/doctor-shell.ts:126-190` | **None.** No `routerLink` or `navigate` to it anywhere in `src/` (grep) |
| Menu « Préparation urgences » | `FE/doctor-shell.ts:181-186` | Defined; hidden because `urgentReadiness: false` (`FE/doctor-features.ts:19-20`), mapped at `:32` |
| Settings > Services: capability switch + fees + readiness | `FE/settings/services-settings-section.ts:24-36`, `care-capabilities-settings.ts:53-58` | Visible, no flag |
| Notification click | `FE/doctor-notification-routes.ts:42-49` | All urgent types map to `null` |
| STOMP topics (doctor) | `realtime.service.ts:199-208` | `/user/queue/urgent-requests` (legacy events), `/user/queue/appointments`, `/user/queue/scheduled-care`, `/user/queue/notifications` |
| STOMP topics the new cabinet flow needs | — | None published by `BE/urgentcabinetrequest/` (see §C.3); the doctor learns by inbox notification, then by `CONSULTATION` scheduled-care events after start |
| Backend security allow-list for the realtime topic | `BE/config/WebSocketMessageAuthorizationConfig.java:21` | Only `/user/queue/urgent-requests` for urgent |
| Static demo stub | `src/app/core/demo/static-demo-api.interceptor.ts:160` | Returns `[]` for commitments |

Flags: there is no flag that "locks" cabinet urgent in Angular. The lock is on the backend: legacy `DISABLED`, runtime `access-mode` default `DISABLED` (`resources/application.yaml:~104`, prod `application-prod.yaml:27-28`), and the targeted cabinet policy (`BE/urgentcabinetrequest/UrgentCabinetTargetedAccessPolicy.java:38-51`, per the MRS report; not re-read). The Angular lock is the missing UI.

---

## I. Emergency numbers: grep of 190, 197, 198, « SAMU »

Searched: `src/`, `e2e/`, `public/`, `tools/`, `docs/`, `README.md`. There is no i18n folder; all French copy is inline in `.ts`/`.html`. Search terms: `SAMU` (case-insensitive), `190`, `197`, `198` as separate tokens and as substrings, plus `numéro d'urgence`, `appel d'urgence`, `protection civile`, `police`, `pompiers`.

**Real emergency-number hits: 0.** No « SAMU », no `tel:190`, no emergency call button anywhere.

Substring hits for `190`/`197`/`198` (all noise): 

| Hit | Why noise |
|---|---|
| `FE/patients/patient-directory-view.scss:363` `width: 190px`; `FE/calendar/calendar-month.scss:417` `min-width: 190px`; `FE/urgent-requests/urgent-requests-page.scss:219,719` `minmax(190px, …)`; `FE/documents/document-template-wizard.responsive.scss:3` `190px`; `FE/documents/documents-page.static-demo.scss:471` `min(190px, 48%)` | CSS sizes |
| Dates of birth in fixtures and specs: `1970-…` to `1989-…` (`core/demo/static-demo-api.interceptor.ts:463,481`, `doctor-mock.service.ts:55-66,311`, `patients/patient-directory-demo.fixtures.ts:113-266`, `patients/practice-patient-form.spec.ts:37-234`, `consultation/consultation-page.spec.ts:629`, `calendar/calendar-demo.fixtures.ts:61,68`, `waiting-room/waiting-room-demo.fixtures.ts:81-179`, `documents/document-template-demo.fixtures.ts:85,119`, `documents/document-preview.html:30`, `doctor/appointment-api.service.spec.ts:44`, `e2e/doctor-patient-detail-production.spec.ts:9`, `e2e/doctor-patients-production.spec.ts:33`, `tools/profile-doctor-runtime.mjs:18,54`) | Years in dates |
| `patients/patient-directory-demo.fixtures.ts:135` `'TN-2023-2198'` | Insurance number |
| `settings/professional-qualification-dialog.ts:38` `YEAR_MIN = 1900`; `…dialog.html:73` « 1900 à 2100 » | Year range |
| `medication-catalog/posology-fr.spec.ts:12`, `…/posology-text-vectors.json.source:3` | SHA-256 hashes |
| `docs/inspections/2026-11-14-G8-waiting-room.md:97` | A migration line |

`tel:` links exist only for patient phone numbers (`waiting-room-format.ts:58-60`, `calendar/calendar-detail-panel.ts:423-426`, `patient-chart/chart-contact-card.ts:151`). None for an emergency number.

The Angular app does not host a patient flow in this inspection's scope, so "always reachable" mostly concerns the Flutter patient screens. For Angular, only the doctor side: a visible « Urgence vitale : appelez le 190 » style line would be new copy (decision, §J).

---

## J. Path to deliver G-18 deliverable 1

### J.1 KEEP / ADAPT / REWRITE against the target design

| Piece (Angular) | Verdict | Why |
|---|---|---|
| `UrgentCabinetClinicalApiService` + store (commitments, `actionable`, `waiting`) | **KEEP** | Contract matches (§B.2); right model for "arrived, ready to start" |
| Start consultation (`startUrgentCabinet`, `POST /doctor/consultations/start`) | **KEEP** | Works, idempotent, French errors; fix one wording line (§C.2) |
| Consultation, finish, history labels (« Urgence au cabinet ») | **KEEP** | Source-agnostic |
| « Demander l'accès » panel and API | **ADAPT** | Works for any source in principle; fix « Mes rendez-vous » hint for urgent; add an explicit « Accès accordé » message; prove with a test on a `URGENT_CABINET` consultation |
| Care capability switch « Urgence au cabinet », fee setting, readiness list | **KEEP** | Matches "urgent-cabinet ON"; **ADAPT** to add the doctor's urgent radius if backend adds it (no radius field today: `urgent-care-configuration-api.models.ts:12-14` has home km only) |
| `/doctor/urgent-requests` page (tabs, drawer, filters, refusal dialog) | **ADAPT** the layout, **REWRITE** the data layer | The UI shell is reusable; its API (legacy), its data model (`notes` only, no body areas/pain, no delay) and its actions (no delay choice) all change |
| `DoctorUrgentApiService`, `UrgentRequestsApiDataSource`, `UrgentOfferDto` | **REWRITE** | Legacy engine, dead in production |
| `UrgentRequestDetailPanel`, `DoctorLocationPushService`, `ActiveMatchedRequestStore`, `UrgentAcceptedStore` | **REMOVE** (dead code) or REWRITE | Unused or legacy; `UrgentAcceptedStore` only purges a legacy cache (`FE/urgent-accepted.store.ts:10-17`) |
| Real-time: legacy urgent queue handling in `realtime.service.ts` | **REWRITE** | Needs the event names the new engine publishes (none today) |
| Doctor alert (sound, badge, banner, clickable notification) | **NEW** | Absent (§C.3) |
| Accept / decline with delay choice (« Dès votre arrivée » / 15 / 30 / 60 min) | **NEW** | Needs a new backend contract |
| Symptoms display (body areas, pain, description) | **NEW** (store already fetches) | Source must move to MRS per target; current Spring route is `targeted-requests/{id}` |
| Arrival by 6-character code | **NEW** | No field, no call; needs short-code contract |
| Share-toggle outcome: show « accès accordé pendant la consultation » | **NEW** (small) | Today the doctor only sees the generic « Dossier médical » card |
| Secretary view | **DECISION** | Nothing today (§F) |
| SAMU 190 on doctor side | **DECISION** | Zero hits today (§I) |

### J.2 What is missing (Angular)

1. A doctor inbox for incoming cabinet requests, with accept/decline and a deadline countdown.
2. A way to be alerted: sound, menu badge, and a clickable notification that opens the request.
3. The symptoms panel on the request and on the arrived-patient card.
4. The arrival-by-code field.
5. An explicit access state in the consultation (shared by toggle, by QR consent, or to request).
6. Production-config e2e coverage (none exists).

### J.3 Decisions needed

1. **Engine:** build broadcast-then-select on the legacy urgent tables or on the new targeted-cabinet tables, with one engine for home and cabinet? Angular follows whichever endpoints appear. Today the new backend is patient-targets-one-doctor, not broadcast.
2. **Where the doctor accepts:** Angular or mobile only? The readiness page tells doctors the mobile app handles offer replies (`FE/urgent-readiness/urgent-readiness-page.html:18-21`). The CTO done-when says "doctors receive → accept"; confirm whether a web doctor must be able to accept.
3. **Real-time:** which STOMP topic or event names will carry « new request », « patient chose you », « released »? Backend publishes none for the cabinet flow today.
4. **Alert style:** sound and permission prompt on the web (autoplay rules) — what level of alert?
5. **Short code:** format, lifetime, rate limit, and what the doctor sees on a wrong code (French message).
6. **Decline reason:** keep the four reasons (needs a body field) or drop them.
7. **Secretary:** see arrivals or not.
8. **SAMU 190 on the doctor side:** needed on the Angular screens, or only on the patient app?
9. **Hide rule:** until the flow works end to end, hide the orphan `/doctor/urgent-requests` route (it errors in production) — per the "hide unready entry points" rule it already has no menu entry; consider guarding the URL too.

### J.4 Build slices (Angular, in order; backend dependency noted)

| Slice | Content | Backend dependency |
|---|---|---|
| S0 (cleanup, no dependency) | Remove or guard the dead `/doctor/urgent-requests` route and the unused legacy service, panel, GPS push and styles; fix the « rendez-vous » wording on urgent start and the access-request hint | None |
| S1 | Doctor inbox for the new cabinet requests (list, detail, deadline countdown, French errors) on `GET /me/urgent-cabinet/targeted-requests` | Exists for the targeted engine; for broadcast: new list endpoint |
| S2 | Accept and decline with idempotency key and revision, then the delay choice | **New fields:** delay on accept; broadcast release of other doctors |
| S3 | Alerts: realtime event subscription, menu badge, sound, clickable notification route (replace the `null` entry) | **Needs** event names or payload with a request id on the notification (today `REQUEST_ID` is in the allow-list but the Angular table maps to `null`) |
| S4 | Symptoms panel from the MRS intake (home card and request detail) | **MRS intake read endpoint** (Spring triage store goes away) |
| S5 | Arrival by 6-character code | **New short-code endpoint** and rules |
| S6 | Consultation access state: toggle/QR/ask, « Demander l'accès » polish and test on `URGENT_CABINET` | Verify `requesterUserId`/`subjectType` on urgent consultations; share-toggle semantics (chosen doctor, start to finish) |
| S7 | Secretary and SAMU 190 (if decided) | None |
| S8 | Production-config e2e for the full path (request → receive → accept → choose → arrival → start → finish) | Needs the full backend flow and two test accounts |

Order rationale: S0 is safe now. S1-S3 are the "doctor receives and accepts" part of the done-when line. S4-S6 finish "arrival → consultation". S8 closes the loop.
