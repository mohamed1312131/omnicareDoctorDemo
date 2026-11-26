# ADR-013 — Web surface model: all white, hairline borders
**Status:** Proposed (CTO approved decisions 1–5 in chat on 2026-11-19; moves to Accepted when §7 is ticked)
**Date:** 2026-11-19
**Version:** 1.0
**Deciders:** CTO (Mechergui)
**Context documents:** `docs/ui-guidelines.md` §1 and §8 (G-1 P2e clinical visual language),
`docs/OMNICARE_WEB_DESIGN_SYSTEM.md` (token architecture, non-negotiable rules),
`src/styles/tokens.scss`, `src/styles/vendor/ng-zorro-theme.less`, `tools/check-ui-boundaries.mjs`

## 1. Context
The Angular web app paints a cold blue-grey page (`#F4F5F7`) under white cards that carry a
shadow. Over time the code collected 6–7 near-identical greys (`#F4F5F7`, `#F8F9FA`, `#F1F3F5`,
`#EFF1F3`, `#FAFBFC`, plus hard-coded `#FAFCFB`, `#F9FAFB`…). The result reads as grey-on-grey
and does not match the green-teal brand or the already green-tinted text colours.

Measured on 2026-11-19:
- 628 hard-coded hex colours in 19 component files (15 in `features/doctor`).
- 181 `box-shadow` declarations (doctor 120, shared/ui 34), 37 gradients.
- Secondary text `#64766F` on the page grey is **4.41:1, below WCAG AA (4.5:1)**.

Three options were compared as mockups of the real doctor home page (current grey, sage-tinted
grey, all white). The CTO chose all white.

## 2. Options considered
| Option | Pros | Cons | Cost |
|---|---|---|---|
| A. Keep current grey page + shadowed cards | No work | Muddy greys, brand mismatch, AA failure on page text | 0 |
| B. Sage-tinted page `#F3F6F5`, white cards, 3 levels | Matches brand; strong card grouping (Apple / Material pattern) | Still a grey page; CTO preferred C visually | Tokens + cleanup |
| **C. All white page, hairline borders, no card shadows** | Calmest look; fewest colours; medical tints become the only colour signal; text contrast improves | Cards separate by border only, so nesting must stay shallow | Tokens + cleanup |

## 3. Decision
We will use a **white page with white cards separated by hairline borders, no shadow on cards
that sit on the page**, on every screen of the Angular web app, current and future.

The surface model:

| Role | Token | Value |
|---|---|---|
| Page / app background | `--oc-bg` → `--oc-color-surface-app`, `--oc-color-surface-page` | `#FFFFFF` |
| Card | `--oc-surface` → `--oc-color-surface-card` | `#FFFFFF` |
| The one tile grey (inner tiles, table headers) | `--oc-grey-50`, `--oc-tile` → `--oc-color-surface-subtle` | `#F7F9F8` |
| Hover / pressed state, segmented track | `--oc-grey-100` → `--oc-color-surface-hover` | `#F1F4F3` |
| Hairline border | `--oc-hairline`, `--oc-border` | `#E6EAE8`, `#E3E8E6` |
| Secondary text | `--oc-text-muted` | `#5F6D68` (5.42:1 on white, 5.13:1 on the tile grey, 4.90:1 on hover, 4.76:1 on the neutral tag tint) |
| Card shadow | `--oc-shadow-card`, `--oc-shadow-soft` | `none` |
| Floating layers (menus, popovers, dialogs, drawers) | `--oc-shadow-floating`, `--oc-shadow-overlay` | unchanged |
| Small controls (switch knob, segmented thumb) | `--oc-shadow-sm` | unchanged |

Sub-decisions approved by the CTO on 2026-11-19:
1. **Platform:** Angular web only. The Flutter app (OmniCare-App) is a separate, later goal.
2. **Shadows:** none on cards; kept only for layers that float above the page.
3. **One grey survives:** `#F7F9F8` for inner tiles and table headers, plus one state step
   `#F1F4F3` for hover/pressed and the segmented track (a `#F7F9F8` track behind a white thumb
   is too faint on a white page).
4. **Medical tints unchanged:** blood, allergy, antécédents, care, current consultation and the
   status-tag colours keep their values.
5. **Doctor folder:** the cleanup inside `src/app/features/doctor/**` is its own slice, scheduled
   with G-1 so the two goals do not edit the same files at the same time.

Sidebars (doctor, clinic, platform-admin) are flat white, attached to the left edge, with a
right hairline. No gradient, no floating shadow.

## 4. Consequences
- **Easier:** most screens change by token alone (171+ places read the card token, 119 read the
  hover/subtle tokens). Fewer colours to maintain. Page text passes AA.
- **Harder:** with no shadow, a card inside a card is hard to read. Nesting is limited to
  card → tile. Designs that relied on shadow for hierarchy must use spacing, a title or a tile.
- **Migration (one slice per step, each checked by the CTO on screen):**
  - S0 this ADR + guideline rewrite.
  - S1 tokens + NG-ZORRO theme.
  - S2 shells (sidebars).
  - S3 `shared/ui` primitives.
  - S4 feature cleanup: non-doctor features first, then the doctor slice (with G-1).
  - S5 guardrails.
- **Enforcement (S5):** extend `tools/check-ui-boundaries.mjs` (already run by `npm run check`)
  with a ratchet: a baseline of today's hex colours, card shadows and gradients per file. The
  check fails when a file gains a new one or a new file adds one. The baseline shrinks as S4
  cleans files. No new dependency (stylelint was considered; the existing script avoids a new
  tool, per design-system rule 14).
- **Follow-ups:** Flutter app surface model (separate goal); dark mode becomes a second token set
  once S4 is done.

## 5. Security & compliance impact
None on authZ, encryption, audit or data residency: presentation only. Accessibility improves
(secondary text moves from 4.22–4.81:1 to 4.76–5.42:1, so it passes AA on every surface). French-only UI rule unchanged.

## 6. Self-roast
| Weak point | Answer |
|---|---|
| White-on-white cards lose grouping on dense clinical screens (NN/g: a card's background should differ from the canvas) | Accepted with a guard: hairline borders on every card, one tile grey for inner groups, nesting limited to card → tile. Revisit if doctors report "everything blends". |
| Pure white glare in long sessions | Opinion-level in the research, no study found. Accepted; dark mode is the later answer. |
| Token change alone leaves hard-coded screens grey (628 hex values) | Expected: S4 cleans them, S5 stops new ones. Until then some screens are mixed. |
| `--oc-shadow-card` is also used by controls (switch knob, primary button hover) | Switch knob moves to `--oc-shadow-sm` in S1; button hover keeps its border change. |
| G-1 introduced `--oc-tile`, `--oc-shadow-soft` and the page grey for the clinical record | Values change, names stay, so G-1 code keeps compiling; §8 of the guidelines is updated to match. |

## 7. Approval
1. ☐ All-white surface model as in §3
2. ☐ Angular web only; Flutter later
3. ☐ Shadows only for floating layers and small controls
4. ☐ One tile grey `#F7F9F8` + hover `#F1F4F3`
5. ☐ Doctor folder cleanup as a separate slice scheduled with G-1
6. ☐ Enforcement by a ratchet in `tools/check-ui-boundaries.mjs`

## Sources
- Apple HIG, Color (grouped backgrounds): https://developer.apple.com/design/human-interface-guidelines/color
- Apple UIKit, UI element colors: https://developer.apple.com/documentation/uikit/ui-element-colors
- Material Design 3, tone-based surfaces: https://material.io/blog/tone-based-surface-color-m3
- Nielsen Norman Group, Cards component: https://www.nngroup.com/articles/cards-component/
- Linear, Behind the latest design refresh: https://linear.app/now/behind-the-latest-design-refresh
- WCAG 2.1 contrast minimum (1.4.3): https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html
