# OmniCare doctor demo: roadmap and status

**Goal:** a link we send to doctors (Railway). It opens straight on the doctor dashboard, with no
login. Every button works with no backend, and it holds 3 months of realistic data.

**Rules (CTO, 2026-11-26)**
- The UI is **100 % identical** to today's production doctor pages (`OmniCare-FrontEnd` as of
  2026-11-22). We do **not** edit `src/app/features/**`, `src/app/shared/**` or `src/app/core/**`.
  Only the backend is replaced.
- Pages that production shows as « non disponible » stay hidden: Analyses, Prescriptions,
  Résultats, Facturation, Préparation urgences, Communication.
- Persona: « Dr Démo OmniCare », médecine générale, 2 cabinets (El Menzah 6 and Les Berges du Lac 2).
- Production `OmniCare-FrontEnd` is never touched for this goal.

## How it works

| Piece | File |
|---|---|
| Build | `angular.json` configurations `doctor-demo` (static, `dist/doctor-demo`) and `doctor-demo-dev` (serve) |
| No login | `src/app/demo/auth-mode.demo.ts` + `src/app/demo/app.routes.demo.ts` (every entry URL → `/doctor/command`) |
| Fake backend | `src/app/demo/application-http-interceptors.demo.ts` → `backend/demo-backend.interceptor.ts` |
| Realtime | `src/app/demo/realtime.service.demo.ts` (always « live », no socket) |
| Data | `backend/seed/world.ts` (deterministic per day, relative to now) + `backend/handlers/*.module.ts` |
| Saved changes | `localStorage['omnicare.doctorDemo.changes']`, same browser and same day; `?reset` wipes them |

The seed generates 340 patients, about 1,330 appointments over the 91 past days and the next 35,
about 990 completed consultations (note, vitals, diagnoses, prescription, lab/imaging orders,
certificates, PDFs), 18 open booking requests, 300+ closed ones and about 140 patient documents.

## Endpoint ownership (one module file each, in `backend/handlers/`)

| Module | Owns (paths under `/api/v1`) | Inventory |
|---|---|---|
| `shell` | `/auth/**`, `/me/access`, `/notifications/**`, `/me/document-templates/**` | A, D §1.4, E |
| `settings` | `/me/**` except the rows above and below (profile, readiness, practice-locations, qualifications, care-capabilities, equipment, coverage, notification preferences, account security, sessions, `/me/secretaries/**`) | E |
| `patients` | `/patients/**` except `/patients/{id}/appointments/**` | B |
| `scheduling` | `/appointments/**` (incl. availability rules/exceptions/slots/stats), `/doctor/scheduled-care/**`, `/doctor/booking-requests/**`, calendar summary/day slots, `/waiting-room/**`, `/urgent-requests/**`, `/me/urgent-cabinet/**`, `/patients/{id}/appointments/**` | C |
| `consultation` | `/doctor/consultations/**`, `/doctor/rx-templates/**` | D |
| `catalogs` | `/catalogs/**` + `public/demo/catalogs/*.json` | D §2.6–2.7, §4 |

Cross-module APIs: `consultation-artifacts.ts` (owner consultation), `availability.ts` (owner
scheduling), `catalog-store.ts` (owner catalogs).

## Roadmap

| # | Step | Status |
|---|---|---|
| 0 | Inspect the doctor dashboard: 5 endpoint inventories (~230 calls) | done |
| 1 | Project copy, demo build config, no-login entry, realtime stub, fake-backend core, PDF/PNG generators | done |
| 2 | Shared 3-month world (patients, appointments, consultations, requests, documents) | done |
| 3 | Six handler modules in parallel (table above), each tested in the browser | done |
| 4 | Full click-through of every screen and button; fix gaps; unhandled-request list must be empty | done (16 routes + full consultation flow on the production build: 0 unhandled, 0 errors) |
| 5 | Polish: catalog units/routes for 630 capsules, PDF header, deep links on first load, save on page close | done |
| 6 | Production static build + Railway config (`railway.json`, static server with SPA fallback) + deploy guide | done; deploy = CTO (docs/DEPLOY_RAILWAY.md) |
| 7 | Hand-over: demo script (what to click), known limits | todo |

## Not clicked in the browser yet (handlers exist)
Duplicate-patient list and 409 phone conflict, abort of a consultation, « Demander l’accès » for a
restricted OmniCare patient, walk-in drawer search, « Annuler l’arrivée », team « Mettre fin »,
phone/tablet widths.

## Same as production (not demo bugs)
- Accueil « Rendez-vous à démarrer » always says « Motif non renseigné » (hard-coded in the page).
- Notifications about documents / lab results open « Cette destination n’est pas disponible ».
- The waiting room shows live arrivals only during consulting hours (data is relative to now).

## Known limits (by design)
- Data lives in the visitor's browser; each doctor gets their own copy. Changes are kept for the
  day in the same browser.
- No real-time push between two open tabs.
- Generated PDFs say « Document de démonstration ».
- Catalogs come from real sources (medication registry xlsx: 4,784 products + 32 demo brands with
  ids ≥ 900001; JORT 2025 biology nomenclature: 1,360 acts). ECBU and coproculture are missing from
  the official CSV, so they were added under demo codes BBB010010 / BBB010030.
