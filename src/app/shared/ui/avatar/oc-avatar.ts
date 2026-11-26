import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

type AvatarSize = 'small' | 'default' | 'large';

/**
 * Initials avatar. ADR-014: one style everywhere (positive tint, positive text initials), so the
 * same person looks the same on every page; the name next to it identifies the person.
 */
@Component({
  selector: 'oc-avatar',
  template: `
    <span
      class="oc-avatar"
      [class]="'oc-avatar oc-avatar--' + size()"
      [attr.aria-label]="name()"
      [attr.title]="name()"
    >{{ initials() }}</span>
  `,
  styleUrl: './oc-avatar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OcAvatar {
  readonly name = input.required<string>();
  readonly size = input<AvatarSize>('default');
  readonly initials = computed(() => {
    const parts = this.name().trim().split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    return parts[0]?.slice(0, 2).toUpperCase() ?? '??';
  });
}
