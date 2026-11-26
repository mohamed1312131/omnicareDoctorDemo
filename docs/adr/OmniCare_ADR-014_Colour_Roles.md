# ADR-014 — Colour roles: one colour = one meaning
**Status:** Proposed (CTO approved Option 1, "no blue" and the rollout in chat on 2026-11-19; moves to Accepted when §7 is ticked)
**Date:** 2026-11-19
**Version:** 1.0
**Deciders:** CTO (Mechergui)
**Context documents:** ADR-013 (white surface model), `docs/ui-guidelines.md` §4, §8, §9, §10,
`docs/design/ui-rollout-context.md` (inventory, mockups, plan)

## 1. Context
ADR-013 fixed the page and card surfaces. The small elements were never given rules. An
inventory on 2026-11-19 found about **120 distinct treatments** for badges, chips, counts,
avatars, table headers, icon tiles and empty values:
- 47 grey fills, 45 tints, 13 outlines, 17 solid fills.
- The same meaning drawn differently per page. « En cours » appears as violet, blue or solid
  green. « Terminé » appears as a grey pill, a white outline, mint or green.
- Appointment status mapped to colours in at least 5 places (guidelines §4 says one). One of them
  shows the wrong status (P1, `appointment-detail-panel.ts:96-103`).
- 7 avatar styles for the same patient; 6 neutral tints; 7 mint/green fills; 5 border colours.
- Blue used with 5 different meanings.
- 11 colour tokens used but never defined.

The result is noise: colour no longer tells the doctor anything.

## 2. Options considered
| Option | Pros | Cons |
|---|---|---|
| A. Keep per-page colours, tidy the worst | Little work | The drift continues; no rule for new features |
| **B. Closed palette, 4 hues + neutral, violet only for « En cours » (Option 1)** | Every colour has one meaning; « En cours » is unmistakable during a consultation; fits Carbon's 5–6 indicator limit | Every page must migrate |
| C. Closed palette, 3 hues + neutral, « En cours » as solid teal (Option 2) | One hue fewer | Live state blends with "OK" teal |
| D. Option B + blue for "information" | Matches some systems (Stripe, Polaris) | Blue has no meaning left here; light blue vs light violet ΔE 6.6 (near-identical tints); 6th indicator |

Options B and C were compared as mockups (doctor home list, component sheet, patients table).

## 3. Decision
We will use **one closed palette of five tones, named by meaning**, and draw every small element
with a shared component that takes a tone. Feature code never writes a colour.

| Tone | Means only | Tint (background) | Strong (dots, icons, fills) | Text |
|---|---|---|---|---|
| `neutral` | finished, inactive, plain information | `#FFFFFF` + line `#E3E8E6` (outlined) | `#A3AFAA` | `#34463F` |
| `positive` (teal) | OK, confirmed, ready, linked, selected | `#E6F8F3` | `#1FBF9A` | `#0F6F73` |
| `attention` (amber) | needs attention soon | `#FEF4E2` | `#F59E0B` | `#92400E` |
| `danger` (red) | problem or danger now | `#FDECEC` | `#EF4444` | `#B91C1C` |
| `live` (violet) | happening now: « En cours », current consultation. Nothing else | `#F1EBFE` | `#8B5CF6` | `#6D28D9` |

Measured contrast, text on its tint: positive 5.39:1, attention 6.50:1, danger 5.66:1,
live 6.11:1, neutral 10.03:1. Strong colours are 2.15–4.23:1 on white, so **a dot or icon is never
the only signal**: it always sits next to its text label.

Rules:
1. **No blue** for statuses. If a screen later needs *category* colours (e.g. appointment types),
   that is a separate, small category palette decided in its own ADR amendment.
2. **Neutral is outlined, never grey-filled.** No grey pills or chips anywhere.
3. **Show a badge only when it tells the user something.** A value that is the same on almost
   every row is not shown as a badge.
4. **One status map:** `src/app/shared/ui/status-tones.ts` maps every product status to its
   French label and tone. No page maps a status to a colour.
5. **Shared components only:**

   | Component | What it is |
   |---|---|
   | `oc-badge` | pill: tint + text; neutral outlined |
   | `oc-status-dot` | dot + text, for dense tables |
   | `oc-count` | solid red = unread/new; red tint = needs action; outlined = just a number |
   | `oc-avatar` | one style everywhere: positive tint + positive text initials; never red or amber |
   | `oc-icon-tile` | tinted square behind an icon; icon in the tone's text colour, never `#1FBF9A` |
   | `oc-empty-value` | muted « — », read out as « Non renseigné »; never bold |
   | Table style | white header + hairline, header labels 12px/600 muted, full-width hover `#F1F4F3`, selected row positive tint |

6. **Clinical tints** (guidelines §8, owned by G-1) must use these hues. Their exact mapping is
   aligned with G-1 during the chart/consultation slice.
7. **Brand teal `#1FBF9A`** is a fill (buttons, dots, selected segments) and never a text or
   icon colour on a light background.

Default status mapping (extended in `status-tones.ts`):

| Tone | Examples |
|---|---|
| positive | Confirmé, Prêt, Lié à OmniCare, Disponible, selected row |
| attention | En attente, Demande, En préparation, Doublon possible, En retard, À clôturer |
| danger | Urgent, Absent, Échec, Critique, errors, unread notifications |
| live | En cours, current consultation |
| neutral | Terminé, Annulé (struck through), Brouillon, Passé, Manuel |

## 4. Consequences
- **Easier:** one place to change a colour or a status label. New features get the look for
  free. Colour carries meaning again.
- **Harder:** every page migrates its local pills, avatars and colours to the shared components.
- **Rollout:** ADR-013 S2–S5 are merged into this rollout so every file is touched once. Steps:
  1. Lock (this ADR, guidelines §10, CLAUDE.md, AGENTS.md).
  2. Tokens.
  3. Shared components + `status-tones.ts` + design-system page.
  4. Page slices: clinic, platform-admin, patient, login; then doctor with G-1 (patients, home,
     calendar, waiting room, requests/urgent, settings, documents, consultation/chart).
  5. Guardrails.
- **Guardrails (step 5):** `tools/check-ui-boundaries.mjs` fails on:
  - raw colours in `src/app/features/**` (ratchet baseline that shrinks per slice)
  - undefined `--oc-*` tokens
  - `--oc-color-information*` or other retired tokens
  - card shadows and gradients
- **Product changes are out of scope:** merging « Statut externe » + « Dossier médical » into
  « À vérifier », or dropping « Manuel », are decided per page with its owner.
- **Transition:** `--oc-color-information*` (blue) keeps its value until each use is remapped in
  steps 3–4. Aliasing it blindly would turn « En cours » grey.

## 5. Security & compliance impact
None on authZ, encryption, audit or data residency: presentation only. Accessibility improves:
- every text/tint pair is at least 5.39:1
- status is never colour alone
- missing values are announced
French-only UI rule unchanged.

## 6. Self-roast
| Weak point | Answer |
|---|---|
| Red covers both "danger now" and errors; red badges could become common and cause alarm fatigue | Accepted with rule 3: only show badges that carry a signal. Review red usage per slice. |
| One avatar style loses per-person colour | Accepted: the name is always next to the avatar; per-person colours were random and confusing, and inaccessible for colour-blind users. |
| Removing blue breaks the habit that "info = blue" | Accepted: info is the neutral tone. Category colours can be added later through an amendment. |
| Clinical tints (blood, antécédents) do not map cleanly onto 5 tones | Deferred to the chart/consultation slice with G-1. Rule 6 forbids new hues meanwhile. |
| Migration is long (628 hex values, ~120 treatments) | The ratchet in step 5 stops new drift on day one of step 5; slices shrink the baseline. |

## 7. Approval
1. ☐ Five tones by meaning (neutral, positive, attention, danger, live), values as in §3
2. ☐ Violet only for « En cours » / current consultation
3. ☐ No blue for statuses; category colours only via a later amendment
4. ☐ Neutral outlined, no grey pills
5. ☐ Shared components + single `status-tones.ts`
6. ☐ Rollout merged with ADR-013 S2–S5; doctor slices scheduled with G-1
7. ☐ Product changes (« À vérifier », « Manuel ») decided per page, outside this ADR

## Sources
- Carbon, Status indicator pattern: https://carbondesignsystem.com/patterns/status-indicator-pattern/
- Carbon, Data table style: https://carbondesignsystem.com/components/data-table/style
- Shopify Polaris, Badge: https://polaris.shopify.com/components/badge
- Stripe Apps, Badge: https://docs.stripe.com/stripe-apps/components/badge
- GitHub Primer, Label: https://primer.style/components/label
- Atlassian, avatar colour accessibility request: https://jira.atlassian.com/browse/ACCESS-1145
- Baymard, UI badges: https://baymard.com/blog/badge-ui
- WCAG 2.1 non-text contrast (1.4.11): https://www.w3.org/WAI/WCAG21/Understanding/non-text-contrast.html
