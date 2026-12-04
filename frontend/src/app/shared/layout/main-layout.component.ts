import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  ViewChild,
  computed,
  inject,
  signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet
} from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';
import { IconComponent } from '../components/icon/icon.component';
import { AccountMenuComponent } from '../components/account-menu/account-menu.component';

/**
 * Shell global untuk halaman yang TIDAK berada di dalam sebuah workspace
 * (daftar workspace, admin users, admin workspaces).
 *
 * Komponen ini murni presentasional: ia TIDAK mengelola state workspace.
 * Pemilihan workspace ada di halaman daftar workspace (tombol Buka) dan di
 * sidebar workspace aktif, bukan di header.
 */
@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet, IconComponent, AccountMenuComponent],
  template: `
    <div class="app-shell">
      <aside class="sidebar main-sidebar" [class.collapsed]="collapsed()" [class.open]="menuOpen()">
        <div class="sidebar-head">
          <a routerLink="/app/workspaces" class="sidebar-brand">
            <img class="brand-logo" src="logo.svg" alt="" width="28" height="28" />
            <span class="brand-name truncate" [class.sr-only]="collapsed()">Task &amp; Bug Tracker</span>
          </a>
          <button
            class="sidebar-collapse-btn"
            type="button"
            aria-controls="global-sidebar-nav"
            [attr.aria-expanded]="!collapsed()"
            [attr.aria-label]="collapsed() ? 'Buka sidebar' : 'Tutup sidebar'"
            [attr.title]="collapsed() ? 'Buka sidebar' : 'Tutup sidebar'"
            (click)="toggleCollapsed()"
          >
            <app-icon [name]="collapsed() ? 'chevron-right' : 'menu'" [size]="18" />
          </button>
          <button
            class="sidebar-close"
            type="button"
            aria-label="Tutup menu navigasi"
            (click)="menuOpen.set(false)"
          >
            <app-icon name="x" [size]="20" />
          </button>
        </div>

        <div class="sidebar-scroll">
          <nav id="global-sidebar-nav" class="sidebar-nav" aria-label="Navigasi global">
            <p class="sidebar-group-label" [class.sr-only]="collapsed()">Menu</p>
            <a
              class="sidebar-link"
              routerLink="/app/workspaces"
              routerLinkActive="active"
              [routerLinkActiveOptions]="{ exact: true }"
            >
              <span class="link-icon"><app-icon name="folder" [size]="18" /></span>
              <span [class.sr-only]="collapsed()">Workspace</span>
            </a>
            @if (isSuperAdmin()) {
              <a
                class="sidebar-link"
                routerLink="/app/admin/users"
                routerLinkActive="active"
                [routerLinkActiveOptions]="{ exact: true }"
              >
                <span class="link-icon"><app-icon name="users" [size]="18" /></span>
                <span [class.sr-only]="collapsed()">Pengguna</span>
              </a>
              <a
                class="sidebar-link"
                routerLink="/app/admin/workspaces"
                routerLinkActive="active"
                [routerLinkActiveOptions]="{ exact: true }"
              >
                <span class="link-icon"><app-icon name="settings" [size]="18" /></span>
                <span [class.sr-only]="collapsed()">Administrasi</span>
              </a>
            }
          </nav>
        </div>
      </aside>

      @if (menuOpen()) {
        <button
          class="drawer-backdrop"
          type="button"
          aria-label="Tutup menu navigasi"
          (click)="menuOpen.set(false)"
        ></button>
      }

      <div class="main-area">
        <header class="topbar">
          <div class="topbar-left">
            @if (collapsed()) {
              <button
                class="sidebar-reopen"
                type="button"
                aria-label="Buka sidebar"
                title="Buka sidebar"
                (click)="toggleCollapsed()"
              >
                <app-icon name="menu" [size]="20" />
              </button>
            }
            <button
              class="nav-toggle"
              type="button"
              aria-label="Buka menu navigasi"
              title="Buka menu navigasi"
              [attr.aria-expanded]="menuOpen()"
              (click)="menuOpen.set(!menuOpen())"
            >
              <app-icon name="menu" [size]="20" />
            </button>
          </div>

          <div class="topbar-spacer" aria-hidden="true"></div>

          <div class="topbar-right">
            <button
              class="icon-btn"
              type="button"
              [attr.aria-label]="themeLabel()"
              (click)="theme.toggle()"
            >
              <app-icon [name]="theme.theme() === 'dark' ? 'sun' : 'moon'" [size]="18" />
            </button>
            <app-account-menu />
          </div>
        </header>

        <main #content>
          <router-outlet />
        </main>
      </div>
    </div>
  `,
  styles: `
    .topbar-spacer {
      flex: 1;
      min-width: 0;
    }
  `
})
export class MainLayoutComponent implements AfterViewInit {
  protected readonly auth = inject(AuthService);
  protected readonly theme = inject(ThemeService);
  private readonly router = inject(Router);

  @ViewChild('content') private contentRef?: ElementRef<HTMLElement>;

  readonly menuOpen = signal(false);
  readonly collapsed = signal(this.readCollapsedPreference());

  /** Hanya Super Admin yang punya tujuan halaman admin. */
  readonly isSuperAdmin = computed<boolean>(
    () => this.auth.currentUser()?.global_role === 'SUPER_ADMIN'
  );

  ngAfterViewInit(): void {
    this.resetScroll();
  }

  constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        this.menuOpen.set(false);
        this.resetScroll();
      });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.menuOpen.set(false);
  }

  toggleCollapsed(): void {
    const next = !this.collapsed();
    this.collapsed.set(next);
    try {
      localStorage.setItem('tb.main.sidebar.collapsed', next ? '1' : '0');
    } catch {
      // Preferensi tampilan hanya berlaku di sesi ini bila storage diblokir.
    }
  }

  private readCollapsedPreference(): boolean {
    try {
      return localStorage.getItem('tb.main.sidebar.collapsed') === '1';
    } catch {
      return false;
    }
  }

  /**
   * Area konten adalah container scroll sendiri, jadi posisinya tidak lagi
   * ikut direset browser saat halaman berganti. Tanpa ini, pengguna yang
   * sudah menggulir daftar panjang akan mendarat di tengah halaman berikutnya.
   */
  private resetScroll(): void {
    this.contentRef?.nativeElement.scrollTo({ top: 0 });
  }

  themeLabel(): string {
    return this.theme.theme() === 'dark'
      ? 'Beralih ke mode terang'
      : 'Beralih ke mode gelap';
  }

}
