import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CalendarPreferencesStore } from '../calendar/calendar-preferences.store';
import { at } from '../calendar/calendar-time.testing';
import { WaitingRoomTimelineView } from './waiting-room-timeline';
import { WaitingRoomStore } from './waiting-room.store';
import { delaySentence, timelineNote } from './waiting-room-format';
import { minutesFrom, patient, timelineFixture, timelineRow } from './testing/waiting-room.fixtures';
import type { WaitingRoomDelaySource, WaitingRoomTimeline, WaitingRoomTimelineKind } from './waiting-room.models';

const NOW = at('2031-11-14', '10:00');

describe('« Frise du jour »', () => {
  let timeline: ReturnType<typeof signal<WaitingRoomTimeline | null>>;
  let error: ReturnType<typeof signal<string | null>>;
  let discreet: ReturnType<typeof signal<boolean>>;

  beforeEach(() => {
    timeline = signal<WaitingRoomTimeline | null>(timelineFixture(NOW));
    error = signal<string | null>(null);
    discreet = signal(false);
    TestBed.configureTestingModule({
      providers: [
        { provide: WaitingRoomStore, useValue: { timeline, timelineError: error } },
        { provide: CalendarPreferencesStore, useValue: { discreet } },
      ],
    });
  });

  afterEach(() => TestBed.resetTestingModule());

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(WaitingRoomTimelineView);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const text = (root: Element) => (root.textContent ?? '').replace(/\s+/g, ' ');
  const absentRow = { arrivedAt: null, startedAt: null, endedAt: null, waitMinutes: null, consultationMinutes: null, entryDelayMinutes: null };

  describe('row notes (French, from the backend figures)', () => {
    const cases: readonly [WaitingRoomTimelineKind, Parameters<typeof timelineRow>[1], string][] = [
      ['COMPLETED', { waitMinutes: 10, consultationMinutes: 18, entryDelayMinutes: 5 }, 'attente 10 min · 18 min · entré +5 min'],
      ['COMPLETED', { waitMinutes: 3, consultationMinutes: 20, entryDelayMinutes: -2 }, 'attente 3 min · 20 min · entré −2 min'],
      ['NO_SHOW', {}, 'absent'],
      ['EXPECTED', {}, 'prévu'],
      ['CANCELLED', { cancellationReason: 'PATIENT_REQUESTED' }, 'annulé par le patient'],
      ['CALLED', { waitMinutes: 24 }, 'appelé · attend depuis 24 min'],
      ['WAITING', { waitMinutes: 7 }, 'en salle · attend depuis 7 min'],
      ['IN_CONSULTATION', { consultationMinutes: 12 }, 'en consultation · 12 min'],
      ['LATE_NOT_ARRIVED', { lateMinutes: 27 }, 'pas encore arrivé · +27 min'],
      ['LEFT', {}, 'parti sans consultation'],
    ];
    it.each(cases)('%s → « %s »', (kind, overrides, note) => {
      expect(timelineNote(timelineRow(NOW, { kind, ...overrides }))).toBe(note);
    });
  });

  it('renders one row per appointment, with its kind, box style, bars and note', () => {
    const rows = [
      timelineRow(NOW, { appointmentId: 'a', patient: patient('Aya Demo'), kind: 'COMPLETED' }),
      timelineRow(NOW, { appointmentId: 'b', patient: patient('Bilel Demo'), kind: 'EXPECTED', ...absentRow, plannedStart: minutesFrom(NOW, 30), plannedEnd: minutesFrom(NOW, 50) }),
      timelineRow(NOW, { appointmentId: 'c', patient: patient('Chaima Demo'), kind: 'NO_SHOW', ...absentRow }),
      timelineRow(NOW, { appointmentId: 'd', patient: patient('Dhia Demo'), kind: 'LATE_NOT_ARRIVED', ...absentRow, lateMinutes: 27 }),
      timelineRow(NOW, { appointmentId: 'e', patient: patient('Emna Demo'), kind: 'CANCELLED', cancellationReason: 'PATIENT_REQUESTED', ...absentRow }),
      timelineRow(NOW, { appointmentId: 'f', patient: patient('Farah Demo'), kind: 'CALLED', startedAt: null, endedAt: null, consultationMinutes: null, entryDelayMinutes: null, waitMinutes: 24, arrivedAt: minutesFrom(NOW, -24) }),
      timelineRow(NOW, { appointmentId: 'g', patient: patient('Ghazi Demo'), kind: 'IN_CONSULTATION', startedAt: minutesFrom(NOW, -10), endedAt: null, consultationMinutes: 10 }),
    ];
    timeline.set(timelineFixture(NOW, { rows }));
    const root = render();
    const row = (id: string) => root.querySelectorAll('.tl__row')[rows.findIndex((r) => r.appointmentId === id)] as HTMLElement;

    expect(root.querySelectorAll('.tl__row').length).toBe(7);
    expect(row('a').querySelector('.tl__box--solid')).toBeTruthy();
    expect(row('a').querySelector('.tl__dot')).toBeTruthy();
    expect(row('a').querySelector('.tl__wait')).toBeTruthy();
    expect(row('a').querySelector('.tl__consult')).toBeTruthy();
    expect(row('a').querySelector('.tl__consult--live')).toBeNull();
    expect(row('b').querySelector('.tl__box--expected')).toBeTruthy();
    expect(row('b').querySelector('.tl__dot')).toBeNull();
    expect(row('c').querySelector('.tl__box--absent')).toBeTruthy();
    expect(row('d').querySelector('.tl__box--absent')).toBeTruthy();
    expect(row('e').querySelector('.tl__box--cancelled')).toBeTruthy();
    expect(row('f').querySelector('.tl__wait')).toBeTruthy();
    expect(row('f').querySelector('.tl__consult')).toBeNull();
    expect(row('g').querySelector('.tl__consult--live')).toBeTruthy();
    expect(text(row('c'))).toContain('absent');
    expect(text(row('e'))).toContain('annulé par le patient');
    expect(text(row('f'))).toContain('appelé · attend depuis 24 min');
    expect(text(row('d'))).toContain('pas encore arrivé · +27 min');
  });

  it('draws one section per working segment, with a title, hour ticks and the « now » line', () => {
    timeline.set(
      timelineFixture(NOW, {
        segments: [
          { start: at('2031-11-14', '08:00').toISOString(), end: at('2031-11-14', '12:30').toISOString() },
          { start: at('2031-11-14', '14:00').toISOString(), end: at('2031-11-14', '18:00').toISOString() },
        ],
        rows: [
          timelineRow(NOW, { appointmentId: 'am', plannedStart: at('2031-11-14', '09:00').toISOString(), plannedEnd: at('2031-11-14', '09:20').toISOString() }),
          timelineRow(NOW, { appointmentId: 'pm', plannedStart: at('2031-11-14', '15:00').toISOString(), plannedEnd: at('2031-11-14', '15:20').toISOString(), kind: 'EXPECTED' }),
        ],
      }),
    );
    const root = render();
    const sections = [...root.querySelectorAll('.tl__section')] as HTMLElement[];

    expect(sections.map((s) => text(s.querySelector('.tl__title') as HTMLElement))).toEqual(['Matinée · 08:00 – 12:30', 'Après-midi · 14:00 – 18:00']);
    expect(sections[0].querySelectorAll('.tl__row').length).toBe(1);
    expect(sections[1].querySelectorAll('.tl__row').length).toBe(1);
    expect([...sections[0].querySelectorAll('.tl__axis .tl__tick')].map((t) => t.textContent?.trim())).toEqual(['08:00', '09:00', '10:00', '11:00', '12:00']);
    // « now » (10:00) falls in the morning only.
    expect(sections[0].querySelector('.tl__now')).toBeTruthy();
    expect(sections[1].querySelector('.tl__now')).toBeNull();
  });

  it('shows the four cards: waits, entry delay (average + maximum with the patient), consultations vs slot, punctuality', () => {
    const root = render();
    const cards = text(root.querySelector('.tl__stats') as HTMLElement);

    expect(cards).toContain('Attente moyenne en salle');
    expect(cards).toContain('10 min');
    expect(cards).toContain('Retard à l’entrée');
    expect(cards).toContain('6 min');
    expect(cards).toContain('maximum 12 min (Sami Demo)');
    expect(cards).toContain('Durée des consultations');
    expect(cards).toContain('28 min');
    expect(cards).toContain('créneaux de 20 min');
    expect(cards).toContain('Ponctualité des patients');
    expect(cards).toContain('2 / 4');
    expect(cards).toContain('arrivés avant leur heure · 1 absent');
  });

  it('Mode discret: the patient shows as initials, also in the maximum delay', () => {
    discreet.set(true);
    const root = render();
    expect(text(root)).not.toContain('Sami Demo');
  });

  describe('« D’où vient le retard ? »', () => {
    const cases: readonly [WaitingRoomDelaySource, string | null][] = [
      ['NONE', null],
      ['ON_TIME', 'Le cabinet est à l’heure.'],
      ['CONSULTATIONS_LONGER', 'Les consultations durent plus longtemps que prévu.'],
      ['PATIENTS_LATE', 'Des patients arrivent en retard.'],
      ['MIXED', 'Les consultations durent plus longtemps que prévu et des patients arrivent en retard.'],
    ];
    it.each(cases)('%s', (source, sentence) => {
      expect(delaySentence(source)).toBe(sentence);
      timeline.set(timelineFixture(NOW, { delaySource: source, delaySince: source === 'NONE' ? null : minutesFrom(NOW, -90) }));
      const banner = render().querySelector('.tl__banner');
      if (sentence === null) {
        expect(banner).toBeNull();
      } else {
        expect(text(banner as HTMLElement)).toContain('D’où vient le retard ?');
        expect(text(banner as HTMLElement)).toContain(sentence);
        expect(text(banner as HTMLElement)).toContain('Depuis 08:30.');
      }
    });

    it('omits « Depuis » when the backend sends no delaySince', () => {
      timeline.set(timelineFixture(NOW, { delaySource: 'PATIENTS_LATE', delaySince: null }));
      expect(text(render().querySelector('.tl__banner') as HTMLElement)).not.toContain('Depuis');
    });
  });

  it('scrolls horizontally on a narrow screen (a scroll container around a wide grid)', () => {
    expect(render().querySelector('.tl__scroll .tl__grid')).toBeTruthy();
  });

  it('shows a loading line, then a French error when /timeline fails', () => {
    timeline.set(null);
    expect(text(render())).toContain('Chargement de la frise du jour');
    error.set('Impossible de charger la salle d’attente.');
    expect(text(render())).toContain('Impossible de charger');
  });

  describe('fix pass 2', () => {
    const create = () => {
      const fixture = TestBed.createComponent(WaitingRoomTimelineView);
      fixture.detectChanges();
      return fixture;
    };

    it('rows are focusable and open the patient panel on click and on Enter', () => {
      const fixture = create();
      const opened: string[] = [];
      fixture.componentInstance.openAppointment.subscribe((id) => opened.push(id));
      const row = fixture.nativeElement.querySelector('.tl__row') as HTMLElement;

      expect(row.getAttribute('tabindex')).toBe('0');
      row.click();
      row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(opened).toEqual(['ap-1', 'ap-1']);
    });

    it('hovering a row shows a popup with name, planned time, arrival, wait, consultation and state; leaving hides it', () => {
      const fixture = create();
      const row = fixture.nativeElement.querySelector('.tl__row') as HTMLElement;
      row.dispatchEvent(new Event('mouseenter'));
      fixture.detectChanges();

      const popup = fixture.nativeElement.querySelector('.tl__popup') as HTMLElement;
      const content = (popup.textContent ?? '').replace(/\s+/g, ' ');
      expect(content).toContain('Sami Demo');
      for (const label of ['Heure prévue', 'Arrivée', 'Attente', 'Consultation', 'État']) expect(content).toContain(label);
      expect(content).toContain('15 min');
      expect(content).toContain('Terminé');

      row.dispatchEvent(new Event('mouseleave'));
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.tl__popup')).toBeNull();
    });

    it('the popup shows initials in Mode discret', () => {
      discreet.set(true);
      const fixture = create();
      (fixture.nativeElement.querySelector('.tl__row') as HTMLElement).dispatchEvent(new Event('focus'));
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.tl__popup')?.textContent).not.toContain('Sami Demo');
    });

    it('scales to the available width: no fixed wide grid, and the note column is hidden when it is too narrow (its text is in the popup)', () => {
      const fixture = create();
      const root = fixture.nativeElement as HTMLElement;
      expect(root.querySelector('.tl__note')).toBeTruthy();

      (fixture.componentInstance as unknown as { setWidth(px: number): void }).setWidth(700);
      fixture.detectChanges();
      expect(root.querySelector('.tl--narrow')).toBeTruthy();
      expect(root.querySelector('.tl__row .tl__note')).toBeNull();
      expect(root.querySelector('.tl__axis .tl__note')).toBeNull();
      // The four analysis cards stay.
      expect(root.querySelectorAll('.tl__stat').length).toBe(4);
      // Only the timeline area scrolls horizontally.
      expect(root.querySelectorAll('.tl__scroll').length).toBe(1);

      (fixture.componentInstance as unknown as { setWidth(px: number): void }).setWidth(1200);
      fixture.detectChanges();
      expect(root.querySelector('.tl__row .tl__note')).toBeTruthy();
    });

    it('a time before the visible segment is not drawn at the edge: a label « arrivé à HH:mm » is shown instead', () => {
      timeline.set(
        timelineFixture(NOW, {
          segments: [{ start: at('2031-11-14', '09:00').toISOString(), end: at('2031-11-14', '12:00').toISOString() }],
          rows: [
            timelineRow(NOW, {
              plannedStart: at('2031-11-14', '09:10').toISOString(),
              plannedEnd: at('2031-11-14', '09:30').toISOString(),
              arrivedAt: at('2031-11-14', '08:40').toISOString(),
              startedAt: at('2031-11-14', '09:12').toISOString(),
              endedAt: at('2031-11-14', '09:30').toISOString(),
            }),
          ],
        }),
      );
      const row = TestBed.createComponent(WaitingRoomTimelineView);
      row.detectChanges();
      const el = row.nativeElement.querySelector('.tl__row') as HTMLElement;

      expect(el.querySelector('.tl__dot')).toBeNull();
      expect(el.querySelector('.tl__edge')?.textContent?.trim()).toBe('arrivé à 08:40');

      // An arrival inside the segment keeps its dot and shows no label.
      timeline.set(timelineFixture(NOW));
      const inside = TestBed.createComponent(WaitingRoomTimelineView);
      inside.detectChanges();
      expect(inside.nativeElement.querySelector('.tl__dot')).toBeTruthy();
      expect(inside.nativeElement.querySelector('.tl__edge')).toBeNull();
    });
  });
});
