import { describe, expect, it } from 'vitest';

import { SETTINGS_MENU, filterMenu, foldSearchText, legacyIdForKey } from './settings-menu';

const keysFor = (query: string) =>
  filterMenu(SETTINGS_MENU, query).flatMap((group) => group.entries.map((entry) => entry.key));

describe('settings menu search', () => {
  it('ignores accents and case', () => {
    expect(foldSearchText('  Créneau ')).toBe('creneau');
    expect(keysFor('conge')).toEqual(['schedule']);
    expect(keysFor('CRENEAU')).toEqual(['schedule']);
    expect(keysFor('pause')).toEqual(['schedule']);
  });

  it('finds sections by the keywords of the design', () => {
    expect(keysFor('secretaire')).toEqual(['team']);
    expect(keysFor('droits')).toEqual(['team']);
    expect(keysFor('mot de passe')).toEqual(['security']);
  });

  it('matches labels, including the apostrophe of Salle d’attente', () => {
    expect(keysFor('salle d\'attente')).toEqual(['waiting-room']);
    expect(keysFor('cabinets')).toEqual(['locations']);
  });

  it('returns every group for an empty query and nothing for an unknown one', () => {
    expect(filterMenu(SETTINGS_MENU, '')).toHaveLength(4);
    expect(filterMenu(SETTINGS_MENU, 'zzzz')).toEqual([]);
  });
});

describe('settings menu content', () => {
  it('gives every entry the exact description line', () => {
    const descriptions = Object.fromEntries(
      SETTINGS_MENU.flatMap((group) => group.entries).map((entry) => [entry.key, entry.description]),
    );
    expect(descriptions).toEqual({
      profile: "Ce que les patients voient de vous dans l'annuaire et l'application.",
      services: "Les types de consultation que vous proposez, l'urgence et votre équipement.",
      locations: "Vos lieux d'exercice, leur adresse et leur contact.",
      schedule:
        'Votre semaine type et la durée de vos créneaux. Les rendez-vous existants ne bougent pas.',
      'waiting-room': "L'ordre de passage et les seuils d'attente.",
      documents: 'Vos modèles de documents à remplir et imprimer.',
      team: "Les personnes qui vous assistent et ce qu'elles peuvent faire. Le dossier médical reste réservé au médecin.",
      notifications: 'Comment et quand OmniCare vous prévient.',
      security: 'Votre mot de passe et les appareils connectés à votre compte.',
    });
  });

  it('renames « Services et tarifs » to « Modes de consultation » on the same route key', () => {
    const entry = SETTINGS_MENU.flatMap((group) => group.entries).find((e) => e.key === 'services');
    expect(entry?.label).toBe('Modes de consultation');
    expect(entry?.legacyId).toBe('services');
  });
});

describe('settings route keys', () => {
  it('maps the new keys to the existing section ids and passes the others through', () => {
    expect(legacyIdForKey('locations')).toBe('cabinets');
    expect(legacyIdForKey('security')).toBe('account');
    expect(legacyIdForKey('schedule')).toBe('schedule');
    expect(legacyIdForKey(undefined)).toBeNull();
  });
});
