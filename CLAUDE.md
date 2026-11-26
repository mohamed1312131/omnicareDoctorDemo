# OmniCare front-end

Before any UI work, read **`docs/ui-guidelines.md`**. It covers tokens, the "NG-ZORRO first" rule,
the shared primitives, the single appointment-status mapping and the "French only" rule. Angular
conventions are in `AGENTS.md`.

**Visual system (ADR-013 + ADR-014):** white page, white cards with hairline borders, no card
shadows (guidelines §9). Small elements (badges, dots, counts, avatars, icon tiles, tables, empty
values) use the shared components with a `tone` (`neutral`, `positive`, `attention`, `danger`,
`live`); never write a colour or map a status to a colour in a page (guidelines §10). Rollout
status and context: `docs/design/ui-rollout-context.md`.

After a change, run `npx ng test --watch=false` and `npx ng build --configuration production`.
