import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzSwitchModule } from 'ng-zorro-antd/switch';

import { OcBadge } from '../../../../shared/ui';
import type { SigJson } from '../../medication-catalog/medication-catalog.models';
import {
  DOSE_UNITS,
  DOSE_UNIT_LABELS,
  ROUTES,
  ROUTE_LABELS,
  TEXT_LIMITS,
  type AdministrationRoute,
  type DoseUnit,
} from '../model/consultation-rules';
import {
  DRAFT_FIELD_ORDER,
  DURATIONS,
  MEALS,
  MEDICATION_TEXTS,
  TIMES_PER_DAY_CHOICES,
  draftFromSig,
  draftSentence,
  sigSentence,
  stepQuantity,
  targetTitle,
  validateDraft,
  type DraftField,
  type DurationChoice,
  type MedicationTarget,
  type PosologyDraft,
} from '../model/medication-line';

/** The French name of a G / P / B value (information only, A5). */
export function gpbLabel(value: string | null | undefined): string | null {
  switch (value) {
    case 'G': return 'Générique';
    case 'P': return 'Princeps';
    case 'B': return 'Biosimilaire';
    default: return null;
  }
}

/** Keys that never trigger a shortcut: typing in a field, choosing in a list. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.matches('input, textarea, select') || target.closest('nz-select') !== null;
}

/**
 * G-10 — the panel shown after picking a medicine: « Vos posologies habituelles » (the doctor's own,
 * keys 1 / 2 / 3 add at once), then the posology builder with its live French sentence.
 * Entrée adds the built posology, Échap goes back to the search. Nothing here proposes a frequency or
 * a duration (A4): the doctor chooses, or reuses one of his own posologies.
 */
@Component({
  selector: 'app-posology-builder',
  imports: [FormsModule, NzButtonModule, NzSelectModule, NzSwitchModule, OcBadge],
  host: { class: 'posology' },
  template: `
    @let value = draft();
    <div
      #panel
      class="pb"
      tabindex="-1"
      role="group"
      data-testid="rx-builder"
      [attr.aria-labelledby]="id('title')"
      (keydown)="onKeydown($event)"
    >
      <div class="pb__head">
        <div class="pb__title-block">
          <p class="pb__title" [id]="id('title')" data-testid="rx-builder-title">
            <strong>{{ title() }}</strong>@if (formText(); as form) {<span class="pb__form"> · {{ form }}</span>}
          </p>
          @if (subtitle(); as text) { <p class="pb__dci">{{ text }}</p> }
        </div>
        <div class="pb__badges">
          @if (narcotic()) { <oc-badge tone="attention" data-testid="rx-narcotic-badge">{{ texts.narcotic }}</oc-badge> }
          @if (gpb(); as label) { <oc-badge tone="neutral">{{ label }}</oc-badge> }
        </div>
      </div>
      @if (narcotic()) { <p class="pb__info" data-testid="rx-narcotic-info">{{ texts.narcoticInfo }}</p> }

      @if (usual().length > 0) {
        <div class="pb__usual" role="group" [attr.aria-labelledby]="id('usual')">
          <span class="pb__eyebrow" [id]="id('usual')">Vos posologies habituelles</span>
          <div class="pb__chips">
            @for (sig of usual(); track $index; let index = $index) {
              <button type="button" class="pb__usual-chip" data-testid="rx-usual" (click)="useUsual(sig)">
                <span class="pb__key" aria-hidden="true">{{ index + 1 }}</span>
                <span data-testid="rx-usual-text">{{ usualText(sig) }}</span>
              </button>
            }
          </div>
          <span class="c-field__hint">Touche 1, 2 ou 3 pour l’ajouter tout de suite.</span>
        </div>
      }

      <div class="pb__grid">
        <div class="c-field">
          <span class="c-field__label" [id]="id('quantity-label')">Quantité par prise</span>
          <div class="pb__stepper" role="group" [attr.aria-labelledby]="id('quantity-label')">
            <button type="button" class="pb__step" aria-label="Diminuer la quantité" (click)="step(-1)">−</button>
            <input
              class="pb__quantity"
              inputmode="decimal"
              [id]="id('quantity')"
              [value]="quantityText()"
              [attr.aria-invalid]="error('quantity') ? 'true' : null"
              aria-label="Quantité par prise"
              (input)="setQuantity($event)"
            />
            <button type="button" class="pb__step" aria-label="Augmenter la quantité" (click)="step(1)">+</button>
          </div>
          @if (error('quantity'); as message) { <p class="c-field__error" role="alert">{{ message }}</p> }
        </div>
        <div class="c-field">
          <label class="c-field__label" [for]="id('unit')">Unité</label>
          <nz-select
            [nzId]="id('unit')"
            nzPlaceHolder="Choisir"
            nzShowSearch
            [ngModel]="value.unit"
            [attr.aria-invalid]="error('unit') ? 'true' : null"
            (ngModelChange)="patch({ unit: $event })"
          >
            @for (unit of units; track unit) { <nz-option [nzValue]="unit" [nzLabel]="unitLabels[unit]" /> }
          </nz-select>
          @if (error('unit'); as message) { <p class="c-field__error" role="alert">{{ message }}</p> }
        </div>
        <div class="c-field">
          <label class="c-field__label" [for]="id('route')">Voie</label>
          <nz-select
            [nzId]="id('route')"
            nzPlaceHolder="Choisir"
            nzShowSearch
            [ngModel]="value.route"
            [attr.aria-invalid]="error('route') ? 'true' : null"
            (ngModelChange)="patch({ route: $event })"
          >
            @for (route of routes; track route) { <nz-option [nzValue]="route" [nzLabel]="routeLabels[route]" /> }
          </nz-select>
          @if (error('route'); as message) { <p class="c-field__error" role="alert">{{ message }}</p> }
        </div>
      </div>

      <div class="c-field">
        <span class="c-field__label" [id]="id('times-label')">Fois par jour</span>
        <div class="pb__chips" role="group" [attr.aria-labelledby]="id('times-label')">
          @for (times of timesChoices(); track times) {
            <button
              type="button"
              class="pb__chip"
              data-testid="rx-times"
              [id]="$first ? id('times') : null"
              [attr.aria-pressed]="value.timesPerDay === times ? 'true' : 'false'"
              [attr.aria-invalid]="$first && error('frequency') ? 'true' : null"
              (click)="patch({ timesPerDay: times })"
            >{{ times }}</button>
          }
          <label class="pb__switch" [for]="id('as-needed')">
            <nz-switch [nzId]="id('as-needed')" [ngModel]="value.asNeeded" (ngModelChange)="patch({ asNeeded: $event })" />
            <span>Si besoin</span>
          </label>
          @if (value.asNeeded) {
            <label class="pb__inline-field" [for]="id('max')">
              <span>Maximum par jour</span>
              <input
                class="pb__small-input"
                inputmode="numeric"
                [id]="id('max')"
                [value]="value.maxPerDay ?? ''"
                [attr.aria-invalid]="error('maxPerDay') ? 'true' : null"
                (input)="setMax($event)"
              />
            </label>
          }
        </div>
        @if (value.frequencyText) { <p class="c-field__hint">Rythme enregistré : {{ value.frequencyText }}</p> }
        @if (error('frequency'); as message) { <p class="c-field__error" role="alert">{{ message }}</p> }
        @if (error('maxPerDay'); as message) { <p class="c-field__error" role="alert">{{ message }}</p> }
      </div>

      <div class="c-field">
        <span class="c-field__label" [id]="id('meal-label')">Repas</span>
        <div class="pb__chips" role="group" [attr.aria-labelledby]="id('meal-label')">
          @for (meal of meals; track meal.label) {
            <button
              type="button"
              class="pb__chip"
              data-testid="rx-meal"
              [attr.aria-pressed]="value.meal === meal.value ? 'true' : 'false'"
              (click)="patch({ meal: meal.value })"
            >{{ meal.label }}</button>
          }
        </div>
      </div>

      <div class="c-field">
        <span class="c-field__label" [id]="id('duration-label')">Durée</span>
        <div class="pb__chips" role="group" [attr.aria-labelledby]="id('duration-label')">
          @for (choice of durations; track choice.key) {
            <button
              type="button"
              class="pb__chip"
              data-testid="rx-duration"
              [id]="$first ? id('duration') : null"
              [attr.aria-pressed]="isDuration(choice) ? 'true' : 'false'"
              [attr.aria-invalid]="$first && error('duration') ? 'true' : null"
              (click)="patch({ duration: { value: choice.value, unit: choice.unit }, longTerm: false })"
            >{{ choice.label }}</button>
          }
          <button
            type="button"
            class="pb__chip"
            data-testid="rx-long-term"
            [attr.aria-pressed]="value.longTerm ? 'true' : 'false'"
            (click)="patch({ longTerm: !value.longTerm, duration: value.longTerm ? value.duration : null })"
          >Au long cours</button>
        </div>
        @if (customDuration(); as text) { <p class="c-field__hint">Durée enregistrée : {{ text }}</p> }
        @if (error('duration'); as message) { <p class="c-field__error" role="alert">{{ message }}</p> }
      </div>

      <div class="c-field">
        <label class="c-field__label" [for]="id('instructions')">Consignes <span class="pb__optional">(facultatif)</span></label>
        <input
          class="pb__text"
          type="text"
          autocomplete="off"
          [id]="id('instructions')"
          [value]="value.instructions"
          [attr.maxlength]="instructionsMax"
          [attr.aria-invalid]="error('instructions') ? 'true' : null"
          placeholder="Ex. : à prendre avec un grand verre d’eau"
          (input)="setInstructions($event)"
        />
        @if (error('instructions'); as message) { <p class="c-field__error" role="alert">{{ message }}</p> }
      </div>

      <p class="pb__sentence" data-testid="rx-sentence" aria-live="polite">{{ sentence() || 'La posologie s’écrit ici au fur et à mesure.' }}</p>

      <div class="pb__actions">
        <button nz-button nzType="primary" type="button" data-testid="rx-add" (click)="submit()">
          {{ editing() ? 'Mettre à jour la posologie' : 'Ajouter à l’ordonnance' }} <span aria-hidden="true">↵</span>
        </button>
        <button nz-button type="button" data-testid="rx-change" (click)="cancel.emit()">
          {{ editing() ? 'Annuler' : 'Changer de médicament' }} <span class="pb__kbd" aria-hidden="true">Échap</span>
        </button>
      </div>
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .pb {
      display: grid; gap: var(--oc-space-4); padding: var(--oc-space-4); min-width: 0;
      border: 1px solid var(--oc-hairline); border-radius: var(--oc-radius-tile); background: var(--oc-surface);
    }
    .pb:focus-visible { outline: 2px solid var(--oc-color-border-focus); outline-offset: 2px; }
    .pb__head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: var(--oc-space-2); }
    .pb__title-block { display: grid; gap: 2px; min-width: 0; }
    .pb__title { margin: 0; color: var(--oc-ink); font-size: var(--oc-text-body-size); overflow-wrap: anywhere; }
    .pb__form { color: var(--oc-ink-secondary); }
    .pb__dci { margin: 0; color: var(--oc-ink-secondary); font-size: var(--oc-text-caption-size); }
    .pb__badges { display: flex; flex-wrap: wrap; gap: var(--oc-space-1); }
    .pb__info { margin: 0; color: var(--oc-tone-attention-text); font-size: var(--oc-text-small-size); font-weight: var(--oc-font-weight-semibold); }
    .pb__eyebrow { color: var(--oc-ink-secondary); font-size: var(--oc-text-caption-size); font-weight: var(--oc-font-weight-semibold); }
    .pb__usual { display: grid; gap: var(--oc-space-1); }
    .pb__chips { display: flex; flex-wrap: wrap; align-items: center; gap: var(--oc-space-2); }
    .pb__usual-chip, .pb__chip, .pb__step {
      display: inline-flex; align-items: center; gap: var(--oc-space-2); min-height: 32px; padding: 2px var(--oc-space-3);
      border: 1px solid var(--oc-hairline); border-radius: var(--oc-radius-tag); background: var(--oc-surface);
      color: var(--oc-ink); font-size: var(--oc-text-small-size); font-weight: var(--oc-font-weight-semibold); cursor: pointer;
    }
    .pb__usual-chip { text-align: start; }
    .pb__usual-chip:hover, .pb__chip:hover, .pb__step:hover { background: var(--oc-tile); }
    .pb__chip[aria-pressed='true'] {
      border-color: var(--oc-tone-positive-strong); background: var(--oc-tone-positive-tint); color: var(--oc-tone-positive-text);
    }
    .pb__chip[aria-invalid='true'] { border-color: var(--oc-error-dark); }
    .pb__key {
      display: inline-grid; place-items: center; min-width: 20px; height: 20px; border-radius: var(--oc-radius-pill);
      border: 1px solid var(--oc-hairline); color: var(--oc-ink-secondary); font-size: var(--oc-text-caption-size);
    }
    .pb__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr)); gap: var(--oc-space-3); }
    .pb__stepper { display: inline-flex; align-items: center; gap: var(--oc-space-1); }
    .pb__step { justify-content: center; width: 32px; padding: 0; }
    .pb__quantity, .pb__small-input, .pb__text {
      min-height: 32px; padding: 2px var(--oc-space-2); border: 1px solid var(--oc-hairline); border-radius: var(--oc-radius-tag);
      background: var(--oc-surface); color: var(--oc-ink); font: inherit;
    }
    .pb__quantity { width: 4rem; text-align: center; }
    .pb__small-input { width: 3.5rem; text-align: center; }
    .pb__text { width: 100%; }
    .pb__quantity[aria-invalid='true'], .pb__small-input[aria-invalid='true'], .pb__text[aria-invalid='true'] { border-color: var(--oc-error-dark); }
    .pb__switch, .pb__inline-field {
      display: inline-flex; align-items: center; gap: var(--oc-space-2); color: var(--oc-ink); font-size: var(--oc-text-small-size); cursor: pointer;
    }
    .pb__optional { color: var(--oc-ink-secondary); font-weight: normal; }
    .pb__sentence {
      margin: 0; padding: var(--oc-space-3); border-radius: var(--oc-radius-icon); background: var(--oc-tile);
      color: var(--oc-ink); font-size: var(--oc-text-small-size);
    }
    .pb__actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--oc-space-2); }
    .pb__kbd {
      padding: 0 var(--oc-space-1); border: 1px solid var(--oc-hairline); border-radius: var(--oc-radius-tag);
      color: var(--oc-ink-secondary); font-size: var(--oc-text-caption-size); font-weight: normal;
    }
    .pb__usual-chip:focus-visible, .pb__chip:focus-visible, .pb__step:focus-visible, .pb__quantity:focus-visible, .pb__small-input:focus-visible, .pb__text:focus-visible {
      outline: 2px solid var(--oc-color-border-focus); outline-offset: 2px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PosologyBuilder {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly target = input.required<MedicationTarget>();
  readonly initial = input.required<PosologyDraft>();
  readonly usual = input<readonly SigJson[]>([]);
  readonly editing = input(false);
  /** Prefix of the element ids (one builder at a time). */
  readonly idPrefix = input('rx-builder');

  readonly confirm = output<PosologyDraft>();
  readonly cancel = output<void>();

  readonly draft = linkedSignal<PosologyDraft>(() => this.initial());
  /** Errors appear after a first « Ajouter » attempt, then follow the fields live. */
  readonly attempted = signal(false);

  // Getters, not fields: module constants are read when rendering (see the P2b report, §7).
  get texts(): typeof MEDICATION_TEXTS { return MEDICATION_TEXTS; }
  get meals(): typeof MEALS { return MEALS; }
  get durations(): typeof DURATIONS { return DURATIONS; }
  get instructionsMax(): number { return TEXT_LIMITS.instructions; }
  get units(): readonly DoseUnit[] { return DOSE_UNITS; }
  get unitLabels(): Readonly<Record<DoseUnit, string>> { return DOSE_UNIT_LABELS; }
  get routes(): readonly AdministrationRoute[] { return ROUTES; }
  get routeLabels(): Readonly<Record<AdministrationRoute, string>> { return ROUTE_LABELS; }

  readonly title = computed(() => targetTitle(this.target()));
  readonly formText = computed(() => {
    const target = this.target();
    return target.kind === 'entry' && target.entry.form.trim() !== '' ? target.entry.form : null;
  });
  readonly subtitle = computed(() => {
    const target = this.target();
    if (target.kind === 'free') return MEDICATION_TEXTS.freeTextGroup;
    if (target.entry.kind === 'dci') return MEDICATION_TEXTS.dciGroup;
    return target.entry.dci.trim() === '' ? null : target.entry.dci;
  });
  readonly narcotic = computed(() => {
    const target = this.target();
    return target.kind === 'entry' && target.entry.tableau === 'B';
  });
  readonly gpb = computed(() => {
    const target = this.target();
    return target.kind === 'entry' ? gpbLabel(target.entry.gpb) : null;
  });
  readonly errors = computed(() => validateDraft(this.draft()));
  readonly sentence = computed(() => draftSentence(this.draft()));
  readonly quantityText = computed(() => String(this.draft().quantity).replace('.', ','));
  /** Chips 1–4, plus the saved value when it is outside (e.g. 6 from a usual posology). */
  readonly timesChoices = computed(() => {
    const times = this.draft().timesPerDay;
    return times !== null && !TIMES_PER_DAY_CHOICES.includes(times) ? [...TIMES_PER_DAY_CHOICES, times] : TIMES_PER_DAY_CHOICES;
  });
  /** A saved duration that has no chip (« 14 jours »): shown, kept until the doctor picks a chip. */
  readonly customDuration = computed(() => {
    const draft = this.draft();
    if (draft.longTerm || draft.duration === null) return null;
    if (DURATIONS.some((choice) => this.isDuration(choice))) return null;
    const label = draft.duration.unit === 'DAY' ? 'jours' : draft.duration.unit === 'WEEK' ? 'semaines' : 'mois';
    return `${draft.duration.value} ${label}`;
  });

  constructor() {
    // Keys work at once after a pick: 1 / 2 / 3, Entrée, Échap.
    afterNextRender(() => this.panel()?.focus({ preventScroll: true }));
  }

  id(part: string): string {
    return `${this.idPrefix()}-${part}`;
  }

  error(field: DraftField): string | null {
    return this.attempted() ? this.errors()[field] ?? null : null;
  }

  usualText(sig: SigJson): string {
    return sigSentence(sig, this.target());
  }

  isDuration(choice: DurationChoice): boolean {
    const draft = this.draft();
    return !draft.longTerm && draft.duration?.value === choice.value && draft.duration.unit === choice.unit;
  }

  patch(patch: Partial<PosologyDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...patch }));
  }

  step(direction: 1 | -1): void {
    this.patch({ quantity: stepQuantity(this.draft().quantity, direction) });
  }

  setQuantity(event: Event): void {
    const text = (event.target as HTMLInputElement).value.trim().replace(',', '.');
    const value = /^\d+(\.\d+)?$/.test(text) ? Number(text) : 0;
    this.patch({ quantity: value });
  }

  setMax(event: Event): void {
    const text = (event.target as HTMLInputElement).value.trim();
    this.patch({ maxPerDay: /^\d{1,3}$/.test(text) ? Number(text) : text === '' ? null : 0 });
  }

  setInstructions(event: Event): void {
    this.patch({ instructions: (event.target as HTMLInputElement).value });
  }

  useUsual(sig: SigJson): void {
    const draft = draftFromSig(sig, this.target());
    // The doctor's own posology: added as it is, unless something essential is unknown (then shown).
    if (Object.keys(validateDraft(draft)).length > 0) {
      this.draft.set(draft);
      this.submit();
      return;
    }
    this.confirm.emit(draft);
  }

  /** « Ajouter à l’ordonnance »: adds when complete; otherwise shows the errors and focuses the first. */
  submit(): void {
    const errors = this.errors();
    const first = DRAFT_FIELD_ORDER.find((field) => errors[field] !== undefined);
    if (first === undefined) {
      this.confirm.emit(this.draft());
      return;
    }
    this.attempted.set(true);
    const ids: Readonly<Record<DraftField, string>> = {
      quantity: 'quantity', unit: 'unit', route: 'route', frequency: 'times', maxPerDay: 'max', duration: 'duration', instructions: 'instructions',
    };
    const element = this.host.nativeElement.querySelector<HTMLElement>(`#${this.id(ids[first])}`);
    const focusable = element?.matches('input, button') ? element : element?.querySelector<HTMLElement>('input');
    focusable?.focus();
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape') {
      // An open list (unit, route) closes first.
      if (event.target instanceof HTMLElement && event.target.closest('nz-select')?.classList.contains('ant-select-open')) return;
      event.preventDefault();
      event.stopPropagation();
      this.cancel.emit();
      return;
    }
    if (isTypingTarget(event.target) && event.key !== 'Enter') return;
    if (/^[1-9]$/.test(event.key)) {
      const sig = this.usual()[Number(event.key) - 1];
      if (sig === undefined) return;
      event.preventDefault();
      this.useUsual(sig);
      return;
    }
    if (event.key === 'Enter') {
      const target = event.target as HTMLElement | null;
      // A button keeps its own Entrée (choose a chip); a list keeps it to pick a value.
      if (target?.matches('button, textarea') || target?.closest('nz-select')) return;
      event.preventDefault();
      this.submit();
    }
  }

  private panel(): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>('[data-testid="rx-builder"]');
  }
}
