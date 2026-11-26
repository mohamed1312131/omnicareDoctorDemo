import { TestBed } from '@angular/core/testing';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { Observable, NEVER, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../app.icons';
import type { DocumentTemplate } from './document-template-api.models';
import { DocumentTemplateApiService } from './document-template-api.service';
import { DocumentTemplatesSection } from './document-templates-section';

function template(patch: Partial<DocumentTemplate> & { id: string; name: string }): DocumentTemplate {
  return {
    type: 'SICK_LEAVE',
    status: 'ACTIVE',
    isDefault: false,
    currentVersionNumber: 2,
    revision: 1,
    createdAt: '2026-11-01T08:00:00Z',
    updatedAt: '2026-11-05T08:00:00Z',
    currentVersion: {
      id: 'v-' + patch.id,
      versionNumber: 2,
      originalFilename: patch.id + '.pdf',
      sizeBytes: 1000,
      pageCount: 1,
      sha256: 'a'.repeat(64),
      createdAt: '2026-11-01T08:00:00Z',
    },
    fields: [],
    warnings: [],
    unresolvedKeys: [],
    ...patch,
  };
}

const TEMPLATES = [
  template({ id: 'a', name: 'Modèle actif défaut', isDefault: true }),
  template({ id: 'b', name: 'Modèle actif', status: 'ACTIVE' }),
  template({ id: 'c', name: 'Modèle brouillon', status: 'DRAFT' }),
];

function setup(list: Observable<readonly DocumentTemplate[]>) {
  const api = {
    list: vi.fn(() => list),
    fieldCatalog: vi.fn(() => of([])),
    pageImage: vi.fn(() => NEVER),
    setDefault: vi.fn(() => of(TEMPLATES[1])),
  };
  TestBed.configureTestingModule({
    imports: [DocumentTemplatesSection],
    providers: [provideNzIcons(OMNICARE_ICONS), { provide: DocumentTemplateApiService, useValue: api }],
  });
  const fixture = TestBed.createComponent(DocumentTemplatesSection);
  fixture.detectChanges();
  return { api, fixture, el: fixture.nativeElement as HTMLElement };
}

describe('DocumentTemplatesSection render', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('renders one card per template with badges, default marker and date', () => {
    const { el } = setup(of(TEMPLATES));
    const cards = el.querySelectorAll('.template-card');
    expect(cards.length).toBe(3);
    expect(el.textContent).toContain('Mes modèles');
    expect(el.textContent).toContain('Mes documents PDF');
    expect(el.querySelectorAll('.default-badge').length).toBe(1);
    expect(el.textContent).toContain('Modèle par défaut');
    expect(el.textContent).toContain('Brouillon');
    expect(el.textContent).toContain('Actif');
    expect(el.textContent).toContain('Modifié le 05/11/2026');
    expect(el.querySelector('table')).toBeNull();
    expect(el.textContent).not.toContain('Vos modèles de documents enregistrés');
  });

  it('shows the primary action as a button and the others in the « ⋯ » menu', () => {
    const { el } = setup(of(TEMPLATES));
    const buttons = Array.from(el.querySelectorAll('.template-card__actions oc-button')).map((b) =>
      b.textContent?.trim(),
    );
    expect(buttons).toEqual(['Définir par défaut', 'Continuer']);
    expect(el.querySelector('[aria-label="Actions pour Modèle brouillon"]')).not.toBeNull();
  });

  it('still wires « Définir par défaut » to the service', () => {
    const { api, el } = setup(of(TEMPLATES));
    const btn = el.querySelector('.template-card__actions oc-button button') as HTMLButtonElement;
    btn.click();
    expect(api.setDefault).toHaveBeenCalledWith('b', 1);
  });

  it('opens the menu with destructive Supprimer on a draft only', () => {
    const { fixture, el } = setup(of(TEMPLATES));
    (el.querySelector('[aria-label="Actions pour Modèle brouillon"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const items = Array.from(document.querySelectorAll('.smm__item'));
    expect(items.map((i) => i.textContent?.trim())).toEqual([
      'Aperçu',
      'Activer',
      'Nouvelle version PDF',
      'Télécharger le PDF',
      'Supprimer',
    ]);
    expect(items[4].classList.contains('smm__item--destructive')).toBe(true);
  });

  it('keeps loading, error and empty states', () => {
    let r = setup(NEVER);
    expect(r.el.querySelector('.documents-loading')).not.toBeNull();
    TestBed.resetTestingModule();
    r = setup(throwError(() => new Error('x')));
    expect(r.el.textContent).toContain('Impossible de charger vos documents');
    expect(r.el.textContent).toContain('Réessayer');
    TestBed.resetTestingModule();
    r = setup(of([]));
    expect(r.el.textContent).toContain('Aucun modèle configuré');
  });
});
