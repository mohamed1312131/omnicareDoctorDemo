# G8-1b: CONTRACT v1.1 applied (addendum, same branch)

| Change | What was done |
|---|---|
| 1. `done[].version`; `no-show/undo` body `{version}` | `WaitingRoomDoneEntry.version`; `undoNoShow(appointmentId, version, key)` always sends `{version}` (the empty-body workaround is gone). |
| 2. check-in body `{practiceLocationId, version}` | `checkIn(appointmentId, practiceLocationId, version, key)`; the version comes from `expected[]`. The idempotency key identity now includes the version. |
| 3. Settings limits | Client checks: warning 5–120, alert > warning and ≤ 240 (messages in French); the server's 400 `WAITING_ROOM_SETTINGS_INVALID` has its own French message. Inputs carry `min`/`max`. Last-write-wins, no version. |
| 4. Realtime | Already matched on `eventType === 'WAITING_ROOM_CHANGED'` and refetched whatever the payload; the specs already use `resourceType: APPOINTMENT`. No code change. |
| Menu badge (your decision) | The last practice the doctor opened is remembered in `localStorage`, per user (`oc.waitingRoom.practice.<userId>`, one id only). The badge calls `/today` with it; **no remembered practice = no badge and no call**. The page writes it after each successful load. |
| Walk-in search in Mode discret (your decision) | Full names kept; the phone is masked except its last 2 digits (`+••• •• ••• •56`). |
| Mock | Check-in and undo check the version (stale → 409), the absence bumps the appointment version, `done` carries it, settings limits are enforced (400). |

Tests: waiting-room + calendar specs (28 files) now 744 tests (was 731), all passing on the machine zone, America/New_York, Asia/Tokyo and UTC. New: badge store spec (no practice → no badge, practice used, event filter, per user), phone mask, settings bounds, server settings error, walk-in discreet, practice remembered, version in bodies. Secretary specs and the unrelated red tests (§5 below) were not touched. The §4 gaps 1, 2 and 5 and decisions 3 and 4 below are now closed.

---

# G8-1: Waiting room, frontend (Phase 1)

Branch `feat/g8-waiting-room` (created from `Development`). Nothing is committed. Frontend only: built against API CONTRACT v1 with a dev-only mock. The contract was not changed; where it falls short, this report says so (§4).

## 1. Plan that was followed
Read first: the inspection `docs/inspections/2026-11-14-G8-waiting-room.md`, `calendar-time.ts`, `calendar-privacy.ts`, `calendar-preferences.store.ts`, `calendar-summary.service.ts`, `calendar-detail-panel`, `ScheduledCareFacade`, `ActiveConsultationStore`, the realtime service, the `/doctor/waiting-room` route and the `waitingRoom` flag, the settings page, the sidebar and the shell.
Approach: one folder `features/doctor/waiting-room/` (models, API, store, page, two drawers, settings section, mock, fixtures), small edits elsewhere only for item k, and specs per piece, run under forced zones.

## 2. What was built

### 2.1 Folder `src/app/features/doctor/waiting-room/`
| File | Role |
|---|---|
| `waiting-room.models.ts` | Typed contract (today, queue/expected/done entries, KPIs, walk-in, error codes, event name). |
| `waiting-room-api.ts` | Abstract `WaitingRoomApi` + `WaitingRoomHttpApi`: every endpoint of the contract, `Idempotency-Key` on every command, `{version}` bodies, walk-in 409 DAY_FULL turned into an outcome. |
| `waiting-room-api.token.ts` | `WAITING_ROOM_API`: HTTP, or the mock when the runtime switch is on. |
| `waiting-room-mock.api.ts` | Dev-only in-memory backend stand-in (plays order, waits, levels, KPIs, no-show, undo, walk-in, DAY_FULL). Switch: `window.__OMNICARE_CONFIG__ = { …, waitingRoomMock: true }` (exactly `true`; off by default, never set in a committed environment). |
| `testing/waiting-room.fixtures.ts` | Contract fixtures (populated day, start of day), invented people, times relative to a given `now`. |
| `waiting-room.store.ts` | Page state: refetch on `WAITING_ROOM_CHANGED`, on reconnect, every 60 s; commands with Idempotency-Key (kept for a retry of the same command) and version; 409 STATE_CONFLICT → refetch + toast « La salle d’attente a changé, liste mise à jour. »; toasts. Starts the consultation through the **existing** start endpoint (`ActiveConsultationStore.startScheduledAppointment`). |
| `waiting-room-page.{ts,html,scss}` | The « File » screen (§2.3). |
| `waiting-room-patient-panel.ts` | Patient drawer (§2.4). |
| `waiting-room-walk-in-drawer.ts` | Walk-in drawer (§2.5). |
| `waiting-room-settings-section.ts` | Settings tab « Salle d'attente ». |
| `waiting-room-badge.store.ts` | Waiting count for the menu badge. |
| `waiting-room-errors.ts`, `waiting-room-format.ts` | French error messages, Tunis time/day formatting. |

The unrouted orphan `waiting-room-page.ts` (+ `.html`, `.scss`) was replaced by the new page (same path). The static demo (`*.static-demo.*`, `waiting-room-demo.*`) is untouched.

### 2.2 Route and flag
`doctor.routes.ts`: `/doctor/waiting-room` loads the real page only when `isDoctorFeatureEnabled('waitingRoom')`; otherwise the existing « non disponible » page. `DOCTOR_FEATURES.waitingRoom` stays **false**. Still `doctorOnly`. The settings tab and the menu badge are also gated by the same flag.
To see it locally: set the flag to `true` in your working copy (do not commit) and set `waitingRoomMock: true` in the runtime config.

### 2.3 « File » screen (item c)
Header (title, Tunis date, practice selector only when more than one practice, « En direct » + clock, Mode discret switch, « Patient sans rendez-vous »), 4 KPIs (En salle d'attente, Attente moyenne coloured by level with a text label, Retard sur le planning, Patients vus x / y with bar), current consultation banner or « Aucune consultation en cours » (with « Reprendre la consultation » when the store knows the id), « Patient suivant » card (Faire entrer → called state with Rappeler / Annuler l'appel / Démarrer la consultation, disabled with a hint while another consultation runs), the queue (position, name, chips Suivi / Sans rendez-vous / Arrivé en retard / En avance, RDV + arrival time, wait with level colour and a screen-reader label, actions), side column: day bar from calendar-summary for today, « Pas encore arrivés » (late chip, Appeler `tel:` link, Marquer arrivé, Absent when `canMarkAbsent`), « Terminés aujourd'hui » (Terminé / Absent with « Annuler » when `canUndoAbsent` / Parti). Loading, error (with « Réessayer »), start-of-day empty state (item e) and empty queue states are handled. Hidden in Phase 1: Tableau and Frise tabs, « Écran de la salle », ticket numbers, the delay-SMS button.

### 2.4 Patient drawer (item d)
Details, Faire entrer / Rappeler, Passer en fin de file, Annuler l'arrivée (hidden once called), Retirer de la salle d'attente (confirm), Voir le dossier (`/doctor/patient/:id`, only when `patientId` is not null), Appeler; for an expected patient: Marquer arrivé, Marquer absent (when `canMarkAbsent`), Appeler.

### 2.5 Walk-in drawer (item f)
Search (`GET /patients`, 300 ms debounce, 2 characters minimum) → pick, or quick-create (prénom, nom, téléphone) → submit. On 409 DAY_FULL the extra slot time (Tunis) is shown and confirmed before resending with `allowExtraSlot: true`.

### 2.6 Rules checked
- Order, waits, levels and KPIs are never computed in the browser: the page prints what the backend sends (a spec proves it: the sample KPI says 21 min while the rows would average differently).
- Every command sends `Idempotency-Key` and the version (see §4 for the two places the contract gives no version), then refetches `/today`.
- Mode discret uses the **same** `CalendarPreferencesStore` and `patientLabel` as the calendar: initials instead of names; motif and phone « Masqué (mode discret) »; no `tel:` link while discreet.
- All dates/times: `calendar-time.ts` (`formatTunisTime`, `tunisFormatter`, `tunisInstant`). The only browser clock use is the display clock, formatted in Tunis.
- No global styles: component styles only. Real buttons/links, `aria-label` on icon buttons, `size="large"` (44 px) buttons, 44 px links/toasts.
- Strings are inline French: there is no i18n framework in this app (only ng-zorro locale), so « through the existing i18n » means the existing inline-French convention.

### 2.7 Settings (item j)
Paramètres tab « Salle d'attente » (queue order: Ordre des rendez-vous / Premier arrivé, premier servi; the two thresholds); `GET/PUT /settings`. Client checks: whole minutes ≥ 1 and « trop longue » > « à surveiller » (my assumption, not in the contract).

### 2.8 Calendar (item k) and menu
- `DoctorScheduledCareItem.arrivedAt?: string | null` (agenda model).
- « Arrivé » chip on week-grid cards and day-view rows when `arrivedAt` is set (also in the accessible label); month dots untouched.
- « Marquer absent » enabled in the side panel: CONFIRMED, slot started, `arrivedAt` empty (same rule as `canMarkAbsent`), confirmation dialog, `POST /appointments/{id}/no-show` with the agenda item's version, then the calendar reloads (`ScheduledCareFacade.invalidateProjections()`, new small method). Not offered when the panel is opened by id only (arrival unknown).
- Menu badge with `kpis.waitingCount` on « Salle d'attente » (spoken « n en attente »; `SidebarNavigationItem.badgeLabel` added, default « non lues » kept). Only active when the flag is on.

## 3. Tests
| Check | Result |
|---|---|
| `tsc --noEmit -p tsconfig.app.json` | 0 errors |
| `tsc --noEmit -p tsconfig.spec.json` | **11 errors, all in `secretary/team/team-page.spec.ts`** (`submitInvite` no longer exists on `TeamPage`). Not mine, not touched (see §5). |
| New/updated specs, waiting-room folder (5 files) | 70 pass |
| Calendar specs + waiting-room, machine zone | 731 pass |
| Same, forced to America/New_York, Asia/Tokyo, UTC | 731 pass in each (a probe spec proved the zones were really applied: offsets 300 / −540 / 0) |
| Full suite (team-page spec excluded) | **1922 pass, 24 fail**, all 24 outside this work (§5) |
| `ng build --configuration production` | OK. Lazy chunk `waiting-room-page` 51.97 kB (12.10 kB transfer). Initial bundle 995.21 kB (same warning as before: over the 750 kB budget; the G3 report had 993.18 kB). Same static-demo scss warning as before. |
| `ng build --configuration static-demo` | OK (needed `badgeLabel` on the static-demo sidebar type too) |

Specs added: API service (bodies, headers, params, DAY_FULL), page states (loading, error, start of day, populated, called, blocked, conflict, retry with the same key, absent confirm, undo absent, panel actions), walk-in (search, quick-create, DAY_FULL flow), Mode discret masking, live updates (event, 60 s, silent failure), settings section, errors/format (Tunis day boundaries), mock API, calendar chip (adapter + day rows), « Marquer absent » (rules, confirm, success, 409, 422), sidebar badge label.
How the zones were forced: `FORCE_TZ=<zone>` with `NODE_OPTIONS=--require <script setting process.env.TZ>` (plain `TZ=` is ignored by Node on this Windows machine, as in G3-CAL-T §4). A temporary tsconfig excluding the broken `team-page.spec.ts` was used for test runs and deleted afterwards.
Not verified: the screen was never opened in a browser (no visual or keyboard check, no 200 % zoom check); the mock-driven flow is covered by specs only.

## 4. Where the contract is short (nothing invented; decisions needed from the backend)
1. **`done[]` entries have no `version`**, but `POST …/no-show/undo` should carry `{version}` (« where an entity exists »). The page sends `{}` (empty body). Either the backend accepts no version there, or `version` is added to `done` entries.
2. **Check-in body** is `{practiceLocationId}` only, as written; no version is sent (no stale-state guard on arrival).
3. **`WAITING_ROOM_CHANGED {practiceLocationId, date}`**: the existing scheduled-care envelope has no such fields (see the inspection §c5). The page matches `eventType === 'WAITING_ROOM_CHANGED'` and refetches **regardless of payload and `resourceType`** (so it also refetches for another practice). Unknown `resourceType` values are dropped by the dashboard and make the Flutter app throw: the backend must reuse a known `resourceType`.
4. **Menu badge** calls `GET /today` without a practice: for a doctor with several practices the contract answers 400 `WAITING_ROOM_PRACTICE_REQUIRED`, so no badge for them. An aggregate count would fix it.
5. `PUT /settings` response body is not specified (treated as empty). Threshold validation rules are not in the contract (client checks above are mine).
6. `currentConsultation` carries no consultation id: « Reprendre la consultation » relies on `ActiveConsultationStore`.
7. Walk-in search shows the **full name even in Mode discret** (the doctor must recognise whom to pick; masking it would make the list unusable); phone is masked. Say if you want the opposite.

## 5. Noticed, not touched (outside G-8)
- `secretary/team/team-page.spec.ts` does not compile (11 errors): blocks `tsc -p tsconfig.spec.json` and any `ng test` run that includes it.
- 24 failing tests: `doctor-sidebar.spec.ts` « renders the approved hierarchy… » (icon count; fails on the baseline too, checked by stashing my one-line change), `settings-page.spec.ts` (expects the old tab list: `documents` and `team` were added by others), `secretary-page-utils.spec.ts` (9), `secretary/team/team-detail-page.spec.ts` (13). My changes touch none of these files' subjects.
- `secretary/team/*.bak` files are still in the tree.
- A bundler oddity: an exported `const` string (`DISCREET_MASK`) came out `undefined` only when two spec entry points shared the module (no import cycle found). Replaced by a function `discreetMask()`; root cause **UNVERIFIED**.

## 6. Files changed outside the folder
`doctor.routes.ts` (flag), `doctor-shell.ts` (badge), `doctor-sidebar.html` + `shared/ui/sidebar/oc-sidebar.ts` + `oc-sidebar.static-demo.ts` (`badgeLabel`), `settings/settings-page.{ts,html}` (tab), `scheduled-care.models.ts` (`arrivedAt`), `scheduled-care.facade.ts` (`invalidateProjections`), calendar: `calendar-event.adapter.ts`, `calendar-view.{ts,html,models.ts}`, `calendar-day.{html,model.ts,scss}`, `calendar-week.scss`, `calendar-detail-panel.ts` (+ their specs). `shared/appointment-status.ts` and the calendar's other behaviour are unchanged.

## Path to deliver G-8
1. **Inspection**: done (`docs/inspections/2026-11-14-G8-waiting-room.md`).
2. **Decisions**: contract points 1, 3 and 4 above (version on undo, event envelope, badge for multi-practice) + the Mode discret rule for patient search.
3. **Design**: review this build against the design agent's screens (spacing, the 44 px rule on the calendar panel, whose existing buttons are `small`), then a keyboard / screen-reader / mobile pass.
4. **Build**: frontend Phase 1 is complete on the mock (this report). Backend per the contract (in parallel). Then switch off the mock, run the page against the real API, fix the contract gaps, add an end-to-end test (doctor + secretary), and fix the unrelated red tests (§5) so the suite is green.
5. **Release**: flip `DOCTOR_FEATURES.waitingRoom` to `true` only after verification (flag, tab and badge follow it); remove the mock switch from any deployed config.

## Addendum: CONTRACT v1.3, « Tableau » and « Frise du jour »
- **Contract:** `done[]` now carries `CANCELLED` (+ `cancellationReason`, `arrivedAt`, `startedAt`, `endedAt`); `GET /waiting-room/timeline` is typed (`WaitingRoomTimeline`), served by `WaitingRoomApi.timeline()` and by the mock. Existing endpoints only: the doctor cancel « Annulé par le patient » is `POST /appointments/{id}/cancel` with `reasonCode: PATIENT_REQUESTED` (`WaitingRoomApi.cancelByPatient`).
- **Tabs** File · Tableau · Frise du jour; the last tab is remembered per user (`oc.waitingRoom.tab.<userId>`).
- **Tableau** (`waiting-room-board.*`): six columns from `/today`; ONE rule set (`waiting-room-board.rules.ts`) serves drag and drop, the card's main button and the « Déplacer vers… » menu (a native select, keyboard and touch). Undo toasts: check-in → undo, call → uncall, absent → no-show undo, parti → return; none for cancel or start. Filters apply to the Attendus and En salle / Appelés cards.
- **Frise** (`waiting-room-timeline.*`): sections per working segment, hour ticks, « now » line, planned box styles per kind, arrival dot, wait and consultation bars, notes, four cards, « D'où vient le retard ? » banner; refreshed with `/today` (event + 60 s).
- **Gap:** the design reference `docs/design/G8/G8-prototype-Tableau.dc.html` was not in the repo; the views follow the written brief and the app's existing tokens. Visual fidelity to the prototype is still to do once the file is available.
- The doctor-features and doctor.routes specs now expect the waiting room ON.
