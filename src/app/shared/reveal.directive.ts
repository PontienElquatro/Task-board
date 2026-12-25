import { Directive, ElementRef, OnDestroy, OnInit, inject } from '@angular/core';

/** Fades content in once when it scrolls into view. Without IntersectionObserver the content simply shows. */
@Directive({ selector: '[appReveal]', standalone: true })
export class RevealDirective implements OnInit, OnDestroy {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private io?: IntersectionObserver;
  ngOnInit() {
    const el = this.el;
    if (typeof IntersectionObserver === 'undefined') return;
    el.classList.add('rv');
    this.io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { el.classList.add('rv-in'); this.io?.disconnect(); } }, { threshold: 0 });
    this.io.observe(el);
  }
  ngOnDestroy() { this.io?.disconnect(); }
}
