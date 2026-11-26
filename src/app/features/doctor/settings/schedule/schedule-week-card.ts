import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';

import { OcButton, OcCheckbox, OcEmptyState, OcSegmentedControl, OcTimeField } from '../../../../shared/ui';
import type { AvailabilityRuleDto, DayOfWeekDto } from '../../appointment-api.models';
import { WEEKDAYS, scheduleWindowValidator } from '../availability-rule-dialog';
import { SettingsCard, SettingsMoreMenu, type SettingsMoreMenuItem } from '../ui';
import {
  SLOT_DURATIONS,
  TRACK_TICKS,
  daySummary,
  hasPause,
  periodsOf,
  toMinutes,
  trackPercent,
  weekSummary,
  wallClock,
} from './schedule-metrics';

type ChipKind = 'window' | 'first' | 'second' | 'pause' | 'addPause';
const DEFAULT_PAUSE = { start: '13:00', end: '14:00' } as const;

interface ChipVm {
  readonly kind: ChipKind;
  readonly label: string;
}

interface BarVm {
  readonly left: number;
  readonly width: number;
}

interface DayVm {
  readonly day: DayOfWeekDto;
  readonly label: string;
  readonly rule: AvailabilityRuleDto | null;
  readonly open: boolean;
  readonly summary: string;
  readonly bars: readonly BarVm[];
  readonly pauseBar: BarVm | null;
  readonly chips: readonly ChipVm[];
  readonly slot: string;
  readonly menu: readonly SettingsMoreMenuItem[];
}

const EDITOR_FIELDS: Readonly<Record<ChipKind, readonly [string, string]>> = {
  window: ['startTime', 'endTime'],
  first: ['startTime', 'pauseStart'],
  second: ['pauseEnd', 'endTime'],
  pause: ['pauseStart', 'pauseEnd'],
  addPause: ['pauseStart', 'pauseEnd'],
};

const EDITOR_LABELS: Readonly<Record<ChipKind, readonly [string, string]>> = {
  window: ['Début', 'Fin'],
  first: ['Début', 'Fin de la plage'],
  second: ['Reprise', 'Fin'],
  pause: ['Début de la pause', 'Fin de la pause'],
  addPause: ['Début de la pause', 'Fin de la pause'],
};

/**
 * « Semaine type » card (design spec §5.4), presentation only. Every change is emitted as the same rule
 * shape the existing availability dialog emits, and the page saves it through its existing save path
 * (full-list PUT). The model is respected: one rule per weekday, at most one break, slot duration per day.
 */
@Component({
  selector: 'app-schedule-week-card',
  imports: [
    ReactiveFormsModule,
    OcButton,
    OcCheckbox,
    OcEmptyState,
    OcSegmentedControl,
    OcTimeField,
    SettingsCard,
    SettingsMoreMenu,
  ],
  templateUrl: './schedule-week-card.html',
  styleUrl: './schedule-week-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScheduleWeekCard {
  readonly rules = input.required<readonly AvailabilityRuleDto[]>();
  readonly loading = input(false);
  readonly loadError = input<string | null>(null);
  readonly error = input<string | null>(null);
  readonly success = input<string | null>(null);
  /** Page-level « mutation blocked » flag (saving, loading or load error). */
  readonly blocked = input(false);
  readonly selected = input<ReadonlySet<DayOfWeekDto>>(new Set());

  readonly selectDay = output<{ day: DayOfWeekDto; selected: boolean }>();
  readonly editDay = output<DayOfWeekDto>();
  readonly closeDay = output<AvailabilityRuleDto>();
  readonly copyRule = output<AvailabilityRuleDto>();
  readonly copyToWorkdays = output<AvailabilityRuleDto>();
  readonly ruleChange = output<AvailabilityRuleDto>();
  readonly setup = output<void>();
  readonly bulkEdit = output<void>();

  protected readonly ticks = TRACK_TICKS.map((label) => ({ label, left: trackPercent(toMinutes(label)) }));
  protected readonly slotOptions = SLOT_DURATIONS.map((value) => ({ value: String(value), label: `${value} min` }));
  protected readonly editor = signal<{ day: DayOfWeekDto; kind: ChipKind } | null>(null);
  protected readonly form = new FormGroup(
    {
      startTime: new FormControl('09:00', { nonNullable: true }),
      endTime: new FormControl('17:00', { nonNullable: true }),
      pauseStart: new FormControl<string | null>(null),
      pauseEnd: new FormControl<string | null>(null),
    },
    { validators: scheduleWindowValidator },
  );

  protected readonly summary = computed(() => weekSummary(this.rules()));
  protected readonly monday = computed(() => this.rules().find((rule) => rule.dayOfWeek === 'MONDAY') ?? null);
  protected readonly days = computed<readonly DayVm[]>(() =>
    WEEKDAYS.map(({ value, label }) => this.dayVm(value, label)),
  );
  protected readonly editorFields = computed(() => EDITOR_FIELDS[this.editor()?.kind ?? 'window']);
  protected readonly editorLabels = computed(() => EDITOR_LABELS[this.editor()?.kind ?? 'window']);

  private ruleFor(day: DayOfWeekDto): AvailabilityRuleDto | null {
    return this.rules().find((rule) => rule.dayOfWeek === day) ?? null;
  }

  private dayVm(day: DayOfWeekDto, label: string): DayVm {
    const rule = this.ruleFor(day);
    const open = Boolean(rule?.active);
    const periods = periodsOf(rule);
    const bars = periods.map((period) => {
      const left = trackPercent(toMinutes(period.start));
      return { left, width: Math.max(0, trackPercent(toMinutes(period.end)) - left) };
    });
    let pauseBar: BarVm | null = null;
    if (rule && hasPause(rule)) {
      const left = trackPercent(toMinutes(rule.pauseStart!));
      pauseBar = { left, width: Math.max(0, trackPercent(toMinutes(rule.pauseEnd!)) - left) };
    }
    const paused = hasPause(rule);
    const chips: ChipVm[] = periods.map((period, index) => ({
      kind: paused ? (index === 0 ? 'first' : 'second') : 'window',
      label: `${period.start} – ${period.end}`,
    }));
    if (open) {
      chips.push(
        paused
          ? { kind: 'pause', label: `Pause ${wallClock(rule!.pauseStart!)} – ${wallClock(rule!.pauseEnd!)}` }
          : { kind: 'addPause', label: '+ Ajouter une pause' },
      );
    }
    const menu: SettingsMoreMenuItem[] = [{ id: 'edit', label: 'Modifier les horaires' }];
    if (open) {
      menu.push({ id: 'copy', label: 'Copier vers…' }, { id: 'close', label: 'Marquer fermé', destructive: true });
    }
    return {
      day,
      label,
      rule,
      open,
      summary: daySummary(rule),
      bars,
      pauseBar,
      chips,
      slot: String(rule?.slotDurationMinutes ?? ''),
      menu,
    };
  }

  protected toggleDay(vm: DayVm): void {
    if (this.blocked()) return;
    if (vm.open && vm.rule) this.closeDay.emit(vm.rule);
    else this.editDay.emit(vm.day);
  }

  protected onMenu(vm: DayVm, id: string): void {
    if (id === 'edit') this.editDay.emit(vm.day);
    else if (id === 'copy' && vm.rule) this.copyRule.emit(vm.rule);
    else if (id === 'close' && vm.rule) this.closeDay.emit(vm.rule);
  }

  protected onSlot(vm: DayVm, value: string): void {
    const rule = vm.rule;
    if (!rule || this.blocked() || Number(value) === rule.slotDurationMinutes) return;
    this.ruleChange.emit(this.toRule(rule, { slotDurationMinutes: Number(value) }));
  }

  protected openEditor(vm: DayVm, kind: ChipKind): void {
    const rule = vm.rule;
    if (!rule || this.blocked()) return;
    this.form.reset({
      startTime: wallClock(rule.startTime),
      endTime: wallClock(rule.endTime),
      pauseStart: rule.pauseStart ? wallClock(rule.pauseStart) : kind === 'addPause' ? DEFAULT_PAUSE.start : null,
      pauseEnd: rule.pauseEnd ? wallClock(rule.pauseEnd) : kind === 'addPause' ? DEFAULT_PAUSE.end : null,
    });
    this.editor.set({ day: vm.day, kind });
  }

  protected closeEditor(): void {
    this.editor.set(null);
  }

  protected applyEditor(): void {
    const editor = this.editor();
    const rule = editor ? this.ruleFor(editor.day) : null;
    this.form.markAllAsTouched();
    if (!editor || !rule || this.form.invalid || this.blocked()) return;
    const value = this.form.getRawValue();
    this.ruleChange.emit(
      this.toRule(rule, {
        startTime: value.startTime,
        endTime: value.endTime,
        pauseStart: value.pauseStart || null,
        pauseEnd: value.pauseEnd || null,
      }),
    );
    this.editor.set(null);
  }

  protected removePause(): void {
    const editor = this.editor();
    const rule = editor ? this.ruleFor(editor.day) : null;
    if (!rule || this.blocked()) return;
    this.ruleChange.emit(this.toRule(rule, { pauseStart: null, pauseEnd: null }));
    this.editor.set(null);
  }

  /** Same shape and key order as the individual availability dialog emits. */
  private toRule(rule: AvailabilityRuleDto, changes: Partial<AvailabilityRuleDto>): AvailabilityRuleDto {
    const merged = {
      startTime: wallClock(rule.startTime),
      endTime: wallClock(rule.endTime),
      pauseStart: rule.pauseStart ? wallClock(rule.pauseStart) : null,
      pauseEnd: rule.pauseEnd ? wallClock(rule.pauseEnd) : null,
      slotDurationMinutes: rule.slotDurationMinutes,
      ...changes,
    };
    return {
      id: rule.id,
      dayOfWeek: rule.dayOfWeek,
      startTime: merged.startTime,
      endTime: merged.endTime,
      pauseStart: merged.pauseStart,
      pauseEnd: merged.pauseEnd,
      slotDurationMinutes: merged.slotDurationMinutes,
      active: true,
    };
  }
}
