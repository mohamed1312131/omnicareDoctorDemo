# G8-P0: Waiting room (Salle d'attente), read-only inspection

Date: 2026-11-14. Repos: `omniCareDash` (NG), `OmniCare-BackEnd` (BE), `OmniCareApp-fresh` (FL, read only).
Method: read-only. No code change, no git command, no database access. No patient data in this report (the demo fixtures contain invented identities; none are reproduced).
Paths: `NG` = `omniCareDash/src/app`, `BE` = `OmniCare-BackEnd/src/main/java/com/omnicare/app`, `BEM` = `OmniCare-BackEnd/src/main/resources/db/changelog/modules`, `FL` = `OmniCareApp-fresh/lib`.
Anything not verified is marked **UNVERIFIED** with the reason. Part of the sweep was done by two read-only sub-investigations; the key claims they made are cited with file:line so they can be re-checked.

---

## 0. Summary

| Question | Answer |
|---|---|
| Does arrival / check-in / queue / lateness exist for doctor appointments? | **No**, neither in BE nor in NG nor in FL. Only a front-end static demo (pure mock). |
| Is the waiting-room menu reachable in production? | No. Flag `waitingRoom: false`; route shows the "non disponible" page. |
| Can the MVP be built on today's blocks? | Yes, with 4 backend additions: arrival record + endpoints, a CONFIRMED→NO_SHOW transition, secretary permission + realtime for secretary, a today-queue read endpoint. |
| Biggest traps found | (1) abort with PATIENT_ABSENT needs an IN_PROGRESS consultation; (2) secretary-booked appointments look unstartable (UNVERIFIED at runtime); (3) secretary cannot receive realtime events; (4) a new appointment status touches ~15 backend places, 3 Flutter compile points, ≥4 Angular compile points. |
| Recommended model | **Option B** (separate check-in record in the scheduled-care module) **plus one new appointment transition CONFIRMED→NO_SHOW** (no new status). See §6. |

---

## a) Front today

### a1. Menu entry, route, guard, flag
- Nav item `waiting-room`, label "Salle d'attente", route `/doctor/waiting-room`: `NG/features/doctor/doctor-shell.ts:143-148` (doctor navigation only).
- The secretary navigation is a single item "Agenda" (`doctor-shell.ts:122-131`), so a secretary has no waiting-room entry.
- Feature flag `waitingRoom: true`: `NG/features/doctor/doctor-features.ts:10`; mapping nav id → flag `:27`. The static demo always shows it (`isDoctorFeatureEnabled`, `:40-45`). Spec: `doctor-features.spec.ts:8,15`, `doctor.routes.spec.ts:92`.
- Production route: `NG/features/doctor/doctor.routes.ts:69-80`, wrapped in `doctorOnly` (= `roleGuard('DOCTOR')`, `doctor.routes.ts:15-17`) and pointing to `ProductionUnavailablePage` with the text "Le suivi de présence et les changements de statut ne sont pas encore reliés à un service serveur autoritatif." The parent shell allows DOCTOR and SECRETARY (`:19-21`), so a secretary would be refused at the child route: **a new route must not use `doctorOnly`**, as `secretary-agenda` does (`:36-41`).
- Static-demo route: `NG/features/doctor/doctor.routes.static-demo.ts:75-80` → `waiting-room-page.static-demo` (swapped in by the `static-demo` build configuration, `angular.json:94-134`).

### a2. Files in `NG/features/doctor/waiting-room/`
| File | Lines | Status |
|---|---|---|
| `waiting-room-page.static-demo.{ts,html,scss,responsive.scss}` | 530 / 491 / 970 / 173 | The static demo page (routed only in static-demo). |
| `waiting-room-demo.store.ts` (+spec) | 366 | Local state machine on `localStorage` (`omnicare.static-demo.waiting-room.v2`) with a simulated clock. |
| `waiting-room-demo.fixtures.ts` (+spec) | 212 | Invented patients, `HH:mm` strings, "Cabinet principal/annexe". |
| `waiting-room-page.{ts,html,scss}` | 142 / 189 / 239 | **Orphan.** An older mock page with hard-coded patients (`:44-54`) and its own `PatientStatus` union (`:13`). Not routed in either configuration (grep). Candidate for deletion in the build step. |

### a3. What the static demo shows
- Header (date, cabinet, "Démo locale / Horloge simulée" chip).
- **Command bar** with a "next patient" suggestion, primary action "Appeler le patient suivant", "Sans rendez-vous" walk-in entry and a reset.
- Four metric cards, **status tabs**, filters, a **paginated table** with waiting minutes, and a **right-hand patient panel** (today's appointment, waiting time, administrative information, administrative history, no medical data).
- Confirmation dialogs and an accessible feedback banner; `aria-label`s and focus management are present.
- Demo status model (store): `EXPECTED → WAITING → CALLED → IN_CONSULTATION → COMPLETED`, plus `MISSED_CALL`, `LEFT`; separate appointment status `CONFIRMED / NO_SHOW / COMPLETED`. Actions: `markArrived`, `callNext`, `callPatient`, `startConsultation`, `completeConsultation`, `markMissedCall`, `requeue`, `confirmNoShow`, `markLeft`, `addExistingWalkIn`, `addTemporaryWalkIn`, `reset`.

### a4. Reusable vs pure mock
Reusable (design/UX ideas, to be re-implemented on real data):
- Command bar with a suggested next patient + one primary action.
- Status tabs and metric cards (counts: attendus, présents, en consultation, terminés/absents, average wait).
- Table + side panel layout, confirmation dialogs, feedback banner, accessibility attributes.
- Walk-in entry with two paths (existing practice patient / temporary patient with name + phone).

Pure mock (must not be carried over):
- `WaitingRoomDemoStore` (local `localStorage` state, simulated clock `DEMO_WAITING_ROOM_TIME`, `advanceClock`), all fixtures, `reset`.
- Times are `HH:mm` strings without a date or zone, so `waitingMinutes` and `compareQueueOrder` (`fixtures.ts`) are **not Africa/Tunis-safe** and cannot be reused as is.
- States beyond the MVP: `CALLED`, `MISSED_CALL`, `LEFT`, two cabinets, insurance numbers/phones/addresses in the panel (privacy: see §g).
- Queue order in the demo puts walk-ins last then sorts by appointment time (`compareQueueOrder`); the MVP needs a decision (§ decisions).
- `waiting-room-page.ts` (orphan) is entirely mock.

---

## b) Backend today

### b1. Arrival / check-in / queue / waiting / delay
**Nothing exists for doctor appointments.** No `ARRIVED` status, no `arrived_at` column (`BE/appointment/entity/Appointment.java`; timestamps are `startedAt, completedAt, confirmedAt, cancelledAt, reminded24h, reminded1h`). No scheduler detects lateness or no-show: `AppointmentReminderWorker` (`BE/appointment/worker/AppointmentReminderWorker.java:28-85`) only sends reminders.

Related but separate (design references only, not reusable state):
- Clinic case module: `ClinicCaseStatus` has `PATIENT_ARRIVED`, `NO_SHOW` (`BE/clinic/casefile/domain/ClinicCaseStatus.java:10-19`); endpoints `.../cases/{caseId}/arrival` (`BE/clinic/api/ClinicCaseController.java:132`), `.../no-show` (`:124`), `.../schedule/delays` (`BE/clinic/api/ClinicScheduleController.java:27`); queue DTO `ClinicCaseQueueResponse`; migrations `BEM/15-clinic/1524-…`, `1525-…`. Different role family.
- Urgent cabinet arrival handoff via a token (`MeDoctorUrgentCabinetArrivalController.java:34`), and a comment saying scheduled check-in authority is "intentionally deferred" (`AbstractUrgentCommitmentConsultationSourceAdapter.java:~63-67`).
- Notification types that already exist for clinic: `CLINIC_PATIENT_ARRIVED`, `CLINIC_SIGNIFICANT_DELAY`, `CLINIC_PATIENT_NO_SHOW_OUTCOME` (`BE/notification/enums/NotificationType.java:94,98,100`), clinic only.

### b2. Appointment state machine
Statuses (6): `PROPOSED, CONFIRMED, IN_PROGRESS, CANCELLED, COMPLETED, NO_SHOW` (`BE/appointment/enums/AppointmentStatus.java:3-15`). Stored as string, length 16 (`Appointment.java:48-50`), optimistic `@Version lock_version` (`:96-98`).

| Transition | Domain method (`Appointment.java`) | Who triggers it |
|---|---|---|
| new → CONFIRMED | ctor `:141-155`, `:157-204`, `:206-253`, `:263-288` | PATIENT (booking flows), DOCTOR (booking-request accept, direct practice-patient booking, follow-up), SECRETARY (`SecretaryAppointmentService.java:87`) |
| new → PROPOSED | `proposedFollowUp` `:294-344` | DOCTOR (Finish of a consultation) |
| PROPOSED → CONFIRMED | `acceptProposal` `:352-360` | PATIENT |
| PROPOSED → CANCELLED | `declineProposal` `:363-371` / `expireProposal` `:374-384` / `withdrawProposal` `:390-397` | PATIENT / SYSTEM (`FollowUpProposalExpiry.java:44`) / DOCTOR |
| **CONFIRMED → IN_PROGRESS** | `start` `:462-468` | DOCTOR only, indirectly through the consultation start (§c1) |
| IN_PROGRESS → COMPLETED | `complete` `:471-477` | System, on the doctor's Finish (`ConsultationFinishStore.java:249`) |
| **IN_PROGRESS → NO_SHOW** | `markNoShowAfterConsultationAbort` `:487-490` | DOCTOR (or admin) abort with PATIENT_ABSENT (`ConsultationAbortWriter.java:249`) |
| IN_PROGRESS → CANCELLED | `cancelAfterConsultationAbort` `:498-509` | DOCTOR / admin (SYSTEM) abort |
| IN_PROGRESS → CONFIRMED | `revertToConfirmedAfterConsultationAbort` `:515-519` | Abort with STARTED_BY_MISTAKE / TECHNICAL_ISSUE if the slot start is still in the future |
| CONFIRMED → CANCELLED | `cancel` `:529-544` | PATIENT or DOCTOR via `POST /api/v1/appointments/{id}/cancel` (`ScheduledAppointmentCancellationWriter.java:88,156-181`); SECRETARY via `PATCH …/secretary-cancel` (`SecretaryAppointmentService.java:166`) |
| CONFIRMED reschedule | `reschedule` `:550-556` | SECRETARY (`SecretaryAppointmentService.java:139`) |

Retired endpoints returning 410: `PATCH …/cancel|start|complete` (`AppointmentController.java:153-183`).

**There is no CONFIRMED → NO_SHOW transition anywhere.**

Observed defects to flag (not in scope to fix here):
- **Secretary-booked appointments look unstartable and uncancellable by the doctor flows** (code reading): `SecretaryAppointmentService.bookOnBehalfOfDoctor` (`:87-103`) never creates a `DoctorTimeReservation`; `AppointmentStartTransition.lockStartable` throws INCONSISTENT_SOURCE when `reservationId == null` (`:47`); `ScheduledAppointmentCancellationWriter.java:73-75` does likewise. **UNVERIFIED at runtime** (no test run; read-only rule). Must be confirmed before a waiting room promises "call next" for these rows.
- **Probable constraint violation** in secretary-cancel: actor written as `"SECRETARY"` (`SecretaryAppointmentService.java:166`), while `chk_appointments_cancellation_actor` allows only PATIENT, DOCTOR, SYSTEM (`BEM/05-appointment/0505…yaml:72`). **UNVERIFIED**: I saw no later change to the constraint, but did not run it.

DB: `chk_appointments_status` (final 6 values, `BEM/05-appointment/0519-g1d4-follow-up-appointment.yaml:35-38`); indexes `idx_appointments_doctor_start (doctor_id,start_time)` (`0502:120-127`), unique partial `idx_appointments_confirmed_slot` (CONFIRMED only, `0502:138-147`); trigger `trg_p403c_appointment_clinical_activity` treats only IN_PROGRESS as "doctor busy" (`BEM/15-clinic/1529-clinical-busy-convergence.yaml:~190,328`).

---

## c) Building blocks to reuse

### c1. Consultation start
`POST /api/v1/doctor/consultations/start` (`BE/consultation/api/DoctorConsultationController.java:120-129`), DOCTOR only (`:50`; `AuthWebSecurityConfig.java:212-214`). Needs `Idempotency-Key`; body `{sourceType: SCHEDULED_APPOINTMENT, sourceId: <appointmentId>, expectedSourceVersion: <appointment version>}`.
Rules (`ConsultationStartWriter.java:57-126`): idempotent per source for the owning doctor; rejects if the doctor already has an IN_PROGRESS consultation (`:83-86`, DB backstop `uq_consultation_doctor_active`); flips the appointment to IN_PROGRESS (`:94`); emits `CONSULTATION_ACTIVATED` (`:116-123`). Appointment rules: CONFIRMED, owned by the doctor, active reservation matching start/end, matching version (`AppointmentStartTransition.java:38-69`); subject snapshot complete and practice patients need a ready MRS patient (`ScheduledAppointmentConsultationSourceAdapter.java:190-229`).
**No time-window rule**: any CONFIRMED appointment can be started on any day. A waiting-room "call next" must therefore enforce "today, Africa/Tunis" itself. The patient chart already uses a Tunis "today" for its startable hint (`BE/patientchart/service/PatientChartService.java:145-158`).
Front: `ScheduledCareFacade` / consultation start path already exists (UNVERIFIED which method the calendar uses; to be located at build time).

### c2. Abort path with PATIENT_ABSENT
`POST /api/v1/doctor/consultations/{id}/abort` (`DoctorConsultationController.java:85-95`). `ConsultationAbortService.abortByDoctor` requires IN_PROGRESS (`ConsultationAbortService.java:58-60`, again `ConsultationAbortWriter.java:150-152`). PATIENT_ABSENT maps to appointment NO_SHOW and releases the reservation (`ConsultationAbortReason.java:19,40-42`; `ConsultationAbortWriter.java:249-258`). Only a `CONSULTATION_UPDATED` event is emitted; **no appointment event, no patient notification**.
Consequence: as it stands, recording "absent" requires first starting a consultation. That is not acceptable for the waiting room (it would create a consultation record for a patient who never came). A direct CONFIRMED → NO_SHOW transition is required (§f).

### c3. Calendar endpoints
| Endpoint | Guard | Use |
|---|---|---|
| `GET /api/v1/doctor/scheduled-care?from&to` (`DoctorScheduledCareController.java:39-45`) | DOCTOR | Agenda, max 62 days; `ScheduledCareItemResponse` has `appointmentId, version, status, subject.displayName, start, end, availableActions` but no patient id / practice-patient id (`ScheduledCareItemResponse.java:76-97`). Doctor `availableActions` has only CANCEL_APPOINTMENT (`ScheduledCareActionPolicy.java:103-110`). |
| `…/calendar-summary?from&to` (`:57-63`) | DOCTOR | Tunis date keys, max 42 days, counts only; statuses are a hard-coded list (`DoctorCalendarSummaryService.java:57-59`). |
| `…/day-slots?date` (`:66-71`) | DOCTOR | Slot states PAST/TAKEN/FREE, no patient data. |
| `GET /api/v1/appointments?from&to` (`AppointmentController.java:75-93`) | DOCTOR, PATIENT, **SECRETARY** | The only list a secretary can call; all statuses, raw instants (no Tunis-day parameter), `AppointmentResponse` has `patientName, status, practicePatientId, version`, no location. |
| `GET /api/v1/appointments/stats/today` (`:95-100`) | DOCTOR | Computes "today" in **UTC** (`AppointmentQueryService.java:36,98-99`): do not reuse (§h). |

Front calls: agenda `calendar-page.ts` → `scheduled-care-api.service.ts:24-30`; summary `calendar-summary.service.ts:76-83`; slots `calendar-day-slots.service.ts:27-32`.

### c4. Quick-booking drawer (walk-in)
`NG/features/doctor/calendar/quick-booking-drawer.{ts,html}` (selector `app-quick-booking-drawer`; inputs `open, preselectedStart, preselectedPracticeLocationId, preselectedPatientId, followUp`; outputs `openChange, appointmentCreated, …`). It can **create an unregistered practice patient inline** (`quick-booking-drawer.ts:358-385`, `POST /patients` with duplicate check) and book `POST /patients/{id}/appointments` (`:538-548`). Limits for walk-ins:
- It is slot-based (server-returned availability, 21 days). Date choices today/tomorrow/other. **No "book now / off-grid" input.**
- BE (`PracticePatientAppointmentWriter.create`): start must not be before now; interval must equal a generated grid slot at that location (`SlotGenerationService.java:156-168`); the doctor's schedule must open it. So a walk-in can take the **next free grid slot ≥ now**, never a custom time or an already-started slot, and not an occupied slot.
- Doctor only (calendar route is `doctorOnly`; `/api/v1/patients/**` is DOCTOR class-level, `PracticePatientController.java:37`). The secretary booking endpoint requires a registered `patientId` and a 4h-style rule (`BookableSlotPolicy.java:67-68`), so it **cannot** register a walk-in.

### c5. Real-time
- Backend: STOMP over SockJS at `/api/v1/ws` (`BE/config/WebSocketConfig.java:38-43`), auth by Bearer on CONNECT (`WebSocketAuthInterceptor.java:51-90`). Subscriptions to `/user/queue/{urgent-requests,appointments,scheduled-care,notifications}` need only `authenticated()` (`WebSocketMessageAuthorizationConfig.java:79-92`), so a secretary can subscribe but **receives nothing**: recipient roles are PATIENT and DOCTOR only (`ScheduledCareRecipientRole`).
- Scheduled-care events: PII-free invalidation envelope `{eventId, eventType, resourceType, resourceId, version, occurredAt}` ("clients must refetch", `ScheduledCareEventEnvelope.java:51-59`); written in-transaction to `scheduled_care_event_outbox` (`ScheduledCareEventWriter.java:19-33`), worker every 2 s → Redis channel → STOMP (`ScheduledCareRealtimeSubscriber.java:22-24`). **Adding an event type requires a Liquibase migration** to the CHECK constraints (`BEM/05-appointment/0508…`, re-created in 0512-0517). Redis is required; no fallback verified (**UNVERIFIED**).
- No event today on NO_SHOW or on a check-in.
- Frontend: `NG/core/realtime/realtime.service.ts` (SockJS+STOMP, fixed 5 s reconnect, `connectionEpoch`, health `live/stale/down`, `scheduledCareEvents$` passes unknown `eventType` through; `appointmentEvents$` **drops unknown event names**). `ScheduledCareFacade` (`scheduled-care.facade.ts:66-100`) reacts to **any** scheduled-care event: reloads home, bumps `projectionInvalidationEpoch`, resyncs on reconnect and tab visibility. The calendar re-fetches on that epoch (`calendar-page.ts:~650-662`) with a 120 s fallback poll when realtime is degraded. The secretary page uses none of this (loads once).
- "Facade invalidation": the front-end `projectionInvalidationEpoch` above; nothing equivalent in BE.

### c6. Notifications that could carry a delay message
- `NotificationType` (~62 constants). `NotificationService.toOutboxEntity` throws "Unknown notification type" if no `notification_templates` row exists (`NotificationService.java:139-141`), so a new type (e.g. a "doctor running late" one) = enum constant + template migration (pattern: `BEM/12-notification/1209-urgent-cabinet-notification-templates.yaml`). No CHECK on `type` found. Feasible; keep it free of health data.
- **Push**: `FcmDispatcher` (`BE/notification/dispatch/FcmDispatcher.java:47-79`) silently skips when Firebase is not configured (`:52-55`). `firebase-service-account.json` is absent in the repo and local logs say "FCM push disabled" (2026-11-14). **Production UNVERIFIED** (credential path may be injected at deploy; `application-prod.yaml` has no firebase entry). In-app inbox and `/user/queue/notifications` work regardless.
- Flutter: `firebase_core/firebase_messaging` present (`FL/pubspec.yaml:59-60`), init wrapped in try/catch (`FL/features/notifications/push/notification_push_coordinator.dart:34-62`), no `google-services.json` / `GoogleService-Info.plist` in the repo → push **UNVERIFIED** (could be injected at build). Unknown notification types do not throw: no destination, still listed (`notification_navigation_resolver.dart:79-80,109-120`; `notification_models.dart:122-141`).
- A delay message is out of the MVP; it is optional phase 2.

---

## d) Secretary

- Permissions (BE `DoctorStaffPermission.java:25-43`, mirrored NG `secretary-api.models.ts:9-18`): `VIEW_AGENDA, MANAGE_AGENDA, CREATE_APPOINTMENT, RESCHEDULE_APPOINTMENT, CANCEL_APPOINTMENT, VIEW_PATIENT_CONTACT`. Defaults: VIEW_AGENDA, CREATE_APPOINTMENT, VIEW_PATIENT_CONTACT (`:52-58`). **No check-in / arrival / queue permission.** `MANAGE_AGENDA` exists but is unused by secretary-reachable endpoints.
- Enforcement: `DoctorStaffAccessGuard.requirePermission` (`BE/secretary/access/DoctorStaffAccessGuard.java:47-64`), with a declarative allow-list `SecretaryEndpointPolicy.SECRETARY_REACHABLE` (`:123-132`) and explicit denial of clinical start/complete (`:146-147`). A secretary is bound to exactly one doctor (derived server side).
- Today a secretary can: list appointments, view detail, view slots, book (registered patient only), reschedule, cancel (§c3, c4). The front `secretary-agenda-page.ts` is a **single-day list**, no calendar, no realtime, no discreet mode, **browser-local date and UTC day bounds** (`:136-139,249-258`), unknown status shown as raw lower-cased text.
- Permissions persisted in `DoctorStaffMembership` / `BEM/15-clinic/1529-doctor-staff-memberships.yaml`: **UNVERIFIED** (not read), so whether a new permission needs a migration is unknown.

Gaps for a waiting room:
1. No check-in permission, endpoint, or state for a secretary.
2. No "today" read model for a secretary (only raw `from/to` list, all statuses, no queue state, no location).
3. No realtime delivery to a secretary (recipient role missing + outbox CHECKs).
4. Cannot register a walk-in (practice-patient creation is doctor-only).
5. Secretary route must not be `doctorOnly`; secretary nav needs the entry.
6. The two secretary-booking defects in §b2.

---

## e) Patient app (FL, read only)

- **No waiting / arrival / check-in screen for scheduled appointments.**
- **Correction on the route name:** `/clinic-request-waiting` does not exist in `FL/lib` or `FL/test` (grep). The real strings are `/urgent-cabinet-flow/request-waiting` (`FL/features/emergency/urgent_cabinet/urgent_cabinet_flow_routes.dart:10`, screen `urgent_cabinet_request_waiting_screen.dart`, built at `urgent_cabinet_flow_shell.dart:664-665`) and `/clinic-request` (`FL/main.dart:491-492` → `ClinicalFeatureUnavailableScreen`). The first is the patient waiting for a doctor to accept an urgent cabinet request: **confirmed, not a waiting room.**
- Doctor-side QR check-in files are a preview only ("Caméra non connectée"), for the urgent cabinet. `DoctorAppointmentStatus {scheduled, arrived, …}` in `doctor_demo_appointment.dart:1-7` is a demo type with no usages outside the demo file.
- **Unknown status string:** `ScheduledAppointmentStatus.parse` falls back to `unknown` and keeps the raw string (`FL/features/scheduled_care/domain/scheduled_care_models.dart:456-475`; `rawStatus` ~`:575-600`). No exception, no crash. Patient list chip shows "À vérifier" (`patient_scheduled_care_screen.dart:433-449`); detail shows "État du rendez-vous à vérifier" (`confirmed_scheduled_appointment_screen.dart:461-467`); doctor screens show "État indisponible (RAW)" (`doctor_agenda_screen.dart:738-770`). Actions come from the server `availableActions`, so cancel is unaffected. The list tabs (upcoming/past/cancelled) are server-side buckets (`patient_scheduled_care_models.dart:3-10`).
- **Compile blast radius of a new enum value:** 3 exhaustive switches without default: `doctor_agenda_screen.dart:738`, `doctor_appointment_detail_sheet.dart:470`, `confirmed_scheduled_appointment_screen.dart:461`. Behavioural gaps: `completed` checks at `confirmed_scheduled_appointment_screen.dart:56,250`, `confirmed` checks at `doctor_appointment_detail_sheet.dart:254`, `doctor_scheduled_care_models.dart:361`, `patient_booking_controller.dart:694`.
- `ScheduledCareResourceType.parse` **throws** on an unknown resource type (`patient_scheduled_care_models.dart:12-24`): never introduce a new resourceType for this feature (a new `eventType` is safe: maps to `unknown`, `scheduled_care_event.dart:90-105`).
- Legacy static appointment path (`patient_appointments/…`) is mock-only; reachability from production **UNVERIFIED** (the screen comment says no).
- With **Option B** no FL change is needed; with Option A, 3 compile fixes + labels + bucket mapping.

---

## f) Data-model options

### Option A: new appointment status (e.g. `ARRIVED`) on `appointments`
Pros: one source of truth; the existing agenda/realtime/DTO already carry `status`; patient could see "Arrivé".
Cons / blast radius:
- **Backend (must change):** CHECK `chk_appointments_status` (new changeset after 0519; `FollowUpPostgresIntegrationTest.java:~180` asserts PROPOSED only, robust); `AppointmentStatus`; `DoctorCalendarSummaryService.COUNTED_STATUSES` (`:57-59`); bucket CASE in `ScheduledCareReadRepository.java:256-261` (unlisted status → NULL bucket, row vanishes from patient history); `ScheduledCareActionPolicy.java:93,105`; `Appointment.start()` `:463` and `AppointmentStartTransition.java:65` (both require exactly CONFIRMED); `cancel/reschedule`, `ScheduledAppointmentCancellationWriter.java:162-163`, `requireLegacyDelegateLifecycle`; `AppointmentOccupancy.occupiesTime` (`:19-20`); `todayStats` (`:104-114`); raw SQL lists `DoctorTimeReservationRepository.java:80,107`, `PracticePatientOperationalStatusReader.java:77`, `AppointmentRepository.java:108,115,121,127` (reminders/overlap), `DoctorOperationalEligibilityEvaluator.java:37`, `PatientChartService.java:150,156`; trigger `p403c` busy-convergence (IN_PROGRESS only); unique index `idx_appointments_confirmed_slot` (CONFIRMED only: ARRIVED leaves it, double-booking risk).
- **Tests to update:** `DoctorCalendarSummaryServiceTest.java:231-232` and `DoctorCalendarSummaryPostgresIntegrationTest.java:231-232` (`containsExactly` on the 6-status set); about 13 more reference the enum without asserting the full set (e.g. `ConsultationAbortWriterTest`, `ScheduledCareReadModelPostgresIntegrationTest`).
- **Calendar colours (NG):** compile breaks at `shared/ui/appointment-status.ts:38`, `calendar-event.adapter.ts:107,303`, `calendar-presentation.ts:65` (+ `calendar-month.model.ts:24,36` if a new dot kind); silent: `calendarStateOf` → neutral "Rendez-vous", **unknown status is not drawn on the week grid** (`calendar-event.adapter.ts:323-332,514-516`) and gets no month dot. So adding ARRIVED hides the appointment from the doctor's own calendar until mapped.
- **Secretary:** `secretary-agenda-page.ts:219-221` enables actions on CONFIRMED only → arrived patients would lose reschedule/cancel (arguably desired); `statusTone` default.
- **Patient app:** no crash, shows "À vérifier"; 3 compile points; server bucket decides visibility.
- **Reports:** no admin appointment statistics found; only `todayStats` and the calendar summary.
- Realtime: still needs a new event (and the outbox CHECK migration).
- Risk summary: high, ~15 backend sites, 3 FL, ≥4 NG, 2 test files, 2-3 migrations, touches the booking lock.

### Option B: separate check-in record owned by the scheduled-care module (appointments untouched)
Shape (proposal): table `appointment_check_ins(appointment_id PK/unique, doctor_id, arrived_at timestamptz, arrived_by_role, arrived_by_user_id, source ENUM(DOCTOR, SECRETARY), absent_marked_at null, version)`; queue state **derived**, not stored twice: `EXPECTED` (CONFIRMED, no check-in), `ARRIVED` (CONFIRMED + check-in), `IN_CONSULTATION` (appointment IN_PROGRESS), `DONE` (COMPLETED), `ABSENT` (NO_SHOW), cancelled hidden. Queue order = `arrived_at` (FIFO) unless decided otherwise.
Pros: appointment lifecycle, constraints, patient DTOs, calendar colours, Flutter, reminders, unique slot index and all existing tests stay untouched; the waiting-room state is a read model joined on appointment; easy to feature-flag and to roll back; walk-in and "arrival time" fit naturally.
Cons: two tables to join (a single query on `doctor_id + today`, indexed by `idx_appointments_doctor_start`); the calendar does not show "Arrivé" unless an overlay is added later; the new event type still needs the outbox CHECK migration; the check-in must be kept consistent if the appointment is cancelled/rescheduled (cancel ⇒ ignore; reschedule ⇒ delete check-in or reject while checked-in).
Blast radius: new module code + 1-2 migrations; patient app 0; calendar colours 0 (optional later); secretary: new permission + new endpoints only; reports 0; existing tests 0 (plus new tests).

### "Marquer absent" before a consultation
- **Option A:** needs a new `ARRIVED/CONFIRMED → NO_SHOW` transition anyway (abort path needs IN_PROGRESS, §c2).
- **Option B:** add **one** domain method `Appointment.markNoShow()` (CONFIRMED → NO_SHOW; no new status; value already allowed by the CHECK), executed by a new endpoint that (1) locks the appointment with version check, (2) requires the slot to have started (server rule), (3) releases the reservation with reason NO_SHOW (as the abort path does, `ConsultationAbortWriter.java:255-258`), (4) writes an audit row and a realtime event. Needs a confirmation dialog on the front (the demo already has one). Note: for secretary-booked rows without a reservation (§b2) the release step must tolerate `reservation_id = null`. If the patient has arrived (check-in exists) absent is refused; the user "removes the arrival" instead. Patient notification on NO_SHOW: none exists today; optional.
- NO_SHOW is already understood by every client (BE enum, NG `AppointmentStatus`, FL `noShow`, calendar colours), so this is the **cheapest status change**.

**Recommendation: Option B + the single CONFIRMED→NO_SHOW transition.**

---

## g) Privacy

- Existing "Mode discret": `NG/features/doctor/calendar/calendar-preferences.store.ts` (`discreet` signal, localStorage key `oc.calendar.discreet`, boolean only, survives logout) and pure helpers in `calendar-privacy.ts`: `patientLabel(displayName, discreet)` → full name or initials (e.g. "K. M."), "Patient" if empty; `eventAriaLabel` omits the name. Applied in calendar day/search/detail/FullCalendar titles (`calendar-page.ts:~294-307`). No pipe/directive; functions are pure and reusable by import or after a move to `shared/`. The secretary page uses `patientName ?? 'Patient'` with no discreet mode.
- Recommendation for the waiting-room screen (doctor/secretary working screen, not a public display): show **first name + initial of last name or initials in discreet mode** via `patientLabel` and the same preference store (rename the key/store to a shared one at build time). Show only: arrival time, waiting minutes, appointment time, type. **Do not show** phone, insurance number, address, birth date (the demo panel shows all of them: remove) or any clinical data. A public/hall display would need ticket numbers; out of scope for the MVP.
- Realtime events stay PII-free (existing envelope is); the queue read endpoint is authenticated and scoped server-side to the doctor (or the secretary's single delegating doctor). `VIEW_PATIENT_CONTACT` must gate any contact data for the secretary; the waiting room does not need it.
- New endpoints touching health-adjacent data (presence) deserve a quick `omnicare-security-review` pass at DESIGN (IDOR on `appointmentId`, secretary scoping).

---

## h) Time zone

- BE: `BookableSlotPolicy.SCHEDULING_ZONE = Africa/Tunis` (`BE/appointment/service/BookableSlotPolicy.java:18`; `localDate` `:39-41`, `toInstant` `:43-45`). Calendar summary, day slots and the agenda SQL (`ScheduledCareReadRepository.java:88`) use it. Hibernate zone is UTC, instants are `timestamptz`.
- **Do not reuse** `AppointmentQueryService.todayStats` (UTC day, off by one hour, `:36,98-99`) nor `SecretaryAppointmentService` UTC date formatting (`:45-46`). `PatientChartService.CLINIC_ZONE` (`:54,145`) is correct.
- NG: all "today" and clock-time logic must go through `NG/features/doctor/calendar/calendar-time.ts` (`TUNIS_TIME_ZONE`, `tunisToday`, `tunisDayKey`, `tunisDayBounds`, `tunisInstant`, `formatTunisTime`; file header forbids browser-zone calls). Waiting minutes = `now − arrived_at` computed on instants (server `arrivedAt` timestamp; client `Date.now()`), never from `HH:mm` strings as the demo does. Prefer a server-provided `serverNow` in the queue response to avoid client clock skew.
- The secretary page currently uses browser-local dates and UTC bounds: must move to the Tunis helpers when the waiting room is added there.

---

## Path to deliver G-8

Done criteria are to be fixed in decision 2; proposed below.

### 1. Inspection (this document): DONE
Open items to close at the start of decision/design (cheap): runtime test of secretary-booked start/cancel (§b2), persistence of secretary permissions (§d), prod Firebase and Redis (§c5, c6).

### 2. Decide the feature and scope: needs the 5 decisions below
Proposed MVP scope: today's queue for one doctor, arrival by doctor or secretary, FIFO by arrival, call next = start consultation, mark absent with confirmation, walk-in via next free slot, realtime sync, Mode discret, Africa/Tunis. Out: delay push messages, patient-side status, public display, multi-location, analytics.
Proposed "done when": a secretary marks arrival on their device and the doctor's screen updates within a few seconds without reload; the doctor calls the next patient and lands in the consultation; absent frees the slot and shows in the calendar as NO_SHOW; all day logic verified at the midnight Tunis boundary; flag `waitingRoom` flipped only after VERIFY.

### 3. Design (UI/UX agent)
Inputs: §a4 reusable ideas. Deliver: queue screen (doctor), reduced secretary variant, arrival action, call-next, absent confirmation, walk-in sheet, empty/loading/degraded-realtime states, Mode discret rendering, mobile width. Remove from the demo: phones/insurance/addresses, CALLED/MISSED_CALL/LEFT, two cabinets. Run `omnicare-security-review` on the data flow.

### 4. Build (suggested order, each with its own test gate)
1. **BE**: migration `appointment_check_ins` + `Appointment.markNoShow()` (reuse existing NO_SHOW value) + secretary permission (e.g. `MANAGE_CHECK_IN`; check whether persisted permissions need a migration) + `SecretaryEndpointPolicy` entries.
2. **BE endpoints** (new, scheduled-care module, Tunis "today" via `BookableSlotPolicy`): `GET queue/today` (doctor and secretary, scoped server-side, includes `serverNow`), `POST …/appointments/{id}/arrival` (idempotent), `DELETE …/arrival` (undo), `POST …/appointments/{id}/no-show`. "Call next" reuses `POST /doctor/consultations/start` with the appointment version and a server-side "today" check.
3. **BE realtime**: new `eventType` values (e.g. `APPOINTMENT_ARRIVED`, `APPOINTMENT_NO_SHOW`) + outbox CHECK migration; add `SECRETARY` as recipient (delegating doctor's secretary); keep payload PII-free.
4. **BE tests**: unit + Postgres integration (never against the dev DB; see the memory note on `-Dtest` and `!**/*IntegrationTest`), security WebMvc tests for roles and IDOR, midnight-boundary tests.
5. **NG**: shared `waiting-room` data source (API, no store mock), page using `ScheduledCareFacade` invalidation + 120 s degraded poll, `patientLabel` + discreet store, secretary route without `doctorOnly` + nav entry, `calendar-time.ts` everywhere; delete the orphan `waiting-room-page.ts`; keep the static demo working (its own build config) or retire the store coupling.
6. **Walk-in**: MVP = open the quick-booking drawer on the next free slot and check the patient in immediately (doctor only); secretary walk-in deferred (needs a secretary patient-creation capability, a separate decision).
7. **VERIFY**: end-to-end doctor + secretary sessions, degraded realtime, midnight Tunis, role/IDOR matrix; then flip `DOCTOR_FEATURES.waitingRoom` and remove the "non disponible" route data.
8. **Optional phase 2**: "doctor running late" notification type + template (needs prod Firebase confirmed); patient-side "Arrivé" display (Option B needs a patient DTO addition, FL is safe on unknown values).

---

## Decisions needed (max 5)

1. **Data model.** Recommendation: **Option B** (separate check-in record, derived queue state) **plus** a new `CONFIRMED → NO_SHOW` transition (no new status). Reason: ~25 touch points avoided for A.
2. **Queue order.** Recommendation: **FIFO by arrival time**, with the appointment time shown and late/early visible; manual "call this one" allowed for the doctor. (The demo sorts by appointment time with walk-ins last.)
3. **Secretary rights.** Recommendation: add a dedicated permission (`MANAGE_CHECK_IN`, default ON for new secretaries) allowing arrival, undo and absent; **"call next" remains doctor-only** (starting a consultation is clinical and explicitly denied to secretaries).
4. **Walk-in scope.** Recommendation: MVP = doctor registers/selects a practice patient and books the **next free grid slot ≥ now**, then checks them in; no off-grid or double-booked walk-ins, no secretary walk-in. A true appointment-less walk-in needs a new consultation source type (UNVERIFIED whether others exist) and is a later phase.
5. **Absent rule and fixes first.** Recommendation: allow "Marquer absent" only once the slot start has passed, with confirmation, releasing the slot, no patient notification in the MVP; and **before build**, confirm and fix the two secretary-booking defects (§b2), otherwise "call next" and "absent" will fail on secretary-booked appointments.
