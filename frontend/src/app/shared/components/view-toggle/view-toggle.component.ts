import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { IconComponent } from '../icon/icon.component';

export type ViewMode = 'list' | 'card';

@Component({
  selector: 'app-view-toggle',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="view-toggle" role="group" aria-label="Mode tampilan">
      <button
        type="button"
        class="view-toggle-btn"
        [class.active]="value === 'list'"
        [attr.aria-pressed]="value === 'list'"
        aria-label="Tampilan daftar"
        title="Tampilan daftar"
        (click)="valueChange.emit('list')"
      >
        <app-icon name="list" [size]="16" />
      </button>
      <button
        type="button"
        class="view-toggle-btn"
        [class.active]="value === 'card'"
        [attr.aria-pressed]="value === 'card'"
        aria-label="Tampilan kartu"
        title="Tampilan kartu"
        (click)="valueChange.emit('card')"
      >
        <app-icon name="grid" [size]="16" />
      </button>
    </div>
  `,
  styles: `
    .view-toggle {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 2px;
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      background: var(--surface-2);
      flex-shrink: 0;
    }

    .view-toggle-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      border: none;
      border-radius: var(--radius-xs);
      background: transparent;
      color: var(--ink-3);
      cursor: pointer;
      transition: background 0.14s ease, color 0.14s ease;
    }

    .view-toggle-btn:hover {
      background: var(--surface-3);
      color: var(--ink);
    }

    .view-toggle-btn.active {
      background: var(--accent-soft);
      color: var(--accent-text);
    }

    @media (pointer: coarse) {
      .view-toggle-btn {
        width: 44px;
        height: 44px;
      }
    }
  `
})
export class ViewToggleComponent {
  @Input({ required: true }) value: ViewMode = 'list';
  @Output() readonly valueChange = new EventEmitter<ViewMode>();
}
