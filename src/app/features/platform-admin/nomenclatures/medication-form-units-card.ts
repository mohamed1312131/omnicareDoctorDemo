import { ChangeDetectionStrategy, Component, DestroyRef, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzUploadModule, type NzUploadFile } from 'ng-zorro-antd/upload';

import { OcButton } from '../../../shared/ui';
import { newIdempotencyKey } from '../admin-api.service';
import { FormUnitImportResult, ImportReport } from './nomenclature-api.models';
import { NomenclatureApiService } from './nomenclature-api.service';
import {
  FORM_UNIT_FILE_ACCEPT,
  VALIDATOR_MAX,
  columnLabel,
  formUnitFileError,
  formUnitSummary,
  formUnitValidatorError,
  importReportTitle,
  nomenclatureErrorMessage,
  parseImportReport,
} from './nomenclature-format';

/**
 * G-10 C6a « Unités et voies par forme » (decision D5): the ADMIN sends the file a doctor filled
 * (form_key, default_dose_unit, default_route). The server checks every row: refused → the report
 * table, nothing saved; saved → « 149 formes · 140 avec unité · 135 avec voie ». « Vérifié par »
 * (the doctor's name) makes the defaults visible to doctors; empty → saved but hidden.
 */
@Component({
  selector: 'app-medication-form-units-card',
  imports: [ReactiveFormsModule, NzIconModule, NzUploadModule, OcButton],
  templateUrl: './medication-form-units-card.html',
  styleUrls: ['../admin-pages.scss', './nomenclatures.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MedicationFormUnitsCard {
  private readonly api = inject(NomenclatureApiService);
  private readonly destroyRef = inject(DestroyRef);
  private attempt: { readonly signature: string; readonly key: string } | null = null;

  /** After a save: the page reloads the draft's « Formes sans unité ». */
  readonly saved = output<FormUnitImportResult>();

  readonly accept = FORM_UNIT_FILE_ACCEPT;
  readonly validatorMax = VALIDATOR_MAX;
  readonly validatedBy = new FormControl('', { nonNullable: true });
  readonly pickedFile = signal<File | null>(null);
  readonly fileError = signal<string | null>(null);
  readonly requestError = signal<string | null>(null);
  readonly report = signal<ImportReport | null>(null);
  readonly result = signal<FormUnitImportResult | null>(null);
  readonly sending = signal(false);
  readonly touched = signal(false);
  /** Bumped on every keystroke so the OnPush template re-reads the name message. */
  readonly revision = signal(0);

  constructor() {
    this.validatedBy.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.revision.update((value) => value + 1));
  }

  readonly beforeUpload = (file: NzUploadFile): boolean => {
    const picked = file as unknown as File;
    const error = formUnitFileError(picked);
    this.fileError.set(error);
    this.report.set(null);
    this.requestError.set(null);
    this.pickedFile.set(error ? null : picked);
    return false;
  };

  validatorMessage(): string | null {
    this.revision();
    return formUnitValidatorError(this.validatedBy.value);
  }

  summary(result: FormUnitImportResult): string {
    return formUnitSummary(result);
  }

  reportTitle(report: ImportReport): string {
    return importReportTitle(report);
  }

  columnLabel(column: string | null): string {
    return columnLabel(column);
  }

  send(): void {
    if (this.sending()) return;
    this.touched.set(true);
    const file = this.pickedFile();
    // A refused pick keeps its own message (« Format non pris en charge… »), not « Choisissez le fichier ».
    const fileError = file ? formUnitFileError(file) : (this.fileError() ?? formUnitFileError(null));
    if (fileError || !file) {
      this.fileError.set(fileError);
      return;
    }
    if (this.validatorMessage()) return;
    const validatedBy = this.validatedBy.value.trim().replace(/\s+/g, ' ');
    const signature = `${file.name}|${file.size}|${file.lastModified}|${validatedBy}`;
    if (this.attempt?.signature !== signature) this.attempt = { signature, key: newIdempotencyKey() };
    this.sending.set(true);
    this.report.set(null);
    this.requestError.set(null);
    this.result.set(null);
    this.api.uploadFormUnits(file, validatedBy, this.attempt.key).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.attempt = null;
        this.sending.set(false);
        this.touched.set(false);
        this.pickedFile.set(null);
        this.validatedBy.reset('');
        this.result.set(result);
        this.saved.emit(result);
      },
      error: (error: unknown) => {
        this.sending.set(false);
        const report = parseImportReport(error);
        this.report.set(report);
        this.requestError.set(report ? null : nomenclatureErrorMessage(error));
      },
    });
  }

  /** Enter in the name field: never a native form submit. */
  onFormSubmit(event: Event): void {
    event.preventDefault();
    this.send();
  }
}
