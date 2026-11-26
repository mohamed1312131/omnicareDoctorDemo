# G-9 A1: doctor dashboard bell on the upgraded backend

Date: 2026-11-18 · Repo: OmniCare-FrontEnd (current branch, no git commands) · Inputs (read-only): backend `G9-B2a-templates.md`, `G9-B2d-read-all-upto.md`, `NotificationCenterController`, `NotificationPayloadPolicy`, `NotificationType` + the 75-type catalogue (`OmniCare-App/docs/reports/G9/G9-U1-components.md` §7.1), every producer's `NotificationRequest` recipient.

**Status:** done; behaviour only, no redesign.
- Same look: the template only gains one line, the French message inside the existing panel, in the existing `notification-panel__empty` style.
- No new library, page or route.
- Not touched: consultation, calendar, waiting room, secretary, the backend.

Checks:
- **Notification specs: 67/67 passed** (7 files).
- Full suite: **1884 passed, 30 failed**, all 30 in 8 files of other goals (F-6). None of those files imports a file changed here.
- `ng build --configuration production`: OK. Its two budget warnings are not from this change.
- `check:ui-boundaries`, `check:production-boundary`, Prettier on the changed files: pass.

## 1. Plan: professional types → dashboard page

The bell lives in `doctor-shell.ts/html` (Angular, popover panel). A professional (role DOCTOR) gets these types; the secretary has no bell. Ids are only those in the backend `ROUTE_KEYS`.

| Type sent to the doctor | Page | Id used | Page exists | Click result today |
|---|---|---|---|---|
| DOCTOR_BOOKING_REQUEST_CREATED | « Demandes » `/doctor/requests?requestId=` | `request_id` | yes | opens the request |
| DOCTOR_BOOKING_REQUEST_CANCELLED_BY_PATIENT | same | `request_id` | yes | opens the request |
| DOCTOR_BOOKING_PROPOSAL_DECLINED | same | `request_id` | yes | opens the request |
| DOCTOR_BOOKING_PROPOSAL_EXPIRED | same | `request_id` (allowed) | yes | **message**: the producer sends `requestId`, so no id arrives (F-2) |
| DOCTOR_BOOKING_PROPOSAL_ACCEPTED | « Calendrier » `/doctor/calendar?appointmentId=` | `appointment_id` | yes | opens the appointment |
| APPOINTMENT_CANCELLED_BY_PATIENT | same | `appointment_id` | yes | opens the appointment |
| APPOINTMENT_REMINDER_PROFESSIONAL_1H | — | none (`appointment_id` stripped) | — | message (F-3) |
| FOLLOW_UP_ACCEPTED, _DECLINED, _EXPIRED | — | none (`appointment_id` stripped) | — | message (F-3) |
| URGENT_CABINET_REQUEST_TARGETED, URGENT_CABINET_COMMITMENT_WITHDRAWN | none: the dashboard has no urgent-cabinet page | `request_id` + `destination` | no | message (F-4) |
| Older urgent flow: URGENT_REQUEST_OFFER, _OFFER_EXPIRED, _CANCELLED_ENROUTE, URGENT_PATIENT_SELECTED_YOU | (`/doctor/urgent-requests`, hidden from the menu) | none | — | message |
| Any other type (patient, admin, unknown), a missing id or an id that is not a UUID | — | — | — | message |

« Message » = the notification list stays open and shows « Cette destination n’est pas disponible. ».

Patient-only types that the old table also routed (APPOINTMENT_CONFIRMED, APPOINTMENT_CANCELLED_BY_PROFESSIONAL, DOCTOR_BOOKING_TIME_PROPOSED, _REQUEST_DECLINED, _REQUEST_EXPIRED) are no longer in it: no producer sends them to a doctor.

## 2. What was built

| Item | File | What |
|---|---|---|
| table | `features/doctor/doctor-notification-routes.ts` (new, pure) | `PROFESSIONAL_NOTIFICATION_ROUTES` (the table above, a `Map`, so `constructor` / `__proto__` are unknown types), `notificationTarget`: the id must be a UUID string, and the URL is built only from the router command and that id. Also `newestCreatedAt` / `compareCreatedAt` (sub-millisecond safe). |
| state | `features/doctor/doctor-notification-center.ts` (new) | `DoctorNotificationCenter`, provided by the shell. It holds the count, list, panel and message. The shell keeps its signal names, so the template is unchanged. |
| a) texts | `doctor-shell.html` | `{{ item.titleFr }}` / `{{ item.bodyFr }}` only, by interpolation. No `pushTitleFr`/`pushBodyFr`, no `innerHTML`, no `bypassSecurityTrust`. |
| b) click | center `open()` | 1. Marks read at once (on screen + `POST /{id}/read`).<br>2. Then opens the page from the table.<br>3. Otherwise keeps (or opens) the panel and shows the message.<br>A failed read puts the item back to unread and reloads the count. |
| c) count | center + shell | Always from `GET /unread-count` (the newest answer wins). Reloaded:<br>• on app load<br>• when the tab becomes visible again<br>• after a read (success or failure)<br>• after read-all (success or failure)<br>• when the panel closes (popover or close button)<br>• on the existing realtime event and on reconnection, both kept.<br>The reconnection `effect` now runs its work `untracked` (before, it also tracked the panel state). |
| d) read-all | `doctor-notification-api.service.ts`, center | `POST /read-all` with `{ "upTo": <createdAt of the newest loaded notification, sent back unchanged with its microseconds> }`. With nothing loaded: nothing is sent. After success, only the loaded items with `createdAt ≤ upTo` turn read, so one that arrived meanwhile stays unread. |
| e) preferences | `settings/notification-preference-errors.ts` (new, pure), `notification-settings-section.ts/html` | A failed `PUT /preferences/{category}` is shown in French next to its field. The server text is never shown. See the table below. |

Preference errors:

| Server answer | Where | Text | Draft |
|---|---|---|---|
| 422 `NOTIFICATION_PREFERENCE_LOCKED` | under « Notifications push » | « Les notifications de cette catégorie ne peuvent pas être désactivées. » (same as the server) | kept |
| 400 `NOTIFICATION_CATEGORY_UNKNOWN` | under the category | « Catégorie de notification inconnue. » (same as the server) | kept |
| 400 on the body (`dndStart`/`dndEnd`/`body`) with « Ne pas déranger » on | under the hours | « Les heures indiquées ne sont pas valides. » | kept |
| other 400 / 422 | under the category | « Les modifications n’ont pas été enregistrées. Vérifiez les informations et réessayez. » | kept |
| network, 5xx, anything else | under the category | « Les modifications n'ont pas été enregistrées. » (as before) | restored, as before |

The draft is kept on a 400 / 422 so the field the message points at stays on screen (otherwise turning « Ne pas déranger » back off would hide the hours and their message).

## 3. Tests

| Test file | Covers | Result |
|---|---|---|
| `notification-navigation.spec.ts` (rewritten) | **The click table:**<br>• it lists exactly the plan's professional types, and each one is in the 75-type catalogue<br>• each routed type with its id; the wrong id, `{}` or `null` → no page<br>• every « no page » type, even with all ids<br>• **of all 75 catalogue types, only the 6 routed ones open a page**<br>• patient types never route<br>• **unknown** (also `constructor`, `__proto__`)<br>• **missing / invalid id** (`''`, spaces, `request-1`, `../admin`, `uuid?x=1`, number, boolean, object)<br>**`newestCreatedAt`:** keeps microseconds exactly; null when empty; works across offsets | **24/24** |
| `doctor-notification-center.spec.ts` (new) | **Count:**<br>• from unread-count<br>• tab visible<br>• realtime (+ list reload when open)<br>• panel close, both ways<br>• after a read, and after a failed read (item restored)<br>• after read-all (also on failure)<br>• only the newest answer is applied<br>**Click:** read sent **before** navigation; request → « Demandes », appointment → « Calendrier »; no second read for a read item; **unknown / missing id / invalid id / no page → list stays open with « Cette destination n’est pas disponible. »**, still marked read; the message clears on close<br>**Read-all:** sends `upTo` = the newest `createdAt` unchanged; nothing loaded → no call; **a notification that arrives meanwhile stays unread** | **18/18** |
| `doctor-shell-notifications.spec.ts` (new, renders the real shell and panel) | • **a title `<b>Alerte</b> <img onerror>` shows as text**, with no `b`/`i`/`img` element<br>• push texts never appear<br>• a click with no page shows the French message in the panel and the item turns read | **3/3** |
| `doctor-notification-api.service.spec.ts` (updated) | read-all body is exactly `{ "upTo": "2026-11-17T08:30:00.123456Z" }` | **4/4** |
| `notification-preference-errors.spec.ts` (new) | 422 locked → push field; 400 unknown category; 400 body → hours (or the category if quiet hours are off); other 400/422 → French text, never the server's; network/5xx → generic and restore | **5/5** |
| `notification-settings-section.spec.ts` (+2, 1 updated) | **422 shown in French right under the push switch**, draft kept; **400 shown under the hours**, no English text on screen | **11/11** |
| `notification-preference-api.service.spec.ts` (unchanged) | regression | **2/2** |

The full suite needs a temporary tsconfig that leaves out `secretary/team/team-page.spec.ts`, because that file doesn't compile (F-6). It was deleted after the run.

## 4. Findings (please decide)

- **F-1 (backend): the unread count does not exclude expired notifications.**
  - `GET /unread-count` is `countByRecipientUserIdAndReadAtIsNull`, with no `expires_at` filter; the list doesn't filter them either.
  - The prompt says the server already excludes them. The bell shows the server count as is (no client math), so it will be right once the backend filters.
  - Clicking an expired notification is not covered by this prompt, so it is handled like any other.
- **F-2 (backend): DOCTOR_BOOKING_PROPOSAL_EXPIRED arrives without an id.** `BookingRequestExpiryService` sends `requestId` (camelCase); the policy allows only `request_id` and drops it. The dashboard is ready: once the backend sends `request_id`, it opens the request with no front-end change.
- **F-3 (backend + CTO): APPOINTMENT_REMINDER_PROFESSIONAL_1H and FOLLOW_UP_ACCEPTED/_DECLINED/_EXPIRED.** The producers send `appointment_id`, but `ROUTE_KEYS` strips it. Should they open the calendar once B2e allows the id? I did not choose; today they show the message.
- **F-4 (CTO): urgent-cabinet requests.** TARGETED is time-critical, but the dashboard has no page that opens an urgent-cabinet request (`/doctor/urgent-requests` is the older offer queue, keyed by offer id). Today it shows the message.
- **F-5 (target pages, not changed): a second click on the same page.** « Demandes » and « Calendrier » read `requestId` / `appointmentId` once, at first render (`afterNextRender`). If the doctor is already on that page and clicks a notification for it, the URL changes but the detail panel does not open. The fix belongs to those pages (the calendar is owned by another goal), so I stopped there.
- **F-6 (other goals): the full test run is red before this change.**
  - `secretary/team/team-page.spec.ts` doesn't compile (`submitInvite` no longer exists on `TeamPage`), so `npx ng test` stops at build for everyone.
  - `settings/settings-page.spec.ts` « uses only current production tabs… » expects 6 tabs; the page now has 8 (« Documents », « Équipe »). Both files are unchanged since 2026-11-12, and both are outside this task.

## 5. Manual test steps for the CTO

Local backend, one doctor and one patient.

1. **Count on load.** As the doctor, with 2 unread notifications, open the dashboard: the bell shows **2**.
2. **Open a request.** As the patient, book with the doctor. On the dashboard (without reloading), the bell becomes **3**. Open the bell and click « Nouvelle demande de rendez-vous »:
   - the panel closes
   - « Demandes » opens with that request's detail
   - the bell shows **2**
3. **Open an appointment.** As the patient, cancel a confirmed appointment. Click « Rendez-vous annulé » in the bell: « Calendrier » opens on that appointment.
4. **No destination.** Click a « Rappel » or « Rendez-vous de contrôle accepté » notification. The list stays open and shows « Cette destination n’est pas disponible. ». The item turns read and the count drops by 1. Close the panel: the message is gone.
5. **Plain text.** On a dev database, set the `title_fr` of one of the doctor's notifications to `<b>Test</b>`. In the bell it shows `<b>Test</b>` literally, not in bold.
6. **Tab visible again.** Leave the tab, have the patient book again, come back: the bell updates without a reload.
7. **Read-all keeps what arrived meanwhile.**
   1. In DevTools → Network → « Request blocking », block `*/ws*`, so realtime can't reload the list, then reload the page.
   2. Open the bell (some unread).
   3. Have the patient book once more. Don't touch the dashboard.
   4. Click « Tout marquer comme lu ». The request body (Network tab) is `{"upTo":"…"}` with the newest `createdAt` shown.
   5. Close and reopen the bell: the bell shows **1**, and the new request is the only unread item.
   6. Remove the block.
8. **Preferences.** « Paramètres » → « Notifications » → « Rendez-vous »: turn « Notifications push » off and click « Enregistrer ». Under the switch: « Les notifications de cette catégorie ne peuvent pas être désactivées. » The switch stays off until you turn it back on.
9. **Second click on the same page (F-5).** On « Demandes », click another request notification: the URL changes but the detail panel doesn't open. Expected for now.

Send back: the step 7 request body and the bell number, and a screenshot of steps 4 and 8.

## Path to deliver G-9

1. **Backend fixes from this step:** F-1 (expired out of the count and list), F-2 (`request_id` on PROPOSAL_EXPIRED), and F-3 (B2e ids) with your decision on the calendar.
2. **Target pages (F-5):** « Demandes » and « Calendrier » react to a new `requestId` / `appointmentId` while open, done by their owners.
3. **CTO decisions:** F-3, and F-4 (where an urgent-cabinet notification opens in the dashboard).
4. **Test suite (F-6):** the secretary and settings owners fix their two specs, so `npx ng test` is green for everyone.
5. **App side (in progress elsewhere):** U2b (settings, home bell, navigator), B2a-app push texts, Firebase / APNs ops.
6. **P2 hardening:** read / read-all realtime events (a second tab updates at once), cursor paging, retention.
7. **VERIFY:** your single end-to-end test (Flutter + Angular + backend, local and Railway dev), with the app matching canvas round 2.

---

## A1-fix: F-3 and F-5 (CTO-approved, 2026-11-18)

**Status:** done on the dashboard side. The backend part of F-3 is not there yet (see A1-fix-1).
- Notification specs + both pages' specs: **82/82 passed** (10 files).
- `ng build --configuration production`, `check:ui-boundaries`, `check:production-boundary`: pass.
- Not changed: anything else on « Demandes » or « Calendrier », the look, the backend.

### Inputs

- **`OmniCare-BackEnd/docs/reports/G9/G9-B2f-a1-fixes.md` does not exist** (checked 2026-11-18 01:00). The only new backend report is `G9-B2e-route-keys.md`, which I read instead. The work below doesn't depend on B2f: the prompt fixes the rows and the id key.
- **What the backend does today** (read-only, `NotificationPayloadPolicy.ROUTE_KEYS`):
  - APPOINTMENT_REMINDER_PROFESSIONAL_1H and FOLLOW_UP_ACCEPTED / _DECLINED / _EXPIRED are **still not** in `ROUTE_KEYS`. B2e lists them as "unchanged".
  - So their `appointment_id` is still stripped. Until the backend adds them, these 4 types still show « Cette destination n’est pas disponible. ». The dashboard needs no further change once it does.
- F-2 looks fixed in the backend code: `BookingRequestExpiryService` now sends `request_id` to the doctor. I did not test this.

### Plan

| Item | Before | After |
|---|---|---|
| Table (`doctor-notification-routes.ts`) | the 4 types → `null` (message) | the 4 types → « Calendrier » `/doctor/calendar?appointmentId=` with `appointment_id`, UUID only, like the other rows |
| « Demandes », `requests/requests-page.ts:69-72` | `afterNextRender` → `route?.snapshot.queryParamMap.get('requestId')` → `requestPanel().openWith(id)`, **once** | same `afterNextRender`, then `route?.queryParamMap` → `requestId` → `distinctUntilChanged` → `openWith` when it isn't empty, until the page is destroyed |
| « Calendrier », `calendar/calendar-page.ts:663-666` | the same with `appointmentId` → `appointmentPanel().openWith(id)`, once | the same change with `appointmentId` |

Why this is safe:
- `queryParamMap` emits the current value first, so first load behaves as before.
- Neither page writes these params, so there is no loop.
- `ActivatedRoute` stays optional, as the existing specs rely on.
- Only those lines changed on each page. Prettier reports other formatting differences in `calendar-page.ts`, outside these lines; I left them alone.

### Tests

| Test file | Covers | Result |
|---|---|---|
| `notification-navigation.spec.ts` (updated) | **The 4 types:**<br>• with a UUID `appointment_id` → « Calendrier »<br>• `''`, `rendez-vous-1`, `uuid&x=1` or a number → no page<br>• no id (today's backend) → message<br>Catalogue check: **10** of the 75 types now open a page. The other professional types still don't. | **28/28** |
| `requests/requests-page.deep-link.spec.ts` (new, renders the page) | • **first load opens the request**<br>• **a second `requestId` while open opens it**<br>• no id → nothing, then a later id opens<br>• another query change with the same id doesn't reopen<br>• nothing after the page is destroyed | **5/5** |
| `calendar/calendar-page.deep-link.spec.ts` (new, renders the page) | the same 5 cases with `appointmentId` | **5/5** |
| A1 notification specs + `requests-page.spec.ts` | regression | green |

**Runs:**
- These 10 files: **82/82**.
- With every `calendar/*.spec.ts` included: 721 passed, 6 failed.
  - The 6 are the calendar failures already listed in A1 F-6, before this change: day « + Ajouter », month « + Rendez-vous », the 2 « CAL-T Africa/Tunis » week tests, the date picker, and search « marks follow-ups ».
  - They are not about the `appointmentId` deep link.
- `secretary/team/team-page.spec.ts` is still broken by another goal. As in A1, it was left out through a temporary tsconfig, deleted after the run.

### Findings (please decide)

- **A1-fix-1 (backend):** add APPOINTMENT_REMINDER_PROFESSIONAL_1H and FOLLOW_UP_ACCEPTED / _DECLINED / _EXPIRED to `ROUTE_KEYS` (`appointment_id`). That is B2e §7 item 2, now approved here. Until then the 4 types show the message.
- **A1-fix-2 (not covered, not chosen): the same id again.** Suppose the doctor opens a request from the bell, closes its panel, then clicks another notification for **the same** request. The URL doesn't change, so the router does nothing and the panel doesn't reopen. A different id always works.
  - Fixing it needs a decision on how the shell navigates, for example a router option or a one-time marker in the URL.
  - Today the doctor can open it from the page's list.

### Manual test steps for the CTO (A1-fix)

Local backend with A1-fix-1 in place for steps 3–4. Steps 1–2 work today.

1. **« Demandes », second click.**
   1. As the patient, send 2 booking requests.
   2. In the bell, click the first: « Demandes » opens its detail.
   3. Without leaving the page, open the bell and click the second: the detail switches to the second request.
2. **« Calendrier », second click.**
   1. Have the patient cancel 2 appointments.
   2. Click the first in the bell: « Calendrier » opens it.
   3. Click the second: its detail opens on the same page.
3. **1 h reminder.** Create a confirmed appointment starting in about 50 min. After the next sweep (10 min), click « Rendez-vous demain » in the bell: « Calendrier » opens that appointment.
4. **Follow-up results.** Propose a follow-up to the patient. Have them accept (or decline, or let it expire). Clicking the notification opens that appointment in « Calendrier ».
5. **Before the backend change:** the 4 types still show « Cette destination n’est pas disponible. » and turn read.
6. **Same id again (A1-fix-2):** close the detail and click the same notification again. Nothing reopens. This is expected for now.

Send back: screenshots of steps 1.3 and 2.3, and the result of step 3 (or 5 if the backend hasn't changed yet).

### Path to deliver G-9 (updated)

1. **Backend:** A1-fix-1 (4 route keys), then F-1 (expired notifications excluded from the count and list).
2. **CTO decisions:** A1-fix-2 (same id again) and F-4 (urgent-cabinet destination).
3. **Test suite (F-6):** the secretary and calendar owners fix their failing specs, so `npx ng test` is green for everyone.
4. **App side (in progress elsewhere):** U2b, B2a-app push texts, Firebase / APNs ops.
5. **P2 hardening:** read / read-all realtime events, cursor paging, retention.
6. **VERIFY:** your single end-to-end test (Flutter + Angular + backend, local and Railway dev), with the app matching canvas round 2.
