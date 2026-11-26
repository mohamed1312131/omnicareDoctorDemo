import { HttpErrorResponse } from '@angular/common/http';

import {
  addYears,
  draftSummary,
  formatDay,
  formatInstant,
  helpersSummary,
  importReportTitle,
  isOnlyVersionInForce,
  nomenclatureErrorMessage,
  nomenclatureFileError,
  parseImportReport,
  parseTypedCount,
  reasonError,
  releaseStatusKey,
  tunisToday,
  validatorError,
} from './nomenclature-format';
import { diffOf, draftRelease, helpersOf, release } from './nomenclature.testing';

const NBSP = ' ';

describe('nomenclature format — short names and abbreviations (G-6 B4c)', () => {
  it('« 52 noms courts · 87 abréviations (à vérifier) », French plurals, a zero part left out', () => {
    expect(helpersSummary(diffOf({ helpers: helpersOf({ shortLabelCount: 52, aliasCount: 87 }) })))
      .toBe('52 noms courts · 87 abréviations (à vérifier)');
    expect(helpersSummary(diffOf({ helpers: helpersOf({ shortLabelCount: 1, aliasCount: 1 }) })))
      .toBe('1 nom court · 1 abréviation (à vérifier)');
    expect(helpersSummary(diffOf({ helpers: helpersOf({ shortLabelCount: 0, aliasCount: 1360 }) })))
      .toBe(`1${NBSP}360 abréviations (à vérifier)`);
    expect(helpersSummary(diffOf({ helpers: helpersOf({ shortLabelCount: 0, aliasCount: 0, items: [] }) }))).toBeNull();
    expect(helpersSummary(diffOf())).toBeNull();
    expect(helpersSummary(null)).toBeNull();
  });

  it('« vérifiés par »: empty is allowed, otherwise 3 to 120 characters', () => {
    expect(validatorError('')).toBeNull();
    expect(validatorError('   ')).toBeNull();
    expect(validatorError('Dr')).toBe('Indiquez le nom du médecin (3 à 120 caractères), ou laissez le champ vide.');
    expect(validatorError('Dr A')).toBeNull();
    expect(validatorError('é'.repeat(120))).toBeNull();
    expect(validatorError('é'.repeat(121))).not.toBeNull();
  });
});

describe('nomenclature format (G-6 A5)', () => {
  it('reads today in Africa/Tunis, not in UTC', () => {
    expect(tunisToday(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
    expect(tunisToday(new Date('2026-11-20T10:00:00Z'))).toBe('2026-11-20');
  });

  it('adds two years like the server (29 February → 28 February)', () => {
    expect(addYears('2026-11-20', 2)).toBe('2028-11-20');
    expect(addYears('2028-02-29', 2)).toBe('2030-02-28');
  });

  it('prints French dates and times', () => {
    expect(formatDay('2027-01-01')).toBe('01/01/2027');
    expect(formatDay(null)).toBe('—');
    expect(formatInstant('2026-11-20T01:04:00Z')).toBe('20/11/2026 à 02:04');
  });

  it('builds the §6.4 counts line with French grouping', () => {
    expect(draftSummary(diffOf())).toBe(`1${NBSP}360 actes · 42 nouveaux · 15 modifiés · 3 supprimés`);
    expect(draftSummary(diffOf({ counts: { ...diffOf().counts, total: 1, added: 1, changed: 0, removed: 0 } })))
      .toBe('1 acte · 1 nouveau · 0 modifié · 0 supprimé');
  });

  it('accepts the retyped count with or without spaces only', () => {
    expect(parseTypedCount('1360')).toBe(1360);
    expect(parseTypedCount(' 1 360 ')).toBe(1360);
    expect(parseTypedCount(`1${NBSP}360`)).toBe(1360);
    expect(parseTypedCount('1360 actes')).toBeNull();
    expect(parseTypedCount('')).toBeNull();
  });

  it('labels statuses: in force, published later, draft, cancelled, retired', () => {
    expect(releaseStatusKey(release())).toBe('IN_FORCE');
    expect(releaseStatusKey(release({ current: false, effectiveFrom: '2027-01-01' }))).toBe('PUBLISHED');
    expect(releaseStatusKey(draftRelease())).toBe('DRAFT');
    expect(releaseStatusKey(release({ status: 'DISCARDED', current: false }))).toBe('DISCARDED');
    expect(releaseStatusKey(release({ status: 'RETIRED', current: false }))).toBe('RETIRED');
  });

  it('knows when « Retirer » will be refused (only version in force today)', () => {
    const current = release();
    const future = release({ id: 'rel-future', effectiveFrom: '2027-01-01', current: false });
    const older = release({ id: 'rel-old', effectiveFrom: '2026-01-01', current: false });
    expect(isOnlyVersionInForce(current, [current, future], '2026-11-20')).toBe(true);
    expect(isOnlyVersionInForce(future, [current, future], '2026-11-20')).toBe(false);
    expect(isOnlyVersionInForce(current, [current, older], '2026-11-20')).toBe(false);
  });

  it('applies the server reason rules (5 to 300 characters, trimmed)', () => {
    expect(reasonError('   ')).toBe('Indiquez la raison.');
    expect(reasonError(' abcd ')).toContain('au moins 5');
    expect(reasonError('x'.repeat(301))).toContain('300');
    expect(reasonError('Mauvais fichier')).toBeNull();
  });

  it('checks the file before sending it', () => {
    expect(nomenclatureFileError(null)).toBe('Choisissez le fichier de la liste.');
    expect(nomenclatureFileError({ name: 'liste.pdf', size: 10 })).toContain('.xlsx, .xls ou .csv');
    expect(nomenclatureFileError({ name: 'liste.XLSX', size: 6 * 1024 * 1024 })).toContain('5 Mo');
    expect(nomenclatureFileError({ name: 'liste.csv', size: 10 })).toBeNull();
  });

  it('reads the 422 import report and its truncation', () => {
    const error = new HttpErrorResponse({
      status: 422,
      error: {
        type: 'https://api.omnicare.tn/problems/catalog/file-validation-failed',
        code: 'FILE_VALIDATION_FAILED',
        detail: 'Le fichier contient des erreurs. Rien n\'a été enregistré.',
        errorCount: 1204,
        truncated: true,
        errors: [{ row: 3, column: 'key_letter', message: 'Lettre clé inconnue : valeurs admises B, HB, P, APB.' }, { row: 'x' }],
      },
    });
    const report = parseImportReport(error);
    expect(report).toEqual({
      errorCount: 1204,
      truncated: true,
      lines: [{ row: 3, column: 'key_letter', message: 'Lettre clé inconnue : valeurs admises B, HB, P, APB.' }],
    });
    expect(importReportTitle(report!)).toBe(`Le fichier contient 1${NBSP}204 erreur(s). Rien n'a été enregistré.`);
    expect(parseImportReport(new HttpErrorResponse({ status: 422, error: { code: 'MACROS_REFUSED' } }))).toBeNull();
  });

  it('shows the catalogue French message as returned, and never a raw code', () => {
    const conflict = new HttpErrorResponse({
      status: 409,
      error: {
        type: 'https://api.omnicare.tn/problems/catalog/publish-conflict',
        code: 'PUBLISH_CONFLICT',
        title: 'Publication concurrente',
        detail: 'Une autre publication vient d\'avoir lieu. Rechargez.',
      },
    });
    expect(nomenclatureErrorMessage(conflict)).toBe('Une autre publication vient d\'avoir lieu. Rechargez.');
    const foreign = new HttpErrorResponse({ status: 409, error: { code: 'SOMETHING', detail: 'Conflict' } });
    expect(nomenclatureErrorMessage(foreign)).toBe('La liste a changé entre-temps. Rechargez la page.');
    expect(nomenclatureErrorMessage(new HttpErrorResponse({ status: 0 }))).toContain('injoignable');
    expect(nomenclatureErrorMessage(new HttpErrorResponse({ status: 500, error: { type: 'https://api.omnicare.tn/problems/catalog/x', detail: 'NullPointerException' } })))
      .toBe('La demande n’a pas abouti. Réessayez.');
  });
});
