import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { fr_FR, provideNzI18n } from 'ng-zorro-antd/i18n';

import { OMNICARE_ICONS } from '../../../app.icons';
import { RUNTIME_CONFIG } from '../../../core/config/runtime-config';
import { FormUnitImportResult } from './nomenclature-api.models';
import { MedicationFormUnitsCard } from './medication-form-units-card';

const URL = '/api/v1/admin/nomenclatures/MEDICATION_REGISTRY/form-units';

describe('MedicationFormUnitsCard (G-10 C6a « Unités et voies par forme »)', () => {
  let fixture: ComponentFixture<MedicationFormUnitsCard>;
  let card: MedicationFormUnitsCard;
  let http: HttpTestingController;
  let saved: FormUnitImportResult[];

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [MedicationFormUnitsCard],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideNzIcons(OMNICARE_ICONS),
        provideNzI18n(fr_FR),
        { provide: RUNTIME_CONFIG, useValue: { apiBaseUrl: '/api/v1' } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MedicationFormUnitsCard);
    card = fixture.componentInstance;
    saved = [];
    card.saved.subscribe((result) => saved.push(result));
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    fixture.destroy();
  });

  const byTestId = (id: string): HTMLElement | null => (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`);
  const text = (): string => (fixture.nativeElement as HTMLElement).textContent ?? '';

  function pick(name = 'med-forms.csv', size = 4200): File {
    const file = new File([new Uint8Array(size)], name, { type: 'text/csv' });
    card.beforeUpload(file as never);
    fixture.detectChanges();
    return file;
  }

  function catalogProblem(status: number, code: string, detail: string, extra: Record<string, unknown> = {}) {
    return {
      body: { type: `https://api.omnicare.tn/problems/catalog/${code.toLowerCase()}`, title: 'x', status, detail, code, ...extra },
      opts: { status, statusText: 'Error' },
    };
  }

  it('initial state: title, the file columns and the optional « Vérifié par » field, no result yet', () => {
    expect(text()).toContain('Unités et voies par forme');
    expect(text()).toContain('form_key, default_dose_unit, default_route');
    expect((fixture.nativeElement as HTMLElement).querySelector('label[for="form-units-validated-by"]')!.textContent).toBe('Vérifié par');
    expect(byTestId('form-units-result')).toBeNull();
    expect(byTestId('form-units-report')).toBeNull();
  });

  it('without a file: a French message, nothing is sent', () => {
    card.send();
    fixture.detectChanges();

    expect(byTestId('form-units-file-error')!.textContent).toBe('Choisissez le fichier des unités et voies par forme.');
    http.expectNone(URL);
  });

  it('an .xls file is refused before sending (.xlsx or .csv only)', () => {
    pick('formes.xls');
    card.send();
    fixture.detectChanges();

    expect(byTestId('form-units-file-error')!.textContent).toBe('Format non pris en charge. Envoyez un fichier .xlsx ou .csv.');
    http.expectNone(URL);
  });

  it('a name of 2 characters is refused before sending', () => {
    pick();
    card.validatedBy.setValue('Dr');
    card.send();
    fixture.detectChanges();

    expect(byTestId('form-units-validator-error')!.textContent).toContain('3 à 120 caractères');
    http.expectNone(URL);
  });

  it('saved with « Vérifié par »: « 149 formes · 140 avec unité · 135 avec voie », visible to doctors', () => {
    pick();
    card.validatedBy.setValue('  Dr Amel   Ben Salah ');
    card.send();
    const request = http.expectOne(URL);
    const body = request.request.body as FormData;
    expect(request.request.method).toBe('POST');
    expect(body.get('validatedBy')).toBe('Dr Amel Ben Salah');
    expect((body.get('file') as File).name).toBe('med-forms.csv');
    expect(request.request.headers.get('Idempotency-Key')).toBeTruthy();
    request.flush({ forms: 149, withUnit: 140, withRoute: 135, validated: true });
    fixture.detectChanges();

    expect(byTestId('form-units-summary')!.textContent).toBe('149 formes · 140 avec unité · 135 avec voie');
    expect(byTestId('form-units-visible')!.textContent).toContain('les médecins reçoivent ces unités et voies par défaut');
    expect(byTestId('form-units-hidden')).toBeNull();
    expect(saved).toEqual([{ forms: 149, withUnit: 140, withRoute: 135, validated: true }]);
    expect(card.validatedBy.value).toBe('');
  });

  it('saved without « Vérifié par »: no name sent, « masqué aux médecins »', () => {
    pick();
    card.send();
    const request = http.expectOne(URL);
    expect((request.request.body as FormData).has('validatedBy')).toBe(false);
    request.flush({ forms: 149, withUnit: 140, withRoute: 135, validated: false });
    fixture.detectChanges();

    expect(byTestId('form-units-hidden')!.textContent).toContain('Enregistré mais masqué aux médecins');
    expect(byTestId('form-units-visible')).toBeNull();
  });

  it('refused file: the error table in French (column names translated), nothing saved, the key is kept for a retry', () => {
    pick();
    card.validatedBy.setValue('Dr Amel Ben Salah');
    card.send();
    const first = http.expectOne(URL);
    const problem = catalogProblem(422, 'FILE_VALIDATION_FAILED', 'Le fichier contient 2 erreur(s). Rien n\'a été enregistré.', {
      errorCount: 2,
      truncated: false,
      errors: [
        { row: 2, column: 'default_dose_unit', message: 'Unité inconnue. Valeurs admises : TABLET, CAPSULE, MG, G, ML, DROP, SACHET, IU, PUFF, APPLICATION, ou vide.' },
        { row: 5, column: 'form_key', message: 'Forme en double : déjà donnée ligne 2.' },
      ],
    });
    first.flush(problem.body, problem.opts);
    fixture.detectChanges();

    expect(byTestId('form-units-report-title')!.textContent).toBe('Le fichier contient 2 erreur(s). Rien n\'a été enregistré.');
    const rows = Array.from(byTestId('form-units-report-table')!.querySelectorAll('tbody tr')).map((row) => row.textContent ?? '');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('Unité par défaut');
    expect(rows[0]).toContain('Unité inconnue.');
    expect(rows[1]).toContain('Forme');
    expect(byTestId('form-units-result')).toBeNull();
    expect(saved).toEqual([]);
    expect(text()).not.toContain('FILE_VALIDATION_FAILED');

    card.send();
    const retry = http.expectOne(URL);
    expect(retry.request.headers.get('Idempotency-Key')).toBe(first.request.headers.get('Idempotency-Key'));
    retry.flush({ forms: 149, withUnit: 140, withRoute: 135, validated: true });
    fixture.detectChanges();
    expect(byTestId('form-units-report')).toBeNull();
  });

  it('any other refusal is one French sentence', () => {
    pick();
    card.send();
    const problem = catalogProblem(415, 'FORM_UNIT_FILE_FORMAT', 'Envoyez le fichier des formes en .xlsx ou en .csv (UTF-8).');
    http.expectOne(URL).flush(problem.body, problem.opts);
    fixture.detectChanges();

    expect(byTestId('form-units-error')!.textContent).toBe('Envoyez le fichier des formes en .xlsx ou en .csv (UTF-8).');
    expect(byTestId('form-units-report')).toBeNull();
  });
});
