import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { OcButton } from '../../../shared/ui';
import { CalendarPreferencesStore } from '../calendar/calendar-preferences.store';
import { patientLabel } from '../calendar/calendar-privacy';
import { formatTunisTime } from '../calendar/calendar-time';
import { WorkspaceCapabilities } from '../workspace-capabilities';
import { WaitingRoomStore } from './waiting-room.store';
import type { WaitingRoomExpectedEntry } from './waiting-room.models';

/** « Absent » or « Annulé par le patient » for an expected patient (opened by a move to « Absents · annulés »). */
@Component({
  selector: 'app-waiting-room-close-dialog',
  imports: [OcButton],
  templateUrl: './waiting-room-close-dialog.html',
  styleUrl: './waiting-room-close-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaitingRoomCloseDialog {
  protected readonly store = inject(WaitingRoomStore);
  protected readonly caps = inject(WorkspaceCapabilities);
  private readonly preferences = inject(CalendarPreferencesStore);

  protected name(entry: WaitingRoomExpectedEntry): string {
    return patientLabel(entry.patient.displayName, this.preferences.discreet());
  }

  protected choose(choice: 'absent' | 'cancel'): void {
    const current = this.store.closing();
    if (current !== null) this.store.closing.set({ ...current, choice });
  }

  protected close(): void {
    this.store.closing.set(null);
  }

  protected async confirm(): Promise<void> {
    const current = this.store.closing();
    if (current === null || current.choice === null) return;
    const done = current.choice === 'absent' ? await this.store.markAbsent(current.entry) : await this.store.cancelByPatient(current.entry);
    if (done) this.store.closing.set(null);
  }

  protected slotStartHint(entry: WaitingRoomExpectedEntry): string {
    return `Possible à partir de l’heure du rendez-vous (${formatTunisTime(new Date(entry.appointmentStart))}).`;
  }
}
