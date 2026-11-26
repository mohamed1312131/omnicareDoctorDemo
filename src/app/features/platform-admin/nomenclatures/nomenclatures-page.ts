import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzUploadModule, type NzUploadFile } from 'ng-zorro-antd/upload';

import { AuthService } from '../../../core/auth/auth.service';
import {
  NOMENCLATURE_RELEASE_STATUS_TONES,
  OcBadge,
  OcButton,
  OcConfirmDialog,
  OcDataTableShell,
  OcEmptyState,
  OcPageHeader,
  OcSegmentOption,
  OcSegmentedControl,
  StatusTone,
} from '../../../shared/ui';
import { newIdempotencyKey } from '../admin-api.service';
import {
  ImportReport,
  MedicationDiff,
  MedicationRenameSuspicion,
  NomenclatureDiff,
  NomenclatureKind,
  NomenclatureRelease,
  PublishNomenclatureInput,
} from './nomenclature-api.models';
import { NomenclatureApiService } from './nomenclature-api.service';
import { NomenclatureDraftCard } from './nomenclature-draft-card';
import { MedicationDraftCard } from './medication-draft-card';
import { MedicationFormUnitsCard } from './medication-form-units-card';
import {
  NOMENCLATURE_FILE_ACCEPT,
  NOMENCLATURE_KIND_WORDS,
  RELEASE_LABEL_MAX,
  SOURCE_REF_MAX,
  columnLabel,
  draftSummary,
  helpersSummary,
  formatDay,
  formatInstant,
  formatNumber,
  importReportTitle,
  isOnlyVersionInForce,
  itemCount,
  medicationDraftSummary,
  nomenclatureErrorMessage,
  nomenclatureFileError,
  parseImportReport,
  releaseStatusKey,
  tunisToday,
} from './nomenclature-format';
import { NomenclaturePublishDialog } from './nomenclature-publish-dialog';
import { NomenclatureRetireDialog } from './nomenclature-retire-dialog';

/** Kept across a failed attempt with the same content so a retry replays; rotated after success. */
interface Attempt {
  readonly signature: string;
  readonly key: string;
}

/**
 * G-6 A5 « Nomenclatures » (§6.4, §15): the ADMIN uploads the official lab list, reads the error
 * report or the changes, and publishes it with an effective date — or replaces a list published
 * by mistake on the same date. No command line.
 * G-10 C6a: a choice « Analyses (biologie) » / « Médicaments (liste DPM) » (L2: same screen, same
 * flow). The medicine draft has its own tabs and « Même médicament », and the medicine mode adds
 * the « Unités et voies par forme » card.
 */
@Component({
  selector: 'app-nomenclatures-page',
  imports: [
    ReactiveFormsModule,
    NzIconModule,
    NzUploadModule,
    OcBadge,
    OcButton,
    OcConfirmDialog,
    OcDataTableShell,
    OcEmptyState,
    OcPageHeader,
    OcSegmentedControl,
    NomenclatureDraftCard,
    MedicationDraftCard,
    MedicationFormUnitsCard,
    NomenclaturePublishDialog,
    NomenclatureRetireDialog,
  ],
  templateUrl: './nomenclatures-page.html',
  styleUrls: ['../admin-pages.scss', './nomenclatures.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NomenclaturesPage {
  private readonly api = inject(NomenclatureApiService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly attempts = new Map<string, Attempt>();

  readonly kind = signal<NomenclatureKind>('BIOLOGY');
  readonly kindOptions: readonly OcSegmentOption[] = (['BIOLOGY', 'MEDICATION_REGISTRY'] as const)
    .map((value) => ({ value, label: NOMENCLATURE_KIND_WORDS[value].choice }));
  readonly words = computed(() => NOMENCLATURE_KIND_WORDS[this.kind()]);
  readonly accept = NOMENCLATURE_FILE_ACCEPT;
  readonly labelMax = RELEASE_LABEL_MAX;
  readonly sourceRefMax = SOURCE_REF_MAX;
  readonly today = signal(tunisToday());

  readonly releases = signal<readonly NomenclatureRelease[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly pageError = signal<string | null>(null);

  readonly diff = signal<NomenclatureDiff | null>(null);
  /** G-10: the open DPM draft compared with the version in force. */
  readonly medicationDiff = signal<MedicationDiff | null>(null);
  readonly diffError = signal<string | null>(null);

  /** G-10 « Même médicament »: the pair waiting for the admin's confirmation. */
  readonly sameProductTarget = signal<MedicationRenameSuspicion | null>(null);
  readonly sameProductOpen = signal(false);
  readonly sameProductBusy = signal(false);

  readonly pickedFile = signal<File | null>(null);
  readonly uploadError = signal<string | null>(null);
  readonly report = signal<ImportReport | null>(null);
  readonly uploading = signal(false);
  readonly uploadTouched = signal(false);
  readonly form = new FormGroup({
    label: new FormControl('', { nonNullable: true }),
    sourceRef: new FormControl('', { nonNullable: true }),
  });

  readonly publishOpen = signal(false);
  readonly publishing = signal(false);
  readonly publishError = signal<string | null>(null);

  readonly discardOpen = signal(false);
  readonly discarding = signal(false);

  readonly retireTarget = signal<NomenclatureRelease | null>(null);
  readonly retireOpen = signal(false);
  readonly retiring = signal(false);
  readonly retireError = signal<string | null>(null);

  readonly draft = computed(() => this.releases().find((release) => release.status === 'DRAFT') ?? null);
  readonly current = computed(() => this.releases().find((release) => release.current) ?? null);
  /** B4c: shown in « Publier » with the « vérifiés par » field; null when the file has none. */
  readonly helpersSummary = computed(() => helpersSummary(this.diff()));

  readonly draftSummary = computed(() => {
    if (this.kind() === 'MEDICATION_REGISTRY') {
      const medications = this.medicationDiff();
      return medications ? medicationDraftSummary(medications) : null;
    }
    const diff = this.diff();
    return diff ? draftSummary(diff) : null;
  });
  /** « Même médicament » confirmation, built from the pair only (public reference data). */
  readonly sameProductTitle = computed(() => {
    const pair = this.sameProductTarget();
    return pair ? `${pair.candidate.name} est-il le même médicament que ${pair.withdrawn.name} ?` : '';
  });
  readonly sameProductMessage = computed(() => {
    const pair = this.sameProductTarget();
    if (!pair) return '';
    return `${pair.withdrawn.name} (retiré) et ${pair.candidate.name} (nouveau) ont la même DCI, le même dosage, la même forme `
      + `et l’AMM ${pair.sharedAmm.join(', ')}. En confirmant, ${pair.candidate.name} garde l’identifiant de ${pair.withdrawn.name} : `
      + 'les habitudes et les modèles d’ordonnance des médecins le suivront à la publication. '
      + 'Ce choix ne peut pas être défait, sauf en annulant le brouillon.';
  });
  readonly retireOnlyInForce = computed(() => {
    const target = this.retireTarget();
    return target ? isOnlyVersionInForce(target, this.releases(), this.today()) : false;
  });

  constructor() {
    this.load();
  }

  /** `afterLoad` runs once the fresh list is in (e.g. to move a message out of a dialog that went away). */
  load(afterLoad?: () => void): void {
    const kind = this.kind();
    this.loading.set(true);
    this.loadError.set(null);
    this.today.set(tunisToday());
    this.api.list(kind).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (releases) => {
        if (kind !== this.kind()) return; // the admin switched list meanwhile
        this.releases.set(releases);
        this.loading.set(false);
        this.loadDiff();
        afterLoad?.();
      },
      error: (error: unknown) => {
        if (kind !== this.kind()) return;
        this.loadError.set(nomenclatureErrorMessage(error));
        this.loading.set(false);
      },
    });
  }

  /** « Analyses (biologie) » / « Médicaments (liste DPM) »: same flow, the page starts again on the other list. */
  selectKind(value: string): void {
    const kind = value as NomenclatureKind;
    if (kind === this.kind() || !(kind in NOMENCLATURE_KIND_WORDS)) return;
    this.kind.set(kind);
    this.releases.set([]);
    this.diff.set(null);
    this.medicationDiff.set(null);
    this.diffError.set(null);
    this.successMessage.set(null);
    this.pageError.set(null);
    this.pickedFile.set(null);
    this.uploadError.set(null);
    this.report.set(null);
    this.uploadTouched.set(false);
    this.form.reset();
    this.publishOpen.set(false);
    this.retireOpen.set(false);
    this.retireTarget.set(null);
    this.sameProductOpen.set(false);
    this.sameProductTarget.set(null);
    this.load();
  }

  /** `force`: fetch again even for the same draft (after « Même médicament » or a new form mapping). */
  private loadDiff(force = false): void {
    const kind = this.kind();
    const draft = this.draft();
    this.diffError.set(null);
    if (!draft) {
      this.diff.set(null);
      this.medicationDiff.set(null);
      return;
    }
    if (kind === 'MEDICATION_REGISTRY') {
      if (!force && this.medicationDiff()?.releaseId === draft.id) return;
      if (!force) this.medicationDiff.set(null);
      this.api.medicationDiff(draft.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (diff) => { if (kind === this.kind()) this.medicationDiff.set(diff); },
        error: (error: unknown) => { if (kind === this.kind()) this.diffError.set(nomenclatureErrorMessage(error)); },
      });
      return;
    }
    if (this.diff()?.releaseId === draft.id) return;
    this.diff.set(null);
    this.api.diff(kind, draft.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (diff) => { if (kind === this.kind()) this.diff.set(diff); },
      error: (error: unknown) => { if (kind === this.kind()) this.diffError.set(nomenclatureErrorMessage(error)); },
    });
  }

  /** C6a: a saved form mapping changes « Formes sans unité » of the open draft. */
  formUnitsSaved(): void {
    if (this.kind() === 'MEDICATION_REGISTRY' && this.draft()) this.loadDiff(true);
  }

  // ---------------------------------------------------------------- « Même médicament »

  askSameProduct(pair: MedicationRenameSuspicion): void {
    this.pageError.set(null);
    this.sameProductTarget.set(pair);
    this.sameProductOpen.set(true);
  }

  confirmSameProduct(): void {
    const draft = this.draft();
    const pair = this.sameProductTarget();
    if (!draft || !pair || pair.withdrawn.productId === null || this.sameProductBusy()) return;
    const input = { withdrawnProductId: pair.withdrawn.productId, newNormKey: pair.candidate.normKey };
    const key = this.attemptKey('same-product', `${draft.id}|${input.withdrawnProductId}|${input.newNormKey}`);
    this.sameProductBusy.set(true);
    this.api.sameProduct(draft.id, input, key).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.attempts.delete('same-product');
        this.sameProductBusy.set(false);
        this.sameProductOpen.set(false);
        this.successMessage.set(`${pair.candidate.name} gardera l’identifiant de ${pair.withdrawn.name} à la publication.`);
        this.loadDiff(true);
      },
      error: (error: unknown) => {
        this.sameProductBusy.set(false);
        this.sameProductOpen.set(false);
        this.pageError.set(nomenclatureErrorMessage(error));
        this.load(() => this.loadDiff(true));
      },
    });
  }

  // ---------------------------------------------------------------- upload

  readonly beforeUpload = (file: NzUploadFile): boolean => {
    const picked = file as unknown as File;
    const error = nomenclatureFileError(picked);
    this.uploadError.set(error);
    this.report.set(null);
    this.pickedFile.set(error ? null : picked);
    return false;
  };

  labelError(): string | null {
    const value = this.form.controls.label.value.trim();
    if (!value) return this.words().labelRequired;
    if (value.length > RELEASE_LABEL_MAX) return `${RELEASE_LABEL_MAX} caractères au maximum.`;
    return null;
  }

  sourceRefError(): string | null {
    const value = this.form.controls.sourceRef.value.trim();
    if (!value) return this.words().sourceRequired;
    if (value.length > SOURCE_REF_MAX) return `${SOURCE_REF_MAX} caractères au maximum.`;
    return null;
  }

  upload(): void {
    if (this.uploading()) return;
    this.uploadTouched.set(true);
    this.form.markAllAsTouched();
    const file = this.pickedFile();
    const fileError = nomenclatureFileError(file);
    if (fileError || !file) {
      this.uploadError.set(fileError);
      return;
    }
    if (this.labelError() || this.sourceRefError()) return;
    const label = this.form.controls.label.value.trim();
    const sourceRef = this.form.controls.sourceRef.value.trim();
    const kind = this.kind();
    const key = this.attemptKey('upload', `${kind}|${file.name}|${file.size}|${file.lastModified}|${label}|${sourceRef}`);
    this.uploading.set(true);
    this.pageError.set(null);
    this.uploadError.set(null);
    this.report.set(null);
    this.successMessage.set(null);
    this.api.upload(kind, { file, label, sourceRef }, key).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (draft) => {
        this.attempts.delete('upload');
        this.uploading.set(false);
        this.uploadTouched.set(false);
        this.pickedFile.set(null);
        this.form.reset();
        this.successMessage.set(`Fichier importé : ${itemCount(kind, draft.itemCount)}. Vérifiez les changements puis publiez.`);
        this.load();
      },
      error: (error: unknown) => {
        this.uploading.set(false);
        const report = parseImportReport(error);
        this.report.set(report);
        this.uploadError.set(report ? null : nomenclatureErrorMessage(error));
        // A draft created meanwhile (another admin, another tab) replaces the upload card.
        if (!report && error instanceof HttpErrorResponse && error.status === 409) this.load();
      },
    });
  }

  reportTitle(report: ImportReport): string {
    return importReportTitle(report);
  }

  reportTruncatedText(report: ImportReport): string {
    return `Seules les ${formatNumber(report.lines.length)} premières erreurs sont affichées. Corrigez-les puis importez de nouveau le fichier pour voir les suivantes.`;
  }

  columnLabel(column: string | null): string {
    return columnLabel(column);
  }

  // ---------------------------------------------------------------- publish

  openPublish(): void {
    this.publishError.set(null);
    this.pageError.set(null);
    this.today.set(tunisToday());
    this.publishOpen.set(true);
  }

  publish(input: PublishNomenclatureInput): void {
    const draft = this.draft();
    if (!draft || this.publishing()) return;
    const key = this.attemptKey('publish', JSON.stringify({ id: draft.id, ...input }));
    this.publishing.set(true);
    this.publishError.set(null);
    this.api.publish(this.kind(), draft.id, input, key).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (published) => {
        this.attempts.delete('publish');
        this.publishing.set(false);
        this.publishOpen.set(false);
        const replaced = input.replacesReleaseId ? ' Elle remplace la version précédente, désormais retirée.' : '';
        this.successMessage.set(
          `La version ${published.label} est publiée à partir du ${formatDay(published.effectiveFrom)}.${replaced}`,
        );
        this.load();
      },
      error: (error: unknown) => {
        const message = nomenclatureErrorMessage(error);
        this.publishing.set(false);
        this.publishError.set(message);
        // 409 « Rechargez » : the list is refreshed behind the dialog so the next try uses fresh data.
        // If the draft is gone (published or cancelled elsewhere), the dialog goes with it: the
        // message then stays on the page instead of disappearing.
        if (error instanceof HttpErrorResponse && error.status === 409) {
          this.load(() => {
            if (!this.draft()) {
              this.publishOpen.set(false);
              this.pageError.set(message);
            }
          });
        }
      },
    });
  }

  // ---------------------------------------------------------------- discard

  discard(): void {
    const draft = this.draft();
    if (!draft || this.discarding()) return;
    const key = this.attemptKey('discard', `${draft.id}|${draft.version}`);
    this.discarding.set(true);
    this.pageError.set(null);
    this.api.discard(this.kind(), draft.id, draft.version, key).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.attempts.delete('discard');
        this.discarding.set(false);
        this.discardOpen.set(false);
        this.successMessage.set(`Le brouillon ${draft.label} est annulé. Vous pouvez importer un autre fichier.`);
        this.load();
      },
      error: (error: unknown) => {
        this.discarding.set(false);
        this.discardOpen.set(false);
        this.pageError.set(nomenclatureErrorMessage(error));
        this.load();
      },
    });
  }

  // ---------------------------------------------------------------- retire

  openRetire(release: NomenclatureRelease): void {
    this.retireTarget.set(release);
    this.retireError.set(null);
    this.today.set(tunisToday());
    this.retireOpen.set(true);
  }

  retire(reason: string): void {
    const target = this.retireTarget();
    if (!target || this.retiring()) return;
    const key = this.attemptKey('retire', `${target.id}|${target.version}|${reason}`);
    this.retiring.set(true);
    this.retireError.set(null);
    this.api.retire(this.kind(), target.id, reason, target.version, key).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (retired) => {
        this.attempts.delete('retire');
        this.retiring.set(false);
        this.retireOpen.set(false);
        this.successMessage.set(`La version ${retired.label} est retirée.`);
        this.load();
      },
      error: (error: unknown) => {
        this.retiring.set(false);
        this.retireError.set(nomenclatureErrorMessage(error));
      },
    });
  }

  // ---------------------------------------------------------------- table helpers

  tableState(): 'loading' | 'empty' | 'error' | 'default' {
    if (this.loading() && this.releases().length === 0) return 'loading';
    if (this.loadError() && this.releases().length === 0) return 'error';
    return this.releases().length ? 'default' : 'empty';
  }

  statusOf(release: NomenclatureRelease): StatusTone {
    return NOMENCLATURE_RELEASE_STATUS_TONES[releaseStatusKey(release)];
  }

  effectiveText(release: NomenclatureRelease): string {
    if (!release.effectiveFrom) return '—';
    const day = formatDay(release.effectiveFrom);
    return release.status === 'PUBLISHED' && release.effectiveFrom > this.today() ? `${day} (à venir)` : day;
  }

  countText(release: NomenclatureRelease): string {
    return formatNumber(release.itemCount);
  }

  publishedBy(release: NomenclatureRelease): string {
    if (!release.publishedBy) return '—';
    return release.publishedBy === this.auth.user()?.id ? 'Vous' : 'Un autre administrateur';
  }

  publishedAt(release: NomenclatureRelease): string {
    return formatInstant(release.publishedAt);
  }

  closedText(release: NomenclatureRelease): string | null {
    if (release.status === 'RETIRED') return `Retirée le ${formatInstant(release.closedAt)}${release.retireReason ? ` : ${release.retireReason}` : ''}`;
    if (release.status === 'DISCARDED') return `Annulée le ${formatInstant(release.closedAt)}`;
    return null;
  }

  private attemptKey(operation: string, signature: string): string {
    const previous = this.attempts.get(operation);
    if (previous?.signature === signature) return previous.key;
    const attempt = { signature, key: newIdempotencyKey() };
    this.attempts.set(operation, attempt);
    return attempt.key;
  }
}
