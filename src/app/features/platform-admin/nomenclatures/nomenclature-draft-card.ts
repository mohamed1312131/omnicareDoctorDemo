import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

import { OcBadge, OcButton, OcEmptyState, OcTab, OcTabs } from '../../../shared/ui';
import { NomenclatureDiff, NomenclatureDiffChange, NomenclatureRelease } from './nomenclature-api.models';
import { cotation, draftSummary, formatDay, formatInstant, formatNumber, helpersSummary } from './nomenclature-format';

type DiffTab = 'added' | 'changed' | 'removed' | 'bundles' | 'helpers';

/** Long lists (a first import adds every act) are shown 50 rows at a time. */
const PAGE = 50;

/**
 * The open draft (§6.4): counts, the changes against the version in force (tabs « Ajoutés /
 * Modifiés / Supprimés / Bundles concernés », plus « Noms courts » when the file has short names or
 * abbreviations, B4c), and the two decisions « Annuler ce brouillon » /
 * « Publier ». While a draft exists the server refuses another import, so the page shows this card
 * instead of the upload card.
 */
@Component({
  selector: 'app-nomenclature-draft-card',
  imports: [OcBadge, OcButton, OcEmptyState, OcTabs],
  templateUrl: './nomenclature-draft-card.html',
  styleUrls: ['../admin-pages.scss', './nomenclatures.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NomenclatureDraftCard {
  readonly draft = input.required<NomenclatureRelease>();
  readonly diff = input<NomenclatureDiff | null>(null);
  readonly diffError = input<string | null>(null);
  readonly busy = input(false);
  readonly publish = output<void>();
  readonly discard = output<void>();

  readonly tab = signal<DiffTab>('added');
  readonly shown = signal(PAGE);

  readonly summary = computed(() => {
    const diff = this.diff();
    return diff ? draftSummary(diff) : null;
  });

  /** B4c: « 52 noms courts · 87 abréviations (à vérifier) », null when the file has none. */
  readonly helpersText = computed(() => helpersSummary(this.diff()));

  readonly tabs = computed<readonly OcTab[]>(() => {
    const diff = this.diff();
    const bundles = diff ? diff.affectedPanels.length + diff.affectedAliases.length : 0;
    const helpers = diff?.helpers?.items.length ?? 0;
    return [
      { id: 'added', label: 'Ajoutés', badge: formatNumber(diff?.counts.added ?? 0) },
      { id: 'changed', label: 'Modifiés', badge: formatNumber(diff?.counts.changed ?? 0) },
      { id: 'removed', label: 'Supprimés', badge: formatNumber(diff?.counts.removed ?? 0) },
      { id: 'bundles', label: 'Bundles concernés', badge: formatNumber(bundles) },
      ...(helpers > 0 ? [{ id: 'helpers', label: 'Noms courts', badge: formatNumber(helpers) }] : []),
    ];
  });

  readonly baseText = computed(() => {
    const base = this.diff()?.base;
    if (!base) return 'Aucune version n’est en vigueur : tous les actes sont nouveaux.';
    return `Comparé à la version en vigueur ${base.label} (depuis le ${formatDay(base.effectiveFrom)}).`;
  });

  readonly importedText = computed(() => `Importé le ${formatInstant(this.draft().createdAt)}`);

  readonly addedRows = computed(() => this.diff()?.added.slice(0, this.shown()) ?? []);
  readonly changedRows = computed(() => this.diff()?.changed.slice(0, this.shown()) ?? []);
  readonly removedRows = computed(() => this.diff()?.removed.slice(0, this.shown()) ?? []);
  readonly helperRows = computed(() => this.diff()?.helpers?.items.slice(0, this.shown()) ?? []);

  readonly remaining = computed(() => {
    const diff = this.diff();
    if (!diff) return 0;
    const total = {
      added: diff.added.length,
      changed: diff.changed.length,
      removed: diff.removed.length,
      bundles: 0,
      helpers: diff.helpers?.items.length ?? 0,
    }[this.tab()];
    return Math.max(0, total - this.shown());
  });

  selectTab(tab: string): void {
    this.tab.set(tab as DiffTab);
    this.shown.set(PAGE);
  }

  showMore(): void {
    this.shown.update((value) => value + PAGE);
  }

  remainingText(): string {
    return `Afficher la suite (${formatNumber(this.remaining())} restants)`;
  }

  /** Abbreviations as doctors type them: « nfs ; hemogramme ». */
  aliasesText(aliases: readonly string[]): string {
    return aliases.length ? aliases.join(' ; ') : '—';
  }

  cotation(keyLetter: string, coefficient: number): string {
    return cotation(keyLetter, coefficient);
  }

  /** « Lettre clé et coefficient », « Libellé » … for the « Modifiés » tab. */
  changeText(change: NomenclatureDiffChange): string {
    const labels = { LABEL: 'Libellé', KEY_LETTER: 'Lettre clé', COEFFICIENT: 'Coefficient' } as const;
    return change.fields.map((field) => labels[field]).join(', ');
  }
}
