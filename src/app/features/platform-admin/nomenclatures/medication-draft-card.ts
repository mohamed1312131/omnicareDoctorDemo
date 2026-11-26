import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

import { OcBadge, OcButton, OcEmptyState, OcTab, OcTabs } from '../../../shared/ui';
import { MedicationDiff, MedicationDiffProduct, MedicationRenameSuspicion, NomenclatureRelease } from './nomenclature-api.models';
import { formatDay, formatInstant, formatNumber, medicationDraftSummary } from './nomenclature-format';

type MedicationTab = 'new' | 'withdrawn' | 'renamed' | 'forms';

/** A first import lists every medicine as new (4 804): 50 rows at a time. */
const PAGE = 50;

/**
 * G-10 C6a — the open DPM draft: counts line, tabs « Nouveaux / Retirés / Renommés ? / Formes sans
 * unité » against the version in force, and the decisions « Annuler ce brouillon » / « Publier ».
 * « Même médicament » (one per « Renommés ? » pair) is confirmed by the page, which owns the dialog
 * and the call.
 */
@Component({
  selector: 'app-medication-draft-card',
  imports: [OcBadge, OcButton, OcEmptyState, OcTabs],
  templateUrl: './medication-draft-card.html',
  styleUrls: ['../admin-pages.scss', './nomenclatures.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MedicationDraftCard {
  readonly draft = input.required<NomenclatureRelease>();
  readonly diff = input<MedicationDiff | null>(null);
  readonly diffError = input<string | null>(null);
  readonly busy = input(false);
  readonly publish = output<void>();
  readonly discard = output<void>();
  readonly sameProduct = output<MedicationRenameSuspicion>();

  readonly tab = signal<MedicationTab>('new');
  readonly shown = signal(PAGE);

  readonly summary = computed(() => {
    const diff = this.diff();
    return diff ? medicationDraftSummary(diff) : null;
  });

  readonly tabs = computed<readonly OcTab[]>(() => {
    const diff = this.diff();
    return [
      { id: 'new', label: 'Nouveaux', badge: formatNumber(diff?.newProducts.length ?? 0) },
      { id: 'withdrawn', label: 'Retirés', badge: formatNumber(diff?.withdrawnProducts.length ?? 0) },
      { id: 'renamed', label: 'Renommés ?', badge: formatNumber(diff?.renameSuspicions.length ?? 0) },
      { id: 'forms', label: 'Formes sans unité', badge: formatNumber(diff?.formsWithoutUnit.length ?? 0) },
    ];
  });

  readonly baseText = computed(() => {
    const base = this.diff()?.base;
    if (!base) return 'Aucune version n’est en vigueur : tous les médicaments sont nouveaux.';
    return `Comparé à la version en vigueur ${base.label} (depuis le ${formatDay(base.effectiveFrom)}).`;
  });

  readonly importedText = computed(() => `Importé le ${formatInstant(this.draft().createdAt)}`);

  readonly newRows = computed(() => this.diff()?.newProducts.slice(0, this.shown()) ?? []);
  readonly withdrawnRows = computed(() => this.diff()?.withdrawnProducts.slice(0, this.shown()) ?? []);
  readonly renamedRows = computed(() => this.diff()?.renameSuspicions.slice(0, this.shown()) ?? []);
  readonly formRows = computed(() => this.diff()?.formsWithoutUnit.slice(0, this.shown()) ?? []);

  readonly remaining = computed(() => {
    const diff = this.diff();
    if (!diff) return 0;
    const total = {
      new: diff.newProducts.length,
      withdrawn: diff.withdrawnProducts.length,
      renamed: diff.renameSuspicions.length,
      forms: diff.formsWithoutUnit.length,
    }[this.tab()];
    return Math.max(0, total - this.shown());
  });

  selectTab(tab: string): void {
    this.tab.set(tab as MedicationTab);
    this.shown.set(PAGE);
  }

  showMore(): void {
    this.shown.update((value) => value + PAGE);
  }

  remainingText(): string {
    return `Afficher la suite (${formatNumber(this.remaining())} restants)`;
  }

  /** « 6943001A, 6943001B » — every box (AMM) of the medicine. */
  ammText(amm: readonly string[]): string {
    return amm.join(', ');
  }

  /** Missing dosage or DCI (allowed by the DPM file): a muted « — ». */
  orDash(value: string | null | undefined): string {
    return value && value.trim() ? value : '—';
  }

  isBack(product: MedicationDiffProduct): boolean {
    return product.productId !== null;
  }

  formCount(count: number): string {
    return `${formatNumber(count)} ${count > 1 ? 'médicaments' : 'médicament'}`;
  }
}
