import { ChangeDetectionStrategy, Component, effect, input, model, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { merge } from 'rxjs';

import { OcButton, OcDateField } from '../../../shared/ui';
import { NomenclatureKind, NomenclatureRelease, PublishNomenclatureInput } from './nomenclature-api.models';
import {
  NOMENCLATURE_KIND_WORDS,
  REASON_MAX,
  VALIDATOR_MAX,
  addYears,
  formatDay,
  formatNumber,
  itemCount,
  parseTypedCount,
  reasonError,
  validatorError,
} from './nomenclature-format';

/**
 * « Publier » (§6.3, §6.4): effective date (Africa/Tunis, today to +2 years), the act count
 * retyped by the admin, and optionally « Remplacer la version en vigueur » — the version in force
 * is retired and this one takes its date, in one step (A5). When the file has short names or
 * abbreviations (B4c), the optional « Noms courts et abréviations vérifiés par : » names the doctor
 * who checked them: filled → shown to doctors; empty → saved but hidden. The server checks everything again;
 * this dialog only explains before sending.
 */
@Component({
  selector: 'app-nomenclature-publish-dialog',
  imports: [ReactiveFormsModule, NzCheckboxModule, NzModalModule, OcButton, OcDateField],
  templateUrl: './nomenclature-publish-dialog.html',
  styleUrl: './nomenclatures.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NomenclaturePublishDialog {
  readonly open = model(false);
  /** G-10: the words of the list (« actes » / « présentations »). */
  readonly kind = input<NomenclatureKind>('BIOLOGY');
  readonly draft = input.required<NomenclatureRelease>();
  /** The version in force today, if any: the one « Remplacer » retires. */
  readonly current = input<NomenclatureRelease | null>(null);
  /** Every version, to warn about a date already taken. */
  readonly releases = input<readonly NomenclatureRelease[]>([]);
  /** Africa/Tunis `yyyy-MM-dd`. */
  readonly today = input.required<string>();
  readonly summary = input<string | null>(null);
  /** B4c « 52 noms courts · 87 abréviations (à vérifier) »; null hides the « vérifiés par » field. */
  readonly helpers = input<string | null>(null);
  readonly submitting = input(false);
  readonly error = input<string | null>(null);
  readonly submitted = output<PublishNomenclatureInput>();

  readonly reasonMax = REASON_MAX;
  readonly validatorMax = VALIDATOR_MAX;
  readonly effectiveFrom = new FormControl<string | null>(null);
  readonly typedCount = new FormControl('', { nonNullable: true });
  readonly replace = new FormControl(false, { nonNullable: true });
  readonly reason = new FormControl('', { nonNullable: true });
  readonly validatedBy = new FormControl('', { nonNullable: true });
  /** Bumped on every form change so the OnPush template re-reads the derived messages. */
  readonly revision = signal(0);
  private dateBeforeReplace: string | null = null;

  constructor() {
    merge(
      this.effectiveFrom.valueChanges, this.typedCount.valueChanges, this.replace.valueChanges, this.reason.valueChanges,
      this.validatedBy.valueChanges,
    )
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.revision.update((value) => value + 1));
    this.replace.valueChanges.pipe(takeUntilDestroyed()).subscribe((replace) => this.applyReplace(replace));
    effect(() => {
      if (this.open()) this.reset();
    });
  }

  maxDate(): string {
    return addYears(this.today(), 2);
  }

  title(): string {
    this.revision();
    const date = this.effectiveFrom.value;
    const base = `Publier la version ${this.draft().label}`;
    return date && !this.dateError() ? `${base} à partir du ${formatDay(date)}` : base;
  }

  expectedCountText(): string {
    return formatNumber(this.draft().itemCount);
  }

  draftActs(): string {
    return itemCount(this.kind(), this.draft().itemCount);
  }

  countNoun(): string {
    return NOMENCLATURE_KIND_WORDS[this.kind()].countNoun;
  }

  publishNote(): string {
    return NOMENCLATURE_KIND_WORDS[this.kind()].publishNote;
  }

  currentSince(): string {
    return formatDay(this.current()?.effectiveFrom ?? null);
  }

  dateError(): string | null {
    this.revision();
    const date = this.effectiveFrom.value;
    if (this.replace.value) return null;
    if (!date) return 'Choisissez la date d’effet.';
    if (date < this.today()) return 'La date d’effet ne peut pas être antérieure à aujourd’hui.';
    if (date > this.maxDate()) return `La date d’effet ne peut pas dépasser le ${formatDay(this.maxDate())} (deux ans).`;
    const taken = this.releases().find((release) => release.status === 'PUBLISHED' && release.effectiveFrom === date);
    if (taken) {
      return taken.id === this.current()?.id
        ? `La version ${taken.label} s’applique déjà à partir de cette date. Cochez « Remplacer la version en vigueur » pour la remplacer, ou choisissez une autre date.`
        : `La version ${taken.label} est déjà publiée à cette date. Retirez-la d’abord ou choisissez une autre date.`;
    }
    return null;
  }

  countError(): string | null {
    this.revision();
    const typed = parseTypedCount(this.typedCount.value);
    if (typed === null) return `Tapez ${this.expectedCountText()} pour confirmer le ${this.countNoun()}.`;
    if (typed !== this.draft().itemCount) {
      return `Le nombre saisi ne correspond pas au fichier importé (${this.draftActs()}).`;
    }
    return null;
  }

  reasonMessage(): string | null {
    this.revision();
    return this.replace.value ? reasonError(this.reason.value) : null;
  }

  validatorMessage(): string | null {
    this.revision();
    return this.helpers() ? validatorError(this.validatedBy.value) : null;
  }

  /** Field messages appear once the admin has touched the field, not on an empty dialog. */
  show(control: FormControl<unknown>): boolean {
    this.revision();
    return control.dirty || control.touched;
  }

  canSubmit(): boolean {
    return !this.submitting() && !this.dateError() && !this.countError() && !this.reasonMessage() && !this.validatorMessage();
  }

  submit(): void {
    this.effectiveFrom.markAsTouched();
    this.typedCount.markAsTouched();
    this.reason.markAsTouched();
    this.validatedBy.markAsTouched();
    this.revision.update((value) => value + 1);
    const effectiveFrom = this.effectiveFrom.value;
    if (!this.canSubmit() || !effectiveFrom) return;
    const current = this.current();
    const validatedBy = this.helpers() ? this.validatedBy.value.trim().replace(/\s+/g, ' ') : '';
    this.submitted.emit({
      effectiveFrom,
      expectedVersion: this.draft().version,
      confirmItemCount: this.draft().itemCount,
      ...(this.replace.value && current ? { replacesReleaseId: current.id, replaceReason: this.reason.value.trim() } : {}),
      ...(validatedBy ? { helpersValidatedBy: validatedBy } : {}),
    });
  }

  /** Enter in a field: never a native form submit (it would reload the page). */
  onFormSubmit(event: Event): void {
    event.preventDefault();
    this.submit();
  }

  close(): void {
    if (!this.submitting()) this.open.set(false);
  }

  private applyReplace(replace: boolean): void {
    const current = this.current();
    if (replace && current?.effectiveFrom) {
      this.dateBeforeReplace = this.effectiveFrom.value;
      this.effectiveFrom.setValue(current.effectiveFrom);
      this.effectiveFrom.disable();
    } else {
      this.effectiveFrom.enable();
      this.effectiveFrom.setValue(this.dateBeforeReplace);
      this.reason.reset('');
    }
  }

  private reset(): void {
    this.dateBeforeReplace = null;
    this.replace.setValue(false, { emitEvent: false });
    this.effectiveFrom.enable({ emitEvent: false });
    this.effectiveFrom.reset(null);
    this.typedCount.reset('');
    this.reason.reset('');
    this.validatedBy.reset('');
    this.revision.update((value) => value + 1);
  }
}
