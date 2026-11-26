import { InjectionToken } from '@angular/core';

/**
 * Front flag `settingsV2` (design spec §9 phase 2). `true` mounts the new frame (header, grouped
 * menu with search); `false` renders the previous Paramètres page unchanged. Override it in tests
 * or in a later flag-removal step (phase 5).
 */
export const SETTINGS_V2 = new InjectionToken<boolean>('settingsV2', {
  providedIn: 'root',
  factory: () => true,
});

export interface SettingsMenuEntry {
  /** Route key written to `?tab=` by the new frame (design spec §3.2). */
  readonly key: string;
  /** Id of the existing section inside `SettingsPage` (the sections are mounted unchanged). */
  readonly legacyId: string;
  readonly label: string;
  /** `oc-icon` name. */
  readonly icon: string;
  /** Static search keywords (design spec §3.2); the label is always searched too. */
  readonly keywords: readonly string[];
  /** One description line shown under the section title. */
  readonly description: string;
}

export interface SettingsMenuGroup {
  readonly label: string;
  readonly entries: readonly SettingsMenuEntry[];
}

export const SETTINGS_MENU: readonly SettingsMenuGroup[] = [
  {
    label: 'Mon profil',
    entries: [
      {
        key: 'profile',
        legacyId: 'profile',
        label: 'Profil public',
        icon: 'user',
        keywords: [],
        description:
          "Ce que les patients voient de vous dans l'annuaire et l'application.",
      },
      {
        key: 'services',
        legacyId: 'services',
        label: 'Modes de consultation',
        icon: 'tag',
        keywords: [],
        description:
          "Les types de consultation que vous proposez, l'urgence et votre équipement.",
      },
    ],
  },
  {
    label: 'Mon cabinet',
    entries: [
      {
        key: 'locations',
        legacyId: 'cabinets',
        label: 'Cabinets',
        icon: 'location',
        keywords: [],
        description:
          "Vos lieux d'exercice, leur adresse et leur contact.",
      },
      {
        key: 'schedule',
        legacyId: 'schedule',
        label: 'Horaires et disponibilités',
        icon: 'clock',
        keywords: ['pause', 'créneau', 'congé'],
        description:
          "Votre semaine type et la durée de vos créneaux. Les rendez-vous existants ne bougent pas.",
      },
      {
        key: 'waiting-room',
        legacyId: 'waiting-room',
        label: 'Salle d’attente',
        icon: 'chair',
        keywords: [],
        description:
          "L'ordre de passage et les seuils d'attente.",
      },
      {
        key: 'documents',
        legacyId: 'documents',
        label: 'Modèles de documents',
        icon: 'file',
        keywords: [],
        description:
          "Vos modèles de documents à remplir et imprimer.",
      },
    ],
  },
  {
    label: 'Équipe',
    entries: [
      {
        key: 'team',
        legacyId: 'team',
        label: 'Membres et accès',
        icon: 'staff',
        keywords: ['secrétaire', 'droits'],
        description:
          "Les personnes qui vous assistent et ce qu'elles peuvent faire. Le dossier médical reste réservé au médecin.",
      },
    ],
  },
  {
    label: 'Compte',
    entries: [
      {
        key: 'notifications',
        legacyId: 'notifications',
        label: 'Notifications',
        icon: 'bell',
        keywords: [],
        description:
          "Comment et quand OmniCare vous prévient.",
      },
      {
        key: 'security',
        legacyId: 'account',
        label: 'Sécurité et sessions',
        icon: 'shield',
        keywords: ['mot de passe'],
        description:
          "Votre mot de passe et les appareils connectés à votre compte.",
      },
    ],
  },
];

/** New route keys that differ from the ids the page used before. */
const KEY_TO_LEGACY_ID: Readonly<Record<string, string>> = { locations: 'cabinets', security: 'account' };

/** `?tab=` value (old or new key) → existing section id, or `null` when it is not a section key. */
export function legacyIdForKey(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return KEY_TO_LEGACY_ID[value] ?? value;
}

/** Lower-case and strip accents so « conge » finds « congé ». */
export function foldSearchText(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\u2019']/g, "'").trim();
}

export function entryMatches(entry: SettingsMenuEntry, query: string): boolean {
  const needle = foldSearchText(query);
  if (!needle) return true;
  return [entry.label, ...entry.keywords].some((text) => foldSearchText(text).includes(needle));
}

export function filterMenu(
  groups: readonly SettingsMenuGroup[],
  query: string,
): readonly SettingsMenuGroup[] {
  return groups
    .map((group) => ({ ...group, entries: group.entries.filter((entry) => entryMatches(entry, query)) }))
    .filter((group) => group.entries.length > 0);
}
