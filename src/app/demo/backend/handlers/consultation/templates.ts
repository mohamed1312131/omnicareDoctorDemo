import type { DemoDb } from '../../core/db';
import { DemoReply, DemoRouter, badRequest } from '../../core/http';
import { freshId } from '../../core/rng';
import { ensureCatalogsLoaded, findMedicationByName } from '../catalog-store';
import { bodyOf } from './live';

interface TemplateLine {
  productId?: number | null;
  dci?: { dci: string; dosage: string; form: string } | null;
  name?: string | null;
  sig?: Record<string, unknown> | null;
}

interface StoredTemplate {
  id: string;
  label: string;
  lines: TemplateLine[];
  version: number;
  /** Demo starter templates are resolved against the catalog on read. */
  starter?: { name: string; strength: string }[];
}

const DOC = 'consultation.rxTemplates';

const sig = (amount: number, unit: string, times: number, days: number, extra: Record<string, unknown> = {}) => ({
  dose: { amount, unit },
  route: 'ORAL',
  frequency: { timesPerDay: times, text: null },
  duration: { value: days, unit: 'DAY' },
  longTerm: false,
  ...extra,
});

function starters(): StoredTemplate[] {
  const make = (label: string, lines: { name: string; strength: string; sig: Record<string, unknown> }[]): StoredTemplate => ({
    id: freshId(),
    label,
    version: 1,
    lines: lines.map((line) => ({ name: `${line.name} ${line.strength}`, sig: line.sig })),
    starter: lines.map((line) => ({ name: line.name, strength: line.strength })),
  });
  return [
    make('Rhinopharyngite adulte', [
      { name: 'Doliprane', strength: '1000 mg', sig: sig(1, 'TABLET', 3, 5, { asNeeded: true, maxPerDay: 3, quantity: 1 }) },
      { name: 'Physiomer', strength: '', sig: { dose: { amount: 2, unit: 'SPRAY' }, route: 'NASAL', frequency: { timesPerDay: 3, text: null }, duration: { value: 5, unit: 'DAY' }, longTerm: false, quantity: 1 } },
    ]),
    make('Angine bactérienne', [
      { name: 'Amoxil', strength: '1 g', sig: sig(1, 'TABLET', 2, 6, { quantity: 2 }) },
      { name: 'Doliprane', strength: '1000 mg', sig: sig(1, 'TABLET', 3, 4, { asNeeded: true, maxPerDay: 3, quantity: 1 }) },
    ]),
    make('Gastro-entérite', [
      { name: 'Smecta', strength: '3 g', sig: sig(1, 'SACHET', 3, 3, { quantity: 1 }) },
      { name: 'Adiaril', strength: '', sig: sig(1, 'SACHET', 3, 3, { quantity: 1 }) },
    ]),
    make('Renouvellement HTA', [
      { name: 'Amlor', strength: '5 mg', sig: { dose: { amount: 1, unit: 'CAPSULE' }, route: 'ORAL', frequency: { timesPerDay: 1, text: null }, duration: null, longTerm: true, quantity: 3 } },
    ]),
  ];
}

export function registerTemplateRoutes(router: DemoRouter, db: DemoDb): void {
  const all = () => db.doc<StoredTemplate[]>(DOC, starters);

  router.get('/doctor/rx-templates', async () => {
    await ensureCatalogsLoaded();
    return {
      items: all().map((template) => {
        const lines = template.starter
          ? template.lines.map((line, index) => {
              const wanted = template.starter?.[index];
              const product = wanted === undefined ? undefined : findMedicationByName(wanted.name, wanted.strength || null);
              return product === undefined ? line : { productId: product.i, sig: line.sig };
            })
          : template.lines;
        return { id: template.id, label: template.label, lines, version: template.version, withdrawnProductIds: [] };
      }),
    };
  });

  router.post('/doctor/rx-templates', (request) => {
    const body = bodyOf<{ label?: string; lines?: TemplateLine[] }>(request);
    const label = (body.label ?? '').trim();
    if (label === '' || label.length > 40) throw badRequest('INVALID_LABEL', 'Nom de modèle invalide.');
    if (!Array.isArray(body.lines) || body.lines.length === 0) throw badRequest('INVALID_LINES', 'Ordonnance vide.');
    const template: StoredTemplate = { id: freshId(), label, lines: body.lines, version: 1 };
    db.setDoc(DOC, [...all(), template]);
    return new DemoReply(201, { id: template.id, label, lines: template.lines, version: 1, withdrawnProductIds: [] });
  });
}
