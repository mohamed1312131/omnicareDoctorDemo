import type { WaitingRoomDoneEntry, WaitingRoomExpectedEntry, WaitingRoomQueueEntry } from './waiting-room.models';

/** The six columns of « Tableau ». */
export type BoardColumnId = 'expected' | 'waiting' | 'called' | 'consultation' | 'completed' | 'closed';

export function boardColumns(): readonly { readonly id: BoardColumnId; readonly title: string }[] {
  return [
    { id: 'expected', title: 'Attendus' },
    { id: 'waiting', title: 'En salle d’attente' },
    { id: 'called', title: 'Appelés' },
    { id: 'consultation', title: 'En consultation' },
    { id: 'completed', title: 'Terminés' },
    { id: 'closed', title: 'Absents · annulés' },
  ];
}

export type BoardCard =
  | { readonly column: 'expected'; readonly id: string; readonly entry: WaitingRoomExpectedEntry }
  | { readonly column: 'waiting' | 'called'; readonly id: string; readonly entry: WaitingRoomQueueEntry }
  | { readonly column: 'consultation'; readonly id: string; readonly entry: { readonly appointmentId: string } }
  | { readonly column: 'completed' | 'closed'; readonly id: string; readonly entry: WaitingRoomDoneEntry };

export type BoardMoveAction =
  | 'check-in'
  | 'close-dialog' // expected → absents · annulés: « Absent » or « Annulé par le patient »
  | 'call'
  | 'leave'
  | 'start'
  | 'uncall';

export type BoardMove =
  | { readonly allowed: true; readonly action: BoardMoveAction; readonly label: string }
  | { readonly allowed: false; readonly reason: string };

export interface BoardContext {
  readonly consultationRunning: boolean;
  /** G-7 phase 2: absent = true (the doctor). A secretary calls only with MANAGE_CHECK_IN. */
  readonly canCall?: boolean;
  /** G-7 phase 2: absent = true (the doctor). Starting a consultation is never delegable. */
  readonly canStart?: boolean;
}

const ALREADY = 'Le patient est déjà dans cette colonne.';
const NOT_ALLOWED = 'Vous n’avez pas la permission de gérer la salle d’attente.';

/**
 * The allowed moves of « Tableau » (the ONLY ones; every other drop is refused with a reason). Each allowed move
 * calls an existing endpoint. « Terminé » is reached only from the Consultation page.
 */
export function boardMove(card: BoardCard, target: BoardColumnId, context: BoardContext): BoardMove {
  const refuse = (reason: string): BoardMove => ({ allowed: false, reason });
  if (card.column === target) return refuse(ALREADY);
  if (target === 'completed') return refuse('Une consultation se termine depuis la page Consultation.');
  switch (card.column) {
    case 'expected':
      if (target === 'waiting') return { allowed: true, action: 'check-in', label: 'Marquer arrivé' };
      if (target === 'closed') return { allowed: true, action: 'close-dialog', label: 'Absent ou annulé' };
      if (target === 'called') return refuse('Le patient doit d’abord être marqué arrivé.');
      return refuse('Le patient doit d’abord être arrivé et appelé.');
    case 'waiting':
      if (target === 'called') {
        return context.canCall === false ? refuse(NOT_ALLOWED) : { allowed: true, action: 'call', label: 'Appeler' };
      }
      if (target === 'closed') return { allowed: true, action: 'leave', label: 'Parti sans consultation' };
      if (target === 'expected') return refuse('Utilisez « Annuler » juste après l’arrivée pour la défaire.');
      return refuse('Le patient doit d’abord être appelé.');
    case 'called':
      if (target === 'consultation') {
        if (context.canStart === false) return refuse('Seul le médecin démarre la consultation.');
        return context.consultationRunning
          ? refuse('Une consultation est déjà en cours')
          : { allowed: true, action: 'start', label: 'Démarrer la consultation' };
      }
      if (target === 'waiting') {
        return context.canCall === false ? refuse(NOT_ALLOWED) : { allowed: true, action: 'uncall', label: 'Annuler l’appel' };
      }
      if (target === 'closed') return refuse('Remettez d’abord le patient en salle d’attente.');
      return refuse('Ce déplacement n’est pas possible.');
    case 'consultation':
      return refuse('Cette consultation se gère depuis la page Consultation.');
    default:
      return refuse('Ce patient n’est plus déplaçable ici.');
  }
}
