# UI rollout context: white surfaces (ADR-013) + colour roles (ADR-014)

Handoff file so any new session (Claude Code, Cursor, a teammate) can continue without the
original chat. Read this first, then the two ADRs. Last updated: 2026-11-19.

## 1. Goal card
```
GOAL G-? (CTO to assign the number): one modern, consistent visual system for the Angular web app
Deliverables (CTO's words):
  1. Implemented in all current pages
  2. Applied to all future pages / features / updates ("shared for any new feature")
Done when:
  1. Every Angular screen uses the white surface model (ADR-013) and the colour roles (ADR-014):
     white page, white cards with hairline borders, no card shadows, flat attached sidebars, and
     every small element (badge, dot, count, avatar, icon tile, table, empty value) drawn by a
     shared component with a tone.
  2. `npm run check` fails when new code adds a raw colour, an undefined token, a blue/legacy
     token, a card shadow or a gradient; the guidelines + CLAUDE.md/AGENTS.md describe the rules.
Scope: Angular web only (OmniCare-FrontEnd). Flutter app (OmniCare-App) = separate later goal.
```

## 2. Decisions log (all approved by the CTO in chat, 2026-11-19)
| # | Decision | Where recorded |
|---|---|---|
| D1 | Page background: **all white + hairline borders** (option C), chosen over current grey (A) and sage-tinted (B) after mockups | ADR-013 |
| D2 | Angular web only; Flutter later | ADR-013 §3.1 |
| D3 | No shadow on cards; shadows only for floating layers (menus, popovers, dialogs, drawers) and small controls | ADR-013 §3.2 |
| D4 | One tile grey `#F7F9F8` + one hover/segmented-track step `#F1F4F3` | ADR-013 §3.3 |
| D5 | Medical (clinical) tints keep their values for now; they must use the ADR-014 hues | ADR-013 §3.4, ADR-014 |
| D6 | `src/app/features/doctor/**` changes are scheduled with G-1 (they work there in parallel) | ADR-013 §3.5 |
| D7 | Enforcement by extending `tools/check-ui-boundaries.mjs` (ratchet), no new dependency | ADR-013 §4 |
| D8 | Colour roles **Option 1**: neutral + teal + amber + red + **violet = « En cours » only** | ADR-014 |
| D9 | **No blue** for statuses (no meaning left; light blue ≈ light violet, ΔE 6.6). Blue may come back only as a separate *category* palette (e.g. appointment types) if a screen needs it | ADR-014 |
| D10 | Tone names are by meaning: `neutral`, `positive`, `attention`, `danger`, `live` | ADR-014 |
| D11 | ADR-013 S2–S5 are merged into the ADR-014 rollout so every file is touched once | ADR-014 §4 |
| D12 | ADR-014 covers colours only. Product changes seen in the mockup (merge « Statut externe » + « Dossier médical » into « À vérifier », drop « Manuel ») are decided page by page with the page owner | ADR-014 §4 (recommended; CTO said "go") |

## 3. Why (research summary)
- White page + bordered cards is calm and makes the medical/status tints the main colour signal.
  Risk accepted: grouping relies on borders, so nesting is limited to card → tile.
- Big design systems limit status colours to ~4–6 tones (Stripe, Shopify Polaris, Carbon,
  Atlassian). Carbon: more than 5–6 kinds of indicators overwhelm users; colour is never the
  only signal; grey = not started / inactive. Dense tables: dot + text ("shape indicator").
- A badge that shows the same value on every row is noise ("Externe non lié" ×10).
- Sources are listed in ADR-013 and ADR-014.

## 4. Mockups (private canvas, CTO's account)
https://claude.ai/artifact/57au5JPVwTBoRChXSRCqKp
- Row 1: doctor home in A (current) / B (sage) / C (all white, chosen).
- Row 2: colour roles Option 1 (chosen) and Option 2; « Mes patients » before / after.

## 5. Inventory findings (2026-11-19, before the rollout)
- ~120 distinct small-element treatments: 47 grey fills, 45 tinted, 13 outline, 17 solid dark.
- 628 hex colours in 19 component files (calendar and patient app worst), 181 `box-shadow`,
  37 gradients.
- Appointment status is mapped to colours in ≥ 5 places (guidelines §4 says one):
  `shared/ui/appointment-status.ts`, `features/doctor/calendar/calendar-status-tokens.scss` +
  `calendar-month.model.ts`, `features/doctor/secretary/agenda/secretary-agenda-page.ts:270-283`,
  `features/doctor/shared/appointment-detail-panel.ts:96-103`, `features/doctor/requests/requests-page.ts:139`.
- Avatars: 7 different styles for the same patient (directory dark teal, home mint/blue/rose by
  id hash, `oc-avatar` random hsl, chart tint, chip tint, sidebar gradient, topbar magenta).
- Missing values: bold "Non renseigné", muted "Non renseigné", plain "—", bold "—", and many
  wording variants.

### Bugs found (status)
| Bug | Where | Status |
|---|---|---|
| **P1** appointment detail panel shows the wrong status (CONFIRMED → "pending", COMPLETED → "confirmed", English labels) | `features/doctor/shared/appointment-detail-panel.ts:96-103` | open: fixed when the panel moves to the single status map (doctor slice, with G-1) |
| Calendar month chip + cell hover/focus invisible after S1 (used `var(--oc-bg)`) | `features/doctor/calendar/calendar-month.scss:101,127,440` | **fixed** 2026-11-19 (now `--oc-color-surface-hover`) |
| Contact cell white on hover + offset divider (`display: grid` on a `<td>`) | `features/doctor/patients/patient-directory-view.scss:444`; same pattern in 4 clinic tables (`clinic-task-list-page.scss:71`, `clinic-staff-page.scss:82`, `clinic-handovers-page.ts:22`, `clinic-routing-incidents-page.ts:65`) | open: shared table style (step 3) |
| 11 tokens used but never defined (elements render transparent; dialog error text not red) | settings, requests, results, prescriptions, communication, scheduled care, `shared/ui/dialog/oc-dialog.scss:99` | **fixed** in step 2 by defining them as aliases |
| Brand `#1FBF9A` used as text/icon on mint tint (contrast fail) | `oc-metric-card`, `oc-empty-state`, `oc-filter-toolbar`, `document-templates-section.scss:192` | open: step 3 |
| 14 unit tests fail before any of this work (calendar Tunis-time, notifications, sidebar, document templates; the last 4 only in the full run) | doctor specs | pre-existing, not caused by this goal |

## 6. Rollout plan and status
| Step | Content | Status |
|---|---|---|
| ADR-013 S0 | ADR-013 + guidelines §9 + design-system doc | done (uncommitted) |
| ADR-013 S1 | Surface tokens + NG-ZORRO theme + switch knob shadow | done (uncommitted) |
| Calendar fix | `calendar-month.scss` 3 lines | done (uncommitted) |
| **1 Lock** | ADR-014, guidelines §10, CLAUDE.md + AGENTS.md lines | done (uncommitted) |
| **2 Tokens** | `--oc-tone-*` tokens; status aliases (success/warning/critical/coordination); 11 missing tokens defined | done (uncommitted) |
| 3 Shared components | `oc-badge`, `oc-status-dot`, `oc-count`, `oc-avatar` (one style), `oc-icon-tile`, `oc-empty-value`, `@mixin oc-table`; `tone.ts` + `status-tones.ts` single map (+ logic tests in `status-tones.spec.ts`); `appointment-status.ts`, `oc-status-badge` (French defaults), `oc-status-tag` now built from it; NG-ZORRO table/tag defaults; brand teal no longer used as icon text in metric card / empty state / filter toolbar; design-system page « Colour roles » section | done 2026-11-19 (uncommitted, branch `feature/ui-surfaces-colour-roles`) |
| 4 Migrate pages | clinic → platform-admin → patient → login; then doctor with G-1: patients, home, calendar, waiting room, requests/urgent, settings, documents, consultation/chart (G-1 aligns clinical tints). Each slice also does ADR-013 S2–S4 for its files (sidebars, shadows, gradients, hex) | later |
| 5 Guardrails | extend `tools/check-ui-boundaries.mjs`: no raw colours in features (ratchet baseline), no undefined tokens, no `information`/blue or legacy tokens, no card shadows, no gradients | last |

Not yet migrated on purpose: the `--oc-color-information*` (blue) tokens keep their values until
step 3/4 remaps each use (in-progress → live, MRS en préparation → attention, avatar → one style),
because aliasing them blindly would turn « En cours » grey.

## 7. Working rules for this goal
- CTO commits and pushes; Claude gives the git commands. The current branch is
  `feature/g9-notifications-ui` (G-9): move this goal's files to their own branch, and never
  commit G-9's `package-lock.json` or `docs/reports/G9/`.
- Logic-only tests; the CTO does manual screen checks. After a change run
  `npx ng test --watch=false` and `npx ng build --configuration production`, plus
  `npm run check:ui-boundaries`.
- Doctor folder (`src/app/features/doctor/**`): coordinate with G-1 before editing.

### Step 4 slices
| Slice | Status | What changed |
|---|---|---|
| Doctor · patients directory + P1 fix | done 2026-11-19 (uncommitted) | see below |
| Doctor · home (command center) | next | |

**Changes in the patients directory slice:**
- **Status columns:**
  - « Statut externe » and « Dossier médical » now use `oc-status-dot` only for signals: Lié à OmniCare = positive; Réclamation en cours, Correspondance possible, Doublon possible, MRS en préparation and MRS en reprise = attention; Action MRS requise = danger.
  - The normal states, « Externe non lié » and « MRS prêt », are quiet muted text.
  - Columns, sorting and filters are unchanged. The « À vérifier » merge is still a separate product decision (D12).
- **Mapping:** new entries in `status-tones.ts` (`PATIENT_LINK_STATUS_TONES`, `PATIENT_DUPLICATE_TONE`, `MRS_READINESS_TONES`) and a `quiet` flag. The labels come from there. Linkage now includes `claim_pending`, and a CLAIMED patient counts as `linked`.
- **Missing values:** use `oc-empty-value`; the email line is hidden when missing.
- **Contact cell bug fixed:** the layout moved to an inner `div`, and hover and selection paint the cells. Selected rows are positive tint (they were the same grey as hover).
- **Header and avatars:** white header with muted 12px labels; avatars use the positive tint.
- **Removed:** the old local pill CSS.
- **Static demo:** « Non lié » is now « Externe non lié » (single label).
- **P1 fixed:** `features/doctor/shared/appointment-detail-panel.ts` now uses `<oc-status-tag [status]="apt.status">`. The wrong local map is removed.
- **New finding (not fixed):** that same panel shows the raw patient UUID (`apt.patientId`), raw ISO dates (`startTime`, `endTime`, `createdAt`) and the raw `source` code, which breaks guidelines §5 ("never show technical identifiers"). To fix in the home slice.

### Step 3 notes
- Visible app-wide changes from shared components:
  - **Avatars:** every `oc-avatar` is light teal with teal initials (no more random colours).
  - **`oc-status-badge`:**
    - neutral is outlined
    - in-progress is violet (was blue)
    - cancelled and expired are neutral (were red)
    - default labels are French (were English)
  - **`oc-status-tag`:** Annulé is neutral and struck through (was red).
  - **NG-ZORRO tables:** white header. NG-ZORRO default tags are outlined.
- One doctor-folder test assertion was updated to the agreed colours:
  `features/doctor/calendar/calendar-event.adapter.spec.ts:379-381`. Tell G-1.
- **Not done in step 3, on purpose (page slices):**
  - the P1 status bug in `appointment-detail-panel.ts`
  - the local status maps in the calendar, the secretary agenda and the requests page
  - local avatars and pills in pages
  - the `information` (blue) token
  - the clinic's own English labels (`clinic-task-utils.ts:60-62`, `clinic-case-utils.ts:29`), which break the French-only rule
- Test baseline after step 3: the same failures as before step 3 (calendar Tunis time, notifications,
  sidebar, calendar search, document templates in the full run). Under full-suite load, 1–3 tests
  can time out (e.g. consultation-page); they pass when run alone.

## 8. Files changed so far (all uncommitted)
- `docs/adr/OmniCare_ADR-013_Web_Surface_Model.md` (new)
- `docs/adr/OmniCare_ADR-014_Colour_Roles.md` (new)
- `docs/design/ui-rollout-context.md` (this file, new)
- `docs/ui-guidelines.md`, `docs/OMNICARE_WEB_DESIGN_SYSTEM.md`, `CLAUDE.md`, `AGENTS.md`
- `src/styles/tokens.scss`, `src/styles/settings/_shadows.scss`, `src/styles/themes/_omnicare-light.scss`,
  `src/styles/vendor/ng-zorro-theme.less`
- `src/app/shared/ui/switch/oc-switch.scss`
- `src/app/features/doctor/calendar/calendar-month.scss`
- Step 1–2 above were committed as `be8592f` on `feature/ui-surfaces-colour-roles` (pushed).
- Step 3 (uncommitted):
  - new: `src/app/shared/ui/tone.ts`, `status-tones.ts`, `status-tones.spec.ts`,
    `badge/oc-badge.ts`, `status-dot/oc-status-dot.ts`, `count/oc-count.ts`,
    `icon-tile/oc-icon-tile.ts`, `empty-value/oc-empty-value.ts`
  - changed: `shared/ui/index.ts`, `appointment-status.ts`, `appointment-status.spec.ts`,
    `status-badge/oc-status-badge.{ts,scss,spec.ts}`, `status-tag/oc-status-tag.ts`,
    `avatar/oc-avatar.{ts,scss}`, `metric-card/oc-metric-card.scss`,
    `empty-state/oc-empty-state.scss`, `filter-toolbar/oc-filter-toolbar.scss`,
    `src/styles/tools/_mixins.scss`, `src/styles/vendor/ng-zorro-theme.less`,
    `features/design-system/design-system.{ts,html,scss}`,
    `features/platform-admin/patients-page.spec.ts`,
    `features/doctor/calendar/calendar-event.adapter.spec.ts`, `docs/ui-guidelines.md`

## 9. Open items for the CTO
- Goal number.
- Tick ADR-013 §7 and ADR-014 §7 to move both from Proposed to Accepted.
- D12 product changes (« À vérifier », « Manuel ») per page.
