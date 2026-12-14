import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { FieldErrors, HoldRequest } from '../core/booking.store';

export const NAME_MESSAGES: Record<string, string> = {
  required: 'Enter your name.',
  pattern: 'Enter your name.',
  minlength: 'Name must be at least 2 characters.',
  maxlength: 'Name must be 40 characters or fewer.',
};

export const EMAIL_MESSAGES: Record<string, string> = {
  required: 'Enter your email address.',
  email: 'Enter an email address like name@example.com.',
  maxlength: 'Email must be 64 characters or fewer.',
};

export const NO_SLOT_MESSAGE = 'Choose a free slot from the list.';

@Component({
  selector: 'app-hold-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule],
  templateUrl: './hold-form.html',
})
export class HoldFormComponent {
  readonly slotLabel = input<string | null>(null);
  readonly busy = input(false);
  readonly serverErrors = input<FieldErrors>({});
  readonly holdRequested = output<HoldRequest>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.pattern(/\S/), Validators.minLength(2), Validators.maxLength(40)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(64)]],
  });
  protected readonly summary = signal<string[]>([]);

  private readonly tick = signal(0);
  private readonly nameInput = viewChild.required<ElementRef<HTMLInputElement>>('nameInput');
  private readonly emailInput = viewChild.required<ElementRef<HTMLInputElement>>('emailInput');

  protected readonly messages = computed(() => {
    this.tick();
    return {
      name: this.messageFor(this.form.controls.name, NAME_MESSAGES),
      email: this.messageFor(this.form.controls.email, EMAIL_MESSAGES),
    };
  });

  protected readonly emailText = computed(() => this.messages().email ?? this.serverErrors().email ?? null);

  protected readonly emailDescribedBy = computed(() =>
    this.emailText() ? 'hold-email-hint hold-email-error' : 'hold-email-hint',
  );

  protected refresh(): void {
    this.tick.update((value) => value + 1);
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    this.refresh();
    const { name, email } = this.messages();
    const problems = [name, email].filter((message): message is string => message !== null);
    if (!this.slotLabel()) {
      problems.push(NO_SLOT_MESSAGE);
    }
    this.summary.set(problems);
    if (name) {
      this.nameInput().nativeElement.focus();
    } else if (email) {
      this.emailInput().nativeElement.focus();
    }
    if (problems.length === 0) {
      this.holdRequested.emit(this.form.getRawValue());
    }
  }

  private messageFor(control: AbstractControl, messages: Record<string, string>): string | null {
    if (!control.touched || !control.errors) {
      return null;
    }
    const first = Object.keys(control.errors)[0] ?? '';
    return messages[first] ?? 'Check this field.';
  }
}
