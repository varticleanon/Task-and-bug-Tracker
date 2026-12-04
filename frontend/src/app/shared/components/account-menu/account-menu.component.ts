import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  ViewChild,
  computed,
  inject,
  signal
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, of, switchMap } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { AuthService, AvatarResponse, UpdateProfilePayload } from '../../../core/services/auth.service';
import { WorkspaceService } from '../../../core/services/workspace.service';
import { DialogComponent } from '../dialog/dialog.component';
import { IconComponent } from '../icon/icon.component';

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  MEMBER: 'Member',
  VIEWER: 'Viewer'
};

/**
 * Akun pengguna di ujung kanan topbar. Menu ini juga membuka dialog edit
 * profil untuk nama, email, dan kata sandi akun yang sedang login.
 */
@Component({
  selector: 'app-account-menu',
  standalone: true,
  imports: [FormsModule, IconComponent, DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="account" #root>
      <button
        class="account-trigger"
        type="button"
        aria-haspopup="menu"
        [attr.aria-expanded]="open()"
        [attr.aria-label]="triggerLabel()"
        (click)="toggle()"
      >
        @if (hasAvatar() && !avatarFailed()) {
          <img
            class="account-avatar account-avatar-image"
            [src]="avatarUrl()"
            alt=""
            (error)="avatarFailed.set(true)"
          />
        } @else {
          <span class="account-avatar" aria-hidden="true">{{ initial() }}</span>
        }
        <span class="account-name">{{ auth.currentUser()?.name }}</span>
        <app-icon name="chevron-down" [size]="16" />
      </button>

      @if (open()) {
        <div class="account-menu" role="menu" aria-label="Menu akun">
          <div class="account-meta">
            <div class="account-meta-name">{{ auth.currentUser()?.name }}</div>
            <div class="account-meta-role">{{ roleLabel() }}</div>
          </div>
          <button class="account-menu-item" type="button" role="menuitem" (click)="openProfile()">
            <app-icon name="user" [size]="16" />
            Edit profil
          </button>
          <button class="account-logout" type="button" role="menuitem" (click)="logout()">
            <app-icon name="logout" [size]="16" />
            Keluar
          </button>
        </div>
      }

      @if (showProfile()) {
        <app-dialog title="Edit profil" (closed)="closeProfile()">
          <div class="stack-sm">
            @if (profileError(); as message) {
              <div class="alert alert-error" role="alert">{{ message }}</div>
            }
            @if (profileSuccess(); as message) {
              <div class="alert alert-success" role="status">{{ message }}</div>
            }

            <div class="form-group">
              <span class="form-label">Foto profil</span>
              <div class="profile-photo-row">
                @if (avatarPreview()) {
                  <img class="profile-avatar-preview" [src]="avatarPreview()!" alt="Pratinjau foto profil" />
                } @else if (hasAvatar() && !avatarFailed()) {
                  <img
                    class="profile-avatar-preview"
                    [src]="avatarUrl()"
                    alt="Foto profil saat ini"
                    (error)="avatarFailed.set(true)"
                  />
                } @else {
                  <span class="profile-avatar-preview profile-avatar-fallback" aria-hidden="true">
                    {{ initial() }}
                  </span>
                }
                <div class="profile-photo-actions">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    aria-label="Pilih foto profil"
                    (change)="onAvatarSelected($event)"
                  />
                  @if (hasAvatar() && !avatarPreview()) {
                    <button type="button" class="btn btn-quiet btn-sm" (click)="removeAvatar()">
                      Hapus foto
                    </button>
                  }
                </div>
              </div>
            </div>

            <div class="form-group">
              <label class="form-label" for="profile-name">Nama</label>
              <input
                id="profile-name"
                type="text"
                class="form-control"
                [ngModel]="profileName()"
                (ngModelChange)="profileName.set($event)"
                maxlength="100"
              />
            </div>

            <div class="form-group">
              <label class="form-label" for="profile-email">Email</label>
              <input
                id="profile-email"
                type="email"
                class="form-control"
                [ngModel]="profileEmail()"
                (ngModelChange)="profileEmail.set($event)"
                maxlength="150"
              />
            </div>

            <p class="form-hint">
              Kosongkan kata sandi jika tidak ingin mengubahnya.
            </p>

            <div class="form-group">
              <label class="form-label" for="profile-current-password">Kata sandi saat ini</label>
              <div class="password-field">
                <input
                  id="profile-current-password"
                  [type]="showCurrentPassword() ? 'text' : 'password'"
                  class="form-control"
                  [ngModel]="currentPassword()"
                  (ngModelChange)="currentPassword.set($event)"
                  autocomplete="current-password"
                />
                <button
                  type="button"
                  class="password-toggle"
                  [attr.aria-label]="showCurrentPassword() ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'"
                  [attr.aria-pressed]="showCurrentPassword()"
                  (click)="showCurrentPassword.set(!showCurrentPassword())"
                >
                  <app-icon [name]="showCurrentPassword() ? 'eye-off' : 'eye'" [size]="18" />
                </button>
              </div>
            </div>

            <div class="form-group">
              <label class="form-label" for="profile-new-password">Kata sandi baru</label>
              <div class="password-field">
                <input
                  id="profile-new-password"
                  [type]="showNewPassword() ? 'text' : 'password'"
                  class="form-control"
                  [ngModel]="newPassword()"
                  (ngModelChange)="newPassword.set($event)"
                  autocomplete="new-password"
                />
                <button
                  type="button"
                  class="password-toggle"
                  [attr.aria-label]="showNewPassword() ? 'Sembunyikan kata sandi baru' : 'Tampilkan kata sandi baru'"
                  [attr.aria-pressed]="showNewPassword()"
                  (click)="showNewPassword.set(!showNewPassword())"
                >
                  <app-icon [name]="showNewPassword() ? 'eye-off' : 'eye'" [size]="18" />
                </button>
              </div>
              <span class="form-hint">
                Minimal 8 karakter, huruf besar, huruf kecil, angka, dan simbol.
              </span>
            </div>
          </div>

          <div dialogFooter>
            <button type="button" class="btn btn-secondary" (click)="closeProfile()">Batal</button>
            <button
              type="button"
              class="btn btn-primary"
              [disabled]="saving()"
              (click)="saveProfile()"
            >
              @if (saving()) {
                <span class="spinner spinner-sm" aria-hidden="true"></span>
              }
              Simpan perubahan
            </button>
          </div>
        </app-dialog>
      }
    </div>
  `
})
export class AccountMenuComponent {
  protected readonly auth = inject(AuthService);
  private readonly ws = inject(WorkspaceService);
  private readonly router = inject(Router);

  @ViewChild('root') private root?: ElementRef<HTMLElement>;

  readonly open = signal(false);
  readonly showProfile = signal(false);
  readonly saving = signal(false);
  readonly profileName = signal('');
  readonly profileEmail = signal('');
  readonly currentPassword = signal('');
  readonly newPassword = signal('');
  readonly showCurrentPassword = signal(false);
  readonly showNewPassword = signal(false);
  readonly profileError = signal<string | null>(null);
  readonly profileSuccess = signal<string | null>(null);
  readonly avatarFile = signal<File | null>(null);
  readonly avatarPreview = signal<string | null>(null);
  readonly avatarVersion = signal(Date.now());
  readonly avatarFailed = signal(false);

  readonly hasAvatar = computed(() => this.auth.currentUser()?.has_avatar === true);

  readonly avatarUrl = computed(
    () => `${environment.apiUrl}/auth/me/avatar?v=${this.avatarVersion()}`
  );

  readonly initial = computed(() => {
    const name = this.auth.currentUser()?.name?.trim();
    return name ? name.charAt(0).toUpperCase() : '?';
  });

  readonly triggerLabel = computed(() => `Akun: ${this.auth.currentUser()?.name ?? 'Pengguna'}`);

  readonly roleLabel = computed(() => {
    const role = this.ws.currentRole();
    if (role) return ROLE_LABELS[role] ?? 'Pengguna';
    return this.auth.currentUser()?.global_role === 'SUPER_ADMIN'
      ? 'Super Admin'
      : 'Pengguna';
  });

  toggle(): void {
    this.open.update(value => !value);
  }

  close(): void {
    this.open.set(false);
  }

  openProfile(): void {
    this.close();
    const user = this.auth.currentUser();
    this.profileName.set(user?.name ?? '');
    this.profileEmail.set(user?.email ?? '');
    this.currentPassword.set('');
    this.newPassword.set('');
    this.showCurrentPassword.set(false);
    this.showNewPassword.set(false);
    this.profileError.set(null);
    this.profileSuccess.set(null);
    this.avatarFile.set(null);
    this.avatarPreview.set(null);
    this.avatarFailed.set(false);
    this.showProfile.set(true);
  }

  closeProfile(): void {
    this.showProfile.set(false);
  }

  private setHasAvatar(value: boolean): void {
    const user = this.auth.currentUser();
    if (user) this.auth.setUser({ ...user, has_avatar: value });
  }

  onAvatarSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.avatarFile.set(file);
    this.avatarFailed.set(false);

    const reader = new FileReader();
    reader.onload = () => this.avatarPreview.set(String(reader.result));
    reader.readAsDataURL(file);
  }

  removeAvatar(): void {
    this.auth.deleteAvatar().subscribe({
      next: () => {
        this.avatarFile.set(null);
        this.avatarPreview.set(null);
        this.avatarFailed.set(true);
        this.avatarVersion.set(Date.now());
        this.setHasAvatar(false);
        this.profileSuccess.set('Foto profil dihapus.');
      },
      error: () => this.profileError.set('Gagal menghapus foto profil.')
    });
  }

  saveProfile(): void {
    const name = this.profileName().trim();
    const email = this.profileEmail().trim();
    if (name.length < 2) {
      this.profileError.set('Nama minimal 2 karakter.');
      return;
    }
    if (!email.includes('@')) {
      this.profileError.set('Format email tidak valid.');
      return;
    }

    const newPassword = this.newPassword();
    const payload: UpdateProfilePayload = { name, email };
    if (newPassword) {
      if (!this.currentPassword()) {
        this.profileError.set('Kata sandi saat ini wajib diisi untuk mengubah kata sandi.');
        return;
      }
      const valid =
        newPassword.length >= 8 &&
        newPassword.length <= 128 &&
        /[A-Z]/.test(newPassword) &&
        /[a-z]/.test(newPassword) &&
        /[0-9]/.test(newPassword) &&
        /[^A-Za-z0-9]/.test(newPassword);
      if (!valid) {
        this.profileError.set(
          'Kata sandi baru minimal 8 karakter dan wajib memuat huruf besar, huruf kecil, angka, serta simbol.'
        );
        return;
      }
      payload.current_password = this.currentPassword();
      payload.new_password = newPassword;
    }

    this.saving.set(true);
    this.profileError.set(null);
    this.profileSuccess.set(null);

    const hasAvatar = !!this.avatarFile();
    const avatar$: Observable<AvatarResponse | null> = hasAvatar
      ? this.auth.uploadAvatar(this.avatarFile()!)
      : of(null);

    avatar$
      .pipe(switchMap(() => this.auth.updateProfile(payload)))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.profileSuccess.set('Profil berhasil diperbarui.');
          this.currentPassword.set('');
          this.newPassword.set('');
          if (hasAvatar) {
            this.avatarFile.set(null);
            this.avatarPreview.set(null);
            this.avatarFailed.set(false);
            this.avatarVersion.set(Date.now());
            this.setHasAvatar(true);
          }
        },
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          const code = err?.error?.error?.code;
          if (code === 'EMAIL_IN_USE') {
            this.profileError.set('Email sudah dipakai akun lain.');
          } else if (code === 'INVALID_CREDENTIALS') {
            this.profileError.set('Kata sandi saat ini tidak cocok.');
          } else {
            this.profileError.set(
              err?.error?.error?.message || 'Gagal memperbarui profil. Silakan coba lagi.'
            );
          }
        }
      });
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (this.open() && this.root && !this.root.nativeElement.contains(event.target as Node)) {
      this.close();
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.close();
  }

  logout(): void {
    this.close();
    this.auth.logout().subscribe({
      next: () => this.router.navigate(['/login']),
      error: () => this.router.navigate(['/login'])
    });
  }
}
