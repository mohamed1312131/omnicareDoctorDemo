import { InjectionToken, inject } from '@angular/core';

import { WaitingRoomApi, WaitingRoomHttpApi } from './waiting-room-api';
import { WaitingRoomMockApi, waitingRoomMockEnabled } from './waiting-room-mock.api';

/** The waiting-room API in use: HTTP, or the dev-only in-memory mock when the runtime switch is on. */
export const WAITING_ROOM_API = new InjectionToken<WaitingRoomApi>('OMNICARE_WAITING_ROOM_API', {
  providedIn: 'root',
  factory: () => (waitingRoomMockEnabled() ? new WaitingRoomMockApi() : inject(WaitingRoomHttpApi)),
});
