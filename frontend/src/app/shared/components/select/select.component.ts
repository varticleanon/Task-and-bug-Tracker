import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
  ViewChild,
  computed,
  forwardRef,
  signal
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { IconComponent } from '../icon/icon.component';

export interface SelectOption {
  value: string | number | null;
  label: string;
}

@Component({
  selector: 'app-select',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => SelectComponent),
      multi: true
    }
  ],
  template: `
    <div class="app-select" #root>
      <button
        #trigger
        type="button"
        class="app-select-trigger"
        [attr.id]="id || null"
        [attr.aria-label]="ariaLabel || null"
        aria-haspopup="listbox"
        [attr.aria-expanded]="open()"
        [attr.disabled]="disabledState() ? true : null"
        (click)="toggle()"
        (blur)="onBlur()"
        (keydown)="onTriggerKeydown($event)"
      >
        <span class="app-select-value" [class.app-select-placeholder]="!hasSelection()">
          {{ selectedLabel() }}
        </span>
        <app-icon name="chevron-down" [size]="16" />
      </button>

      @if (open()) {
        <div
          #panel
          class="app-select-panel"
          role="listbox"
          [attr.aria-label]="ariaLabel || null"
        >
          @for (option of optionsState(); track $index) {
            <button
              type="button"
              class="app-select-option"
              role="option"
              [class.selected]="isSelected(option.value)"
              [attr.aria-selected]="isSelected(option.value)"
              (click)="choose(option)"
              (keydown)="onOptionKeydown($event, $index)"
            >
              {{ option.label }}
            </button>
          }
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      position: relative;
    }

    .app-select {
      position: relative;
    }

    .app-select-trigger {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
      width: 100%;
      min-height: 38px;
      padding: 0 var(--space-3);
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-sm);
      background: var(--surface);
      color: var(--ink);
      font-size: 0.875rem;
      font-weight: 600;
      cursor: pointer;
      transition: border-color 0.14s ease, background 0.14s ease,
        box-shadow 0.14s ease, transform 0.14s ease;
    }

    .app-select-trigger:hover:not(:disabled) {
      border-color: var(--accent-line);
      background: var(--surface);
      transform: translateY(-1px);
      box-shadow: 0 6px 16px var(--accent-ring);
    }

    .app-select-trigger:disabled {
      background: var(--surface-3);
      color: var(--ink-3);
      cursor: not-allowed;
    }

    .app-select-value {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      text-align: left;
    }

    .app-select-placeholder {
      color: var(--ink-3);
      font-weight: 400;
    }

    .app-select-panel {
      position: absolute;
      top: calc(100% + var(--space-1));
      left: 0;
      right: 0;
      z-index: 80;
      max-height: 280px;
      overflow-y: auto;
      padding: var(--space-1);
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-pop);
    }

    .app-select-option {
      display: block;
      width: 100%;
      min-height: 36px;
      padding: var(--space-2) var(--space-3);
      border: none;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--ink-2);
      font-size: 0.875rem;
      text-align: left;
      cursor: pointer;
      transition: background 0.14s ease, color 0.14s ease;
    }

    .app-select-option:hover,
    .app-select-option.selected {
      background: var(--accent-soft);
      color: var(--accent-text);
      font-weight: 600;
    }

    @media (pointer: coarse) {
      .app-select-trigger,
      .app-select-option {
        min-height: 44px;
      }
    }
  `
})
export class SelectComponent implements ControlValueAccessor {
  @Input() id = '';
  @Input() ariaLabel = '';
  @Input() placeholder = 'Pilih';

  @Input()
  set options(value: SelectOption[]) {
    this.optionsState.set(value ?? []);
  }

  @Input()
  set value(value: unknown) {
    this.writeValue(value);
  }

  @Input()
  set disabled(value: boolean) {
    this.disabledState.set(!!value);
  }

  @Output() readonly valueChange = new EventEmitter<string | number | null>();

  @ViewChild('root') private root?: ElementRef<HTMLElement>;
  @ViewChild('trigger') private trigger?: ElementRef<HTMLButtonElement>;
  @ViewChild('panel') private panel?: ElementRef<HTMLElement>;

  readonly optionsState = signal<SelectOption[]>([]);
  readonly valueState = signal<string | number | null>(null);
  readonly disabledState = signal(false);
  readonly open = signal(false);

  readonly selectedLabel = computed(() => {
    const selected = this.optionsState().find(option => option.value === this.valueState());
    return selected ? selected.label : this.placeholder;
  });

  readonly hasSelection = computed(() =>
    this.optionsState().some(option => option.value === this.valueState())
  );

  private onChange: (value: string | number | null) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(value: unknown): void {
    this.valueState.set(value === undefined ? null : (value as string | number | null));
  }

  registerOnChange(fn: (value: string | number | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabledState.set(isDisabled);
  }

  isSelected(value: string | number | null): boolean {
    return value === this.valueState();
  }

  toggle(): void {
    if (this.disabledState()) return;
    const next = !this.open();
    this.open.set(next);
    if (next) this.focusInitialOption();
  }

  choose(option: SelectOption): void {
    if (this.disabledState()) return;
    this.valueState.set(option.value);
    this.onChange(option.value);
    this.valueChange.emit(option.value);
    this.onTouched();
    this.open.set(false);
    this.trigger?.nativeElement.focus();
  }

  onBlur(): void {
    this.onTouched();
  }

  onTriggerKeydown(event: KeyboardEvent): void {
    if (this.disabledState()) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!this.open()) {
        this.open.set(true);
        this.focusInitialOption();
      }
    }
  }

  onOptionKeydown(event: KeyboardEvent, index: number): void {
    const buttons = this.panel?.nativeElement.querySelectorAll<HTMLButtonElement>(
      '.app-select-option'
    );
    if (!buttons?.length) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      this.open.set(false);
      this.trigger?.nativeElement.focus();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      buttons[(index + 1) % buttons.length].focus();
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      buttons[(index - 1 + buttons.length) % buttons.length].focus();
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      buttons[0].focus();
      return;
    }
    if (event.key === 'End') {
      event.preventDefault();
      buttons[buttons.length - 1].focus();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.open()) return;
    if (!this.root?.nativeElement.contains(event.target as Node)) {
      this.open.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (!this.open()) return;
    this.open.set(false);
    this.trigger?.nativeElement.focus();
  }

  private focusInitialOption(): void {
    queueMicrotask(() => {
      const buttons = this.panel?.nativeElement.querySelectorAll<HTMLButtonElement>(
        '.app-select-option'
      );
      if (!buttons?.length) return;
      const selectedIndex = this.optionsState().findIndex(
        option => option.value === this.valueState()
      );
      buttons[selectedIndex >= 0 ? selectedIndex : 0].focus();
    });
  }
}
