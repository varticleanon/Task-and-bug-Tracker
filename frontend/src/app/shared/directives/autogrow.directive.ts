import { AfterViewInit, Directive, ElementRef, HostListener } from '@angular/core';

/**
 * Menyesuaikan tinggi textarea dengan konten yang sedang diketik.
 * Scrollbar dimatikan supaya teks panjang tetap terbaca tanpa scroll internal.
 */
@Directive({
  selector: 'textarea[appAutogrow]',
  standalone: true
})
export class AutogrowDirective implements AfterViewInit {
  constructor(private readonly el: ElementRef<HTMLTextAreaElement>) {}

  ngAfterViewInit(): void {
    this.resize();
  }

  @HostListener('input')
  onInput(): void {
    this.resize();
  }

  private resize(): void {
    const el = this.el.nativeElement;
    el.style.overflowY = 'hidden';
    el.style.resize = 'none';
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }
}
