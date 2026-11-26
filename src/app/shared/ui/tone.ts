/**
 * ADR-014 colour roles: one colour = one meaning. Every small element (badge, dot, count, avatar,
 * icon tile) takes one of these tones; feature code never writes a colour.
 *
 * - neutral   finished, inactive, plain information (outlined, never grey-filled)
 * - positive  OK, confirmed, ready, linked, selected (teal)
 * - attention needs attention soon (amber)
 * - danger    problem or danger now (red)
 * - live      happening now: « En cours », current consultation only (violet)
 */
export type OcTone = 'neutral' | 'positive' | 'attention' | 'danger' | 'live';

export const OC_TONES: readonly OcTone[] = ['neutral', 'positive', 'attention', 'danger', 'live'];

export interface OcToneColors {
  /** Background of a badge or tile. */
  readonly tint: string;
  /** Dots, icons and fills; never the only signal (always next to a text label). */
  readonly strong: string;
  /** Label colour, AA on the tint. */
  readonly text: string;
  /** Border: only the neutral tone is outlined. */
  readonly line: string;
}

export function toneColors(tone: OcTone): OcToneColors {
  return {
    tint: `var(--oc-tone-${tone}-tint)`,
    strong: `var(--oc-tone-${tone}-strong)`,
    text: `var(--oc-tone-${tone}-text)`,
    line: tone === 'neutral' ? 'var(--oc-tone-neutral-line)' : 'transparent',
  };
}
