/**
 * OWNER: catalogs module. Medication registry and biology nomenclature served by the demo, loaded
 * from `public/demo/catalogs/*.json` (fetched once, cached). Shapes are the production wire payloads
 * (`MedicationCatalogPayload`, `LabCatalogPayload`).
 */
export interface DemoMedicationProduct {
  readonly i: number;
  readonly n: string;
  readonly d: string;
  readonly f: string;
  readonly dci: string;
  readonly u?: string;
  readonly r?: string;
  readonly t?: string;
  readonly g?: string;
}

export interface DemoLabAct {
  readonly c: string;
  readonly l: string;
  readonly s?: string;
  readonly h?: string | null;
  readonly f: string;
  readonly k: string;
  readonly p: number;
}

export const MEDICATION_RELEASE_ID = 'demo-medication-release';
export const LAB_RELEASE_ID = 'demo-biology-release';

/** Stable validators: the files never change inside one build, so a reload answers 304. */
export const MEDICATION_ETAG = '"demo-medication-release-2"';
export const LAB_ETAG = '"demo-biology-release-1"';

interface MedicationPayload {
  readonly products: readonly DemoMedicationProduct[];
  readonly [key: string]: unknown;
}
interface LabPayload {
  readonly acts: readonly DemoLabAct[];
  readonly [key: string]: unknown;
}
interface FrequentFile {
  readonly medications: unknown;
  readonly biology: unknown;
}

interface Loaded {
  readonly medications: MedicationPayload;
  readonly biology: LabPayload;
  readonly frequent: FrequentFile;
  readonly byId: ReadonlyMap<number, DemoMedicationProduct>;
  readonly byName: ReadonlyMap<string, readonly DemoMedicationProduct[]>;
  readonly byCode: ReadonlyMap<string, DemoLabAct>;
}

let loading: Promise<Loaded> | null = null;
let loaded: Loaded | null = null;

/** Accent- and case-insensitive text. */
function fold(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toLocaleLowerCase('fr')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Dosage comparison key: « 1 g » ≡ « 1000 mg », « 12,5 » ≡ « 12.5 », « — » ≡ nothing. */
function doseKey(value: string | null | undefined): string {
  const text = fold(value).replace(/(\d),(?=\d)/g, '$1.').replace(/[—–]/g, '');
  return text
    .replace(/(\d+(?:\.\d+)?) ?(mg|ml|ui|gr|g|mcg|ug|µg)(?![a-z0-9])/g, (_all, amount: string, unit: string) => {
      let number = Number(amount);
      let outUnit = unit;
      if (unit === 'g' || unit === 'gr') {
        number *= 1000;
        outUnit = 'mg';
      } else if (unit === 'mcg' || unit === 'ug') {
        outUnit = 'µg';
      }
      return `${Math.round(number * 1000) / 1000} ${outUnit}`;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function assetUrl(file: string): string {
  const base = typeof document !== 'undefined' ? document.baseURI : '/';
  return new URL(`demo/catalogs/${file}`, base).toString();
}

async function fetchJson<T>(file: string): Promise<T> {
  const response = await fetch(assetUrl(file));
  if (!response.ok) throw new Error(`catalog file ${file}: HTTP ${response.status}`);
  return (await response.json()) as T;
}

function load(): Promise<Loaded> {
  loading ??= (async () => {
    const [medications, biology, frequent] = await Promise.all([
      fetchJson<MedicationPayload>('medications.json'),
      fetchJson<LabPayload>('biology.json'),
      fetchJson<FrequentFile>('frequent.json'),
    ]);
    const byId = new Map<number, DemoMedicationProduct>();
    const byName = new Map<string, DemoMedicationProduct[]>();
    for (const product of medications.products) {
      byId.set(product.i, product);
      const key = fold(product.n);
      const list = byName.get(key) ?? [];
      list.push(product);
      byName.set(key, list);
    }
    // Products added for the demo cases (id >= 900000) win a tie: their form / unit match the seeded visits.
    for (const list of byName.values()) list.sort((a, b) => Number(b.i >= 900000) - Number(a.i >= 900000) || a.i - b.i);
    const byCode = new Map<string, DemoLabAct>();
    for (const act of biology.acts) byCode.set(act.c, act);
    loaded = { medications, biology, frequent, byId, byName, byCode };
    return loaded;
  })().catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

/** Loads both catalogs once; later calls resolve immediately. */
export function ensureCatalogsLoaded(): Promise<void> {
  return load().then(() => undefined);
}

/** Full medication payload (`GET /catalogs/medications/current`). */
export function medicationCatalog(): Promise<unknown> {
  return load().then((data) => data.medications);
}

/** Full biology payload (`GET /catalogs/nomenclatures/BIOLOGY/current`). */
export function labCatalog(): Promise<unknown> {
  return load().then((data) => data.biology);
}

/** « Mes médicaments fréquents » (`/catalogs/medications/my-frequent`). */
export function medicationFrequent(): Promise<unknown> {
  return load().then((data) => data.frequent.medications);
}

/** « Mes analyses fréquentes » (`/catalogs/nomenclatures/BIOLOGY/my-frequent`). */
export function labFrequent(): Promise<unknown> {
  return load().then((data) => data.frequent.biology);
}

/** Sync lookups, valid after `ensureCatalogsLoaded()` resolved. */
export function findMedicationProduct(productId: number): DemoMedicationProduct | undefined {
  return loaded?.byId.get(productId);
}

/**
 * Brand (case / accent insensitive) and, when given, strength (« 1 g » ≡ « 1000 mg »; « — » or empty
 * means any). Several matches: the demo-case product first.
 */
export function findMedicationByName(name: string, strength?: string | null): DemoMedicationProduct | undefined {
  if (loaded === null) return undefined;
  const wanted = doseKey(strength);
  const exact = loaded.byName.get(fold(name)) ?? [];
  if (exact.length > 0) {
    if (wanted === '') return exact[0];
    const hit = exact.find((product) => doseKey(product.d) === wanted);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

export function findLabAct(code: string): DemoLabAct | undefined {
  return loaded?.byCode.get(code);
}
