import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSwitchModule } from 'ng-zorro-antd/switch';

import { OcBadge } from '../../../../shared/ui';
import { displayName, freeTextCandidate, groupLabel, normalizeSearchText, type LabSearchHit } from '../../lab-catalog/lab-catalog-search';
import { ConsultationSessionStore, type OrderRow } from '../consultation-session.store';
import { ConsultationUi } from '../consultation-ui';
import {
  EMPTY_LAB_ORDER,
  LAB_LIMITS,
  LAB_MESSAGES,
  labItemField,
  type AddLabItemOutcome,
  type LabItemForm,
} from '../model/lab-order';
import { charCount } from '../model/consultation-rules';

type LabOption =
  | { readonly kind: 'act'; readonly hit: LabSearchHit; readonly chosen: boolean }
  | { readonly kind: 'free'; readonly text: string };

/** Longest abbreviation shown as a badge (« GAJ », « HBA1C »); longer ones are names, not abbreviations. */
const BADGE_MAX_LENGTH = 8;
/** Space between the typed text and the « ↑ ↓ Entrée » hint, in px. */
const KEYS_GAP_PX = 8;

/**
 * The matched abbreviation to show as a badge, upper case, or null. Only a short single word
 * (no space, at most 8 characters) that the shown name does not already contain: « gaj » on
 * « Glycémie à jeun » → GAJ; « nfs » on « Hémogramme (NFS) » or « taux de prothrombine » → none.
 */
export function aliasBadge(alias: string | null | undefined, shownName: string): string | null {
  const normalized = normalizeSearchText(alias ?? '');
  if (normalized === '' || /\s/.test(normalized) || normalized.length > BADGE_MAX_LENGTH) return null;
  if (normalizeSearchText(shownName).includes(normalized)) return null;
  return normalized.toLocaleUpperCase('fr-FR');
}

const OUTCOME_NOTICES: Readonly<Record<AddLabItemOutcome, string | null>> = {
  added: null,
  duplicate: LAB_MESSAGES.duplicate,
  full: LAB_MESSAGES.full,
  invalid: null,
};

/**
 * G-6 — a v2 lab request (B4c layout): search as you type on the device (↑ ↓ Entrée Échap, or the
 * mouse) with one compact row per suggestion, « Mes analyses fréquentes » when the field is empty,
 * free text « Sans code officiel », the list « Analyses demandées (n) » under the field, then
 * « Renseignements cliniques pour le laboratoire » and « Urgent ». A test shows its validated short
 * name when it has one, else the official label (2 lines, full text on hover); the MRS always
 * keeps the official label. The search text stays in this component: never in a URL, a log or
 * browser storage.
 */
@Component({
  selector: 'app-lab-order-editor',
  imports: [FormsModule, NzIconModule, NzInputModule, NzSwitchModule, OcBadge],
  template: `
    @let form = lab();
    <div class="lab">
      @if (!finalized()) {
        <div class="c-field">
          <label class="c-field__label" [for]="id('search')">Ajouter une analyse</label>
          <p class="c-field__hint lab__hint" [id]="id('hint')" data-testid="lab-hint">
            @if (catalogUnavailable()) {
              La liste des analyses n’est pas disponible pour le moment. Vous pouvez saisir l’analyse en texte libre.
            } @else {
              Tapez quelques lettres, choisissez avec ↑ ↓ et Entrée.
            }
          </p>
          <div class="lab__search">
            <input
              #search
              nz-input
              class="lab__input"
              type="text"
              role="combobox"
              autocomplete="off"
              spellcheck="false"
              aria-autocomplete="list"
              [id]="id('search')"
              [attr.aria-describedby]="id('hint')"
              [attr.aria-expanded]="open() ? 'true' : 'false'"
              [attr.aria-controls]="open() && options().length > 0 ? id('listbox') : null"
              [attr.aria-activedescendant]="open() && active() >= 0 ? optionId(active()) : null"
              [attr.maxlength]="freeTextMax"
              [style.padding-right.px]="keysReserve()"
              placeholder="Rechercher : NFS, glycémie, TSH…"
              [value]="query()"
              (input)="onInput($event)"
              (keydown)="onKeydown($event)"
              (blur)="close()"
              (focus)="reopen()"
            />
            <span #keys class="lab__keys" aria-hidden="true" data-testid="lab-keys">↑ ↓ Entrée</span>
            @if (open() && options().length > 0) {
              <ul #listbox class="lab__options" role="listbox" [id]="id('listbox')" aria-label="Suggestions d’analyses">
                @for (option of options(); track $index; let index = $index) {
                  <li
                    role="option"
                    class="lab__option"
                    data-testid="lab-option"
                    [id]="optionId(index)"
                    [attr.aria-selected]="index === active() ? 'true' : 'false'"
                    [attr.aria-disabled]="option.kind === 'act' && option.chosen ? 'true' : null"
                    [class.lab__option--active]="index === active()"
                    [class.lab__option--chosen]="option.kind === 'act' && option.chosen"
                    (mousedown)="$event.preventDefault()"
                    (mouseenter)="active.set(index)"
                    (click)="pick(option)"
                  >
                    @if (option.kind === 'act') {
                      <span class="lab__option-main">
                        <span class="lab__option-text">
                          <span
                            class="lab__option-name"
                            [class.lab__clamp]="!option.hit.shortLabel"
                            [attr.title]="option.hit.label"
                          >{{ name(option.hit) }}</span>
                          @if (badge(option.hit); as abbreviation) {
                            <oc-badge tone="positive" class="lab__alias" data-testid="lab-alias"
                              ><span class="lab__alias-text">{{ abbreviation }}</span></oc-badge>
                          }
                          @if (group(option.hit); as chapter) { <span class="lab__option-family">{{ chapter }}</span> }
                        </span>
                      </span>
                      <span class="lab__code">{{ option.hit.code }}</span>
                      <span class="lab__option-action">{{ option.chosen ? 'Déjà ajoutée' : 'Ajouter' }}</span>
                    } @else {
                      <span class="lab__option-main">
                        <span class="lab__option-text">
                          <span class="lab__option-name">Ajouter « {{ option.text }} » en texte libre</span>
                          <span class="lab__option-family">Sans code officiel</span>
                        </span>
                      </span>
                    }
                  </li>
                }
              </ul>
            }
          </div>
          <p class="lab__sr" aria-live="polite" data-testid="lab-live">{{ liveText() }}</p>
          @if (notice(); as message) { <p class="c-field__warning" data-testid="lab-duplicate">{{ message }}</p> }

          @if (query() === '' && frequent().length > 0) {
            <div class="lab__frequent" role="group" [attr.aria-labelledby]="id('frequent')">
              <span class="lab__eyebrow" [id]="id('frequent')">Mes analyses fréquentes</span>
              <div class="c-inline">
                @for (hit of frequent(); track hit.code) {
                  <button
                    type="button"
                    class="lab__frequent-chip"
                    data-testid="lab-frequent"
                    [attr.title]="hit.label"
                    (click)="pickHit(hit)"
                  ><nz-icon nzType="plus" aria-hidden="true" /><span class="lab__frequent-name">{{ name(hit) }}</span></button>
                }
              </div>
            </div>
          }
        </div>
      }

      <div class="lab__list" role="group" [attr.aria-labelledby]="id('list-title')">
        <div class="lab__list-head">
          <span class="c-field__label" [id]="id('list-title')" data-testid="lab-list-title">Analyses demandées ({{ form.items.length }})</span>
          @if (!finalized() && form.items.length > 0) {
            <button type="button" class="lab__clear" data-testid="lab-clear" (click)="clearAll()">Tout retirer</button>
          }
        </div>
        @if (form.items.length === 0) {
          <p class="lab__empty" data-testid="lab-empty">Aucune analyse pour l’instant. Tapez un nom.</p>
        } @else {
          <ul class="lab__items">
            @for (item of form.items; track item.id) {
              @let problem = itemError(item);
              <li class="lab__item" data-testid="lab-item" [attr.data-invalid]="problem ? 'true' : null">
                <span class="lab__item-row">
                  <oc-badge tone="neutral" class="lab__family" data-testid="lab-item-family" [attr.title]="itemFamily(item)"
                    ><span class="lab__family-text">{{ itemFamily(item) }}</span></oc-badge>
                  <span
                    class="lab__item-name"
                    [class.lab__clamp]="!itemHasShortName(item)"
                    [attr.title]="itemTitle(item)"
                    data-testid="lab-item-name"
                  >{{ itemLabel(item) }}</span>
                  <span class="lab__code" data-testid="lab-item-code">{{ itemCode(item) }}</span>
                  @if (!finalized()) {
                    <button
                      type="button"
                      class="lab__item-remove"
                      [attr.aria-label]="'Retirer ' + itemLabel(item)"
                      (click)="remove(item)"
                    >
                      <nz-icon nzType="close" aria-hidden="true" />
                    </button>
                  }
                </span>
                @if (problem) { <span class="lab__item-error" role="alert">{{ problem }}</span> }
              </li>
            }
          </ul>
        }
        @if (listError(); as message) { <p class="c-field__error" role="alert">{{ message }}</p> }
      </div>

      <div class="lab__extras">
        <div class="c-field">
          <div class="c-field__row">
            <label class="c-field__label" [for]="id('info')">Renseignements cliniques pour le laboratoire</label>
            <span class="c-field__hint">{{ infoCount() }} / {{ clinicalInfoMax }}</span>
          </div>
          <textarea
            nz-input
            rows="2"
            [id]="id('info')"
            [value]="form.clinicalInfo"
            [disabled]="finalized()"
            [attr.maxlength]="clinicalInfoMax"
            [attr.aria-invalid]="infoError() ? 'true' : null"
            placeholder="Ex. : à jeun depuis 12 h, sous anticoagulant…"
            (input)="session.updateLab(rowKey(), { clinicalInfo: text($event) })"
          ></textarea>
          @if (infoError(); as message) { <p class="c-field__error" role="alert">{{ message }}</p> }
        </div>
        <label class="c-toggle" [for]="id('urgent')">
          <nz-switch
            [nzId]="id('urgent')"
            [ngModel]="form.urgent"
            [nzDisabled]="finalized()"
            (ngModelChange)="session.updateLab(rowKey(), { urgent: $event })"
          />
          <span>Urgent</span>
        </label>
      </div>
    </div>
  `,
  styleUrl: './consultation-sections.scss',
  styles: `
    :host { display: block; min-width: 0; }
    .lab { display: grid; gap: var(--oc-space-4); min-width: 0; }
    .lab__hint { margin: 0; }
    .lab__search { position: relative; min-width: 0; }
    /* Fallback until the « ↑ ↓ Entrée » hint is measured (keysReserve sets the exact width inline). */
    .lab__input { padding-right: 7.5rem; }
    .lab__keys {
      position: absolute; inset-inline-end: var(--oc-space-3); top: 50%; transform: translateY(-50%);
      padding: 0 var(--oc-space-1); border: 1px solid var(--oc-hairline); border-radius: var(--oc-radius-tag);
      color: var(--oc-ink-secondary); font-size: var(--oc-text-caption-size); pointer-events: none; white-space: nowrap;
    }
    .lab__options {
      position: absolute; z-index: 20; inset-inline: 0; top: calc(100% + 4px);
      display: grid; align-content: start; max-height: min(24rem, 60vh); margin: 0; padding: var(--oc-space-1);
      overflow-y: auto; overscroll-behavior: contain; scroll-padding-block: var(--oc-space-1); list-style: none;
      border: 1px solid var(--oc-hairline); border-radius: var(--oc-radius-tile); background: var(--oc-surface);
      box-shadow: var(--oc-shadow-md);
    }
    .lab__option {
      position: relative;
      /* The text column never goes under a readable width; code and action keep their size. */
      display: grid; grid-template-columns: minmax(min(12rem, 100%), 1fr) auto auto; align-items: center; gap: var(--oc-space-3);
      padding: var(--oc-space-2) var(--oc-space-3) var(--oc-space-2) var(--oc-space-4); border-radius: var(--oc-radius-icon); cursor: pointer;
    }
    .lab__option--active { background: var(--oc-tile); }
    /* B4c target: a 4px marker on the highlighted suggestion (a list highlight, not a card accent). */
    .lab__option--active::before {
      content: ''; position: absolute; inset-block: var(--oc-space-1); inset-inline-start: 0; width: 4px;
      border-radius: 2px; background: var(--oc-tone-positive-strong);
    }
    .lab__option--chosen .lab__option-name, .lab__option--chosen .lab__option-action { color: var(--oc-color-text-muted); }
    /* Name and badge on line 1, chapter on line 2; when the row is narrow the badge moves next to the chapter. */
    .lab__option-main { min-width: 0; container-type: inline-size; }
    .lab__option-text {
      display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'name badge' 'family family';
      align-items: center; column-gap: var(--oc-space-2); row-gap: 2px; min-width: 0;
    }
    .lab__option-name { grid-area: name; }
    .lab__option-family { grid-area: family; min-width: 0; }
    .lab__alias { grid-area: badge; justify-self: start; min-width: 0; max-width: 6rem; overflow: hidden; }
    .lab__alias-text { display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    @container (max-width: 20rem) {
      .lab__option-text { grid-template-columns: auto minmax(0, 1fr); grid-template-areas: 'name name' 'badge family'; }
    }
    /* Long names wrap between words; a word is cut only if it cannot fit on a line by itself. */
    .lab__option-name, .lab__item-name {
      min-width: 0; color: var(--oc-ink); font-size: var(--oc-text-small-size); font-weight: var(--oc-font-weight-semibold);
      overflow-wrap: break-word; word-break: normal;
    }
    .lab__clamp { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
    /* Long chapters (up to 84 characters in JORT 94-2025) end with « … »; the full text is on hover. */
    .lab__family-text { display: block; max-width: 12rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .lab__option-family { color: var(--oc-ink-secondary); font-size: var(--oc-text-caption-size); }
    .lab__code {
      color: var(--oc-ink-secondary); font-family: Consolas, 'Courier New', monospace; font-size: var(--oc-text-caption-size);
      white-space: nowrap;
    }
    .lab__option-action { color: var(--oc-color-text-link); font-size: var(--oc-text-small-size); font-weight: var(--oc-font-weight-semibold); white-space: nowrap; }
    /* Sentence case (ui-guidelines §8: no uppercase labels). */
    .lab__eyebrow { color: var(--oc-ink-secondary); font-size: var(--oc-text-caption-size); font-weight: var(--oc-font-weight-semibold); }
    .lab__frequent { display: grid; gap: var(--oc-space-1); }
    .lab__frequent-chip {
      display: inline-flex; align-items: center; gap: var(--oc-space-1); max-width: 18rem; min-height: 32px; padding: 2px var(--oc-space-2);
      border: 1px solid var(--oc-hairline); border-radius: var(--oc-radius-tag); background: var(--oc-surface);
      color: var(--oc-ink); font-size: var(--oc-text-small-size); font-weight: var(--oc-font-weight-semibold); cursor: pointer;
    }
    .lab__frequent-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .lab__frequent-chip:hover { background: var(--oc-tile); }
    .lab__list { display: grid; gap: var(--oc-space-2); min-width: 0; }
    .lab__list-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--oc-space-2); }
    .lab__clear {
      padding: 0; border: 0; background: none; color: var(--oc-color-text-link); cursor: pointer;
      font-size: var(--oc-text-small-size); font-weight: var(--oc-font-weight-semibold);
    }
    .lab__empty {
      margin: 0; padding: var(--oc-space-4); border: 1px dashed var(--oc-hairline); border-radius: var(--oc-radius-tile);
      color: var(--oc-ink-secondary); font-size: var(--oc-text-small-size); text-align: center;
    }
    .lab__items { display: grid; margin: 0; padding: 0; list-style: none; border: 1px solid var(--oc-hairline); border-radius: var(--oc-radius-tile); }
    .lab__item { display: grid; gap: 2px; padding: var(--oc-space-2) var(--oc-space-3); }
    .lab__item + .lab__item { border-top: 1px solid var(--oc-hairline); }
    .lab__item[data-invalid='true'] { background: var(--oc-tone-danger-tint); }
    .lab__item-row {
      display: grid; grid-template-columns: auto minmax(min(10rem, 100%), 1fr) auto auto; align-items: center; gap: var(--oc-space-3);
    }
    .lab__item-error { color: var(--oc-error-dark); font-size: var(--oc-text-caption-size); font-weight: var(--oc-font-weight-semibold); }
    .lab__item-remove {
      display: inline-grid; place-items: center; width: 28px; height: 28px; padding: 0;
      border: 0; border-radius: var(--oc-radius-tag); background: none; color: var(--oc-ink-secondary); cursor: pointer;
    }
    .lab__item-remove:hover { color: var(--oc-ink); }
    .lab__item-remove:focus-visible, .lab__frequent-chip:focus-visible, .lab__clear:focus-visible {
      outline: 2px solid var(--oc-color-border-focus); outline-offset: 2px;
    }
    .lab__extras { display: grid; gap: var(--oc-space-3); }
    .c-toggle { display: inline-flex; align-items: center; gap: var(--oc-space-3); color: var(--oc-color-text-primary); font-weight: var(--oc-font-weight-semibold); cursor: pointer; }
    .lab__sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
    @media (max-width: 640px) {
      .lab__keys { display: none; }
      .lab__input { padding-right: var(--oc-space-3); }
      .lab__option { grid-template-columns: minmax(min(12rem, 100%), 1fr) auto; }
      .lab__option-action { display: none; }
      .lab__item-row { grid-template-columns: minmax(min(10rem, 100%), 1fr) auto; }
      .lab__family { grid-column: 1 / -1; }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LabOrderEditor {
  readonly session = inject(ConsultationSessionStore);
  private readonly ui = inject(ConsultationUi);
  readonly row = input.required<OrderRow>();

  readonly freeTextMax = LAB_LIMITS.freeTextMax;
  readonly clinicalInfoMax = LAB_LIMITS.clinicalInfoMax;

  readonly query = signal('');
  readonly open = signal(false);
  readonly active = signal(-1);
  /** Short message after a pick (« déjà dans la demande »). */
  readonly notice = signal<string | null>(null);
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('search');
  private readonly keys = viewChild<ElementRef<HTMLElement>>('keys');
  private readonly listbox = viewChild<ElementRef<HTMLUListElement>>('listbox');
  private readonly injector = inject(Injector);
  /** Right padding of the field = the space the « ↑ ↓ Entrée » hint takes (null: CSS fallback). */
  readonly keysReserve = signal<number | null>(null);

  readonly rowKey = computed(() => this.row().key);
  readonly lab = computed(() => this.row().form.lab ?? EMPTY_LAB_ORDER);
  readonly finalized = computed(() => this.row().server?.status === 'FINALIZED');
  readonly catalogUnavailable = computed(() => this.session.labCatalog.status() === 'unavailable');

  /** Codes already in the request: their suggestion reads « Déjà ajoutée ». */
  private readonly chosenCodes = computed(() => new Set(this.lab().items.map((item) => (item.kind === 'coded' ? item.code : ''))));

  /** Top 8 suggestions, then the free-text row (D2), always last. */
  readonly options = computed<readonly LabOption[]>(() => {
    const query = this.query();
    if (normalizeSearchText(query) === '') return [];
    const chosen = this.chosenCodes();
    const options: LabOption[] = this.session.labCatalog.search(query)
      .map((hit) => ({ kind: 'act', hit, chosen: chosen.has(hit.code) }));
    const free = freeTextCandidate(query);
    if (free !== null) options.push({ kind: 'free', text: free });
    return options;
  });

  readonly frequent = computed(() => {
    const chosen = this.chosenCodes();
    return this.session.labCatalog.frequentActs().filter((hit) => !chosen.has(hit.code));
  });

  readonly liveText = computed(() => {
    if (!this.open() || this.query() === '') return '';
    const count = this.options().filter((option) => option.kind === 'act').length;
    return count === 0 ? 'Aucune analyse trouvée.' : `${count} suggestion${count > 1 ? 's' : ''}.`;
  });

  readonly infoCount = computed(() => charCount(this.lab().clinicalInfo));

  readonly listError = computed(() => this.errorFor('items'));
  readonly infoError = computed(() => this.errorFor('clinicalInfo'));

  constructor() {
    // Browser only: measure the hint, again whenever it changes size (fonts, narrow screen hides it).
    afterRenderEffect((onCleanup) => {
      const keys = this.keys()?.nativeElement;
      const field = this.searchInput()?.nativeElement;
      if (!keys || !field) return;
      const measure = () => {
        const hintLeft = keys.getBoundingClientRect().left;
        const fieldRight = field.getBoundingClientRect().right;
        const width = keys.getBoundingClientRect().width;
        this.keysReserve.set(width > 0 && fieldRight > hintLeft ? Math.ceil(fieldRight - hintLeft) + KEYS_GAP_PX : null);
      };
      measure();
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(measure);
      observer.observe(keys);
      onCleanup(() => observer.disconnect());
    });
  }

  id(part: string): string {
    return `order-${this.rowKey()}-lab-${part}`;
  }

  optionId(index: number): string {
    return this.id(`option-${index}`);
  }

  /** A chip's error is shown at once (a server answer or a test missing from the list). */
  itemError(item: LabItemForm): string | null {
    return this.ui.currentErrors()[`order:${this.rowKey()}.${labItemField(item.id)}`] ?? null;
  }

  /** Short name when validated, else the official label. */
  name(hit: Pick<LabSearchHit, 'label' | 'shortLabel'>): string {
    return displayName(hit);
  }

  /** The matched abbreviation as doctors write it (« GAJ »), only when it adds something (see aliasBadge). */
  badge(hit: LabSearchHit): string | null {
    return aliasBadge(hit.matchedAlias, displayName(hit));
  }

  /** A chosen test's short name, looked up in the device list (a saved copy carries the official label only). */
  private shortName(item: LabItemForm): string | null {
    return item.kind === 'coded' ? this.session.labCatalog.act(item.code)?.shortLabel ?? null : null;
  }

  itemHasShortName(item: LabItemForm): boolean {
    return this.shortName(item) !== null;
  }

  itemLabel(item: LabItemForm): string {
    return item.kind === 'coded' ? this.shortName(item) ?? item.label : item.text;
  }

  /** Hover text: the official label (what the MRS keeps). */
  itemTitle(item: LabItemForm): string {
    return item.kind === 'coded' ? item.label : item.text;
  }

  /** Chapter under a suggestion (« Hématologie »), else the family. */
  group(hit: LabSearchHit): string {
    return groupLabel(hit);
  }

  /**
   * The pill of a chosen test: its chapter from the device list (a saved copy carries only the
   * family), else the family; « Texte libre » for free text.
   */
  itemFamily(item: LabItemForm): string {
    if (item.kind !== 'coded') return 'Texte libre';
    return this.session.labCatalog.act(item.code)?.chapter ?? item.family ?? 'Analyse';
  }

  itemCode(item: LabItemForm): string {
    return item.kind === 'coded' ? item.code : 'Sans code officiel';
  }

  /** « Tout retirer », after a confirmation (the chosen tests go; Urgent and the clinical text stay). */
  async clearAll(): Promise<void> {
    const confirmed = await this.ui.confirm({
      title: 'Retirer toutes les analyses ?',
      message: 'Les analyses choisies seront retirées de cette demande.',
      confirmLabel: 'Tout retirer',
      destructive: true,
    });
    if (!confirmed) return;
    this.session.clearLabTests(this.rowKey());
    this.notice.set(null);
    this.searchInput()?.nativeElement.focus();
  }

  onInput(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.notice.set(null);
    this.open.set(normalizeSearchText(this.query()) !== '');
    this.active.set(this.options().length > 0 ? 0 : -1);
    // New suggestions: the list starts at its first row.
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

  pick(option: LabOption): void {
    const outcome = option.kind === 'act'
      ? this.session.addLabTest(this.rowKey(), option.hit)
      : this.session.addLabFreeText(this.rowKey(), option.text);
    this.afterPick(outcome);
  }

  pickHit(hit: LabSearchHit): void {
    this.afterPick(this.session.addLabTest(this.rowKey(), hit));
  }

  remove(item: LabItemForm): void {
    this.session.removeLabTest(this.rowKey(), item.id);
    this.notice.set(null);
    this.searchInput()?.nativeElement.focus();
  }

  close(): void {
    this.open.set(false);
    this.active.set(-1);
  }

  reopen(): void {
    if (normalizeSearchText(this.query()) === '') return;
    this.open.set(true);
    if (this.active() < 0 && this.options().length > 0) this.active.set(0);
  }

  text(event: Event): string {
    return (event.target as HTMLTextAreaElement).value;
  }

  /** Keeps the highlighted row fully inside the list (its own scroll), after the list is drawn. */
  private revealActive(): void {
    afterNextRender({
      write: () => {
        const index = this.active();
        const row = index >= 0 ? this.listbox()?.nativeElement.children.item(index) : null;
        row?.scrollIntoView({ block: 'nearest' });
      },
    }, { injector: this.injector });
  }

  private afterPick(outcome: AddLabItemOutcome): void {
    this.notice.set(OUTCOME_NOTICES[outcome]);
    this.query.set('');
    this.close();
    this.searchInput()?.nativeElement.focus();
  }

  /** List-level errors follow the page's reveal rule (shown after leaving the section or « Terminer »). */
  private errorFor(field: string): string | null {
    return this.ui.error(`order:${this.rowKey()}.${field}`);
  }
}
