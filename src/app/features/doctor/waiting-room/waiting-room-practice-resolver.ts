import { Injectable, Injector, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { SecretaryContextStore } from '../secretary/secretary-context.store';
import { WorkspaceCapabilities } from '../workspace-capabilities';
import { PracticeLocationApiService } from '../settings/practice-location-api.service';
import { readRememberedPractice } from './waiting-room-practice-memory';

/**
 * Chooses the cabinet to ask `/today` for, BEFORE the call (a doctor with several cabinets must send one):
 * the remembered one if it is still an active cabinet of the doctor, else the PRIMARY one, else the first.
 * The cabinets come from the existing practice-locations call. `null` when none can be read: the caller then
 * lets the server decide (a single-cabinet doctor needs no id).
 */
@Injectable({ providedIn: 'root' })
export class WaitingRoomPracticeResolver {
  private readonly locations = inject(PracticeLocationApiService);
  private readonly capabilities = inject(WorkspaceCapabilities);
  private readonly injector = inject(Injector);

  async resolve(userId: string | null | undefined): Promise<string | null> {
    if (this.capabilities.isSecretary()) return this.resolveForSecretary(userId);
    try {
      const active = (await firstValueFrom(this.locations.list())).filter((location) => location.active);
      if (active.length === 0) return null;
      const remembered = readRememberedPractice(userId);
      return (
        active.find((location) => location.id === remembered) ??
        active.find((location) => location.primary) ??
        active[0]
      ).id;
    } catch {
      return null;
    }
  }

  /**
   * A secretary cannot read the doctor's practice locations (doctor-only call): her cabinets come from her own
   * context (`/secretary/me`, already limited to her scope). Remembered cabinet if still hers, else the first.
   */
  private async resolveForSecretary(userId: string | null | undefined): Promise<string | null> {
    const context = this.injector.get(SecretaryContextStore);
    await context.ready();
    const practices = context.practices();
    if (practices.length === 0) return null;
    const remembered = readRememberedPractice(userId);
    return (practices.find((practice) => practice.id === remembered) ?? practices[0]).id;
  }
}
