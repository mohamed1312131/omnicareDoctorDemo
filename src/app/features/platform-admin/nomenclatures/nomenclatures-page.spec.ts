import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { fr_FR, provideNzI18n } from 'ng-zorro-antd/i18n';

import { OMNICARE_ICONS } from '../../../app.icons';
import { AuthTokenStore } from '../../../core/auth/auth-token.store';
import { RUNTIME_CONFIG } from '../../../core/config/runtime-config';
import { NomenclatureRelease } from './nomenclature-api.models';
import { NomenclaturesPage } from './nomenclatures-page';
import { diffOf, draftRelease, helpersOf, medicationDiffOf, medicationDraft, medicationRelease, release } from './nomenclature.testing';

const RELEASES = '/api/v1/admin/nomenclatures/BIOLOGY/releases';
const MEDICINES = '/api/v1/admin/nomenclatures/MEDICATION_REGISTRY/releases';
const NBSP = ' ';

describe('NomenclaturesPage (G-6 A5)', () => {
  let fixture: ComponentFixture<NomenclaturesPage>;
  let page: NomenclaturesPage;
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-20T10:00:00Z'));
    sessionStorage.clear();
    TestBed.configureTestingModule({
      imports: [NomenclaturesPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideNzIcons(OMNICARE_ICONS),
        provideNzI18n(fr_FR),
        { provide: RUNTIME_CONFIG, useValue: { apiBaseUrl: '/api/v1' } },
      ],
    });
    TestBed.inject(AuthTokenStore).setSession({
      accessToken: 'admin-access-token', tokenType: 'Bearer', expiresAt: '2026-11-20T12:10:00Z',
      refreshToken: 'admin-refresh-token', refreshExpiresAt: '2026-11-21T00:00:00Z',
      user: { id: 'admin-1', role: 'ADMIN', mustChangePassword: false },
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(NomenclaturesPage);
    page = fixture.componentInstance;
  });

  afterEach(() => {
    http.verify();
    fixture.destroy();
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => (node.innerHTML = ''));
    sessionStorage.clear();
    vi.useRealTimers();
  });

  const text = (): string => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const byTestId = (id: string): HTMLElement | null => (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`);

  function flushList(releases: readonly NomenclatureRelease[]): void {
    http.expectOne((request) => request.method === 'GET' && request.url === RELEASES).flush(releases);
    fixture.detectChanges();
  }

  function flushDiff(id = 'rel-draft'): void {
    http.expectOne(`${RELEASES}/${id}/diff`).flush(diffOf());
    fixture.detectChanges();
  }

  function catalogProblem(status: number, code: string, detail: string, extra: Record<string, unknown> = {}) {
    return {
      body: { type: `https://api.omnicare.tn/problems/catalog/${code.toLowerCase()}`, title: 'x', status, detail, code, ...extra },
      opts: { status, statusText: 'Error' },
    };
  }

  function pickFile(name = 'OmniCare_lab_acts_JORT94_2025.xlsx', size = 129385): File {
    const file = new File([new Uint8Array(size)], name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    page.beforeUpload(file as never);
    page.form.setValue({ label: 'JORT 94-2025', sourceRef: 'Arrêté du 18/07/2025, JORT n°94 du 22/07/2025' });
    return file;
  }

  it('no draft: shows the upload card and the versions with French statuses', () => {
    fixture.detectChanges();
    flushList([
      release(),
      release({ id: 'rel-future', label: 'JORT 12-2027', effectiveFrom: '2027-01-01', current: false, publishedBy: 'admin-2' }),
      release({ id: 'rel-retired', label: 'JORT 01-2026', status: 'RETIRED', current: false, retireReason: 'Mauvais fichier', closedAt: '2026-11-20T08:00:00Z' }),
      release({ id: 'rel-discarded', label: 'Essai', status: 'DISCARDED', effectiveFrom: null, current: false, publishedBy: null, publishedAt: null }),
    ]);

    expect(byTestId('upload-card')).not.toBeNull();
    expect(byTestId('draft-card')).toBeNull();
    const table = byTestId('versions-table')!.textContent!;
    for (const label of ['En vigueur', 'Publiée', 'Retirée', 'Annulée']) expect(table).toContain(label);
    expect(table).toContain('01/01/2027 (à venir)');
    expect(table).toContain(`1${NBSP}360`);
    expect(table).toContain('Vous');
    expect(table).toContain('Un autre administrateur');
    expect(table).toContain('20/11/2026 à 02:04');
    expect(table).toContain('Mauvais fichier');
    expect(table).not.toMatch(/PUBLISHED|RETIRED|DISCARDED|DRAFT/);
  });

  it('draft: shows counts and tabs instead of the upload card', () => {
    fixture.detectChanges();
    flushList([draftRelease(), release()]);
    flushDiff();

    expect(byTestId('upload-card')).toBeNull();
    expect(byTestId('draft-summary')!.textContent).toBe(`1${NBSP}360 actes · 42 nouveaux · 15 modifiés · 3 supprimés`);
    for (const tab of ['Ajoutés', 'Modifiés', 'Supprimés', 'Bundles concernés']) expect(text()).toContain(tab);
    expect(byTestId('added-table')!.textContent).toContain('BBB999001');
    expect(text()).toContain('Annuler ce brouillon');
    expect(text()).toContain('Comparé à la version en vigueur JORT 94-2025 (depuis le 20/11/2026).');

    const tabs = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    tabs.find((tab) => tab.textContent?.includes('Modifiés'))!.click();
    fixture.detectChanges();
    expect(byTestId('changed-table')!.textContent).toContain('B 30');
    expect(byTestId('changed-table')!.textContent).toContain('B 35');
    tabs.find((tab) => tab.textContent?.includes('Bundles'))!.click();
    fixture.detectChanges();
    expect(byTestId('bundles-table')!.textContent).toContain('Bilan glycémique');
  });

  it('B4c draft: « 2 noms courts · 3 abréviations (à vérifier) » and a « Noms courts » tab listing them', () => {
    fixture.detectChanges();
    flushList([draftRelease(), release()]);
    http.expectOne(`${RELEASES}/rel-draft/diff`).flush(diffOf({ helpers: helpersOf() }));
    fixture.detectChanges();

    expect(byTestId('draft-helpers')!.textContent).toBe('2 noms courts · 3 abréviations (à vérifier)');
    expect(page.helpersSummary()).toBe('2 noms courts · 3 abréviations (à vérifier)');
    const tabs = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    tabs.find((tab) => tab.textContent?.includes('Noms courts'))!.click();
    fixture.detectChanges();
    const rows = Array.from(byTestId('helpers-table')!.querySelectorAll('tbody tr')).map((row) =>
      Array.from(row.querySelectorAll('td')).map((cell) => cell.textContent?.trim()));
    expect(rows).toEqual([
      ['BEB000070', 'Hémogramme ou NFS (Numération et Formule Sanguine) : numération des hématies…', 'Hémogramme (NFS)', 'nfs ; hemogramme'],
      ['BMB000510', 'Urines : Examen cytobactériologique des urines (ECBU)', 'ECBU', '—'],
      ['BCB001840', 'Protéine C réactive (CRP)', '—', 'crp'],
    ]);
    expect(byTestId('helpers-table')!.querySelector('.clamp-2')!.getAttribute('title')).toContain('Hémogramme ou NFS');
  });

  it('B4c draft without short names: no count line, no « Noms courts » tab', () => {
    fixture.detectChanges();
    flushList([draftRelease(), release()]);
    flushDiff();
    expect(byTestId('draft-helpers')).toBeNull();
    expect(text()).not.toContain('Noms courts');
    expect(page.helpersSummary()).toBeNull();
  });

  it('B4c publish: the validating doctor goes in the body', () => {
    fixture.detectChanges();
    flushList([draftRelease(), release()]);
    http.expectOne(`${RELEASES}/rel-draft/diff`).flush(diffOf({ helpers: helpersOf() }));
    page.openPublish();
    page.publish({ effectiveFrom: '2027-01-01', expectedVersion: 0, confirmItemCount: 1360, helpersValidatedBy: 'Dr Amel Ben Salah' });
    const request = http.expectOne(`${RELEASES}/rel-draft/publish`);
    expect(request.request.body).toEqual({ effectiveFrom: '2027-01-01', expectedVersion: 0, confirmItemCount: 1360, helpersValidatedBy: 'Dr Amel Ben Salah' });
    const problem = catalogProblem(400, 'HELPERS_VALIDATOR_INVALID',
      'Indiquez le nom du médecin qui a vérifié les noms courts et les abréviations (3 à 120 caractères), ou laissez le champ vide.');
    request.flush(problem.body, problem.opts);
    fixture.detectChanges();
    expect(page.publishError()).toBe('Indiquez le nom du médecin qui a vérifié les noms courts et les abréviations (3 à 120 caractères), ou laissez le champ vide.');
    expect(page.publishOpen()).toBe(true);
  });

  it('error report: 422 lists every line and says nothing was saved', () => {
    fixture.detectChanges();
    flushList([release()]);
    pickFile('liste.csv', 2048);
    fixture.detectChanges();
    // Through the real « Importer » button: the form must submit through Angular, never natively.
    const submitEvent = new Event('submit', { cancelable: true });
    byTestId('upload-form')!.dispatchEvent(submitEvent);
    expect(submitEvent.defaultPrevented).toBe(true);
    const request = http.expectOne((r) => r.method === 'POST' && r.url === RELEASES);
    const body = request.request.body as FormData;
    expect(body.get('label')).toBe('JORT 94-2025');
    expect(body.get('sourceRef')).toContain('JORT n°94');
    expect((body.get('file') as File).name).toBe('liste.csv');
    expect(request.request.headers.get('Idempotency-Key')).toBeTruthy();
    const problem = catalogProblem(422, 'FILE_VALIDATION_FAILED', 'Le fichier contient des erreurs. Rien n\'a été enregistré.', {
      errorCount: 1003,
      truncated: true,
      errors: [
        { row: 3, column: 'key_letter', message: 'Lettre clé inconnue : valeurs admises B, HB, P, APB.' },
        { row: 9, column: 'code', message: 'Code déjà présent ligne 4.' },
      ],
    });
    request.flush(problem.body, problem.opts);
    fixture.detectChanges();

    expect(byTestId('report-title')!.textContent).toBe(`Le fichier contient 1${NBSP}003 erreur(s). Rien n'a été enregistré.`);
    expect(byTestId('report-truncated')!.textContent).toContain('Seules les 2 premières erreurs sont affichées');
    const rows = Array.from(byTestId('report-table')!.querySelectorAll('tbody tr')).map((row) => row.textContent ?? '');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('3');
    expect(rows[0]).toContain('Lettre clé');
    expect(rows[0]).toContain('Lettre clé inconnue');
    expect(text()).toContain('Ligne');
    expect(text()).toContain('Colonne');
    expect(text()).toContain('Problème');
    expect(text()).not.toContain('FILE_VALIDATION_FAILED');
    expect(byTestId('upload-card')).not.toBeNull();
  });

  it('upload: keeps the Idempotency-Key for a retry of the same file, then shows the new draft', () => {
    fixture.detectChanges();
    flushList([]);
    pickFile();
    page.upload();
    const first = http.expectOne((r) => r.method === 'POST' && r.url === RELEASES);
    first.flush(null, { status: 0, statusText: 'Unknown Error' });
    fixture.detectChanges();
    expect(byTestId('upload-error')!.textContent).toContain('injoignable');

    page.upload();
    const retry = http.expectOne((r) => r.method === 'POST' && r.url === RELEASES);
    expect(retry.request.headers.get('Idempotency-Key')).toBe(first.request.headers.get('Idempotency-Key'));
    retry.flush(draftRelease({ label: 'JORT 94-2025' }));
    flushList([draftRelease({ label: 'JORT 94-2025' })]);
    http.expectOne(`${RELEASES}/rel-draft/diff`).flush(diffOf({ base: null }));
    fixture.detectChanges();
    expect(byTestId('success')!.textContent).toContain(`Fichier importé : 1${NBSP}360 actes.`);
    expect(byTestId('draft-card')).not.toBeNull();
    expect(text()).toContain('Aucune version n’est en vigueur');
  });

  it('upload: a 409 (draft already open) is shown as returned and the list is reloaded', () => {
    fixture.detectChanges();
    flushList([]);
    pickFile();
    page.upload();
    const problem = catalogProblem(409, 'DRAFT_ALREADY_EXISTS',
      'Un brouillon existe déjà pour cette nomenclature. Publiez-le ou abandonnez-le avant d\'importer un autre fichier.');
    http.expectOne((r) => r.method === 'POST' && r.url === RELEASES).flush(problem.body, problem.opts);
    fixture.detectChanges();
    expect(page.uploadError()).toBe(problem.body.detail);
    flushList([draftRelease()]);
    flushDiff();
    expect(byTestId('draft-card')).not.toBeNull();
  });

  it('publish 409: the French message is shown as returned (never the code) and the list reloads', () => {
    fixture.detectChanges();
    flushList([draftRelease(), release()]);
    flushDiff();
    (byTestId('open-publish')!.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(page.publishOpen()).toBe(true);

    page.publish({ effectiveFrom: '2027-01-01', expectedVersion: 0, confirmItemCount: 1360 });
    const request = http.expectOne(`${RELEASES}/rel-draft/publish`);
    expect(request.request.body).toEqual({ effectiveFrom: '2027-01-01', expectedVersion: 0, confirmItemCount: 1360 });
    const problem = catalogProblem(409, 'PUBLISH_CONFLICT', 'Une autre publication vient d\'avoir lieu. Rechargez.');
    request.flush(problem.body, problem.opts);
    fixture.detectChanges();

    const shown = document.querySelector('[data-testid="publish-error"]')!.textContent;
    expect(shown).toBe('Une autre publication vient d\'avoir lieu. Rechargez.');
    expect(document.body.textContent).not.toContain('PUBLISH_CONFLICT');
    expect(page.publishOpen()).toBe(true);
    flushList([draftRelease({ version: 1 }), release()]);
  });

  it('publish 409 after the draft was cancelled elsewhere: the message stays on the page', () => {
    fixture.detectChanges();
    flushList([draftRelease(), release()]);
    flushDiff();
    page.openPublish();
    page.publish({ effectiveFrom: '2027-01-01', expectedVersion: 0, confirmItemCount: 1360 });
    const problem = catalogProblem(409, 'PUBLISH_CONFLICT', 'Une autre publication vient d\'avoir lieu. Rechargez.');
    http.expectOne(`${RELEASES}/rel-draft/publish`).flush(problem.body, problem.opts);
    flushList([draftRelease({ status: 'DISCARDED', version: 1 }), release()]);

    expect(page.publishOpen()).toBe(false);
    expect(byTestId('page-error')!.textContent).toBe('Une autre publication vient d\'avoir lieu. Rechargez.');
    expect(byTestId('upload-card')).not.toBeNull();
    expect(text()).not.toContain('PUBLISH_CONFLICT');
  });

  it('replace: sends the replaced version and its reason, then shows the result', () => {
    fixture.detectChanges();
    flushList([draftRelease(), release()]);
    flushDiff();
    page.openPublish();
    page.publish({
      effectiveFrom: '2026-11-20', expectedVersion: 0, confirmItemCount: 1360,
      replacesReleaseId: 'rel-current', replaceReason: 'Mauvais fichier publié',
    });
    const request = http.expectOne(`${RELEASES}/rel-draft/publish`);
    expect(request.request.body).toEqual({
      effectiveFrom: '2026-11-20', expectedVersion: 0, confirmItemCount: 1360,
      replacesReleaseId: 'rel-current', replaceReason: 'Mauvais fichier publié',
    });
    request.flush(draftRelease({ status: 'PUBLISHED', effectiveFrom: '2026-11-20', current: true, version: 1 }));
    flushList([
      draftRelease({ status: 'PUBLISHED', effectiveFrom: '2026-11-20', current: true, version: 1, publishedBy: 'admin-1', publishedAt: '2026-11-20T09:30:00Z' }),
      release({ status: 'RETIRED', current: false, retireReason: 'Mauvais fichier publié', closedAt: '2026-11-20T09:30:00Z' }),
    ]);
    expect(page.publishOpen()).toBe(false);
    expect(byTestId('success')!.textContent).toBe(
      'La version JORT 12-2026 est publiée à partir du 20/11/2026. Elle remplace la version précédente, désormais retirée.');
    expect(byTestId('upload-card')).not.toBeNull();
    expect(byTestId('versions-table')!.textContent).toContain('Retirée');
  });

  it('retire: explains why the only version in force cannot be retired', () => {
    fixture.detectChanges();
    flushList([release()]);
    (byTestId('retire-rel-current')!.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(page.retireOnlyInForce()).toBe(true);
    expect(document.querySelector('[data-testid="retire-refused"]')!.textContent)
      .toContain('seule en vigueur');
    expect(document.querySelector('[data-testid="retire-submit"]')).toBeNull();
  });

  it('retire: a future version is retired with its reason; a server refusal is shown in French', () => {
    fixture.detectChanges();
    const future = release({ id: 'rel-future', label: 'JORT 12-2027', effectiveFrom: '2027-01-01', current: false, version: 1 });
    flushList([release(), future]);
    page.openRetire(future);
    fixture.detectChanges();
    expect(page.retireOnlyInForce()).toBe(false);

    page.retire('Date d’effet erronée');
    let request: TestRequest = http.expectOne(`${RELEASES}/rel-future/retire`);
    expect(request.request.body).toEqual({ reason: 'Date d’effet erronée', expectedVersion: 1 });
    const problem = catalogProblem(409, 'LAST_EFFECTIVE_RELEASE',
      'Impossible de retirer la seule version en vigueur. Publiez d\'abord la version qui la remplace.');
    request.flush(problem.body, problem.opts);
    fixture.detectChanges();
    expect(page.retireError()).toBe(problem.body.detail);

    page.retire('Date d’effet erronée');
    request = http.expectOne(`${RELEASES}/rel-future/retire`);
    request.flush({ ...future, status: 'RETIRED' });
    flushList([release(), { ...future, status: 'RETIRED' }]);
    expect(byTestId('success')!.textContent).toBe('La version JORT 12-2027 est retirée.');
  });

  it('discard: « Annuler ce brouillon » sends the version and brings the upload card back', () => {
    fixture.detectChanges();
    flushList([draftRelease(), release()]);
    flushDiff();
    page.discard();
    const request = http.expectOne(`${RELEASES}/rel-draft/discard`);
    expect(request.request.body).toEqual({ expectedVersion: 0 });
    request.flush(draftRelease({ status: 'DISCARDED' }));
    flushList([draftRelease({ status: 'DISCARDED' }), release()]);
    expect(byTestId('upload-card')).not.toBeNull();
    expect(byTestId('versions-table')!.textContent).toContain('Annulée');
  });

  // ---------------------------------------------------------------- G-10 C6a medicines (DPM list)

  const overlay = (): HTMLElement => document.querySelector('.cdk-overlay-container') as HTMLElement;
  const overlayButton = (label: string): HTMLButtonElement | undefined =>
    Array.from(overlay()?.querySelectorAll<HTMLButtonElement>('button') ?? []).find((button) => button.textContent?.trim() === label);
  const tab = (label: string): HTMLButtonElement =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="tab"]'))
      .find((item) => item.textContent?.includes(label))!;

  function switchToMedicines(releases: readonly NomenclatureRelease[]): void {
    fixture.detectChanges();
    flushList([]);
    const choice = Array.from(byTestId('kind-choice')!.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.includes('Médicaments (liste DPM)'))!;
    choice.click();
    fixture.detectChanges();
    http.expectOne((request) => request.method === 'GET' && request.url === MEDICINES).flush(releases);
    fixture.detectChanges();
  }

  function flushMedicationDiff(diff = medicationDiffOf()): void {
    http.expectOne(`${MEDICINES}/med-draft/diff`).flush(diff);
    fixture.detectChanges();
  }

  it('G-10: the list choice shows « Analyses (biologie) » and « Médicaments (liste DPM) », then the DPM words', () => {
    switchToMedicines([medicationRelease()]);

    const choice = byTestId('kind-choice')!.textContent!;
    expect(choice).toContain('Analyses (biologie)');
    expect(choice).toContain('Médicaments (liste DPM)');
    expect(page.kind()).toBe('MEDICATION_REGISTRY');
    expect(byTestId('file-hint')!.textContent!.trim())
      .toBe('Fichier Excel .xlsx (si la DPM fournit un .xls ancien, ouvrez-le dans Excel et enregistrez-le en .xlsx).');
    expect(text()).toContain('Versions de la liste des médicaments');
    const headers = Array.from(byTestId('versions-table')!.querySelectorAll('th')).map((th) => th.textContent?.trim());
    expect(headers).toContain('Présentations');
    expect(byTestId('versions-table')!.textContent).toContain(`6${NBSP}047`);
    expect(byTestId('form-units-card')).not.toBeNull();
    expect(text()).toContain('Unités et voies par forme');
  });

  it('G-10: a DPM upload goes to the medicine list and counts « présentations »', () => {
    switchToMedicines([]);
    pickFile('liste_amm.xlsx', 900000);
    page.form.setValue({ label: 'DPM AMM 2026-01', sourceRef: 'DPM, liste des AMM (janvier 2026)' });
    page.upload();
    http.expectOne((r) => r.method === 'POST' && r.url === MEDICINES).flush(medicationDraft());
    http.expectOne((r) => r.method === 'GET' && r.url === MEDICINES).flush([medicationDraft()]);
    flushMedicationDiff();

    expect(byTestId('success')!.textContent).toContain(`Fichier importé : 6${NBSP}047 présentations.`);
    expect(byTestId('medication-draft-card')).not.toBeNull();
    expect(byTestId('draft-card')).toBeNull();
  });

  it('G-10 draft: counts line and the tabs « Nouveaux », « Retirés », « Renommés ? », « Formes sans unité »', () => {
    switchToMedicines([medicationDraft(), medicationRelease()]);
    flushMedicationDiff();

    expect(byTestId('draft-summary')!.textContent)
      .toBe(`6${NBSP}047 présentations · 4${NBSP}804 médicaments · 12 doublons fusionnés · 7 AMM normalisés`);
    expect(byTestId('upload-card')).toBeNull();
    const tabs = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[role="tab"]')).map((item) => item.textContent ?? '');
    expect(tabs.map((label) => label.replace(/\s+/g, ''))).toEqual(['Nouveaux2', 'Retirés2', 'Renommés?1', 'Formessansunité2']);
    expect(byTestId('new-table')!.textContent).toContain('AMOXIL GE');
    expect(byTestId('new-table')!.textContent).toContain('8000001');
    expect(text()).toContain('Comparé à la version en vigueur DPM AMM 2024-01 (depuis le 20/11/2026).');

    tab('Retirés').click();
    fixture.detectChanges();
    expect(byTestId('withdrawn-table')!.textContent).toContain('TRAMADOL X');

    tab('Renommés ?').click();
    fixture.detectChanges();
    const pair = byTestId('renamed-12')!.textContent!;
    expect(pair).toContain('AMOXIL');
    expect(pair).toContain('AMOXIL GE');
    expect(pair).toContain('7000001');
    expect(byTestId('same-product-12')!.textContent).toContain('Même médicament');

    tab('Formes sans unité').click();
    fixture.detectChanges();
    const forms = byTestId('forms-table')!.textContent!;
    expect(forms).toContain('Comprimé');
    expect(forms).toContain(`1${NBSP}180 médicaments`);
    expect(forms).toContain('1 médicament');
    expect(text()).not.toMatch(/MEDICATION_REGISTRY|DUPLICATE_AMM_MERGED|AMM_CANONICAL/);
  });

  it('G-10 « Même médicament »: confirm dialog, then same-product with a key, and the pair shows as confirmed', () => {
    switchToMedicines([medicationDraft(), medicationRelease()]);
    flushMedicationDiff();
    tab('Renommés ?').click();
    fixture.detectChanges();

    byTestId('same-product-12')!.querySelector('button')!.click();
    fixture.detectChanges();
    expect(overlay().textContent).toContain('AMOXIL GE est-il le même médicament que AMOXIL ?');
    expect(overlay().textContent).toContain('Ce choix ne peut pas être défait, sauf en annulant le brouillon.');
    http.expectNone(`${MEDICINES}/med-draft/same-product`);

    overlayButton('Oui, même médicament')!.click();
    fixture.detectChanges();
    const request = http.expectOne(`${MEDICINES}/med-draft/same-product`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ withdrawnProductId: 12, newNormKey: 'amoxil ge|1 g|comprime dispersible' });
    expect(request.request.headers.get('Idempotency-Key')).toBeTruthy();
    request.flush({ releaseId: 'med-draft', withdrawnProductId: 12, newNormKey: 'amoxil ge|1 g|comprime dispersible', confirmed: true });
    fixture.detectChanges();
    const confirmed = medicationDiffOf();
    flushMedicationDiff({ ...confirmed, renameSuspicions: [{ ...confirmed.renameSuspicions[0], confirmed: true }] });

    expect(page.sameProductOpen()).toBe(false);
    expect(byTestId('success')!.textContent).toContain('AMOXIL GE gardera l’identifiant de AMOXIL à la publication.');
    expect(byTestId('same-confirmed-12')!.textContent).toContain('Même médicament');
    expect(byTestId('same-product-12')).toBeNull();
  });

  it('G-10 « Même médicament » cancelled: nothing is sent', () => {
    switchToMedicines([medicationDraft(), medicationRelease()]);
    flushMedicationDiff();
    tab('Renommés ?').click();
    fixture.detectChanges();

    byTestId('same-product-12')!.querySelector('button')!.click();
    fixture.detectChanges();
    overlayButton('Non, garder séparés')!.click();
    fixture.detectChanges();

    expect(page.sameProductOpen()).toBe(false);
    http.expectNone(`${MEDICINES}/med-draft/same-product`);
  });

  it('G-10 « Même médicament » refused (draft published meanwhile): the French message stays on the page', () => {
    switchToMedicines([medicationDraft(), medicationRelease()]);
    flushMedicationDiff();
    page.askSameProduct(medicationDiffOf().renameSuspicions[0]);
    page.confirmSameProduct();
    const problem = catalogProblem(409, 'RELEASE_NOT_DRAFT', 'Cette version a déjà été publiée ou annulée. Rechargez.');
    http.expectOne(`${MEDICINES}/med-draft/same-product`).flush(problem.body, problem.opts);
    fixture.detectChanges();
    http.expectOne((r) => r.method === 'GET' && r.url === MEDICINES).flush([medicationRelease()]);
    fixture.detectChanges();

    expect(byTestId('page-error')!.textContent).toBe('Cette version a déjà été publiée ou annulée. Rechargez.');
    expect(page.sameProductOpen()).toBe(false);
  });

  it('G-10: a saved form mapping reloads « Formes sans unité » of the open draft', () => {
    switchToMedicines([medicationDraft(), medicationRelease()]);
    flushMedicationDiff();

    page.formUnitsSaved();
    flushMedicationDiff(medicationDiffOf({ formsWithoutUnit: [] }));
    tab('Formes sans unité').click();
    fixture.detectChanges();

    expect(text()).toContain('Toutes les formes ont une unité');
  });

  it('G-10: switching back to biology reloads the lab list and its words', () => {
    switchToMedicines([medicationRelease()]);
    page.selectKind('BIOLOGY');
    fixture.detectChanges();
    flushList([release()]);

    expect(byTestId('form-units-card')).toBeNull();
    expect(text()).toContain('Versions de la liste de biologie');
    expect(byTestId('versions-table')!.textContent).toContain('JORT 94-2025');
  });

  it('table headers are written in sentence case (no upper-case header text)', () => {
    switchToMedicines([medicationDraft(), medicationRelease()]);
    flushMedicationDiff();
    const headers = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('th')).map((th) => th.textContent?.trim() ?? '');
    expect(headers.length).toBeGreaterThan(5);
    for (const header of headers.filter((value) => value.length > 3 && value !== 'Actions' && value !== 'AMM' && value !== 'DCI')) {
      expect(header).not.toBe(header.toUpperCase());
    }
  });
});
