import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';

import { normalizeHttpError } from '../../../../core/http/app-http-error';
import { OcBadge } from '../../../../shared/ui';
import type { RxTemplateJson, SigJson } from '../../medication-catalog/medication-catalog.models';
import { medicationFreeText, medicationSearchText, type MedicationEntry } from '../../medication-catalog/medication-search';
import { ConsultationSessionStore } from '../consultation-session.store';
import { ConsultationUi } from '../consultation-ui';
import { charCount } from '../model/consultation-rules';
import { medicationPath, type MedicationLineForm } from '../model/consultation-form';
import {
  MEDICATION_TEXTS,
  TEMPLATE_LABEL_MAX,
  defaultDraft,
  draftFromLine,
  lineSentence,
  lineTitle,
  linePatchFromDraft,
  targetTitle,
  templateLineFromLine,
  type MedicationTarget,
  type PosologyDraft,
} from '../model/medication-line';
import { PosologyBuilder, gpbLabel } from './posology-builder';

type RxOption =
  | { readonly kind: 'entry'; readonly entry: MedicationEntry; readonly chosen: boolean }
  | { readonly kind: 'free'; readonly text: string };

/** The medicine being given a posology: a new one, or a line of the ordonnance (« Modifier la posologie »). */
interface Selection {
  readonly target: MedicationTarget;
  readonly initial: PosologyDraft;
  /** Index of the line being edited; null for a new medicine. */
  readonly editIndex: number | null;
  /** The search text, restored by Échap / « Changer de médicament ». */
  readonly query: string;
}

/**
 * G-10 — fast prescribing (v4): search on the device by name or DCI (↑ ↓ Entrée, or the mouse),
 * « Mes médicaments fréquents » and « Mes ordonnances types » when the field is empty, then the
 * posology panel (« Vos posologies habituelles » with keys 1 / 2 / 3, or the builder and Entrée),
 * and the ordonnance list. After each add the cursor is back in the search. The search text stays in
 * this component: never in a URL, a log or browser storage.
 */
@Component({
  selector: 'app-prescription-editor',
  imports: [NzButtonModule, NzIconModule, NzInputModule, OcBadge, PosologyBuilder],
  template: `
    <div class="rx">
      <p class="rx__no-check" data-testid="rx-no-check">
        <nz-icon nzType="info-circle" aria-hidden="true" /> {{ texts.noCheck }}
      </p>

      @if (session.medicationNotice(); as message) {
        <div class="rx__banner" role="status" data-testid="rx-catalog-notice">
          <span>{{ message }}</span>
          <button type="button" class="rx__link" (click)="session.dismissMedicationNotice()">Fermer</button>
        </div>
      }

      @if (!signed()) {
        @if (selection(); as current) {
          <app-posology-builder
            [target]="current.target"
            [initial]="current.initial"
            [usual]="usualFor(current.target)"
            [editing]="current.editIndex !== null"
            (confirm)="confirm($event)"
            (cancel)="cancelSelection()"
          />
        } @else {
          <div class="c-field">
            <label class="c-field__label" for="rx-search">{{ texts.searchLabel }}</label>
            <p class="c-field__hint rx__hint" id="rx-search-hint" data-testid="rx-hint">
              {{ catalogUnavailable() ? texts.catalogUnavailable : texts.searchHint }}
            </p>
            <div class="rx__search">
              <input
                #search
                nz-input
                id="rx-search"
                type="text"
                role="combobox"
                autocomplete="off"
                spellcheck="false"
                aria-autocomplete="list"
                aria-describedby="rx-search-hint"
                data-testid="rx-search"
                [attr.aria-expanded]="open() ? 'true' : 'false'"
                [attr.aria-controls]="open() && options().length > 0 ? 'rx-listbox' : null"
                [attr.aria-activedescendant]="open() && active() >= 0 ? optionId(active()) : null"
                [attr.maxlength]="freeTextMax"
                [placeholder]="texts.searchPlaceholder"
                [value]="query()"
                (input)="onInput($event)"
                (keydown)="onKeydown($event)"
                (blur)="close()"
                (focus)="reopen()"
              />
              @if (open() && options().length > 0) {
                <ul #listbox class="rx__options" role="listbox" id="rx-listbox" aria-label="Suggestions de médicaments">
                  @for (option of options(); track $index; let index = $index) {
                    <li
                      role="option"
                      class="rx__option"
                      data-testid="rx-option"
                      [id]="optionId(index)"
                      [attr.aria-selected]="index === active() ? 'true' : 'false'"
                      [attr.aria-disabled]="option.kind === 'entry' && option.chosen ? 'true' : null"
                      [class.rx__option--active]="index === active()"
                      [class.rx__option--chosen]="option.kind === 'entry' && option.chosen"
                      (mousedown)="$event.preventDefault()"
                      (mouseenter)="active.set(index)"
                      (click)="pick(option)"
                    >
                      @if (option.kind === 'entry') {
                        <span class="rx__option-text">
                          <span class="rx__option-name" data-testid="rx-option-name">
                            <strong>{{ entryTitle(option.entry) }}</strong>@if (option.entry.form) {<span class="rx__muted"> · {{ option.entry.form }}</span>}
                          </span>
                          <span class="rx__option-dci">{{ entrySubtitle(option.entry) }}</span>
                        </span>
                        <span class="rx__badges">
                          @if (option.entry.tableau === 'B') { <oc-badge tone="attention" data-testid="rx-option-narcotic">{{ texts.narcotic }}</oc-badge> }
                          @if (gpb(option.entry.gpb); as label) { <oc-badge tone="neutral">{{ label }}</oc-badge> }
                          @if (option.chosen) { <span class="rx__muted">Déjà prescrit</span> }
                        </span>
                      } @else {
                        <span class="rx__option-text">
                          <span class="rx__option-name" data-testid="rx-option-name">Ajouter « {{ option.text }} » en texte libre</span>
                          <span class="rx__option-dci">Hors liste officielle</span>
                        </span>
                      }
                    </li>
                  }
                </ul>
              }
            </div>
            <p class="rx__sr" aria-live="polite" data-testid="rx-live">{{ liveText() }}</p>
            @if (notice(); as message) {
              <div class="rx__notice" data-testid="rx-notice">
                <span>{{ message }}</span>
                @if (lastAdded()) {
                  <button nz-button nzType="link" type="button" data-testid="rx-another" (click)="focusSearch()">
                    <nz-icon nzType="plus" aria-hidden="true" /> Ajouter un autre médicament
                  </button>
                }
              </div>
            }

            @if (query() === '') {
              @if (frequent().length > 0) {
                <div class="rx__group" role="group" aria-labelledby="rx-frequent-title">
                  <span class="rx__eyebrow" id="rx-frequent-title">Mes médicaments fréquents</span>
                  <div class="rx__chips">
                    @for (entry of frequent(); track entry.id) {
                      <button type="button" class="rx__chip" data-testid="rx-frequent" (click)="pickEntry(entry)">
                        <nz-icon nzType="plus" aria-hidden="true" /><span class="rx__chip-text">{{ entryTitle(entry) }}</span>
                      </button>
                    }
                  </div>
                </div>
              }
              @if (templates().length > 0) {
                <div class="rx__group" role="group" aria-labelledby="rx-templates-title">
                  <span class="rx__eyebrow" id="rx-templates-title">Mes ordonnances types</span>
                  <div class="rx__chips">
                    @for (template of templates(); track template.id) {
                      <button type="button" class="rx__chip" data-testid="rx-template" (click)="applyTemplate(template)">
                        <nz-icon nzType="file-text" aria-hidden="true" /><span class="rx__chip-text">{{ template.label }}</span>
                      </button>
                    }
                  </div>
                </div>
              }
            }
          </div>
        }
      }

      <div class="rx__list" role="group" aria-labelledby="rx-list-title">
        <span class="c-field__label" id="rx-list-title" data-testid="rx-list-title">Ordonnance ({{ lines().length }})</span>
        @if (lines().length === 0) {
          <p class="rx__empty" data-testid="rx-empty">Aucun médicament pour l’instant. Tapez un nom ou une DCI.</p>
        } @else {
          <ol class="rx__items">
            @for (line of lines(); track line.itemId; let index = $index) {
              @let problem = lineProblem(index);
              <li class="rx__item" data-testid="rx-line" [attr.data-invalid]="problem ? 'true' : null">
                <span class="rx__item-number" aria-hidden="true">{{ index + 1 }}.</span>
                <div class="rx__item-body">
                  @if (signed() || editingIndex() === index) {
                    <span class="rx__item-name" data-testid="rx-line-name"><strong>{{ title(line) }}</strong>@if (line.form) {<span class="rx__muted"> · {{ line.form }}</span>}</span>
                  } @else {
                    <button
                      type="button"
                      class="rx__item-edit"
                      data-testid="rx-line-edit"
                      [attr.aria-label]="'Modifier la posologie de ' + title(line)"
                      (click)="edit(index)"
                    ><span class="rx__item-name" data-testid="rx-line-name"><strong>{{ title(line) }}</strong>@if (line.form) {<span class="rx__muted"> · {{ line.form }}</span>}</span></button>
                  }
                  @if (lineSubtitle(line); as subtitle) { <span class="rx__option-dci">{{ subtitle }}</span> }
                  <span class="rx__item-sentence" data-testid="rx-line-sentence">{{ sentence(line) }}</span>
                  @if (line.tableau === 'B') { <span class="rx__info" data-testid="rx-line-narcotic">{{ texts.narcoticInfo }}</span> }
                  @if (problem) { <span class="rx__item-error" role="alert" data-testid="rx-line-error">{{ problem }}</span> }
                </div>
                @if (!signed()) {
                  <button
                    type="button"
                    class="rx__item-remove"
                    data-testid="rx-line-remove"
                    [attr.aria-label]="'Retirer ' + title(line)"
                    (click)="remove(index)"
                  ><nz-icon nzType="close" aria-hidden="true" /></button>
                }
              </li>
            }
          </ol>
        }
        @if (listError(); as message) { <p class="c-field__error" role="alert">{{ message }}</p> }
      </div>

      @if (!signed() && lines().length > 0 && selection() === null) {
        <div class="rx__template">
          @if (templateOpen()) {
            <div class="c-field">
              <label class="c-field__label" for="rx-template-label">Nom de l’ordonnance type</label>
              <div class="rx__template-row">
                <input
                  #templateInput
                  nz-input
                  id="rx-template-label"
                  type="text"
                  autocomplete="off"
                  data-testid="rx-template-label"
                  placeholder="Ex. : Angine de l’adulte"
                  aria-describedby="rx-template-label-hint"
                  [attr.maxlength]="templateLabelMax"
                  [value]="templateLabel()"
                  (input)="templateLabel.set(text($event))"
                  (keydown.enter)="saveTemplate()"
                  (keydown.escape)="templateOpen.set(false)"
                />
                <button nz-button nzType="primary" type="button" data-testid="rx-template-save" [nzLoading]="templateSaving()" (click)="saveTemplate()">Enregistrer</button>
                <button nz-button type="button" (click)="templateOpen.set(false)">Annuler</button>
              </div>
              <p class="c-field__hint" id="rx-template-label-hint" data-testid="rx-template-label-hint">{{ texts.templateLabelHint }}</p>
            </div>
          } @else {
            <button nz-button type="button" data-testid="rx-template-open" (click)="openTemplate()">
              <nz-icon nzType="save" aria-hidden="true" /> Enregistrer comme ordonnance type
            </button>
          }
          @if (templateMessage(); as message) { <p class="c-field__hint" role="status" data-testid="rx-template-message">{{ message }}</p> }
        </div>
      }
      @if (!signed()) { <p class="c-helper">L’ordonnance est signée au moment de terminer la consultation.</p> }
    </div>
  `,
  styleUrl: './consultation-sections.scss',
  styles: `
    :host { display: block; min-width: 0; }
    .rx { display: grid; gap: var(--oc-space-4); min-width: 0; }
    .rx__no-check {
      display: flex; align-items: center; gap: var(--oc-space-2); margin: 0;
      color: var(--oc-ink-secondary); font-size: var(--oc-text-caption-size);
    }
    .rx__banner, .rx__notice {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--oc-space-2);
      font-size: var(--oc-text-small-size);
    }
    .rx__banner {
      padding: var(--oc-space-2) var(--oc-space-3); border-radius: var(--oc-radius-icon);
      background: var(--oc-tone-attention-tint); color: var(--oc-tone-attention-text); font-weight: var(--oc-font-weight-semibold);
    }
    .rx__notice { color: var(--oc-ink); }
    .rx__link {
      padding: 0; border: 0; background: none; color: var(--oc-color-text-link); cursor: pointer;
      font-size: var(--oc-text-small-size); font-weight: var(--oc-font-weight-semibold);
    }
    .rx__hint { margin: 0; }
    .rx__search { position: relative; min-width: 0; }
    .rx__options {
      position: absolute; z-index: 20; inset-inline: 0; top: calc(100% + 4px);
      display: grid; align-content: start; max-height: min(26rem, 60vh); margin: 0; padding: var(--oc-space-1);
      overflow-y: auto; overscroll-behavior: contain; list-style: none;
      border: 1px solid var(--oc-hairline); border-radius: var(--oc-radius-tile); background: var(--oc-surface);
      box-shadow: var(--oc-shadow-md);
    }
    .rx__option {
      position: relative; display: grid; grid-template-columns: minmax(min(12rem, 100%), 1fr) auto; align-items: center;
      gap: var(--oc-space-3); padding: var(--oc-space-2) var(--oc-space-3) var(--oc-space-2) var(--oc-space-4);
      border-radius: var(--oc-radius-icon); cursor: pointer;
    }
    .rx__option--active { background: var(--oc-tile); }
    .rx__option--active::before {
      content: ''; position: absolute; inset-block: var(--oc-space-1); inset-inline-start: 0; width: 4px;
      border-radius: 2px; background: var(--oc-tone-positive-strong);
    }
    .rx__option--chosen .rx__option-name { color: var(--oc-color-text-muted); }
    .rx__option-text { display: grid; gap: 2px; min-width: 0; }
    .rx__option-name, .rx__item-name { min-width: 0; color: var(--oc-ink); font-size: var(--oc-text-small-size); overflow-wrap: anywhere; }
    .rx__option-dci { color: var(--oc-ink-secondary); font-size: var(--oc-text-caption-size); }
    .rx__muted { color: var(--oc-ink-secondary); font-weight: normal; }
    .rx__badges { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: var(--oc-space-1); }
    .rx__eyebrow { color: var(--oc-ink-secondary); font-size: var(--oc-text-caption-size); font-weight: var(--oc-font-weight-semibold); }
    .rx__group { display: grid; gap: var(--oc-space-1); }
    .rx__chips { display: flex; flex-wrap: wrap; gap: var(--oc-space-2); }
    .rx__chip {
      display: inline-flex; align-items: center; gap: var(--oc-space-1); max-width: 20rem; min-height: 32px; padding: 2px var(--oc-space-2);
      border: 1px solid var(--oc-hairline); border-radius: var(--oc-radius-tag); background: var(--oc-surface);
      color: var(--oc-ink); font-size: var(--oc-text-small-size); font-weight: var(--oc-font-weight-semibold); cursor: pointer;
    }
    .rx__chip:hover { background: var(--oc-tile); }
    .rx__chip-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .rx__list { display: grid; gap: var(--oc-space-2); min-width: 0; }
    .rx__empty {
      margin: 0; padding: var(--oc-space-4); border: 1px dashed var(--oc-hairline); border-radius: var(--oc-radius-tile);
      color: var(--oc-ink-secondary); font-size: var(--oc-text-small-size); text-align: center;
    }
    .rx__items { display: grid; margin: 0; padding: 0; list-style: none; border: 1px solid var(--oc-hairline); border-radius: var(--oc-radius-tile); }
    .rx__item {
      display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: start; gap: var(--oc-space-2);
      padding: var(--oc-space-2) var(--oc-space-3);
    }
    .rx__item + .rx__item { border-top: 1px solid var(--oc-hairline); }
    .rx__item[data-invalid='true'] { background: var(--oc-tone-danger-tint); }
    .rx__item-number { color: var(--oc-ink-secondary); font-size: var(--oc-text-small-size); font-weight: var(--oc-font-weight-semibold); line-height: 1.6; }
    .rx__item-body { display: grid; gap: 2px; min-width: 0; }
    .rx__item-edit { padding: 0; border: 0; background: none; text-align: start; cursor: pointer; }
    .rx__item-edit:hover .rx__item-name strong { text-decoration: underline; }
    .rx__item-sentence { color: var(--oc-ink); font-size: var(--oc-text-small-size); }
    .rx__info { color: var(--oc-tone-attention-text); font-size: var(--oc-text-caption-size); font-weight: var(--oc-font-weight-semibold); }
    .rx__item-error { color: var(--oc-error-dark); font-size: var(--oc-text-caption-size); font-weight: var(--oc-font-weight-semibold); }
    .rx__item-remove {
      display: inline-grid; place-items: center; width: 28px; height: 28px; padding: 0;
      border: 0; border-radius: var(--oc-radius-tag); background: none; color: var(--oc-ink-secondary); cursor: pointer;
    }
    .rx__item-remove:hover { color: var(--oc-ink); }
    .rx__template { display: grid; gap: var(--oc-space-2); }
    .rx__template-row { display: flex; flex-wrap: wrap; gap: var(--oc-space-2); }
    .rx__template-row input { flex: 1 1 14rem; }
    .rx__item-remove:focus-visible, .rx__chip:focus-visible, .rx__link:focus-visible, .rx__item-edit:focus-visible {
      outline: 2px solid var(--oc-color-border-focus); outline-offset: 2px;
    }
    .rx__sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
    @media (max-width: 640px) {
      .rx__option { grid-template-columns: minmax(0, 1fr); }
      .rx__badges { justify-content: flex-start; }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PrescriptionEditor {
  readonly session = inject(ConsultationSessionStore);
  private readonly ui = inject(ConsultationUi);
  private readonly injector = inject(Injector);

  // Getters, not fields: module constants are read when rendering (see the P2b report, §7).
  get texts(): typeof MEDICATION_TEXTS { return MEDICATION_TEXTS; }
  get templateLabelMax(): number { return TEMPLATE_LABEL_MAX; }
  readonly freeTextMax = 200;

  readonly query = signal('');
  readonly open = signal(false);
  readonly active = signal(-1);
  readonly selection = signal<Selection | null>(null);
  /** Short message after an action (« X ajouté. Tapez le médicament suivant. », duplicate, template). */
  readonly notice = signal<string | null>(null);
  /** True right after an add: « Ajouter un autre médicament » is offered. */
  readonly lastAdded = signal(false);
  readonly templateOpen = signal(false);
  readonly templateLabel = signal('');
  readonly templateSaving = signal(false);
  readonly templateMessage = signal<string | null>(null);

  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('search');
  private readonly listbox = viewChild<ElementRef<HTMLUListElement>>('listbox');
  private readonly templateInput = viewChild<ElementRef<HTMLInputElement>>('templateInput');

  readonly lines = computed(() => this.session.lines());
  readonly signed = computed(() => this.session.prescriptionSigned());
  readonly catalogUnavailable = computed(() => this.session.medicationCatalog.status() === 'unavailable');
  readonly editingIndex = computed(() => this.selection()?.editIndex ?? null);

  private readonly chosenKeys = computed(() => new Set(this.lines()
    .map((line) => (line.ref && line.ref.system !== 'NONE' ? `${line.ref.system === 'OMNICARE_PRODUCT' ? 'P' : 'D'}:${line.ref.code}` : ''))));

  /** Top 7 suggestions, then the free-text row, always last. */
  readonly options = computed<readonly RxOption[]>(() => {
    const query = this.query();
    if (medicationSearchText(query) === '') return [];
    const chosen = this.chosenKeys();
    const options: RxOption[] = this.session.medicationCatalog.search(query)
      .map((entry) => ({ kind: 'entry', entry, chosen: chosen.has(entry.id) }));
    const free = medicationFreeText(query);
    if (free !== null) options.push({ kind: 'free', text: free });
    return options;
  });

  readonly frequent = computed(() => {
    const chosen = this.chosenKeys();
    return this.session.medicationCatalog.frequentEntries().filter((entry) => !chosen.has(entry.id));
  });

  readonly templates = computed(() => this.session.medicationCatalog.templates());

  readonly liveText = computed(() => {
    if (!this.open() || this.query() === '') return '';
    const count = this.options().filter((option) => option.kind === 'entry').length;
    return count === 0 ? 'Aucun médicament trouvé.' : `${count} suggestion${count > 1 ? 's' : ''}.`;
  });

  readonly listError = computed(() => this.ui.error('prescription.medications'));

  optionId(index: number): string {
    return `rx-option-${index}`;
  }

  entryTitle(entry: MedicationEntry): string {
    return [entry.name, entry.dosage].filter((part) => part.trim() !== '').join(' ');
  }

  entrySubtitle(entry: MedicationEntry): string {
    return entry.kind === 'dci' ? MEDICATION_TEXTS.dciGroup : entry.dci;
  }

  gpb(value: string | null): string | null {
    return gpbLabel(value);
  }

  title(line: MedicationLineForm): string {
    return lineTitle(line);
  }

  lineSubtitle(line: MedicationLineForm): string | null {
    if (line.ref?.system === 'NONE') return MEDICATION_TEXTS.freeTextGroup;
    if (line.ref?.system === 'DCI') return MEDICATION_TEXTS.dciGroup;
    return line.dci?.trim() ? line.dci : null;
  }

  sentence(line: MedicationLineForm): string {
    return lineSentence(line);
  }

  /**
   * A line's problem: the server's answer about its reference (shown at once, like a lab chip), else
   * the first revealed field error of the line (posology to complete).
   */
  lineProblem(index: number): string | null {
    const current = this.ui.currentErrors();
    const reference = current[medicationPath(index, 'medicationRef')];
    if (reference) return reference;
    return this.ui.errorUnder(medicationPath(index));
  }

  usualFor(target: MedicationTarget): readonly SigJson[] {
    return target.kind === 'entry' ? this.session.medicationCatalog.usualSigs(target.entry) : [];
  }

  // --- Search ---------------------------------------------------------------------------------

  onInput(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.notice.set(null);
    this.lastAdded.set(false);
    this.open.set(medicationSearchText(this.query()) !== '');
    this.active.set(this.options().length > 0 ? 0 : -1);
    afterNextRender({
      write: () => {
        const list = this.listbox()?.nativeElement;
        if (list) list.scrollTop = 0;
      },
    }, { injector: this.injector });
  }

  onKeydown(event: KeyboardEvent): void {
    const count = this.options().length;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (count === 0) return;
        if (!this.open()) {
          this.open.set(true);
          this.active.set(0);
        } else {
          this.active.set((this.active() + 1) % count);
        }
        this.revealActive();
        return;
      case 'ArrowUp':
        event.preventDefault();
        if (count === 0) return;
        if (!this.open()) this.open.set(true);
        this.active.set((Math.max(this.active(), 0) - 1 + count) % count);
        this.revealActive();
        return;
      case 'Enter': {
        event.preventDefault();
        if (!this.open() || count === 0) return;
        const option = this.options()[this.active() >= 0 ? this.active() : 0];
        if (option) this.pick(option);
        return;
      }
      case 'Escape':
        if (this.open()) {
          event.preventDefault();
          event.stopPropagation();
          this.close();
        } else if (this.query() !== '') {
          event.preventDefault();
          event.stopPropagation();
          this.query.set('');
        }
        return;
      case 'Tab':
        this.close();
        return;
    }
  }

  pick(option: RxOption): void {
    if (option.kind === 'entry') this.pickEntry(option.entry);
    else this.select({ kind: 'free', name: option.text });
  }

  pickEntry(entry: MedicationEntry): void {
    const releaseId = this.session.medicationCatalog.releaseId();
    if (releaseId === null) return;
    this.select({ kind: 'entry', entry, releaseId });
  }

  close(): void {
    this.open.set(false);
    this.active.set(-1);
  }

  reopen(): void {
    if (medicationSearchText(this.query()) === '') return;
    this.open.set(true);
    if (this.active() < 0 && this.options().length > 0) this.active.set(0);
  }

  focusSearch(): void {
    this.lastAdded.set(false);
    this.searchInput()?.nativeElement.focus();
  }

  // --- Posology panel -------------------------------------------------------------------------

  /** A medicine was chosen: same medicine twice is ignored with a message; otherwise the panel opens. */
  private select(target: MedicationTarget): void {
    this.close();
    if (this.session.hasPrescribed(target)) {
      this.notice.set(MEDICATION_TEXTS.duplicate);
      this.lastAdded.set(false);
      this.query.set('');
      this.focusSearch();
      return;
    }
    if (this.lines().length >= this.session.rules.maxMedications) {
      this.notice.set(MEDICATION_TEXTS.full(this.session.rules.maxMedications));
      this.lastAdded.set(false);
      return;
    }
    this.notice.set(null);
    this.templateMessage.set(null);
    this.selection.set({ target, initial: defaultDraft(target), editIndex: null, query: this.query() });
  }

  /** « Ajouter à l’ordonnance » (Entrée, a usual posology, or the button). */
  confirm(draft: PosologyDraft): void {
    const current = this.selection();
    if (current === null) return;
    if (current.editIndex !== null) {
      this.session.updateMedicationLine(current.editIndex, linePatchFromDraft(draft));
      this.selection.set(null);
      this.notice.set(`Posologie de ${lineTitle(this.lines()[current.editIndex])} mise à jour.`);
      this.lastAdded.set(false);
      this.afterPanel();
      return;
    }
    const outcome = this.session.addPrescribedMedication(current.target, draft);
    this.selection.set(null);
    this.query.set('');
    this.lastAdded.set(outcome === 'added');
    this.notice.set(outcome === 'added'
      ? MEDICATION_TEXTS.added(targetTitle(current.target))
      : outcome === 'duplicate'
        ? MEDICATION_TEXTS.duplicate
        : outcome === 'full' ? MEDICATION_TEXTS.full(this.session.rules.maxMedications) : null);
    this.afterPanel();
  }

  /** Échap / « Changer de médicament »: back to the search with the text typed before. */
  cancelSelection(): void {
    const current = this.selection();
    this.selection.set(null);
    if (current !== null && current.editIndex === null) this.query.set(current.query);
    this.afterPanel(current !== null && current.editIndex === null);
  }

  /** « Modifier la posologie »: the line opens in the builder. */
  edit(index: number): void {
    const line = this.lines()[index];
    if (!line) return;
    const target: MedicationTarget = line.ref?.system === 'NONE' || !line.ref
      ? { kind: 'free', name: line.name }
      : {
        kind: 'entry',
        releaseId: line.ref.releaseId ?? '',
        entry: this.session.medicationCatalog.entry(`${line.ref.system === 'OMNICARE_PRODUCT' ? 'P' : 'D'}:${line.ref.code}`) ?? {
          kind: line.ref.system === 'OMNICARE_PRODUCT' ? 'product' : 'dci',
          id: `${line.ref.system === 'OMNICARE_PRODUCT' ? 'P' : 'D'}:${line.ref.code}`,
          code: line.ref.code ?? '',
          name: line.name,
          dosage: line.strength ?? '',
          form: line.form ?? '',
          dci: line.dci ?? '',
          defaultUnit: null,
          defaultRoute: null,
          tableau: line.tableau ?? null,
          gpb: line.gpb ?? null,
        },
      };
    this.notice.set(null);
    this.selection.set({ target, initial: draftFromLine(line), editIndex: index, query: '' });
  }

  async remove(index: number): Promise<void> {
    const line = this.lines()[index];
    if (!line) return;
    const confirmed = await this.ui.confirm({
      title: 'Retirer ce médicament ?',
      message: `« ${lineTitle(line)} » sera retiré de l’ordonnance.`,
      confirmLabel: 'Retirer',
      destructive: true,
    });
    if (!confirmed) return;
    if ((this.selection()?.editIndex ?? null) !== null) this.selection.set(null);
    await this.session.removeMedicationLine(index);
    this.notice.set(null);
    this.focusSearch();
  }

  // --- Templates ------------------------------------------------------------------------------

  applyTemplate(template: RxTemplateJson): void {
    const result = this.session.applyTemplate(template);
    const messages = [MEDICATION_TEXTS.templateApplied(template.label, result.added)];
    if (result.withdrawn > 0) messages.push(MEDICATION_TEXTS.templateWithdrawn(result.withdrawn));
    if (result.duplicates > 0) messages.push(MEDICATION_TEXTS.templateDuplicates(result.duplicates));
    if (result.full) messages.push(MEDICATION_TEXTS.templateFull(this.session.rules.maxMedications));
    const errors = this.session.clientErrors();
    if (this.lines().some((_, index) => Object.keys(errors).some((key) => key.startsWith(`${medicationPath(index)}.`)))) {
      messages.push(MEDICATION_TEXTS.templateIncomplete);
    }
    this.notice.set(messages.join(' '));
    this.lastAdded.set(result.added > 0);
    this.focusSearch();
  }

  openTemplate(): void {
    this.templateOpen.set(true);
    this.templateMessage.set(null);
    afterNextRender(() => this.templateInput()?.nativeElement.focus(), { injector: this.injector });
  }

  async saveTemplate(): Promise<void> {
    if (this.templateSaving()) return;
    const label = this.templateLabel().replace(/\s+/g, ' ').trim();
    if (label === '') {
      this.templateMessage.set(MEDICATION_TEXTS.templateLabelRequired);
      return;
    }
    if (charCount(label) > TEMPLATE_LABEL_MAX) {
      this.templateMessage.set(MEDICATION_TEXTS.templateLabelTooLong);
      return;
    }
    this.templateSaving.set(true);
    try {
      await this.session.medicationCatalog.createTemplate({ label, lines: this.lines().map(templateLineFromLine) });
      this.templateMessage.set(MEDICATION_TEXTS.templateSaved(label));
      this.templateOpen.set(false);
      this.templateLabel.set('');
    } catch (raw: unknown) {
      const code = normalizeHttpError(raw).code;
      this.templateMessage.set(code === 'RX_TEMPLATE_LABEL_TAKEN'
        ? MEDICATION_TEXTS.templateTaken
        : code === 'RX_TEMPLATE_LIMIT' ? MEDICATION_TEXTS.templateLimit : MEDICATION_TEXTS.templateFailed);
    } finally {
      this.templateSaving.set(false);
    }
  }

  text(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  /** After the panel closes: the cursor goes back to the search (4 medicines in a row). */
  private afterPanel(reopen = false): void {
    afterNextRender(() => {
      this.searchInput()?.nativeElement.focus();
      if (reopen) this.reopen();
    }, { injector: this.injector });
  }

  private revealActive(): void {
    afterNextRender({
      write: () => {
        const index = this.active();
        const row = index >= 0 ? this.listbox()?.nativeElement.children.item(index) : null;
        row?.scrollIntoView?.({ block: 'nearest' });
      },
    }, { injector: this.injector });
  }
}
