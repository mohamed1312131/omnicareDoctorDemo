# OmniCare UI guidelines (doctor workspace)

Read this before any UI change. Longer background: `docs/OMNICARE_WEB_DESIGN_SYSTEM.md`.

## 1. Tokens: `src/styles/tokens.scss`
The single source for colour, type, spacing, radius and elevation. The semantic tokens
(`--oc-color-*` in `src/styles/themes/_omnicare-light.scss`) alias these values. Prefer the
semantic token; use a primitive only when no semantic token fits. **Never hard-code a hex value
in feature SCSS.**

| Group | Tokens |
|---|---|
| Brand | `--oc-primary` #1FBF9A · `--oc-primary-dark` #0F6F73 · `--oc-accent` #6BE3B2 |
| Surfaces | `--oc-bg` #FFF (page) · `--oc-surface` #FFF (cards) · `--oc-grey-50` / `--oc-tile` #F7F9F8 (the one tile grey) · `--oc-grey-100` #F1F4F3 (hover) · `--oc-border` / `--oc-hairline` — see §9 |
| Text | `--oc-text-strong` · `--oc-text` · `--oc-text-muted` |
| Feedback | `--oc-error` (+ `-dark`) · `--oc-amber` (+ `-dark`) · `--oc-violet` (+ `-dark`) · `--oc-grey-50…700` |
| Tints | `--oc-{primary,accent,error,violet,amber,grey}-tint` for tag/card backgrounds |
| Type | Plus Jakarta Sans, `--oc-text-{display,h1,h2,h3,body,small,caption}-{size,weight,line-height}` |
| Spacing | `--oc-space-{1,2,3,4,6,8,12}` = 4/8/12/16/24/32/48 px |
| Radius / shadow | `--oc-radius-{sm,md,lg,pill}` · cards `--oc-shadow-card` (= none) · controls `--oc-shadow-sm` · floating layers `--oc-shadow-{floating,overlay}` |

Bright feedback colours (#EF4444, #F59E0B, #8B5CF6) are for dots, borders and left rules. Use
their `-dark` variants for text so it stays WCAG AA.

`src/styles/vendor/ng-zorro-theme.less` duplicates the values NG-ZORRO needs at compile time
(primary, focus ring, font, radius, control height). Keep it in sync with `tokens.scss`.

## 2. NG-ZORRO first
- If NG-ZORRO has the component, use it: date picker, select, radio, checkbox, switch, segmented,
  tag, tooltip, modal, drawer, skeleton, empty.
- **Never** use a native `<input type="date">`, native radio/select/checkbox, or a hand-rolled
  modal or drawer.
- Dates go through `oc-date-field` (an `nz-date-picker` with `yyyy-MM-dd` values, shown as
  « jj/mm/aaaa »). Times go through `oc-time-field`.
- Don't add another UI library.

## 3. Shared primitives (`src/app/shared/ui`)
| Primitive | Use for |
|---|---|
| `oc-page-header` | Every page title: `title`, optional `subtitle`, `[ocPrimaryAction]` / `[ocSecondaryActions]` slots, optional decorative `[ocPageHeaderAside]` |
| `oc-section-card` | Card with icon + title, optional `[ocSectionAction]`, content |
| `oc-status-tag` | Any appointment status |
| `oc-empty-state` | Empty lists and panels |
| `oc-patient-chip` | A selected patient: initials, name, optional phone and remove button |
| `oc-badge` | A pill with a `tone` (ADR-014); neutral is outlined |
| `oc-status-badge` | A generic status pill (`status` picks the colour role, `customLabel` the text) |
| `oc-status-dot` | Dot + label for dense tables and lists |
| `oc-count` | A number: `unread` (solid red), `action` (red tint), `plain` (outlined) |
| `oc-avatar` | Initials avatar, one style everywhere |
| `oc-icon-tile` | The tinted square behind an icon, with a `tone` |
| `oc-empty-value` | A missing value: muted « — » (tables) or muted label (details) |
| `@include mixins.oc-table` | Shared table style (`src/styles/tools/_mixins.scss`) |

Check these before writing new CSS.

## 4. Appointment status: one mapping
`src/app/shared/ui/status-tones.ts` is the only place that maps a status to a label and a colour
role (ADR-014); `appointment-status.ts` builds the appointment presentation from it. The calendar,
home, lists and drawers all use it (directly or via `oc-status-tag`).

| Status | Label | Colour role |
|---|---|---|
| pending booking request | En attente | attention (amber) |
| PROPOSED | Proposé | attention (amber) |
| CONFIRMED | Confirmé | positive (teal) |
| IN_PROGRESS | En cours | live (violet) |
| COMPLETED | Terminé | neutral (outlined, muted) |
| CANCELLED | Annulé | neutral (outlined, struck through) |
| NO_SHOW | Absent | danger (red) |

## 5. French only
- All user-facing text is French: templates, `aria-label`s, tooltips, toasts and errors.
- Locale is `fr` (`LOCALE_ID`, NG-ZORRO `fr_FR`, FullCalendar `fr`, `<html lang="fr">`). Format
  with `fr-FR`.
- Never show technical identifiers to doctors: UUIDs, "projection", "episode", backend enum
  codes. Unknown statuses read « Statut inconnu ».

## 6. Feature flags
Unfinished doctor features are hidden from navigation by `DOCTOR_FEATURES` in
`src/app/features/doctor/doctor-features.ts`. Their routes and code stay in place.

## 7. Patient chart access
The server computes the chart access mode (`EXTERNAL_OWNER`, `OMNICARE_GRANTED`,
`OMNICARE_RESTRICTED`) and the `access.clinical` / `access.editable` flags. The UI renders those
flags and never infers access from the patient type. Medical sections without access show the
compact `app-chart-access-required` block, never a full-page padlock.

## 8. Clinical visual language (medical record and consultation, G-1 P2e)
Applies to « Dossier patient » (drawer and chart page) and the consultation page. Tokens are in
`tokens.scss` (« Clinical record visual language »); never write these hex values in a component.

1. **Surfaces follow §9 (ADR-013):** white page, white cards with a hairline border
   (`--oc-hairline` #E6EAE8) and no shadow (`--oc-shadow-soft` = none), radius `--oc-radius-card`
   (20px). Inner tiles: radius `--oc-radius-tile` (16px) on `--oc-tile` (#F7F9F8), the only grey
   surface.
2. **Text:** strong `--oc-ink` (#16202A), secondary `--oc-ink-secondary` (#4A5562, ≥ 4.5:1).
   **No uppercase labels**: labels are sentence case, 13px / 600.
3. **Hierarchy:** page or drawer title 26 / 800; section title 18 / 700; key values 16–18 / 700;
   big facts (blood group) 32 / 800.
4. **One colour per kind of information**, as a tint background + dark text of the same hue:

   | Information | Tint | Text / icon | Tokens |
   |---|---|---|---|
   | Blood group | #FDECEC | #C0362C | `--oc-info-blood(-tint)` |
   | Allergies / warnings | #FFF4E5 | #7A2E0E / #B54708 | `--oc-info-allergy(-tint, -icon)` |
   | Antécédents | #F1EDFE | #5B3CC4 | `--oc-info-history(-tint)` |
   | Medication / positive / primary | #E6F8F2 | #0B4F52 / #0F6F73 | `--oc-info-care(-tint, -icon)` |
   | Current consultation | #F1EDFE | #3B2A86 | `--oc-info-current(-tint)` |

   Measured contrast (text on its tint): blood 4.83:1, allergy 8.69:1 (icon 4.99:1), antécédents
   6.33:1, care 8.46:1 (icon 5.39:1), current 9.82:1; secondary text on `--oc-tile` 7.18:1.
5. **Structured values are tags** (`oc-tag`, default tone `value`): white, 1px hairline,
   radius 8px, 13 / 600. Never a sentence joined by « · » for prescription data
   (dose + unité, voie, N× par jour, durée or « Au long cours » = one tag each).
6. **Not allowed:** left-border accent cards, gradients, emoji, grey pill chips, grey segmented
   tracks on white cards, grey empty-state illustrations. Segmented controls (global NG-ZORRO
   style): track #F1F4F3, selected item white with a soft shadow, weight 700. An empty state is one
   short sentence in secondary text.
7. **Icons:** the existing icon set, inside a 40–44px tinted square tile, radius 12
   (`--oc-radius-icon`).

Primitives: `oc-tag` (tones `value`, `neutral`, `care`, `allergy`, `history`, `blood`,
`current`), `oc-date-block` (day 26 / 800 + « NOV. », `care` for the most recent, `neutral`
otherwise, `small` for compact rows), `oc-file-card` (format tile, title, subtitle, action icon;
the whole card is one button), `oc-tabs` `variant="prominent"` (3px primary underline, count
badge). `npm run check:ui-boundaries` fails on `text-transform: uppercase` or a ≥ 3px left
border in the record, the consultation and these primitives.

## 9. Surface model: all white, hairline borders (ADR-013)
Applies to **every** Angular screen, current and future. Decision record:
`docs/adr/OmniCare_ADR-013_Web_Surface_Model.md`.

| Role | Use | Value |
|---|---|---|
| Page | `--oc-color-surface-page` / `-app` | #FFFFFF |
| Card | `--oc-color-surface-card` + 1px `--oc-color-border-default` | #FFFFFF |
| Tile (inside a card), table header | `--oc-color-surface-subtle` / `--oc-tile` | #F7F9F8 |
| Hover / pressed, segmented track | `--oc-color-surface-hover` | #F1F4F3 |
| Secondary text | `--oc-color-text-muted` | #5F6D68 (≥ 4.76:1 on all of the above) |

1. **No shadow on cards** that sit on the page (`--oc-shadow-card` is `none`). Shadows are only
   for layers that float above the page (menus, popovers, dialogs, drawers:
   `--oc-shadow-floating`, `--oc-shadow-overlay`) and for small controls (switch knob, segmented
   thumb: `--oc-shadow-sm`).
2. **Nesting is at most card → tile.** Never a card inside a card; group with spacing, a section
   title or a tile instead.
3. **Sidebars** are flat white, attached to the left edge, with a right hairline. No gradient, no
   floating shadow.
4. **No gradients** anywhere, and **no new grey**: use the tokens above. Colour comes from the
   brand teal and the medical/status tints, which are unchanged.
5. Never hard-code a hex value or a `box-shadow` value in feature code; use the tokens.

## 10. Colour roles: one colour = one meaning (ADR-014)
Applies to every small element: badges, dots, counts, avatars, icon tiles, table headers and
rows, empty values. Decision record: `docs/adr/OmniCare_ADR-014_Colour_Roles.md`.

| Tone | Means only | Tokens `--oc-tone-<tone>-{tint,strong,text}` |
|---|---|---|
| `neutral` | finished, inactive, plain information (outlined, never grey-filled) | white + line #E3E8E6 · #A3AFAA · #34463F |
| `positive` | OK, confirmed, ready, linked, selected | #E6F8F3 · #1FBF9A · #0F6F73 |
| `attention` | needs attention soon | #FEF4E2 · #F59E0B · #92400E |
| `danger` | problem or danger now | #FDECEC · #EF4444 · #B91C1C |
| `live` | « En cours » / current consultation only | #F1EBFE · #8B5CF6 · #6D28D9 |

1. **Never write a colour in feature code.** Use a shared component with a `tone`
   (`oc-badge`, `oc-status-dot`, `oc-count`, `oc-avatar`, `oc-icon-tile`, `oc-empty-value`, the
   shared table style). Until a component exists, use the `--oc-tone-*` tokens.
2. **One status map.** Add a new status to `src/app/shared/ui/status-tones.ts` (label + tone);
   never map a status to a colour in a page.
3. **No blue** for statuses. `--oc-color-information*` is being retired.
4. **No grey pills.** Neutral badges are outlined.
5. **Badge only when it tells something.** Don't show a badge whose value is the same on almost
   every row.
6. **Never colour alone:** a dot or icon always has its text label next to it.
7. **Brand `#1FBF9A` is a fill**, never a text or icon colour on a light background; use the
   tone's text colour.
8. **Avatars:** one style everywhere (positive tint, positive text initials).
9. **Missing values:** muted « — » in tables, muted « Non renseigné » in detail views; never bold.
