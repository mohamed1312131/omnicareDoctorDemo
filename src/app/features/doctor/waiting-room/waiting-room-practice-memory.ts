const KEY_PREFIX = 'oc.waitingRoom.practice.';

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * The last practice the doctor opened in the waiting room, kept per user in this browser (one id, no patient
 * data). The menu badge reads it: no remembered practice means no badge.
 */
export function readRememberedPractice(userId: string | null | undefined): string | null {
  if (!userId) return null;
  try {
    const value = storage()?.getItem(KEY_PREFIX + userId);
    return value ? value : null;
  } catch {
    return null;
  }
}

export function rememberPractice(userId: string | null | undefined, practiceLocationId: string): void {
  if (!userId || !practiceLocationId) return;
  try {
    storage()?.setItem(KEY_PREFIX + userId, practiceLocationId);
  } catch {
    // Remembering is a convenience only.
  }
}

export function practiceMemoryKey(userId: string): string {
  return KEY_PREFIX + userId;
}

export type WaitingRoomTab = 'file' | 'board' | 'timeline';

const TAB_PREFIX = 'oc.waitingRoom.tab.';

/** The last tab the doctor used (« File », « Tableau », « Frise du jour »), per user in this browser. */
export function readRememberedTab(userId: string | null | undefined): WaitingRoomTab {
  if (!userId) return 'file';
  try {
    const value = storage()?.getItem(TAB_PREFIX + userId);
    return value === 'board' || value === 'timeline' ? value : 'file';
  } catch {
    return 'file';
  }
}

export function rememberTab(userId: string | null | undefined, tab: WaitingRoomTab): void {
  if (!userId) return;
  try {
    storage()?.setItem(TAB_PREFIX + userId, tab);
  } catch {
    // Remembering is a convenience only.
  }
}

export function tabMemoryKey(userId: string): string {
  return TAB_PREFIX + userId;
}
