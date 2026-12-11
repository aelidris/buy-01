import { Component, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, ValidationErrors } from '@angular/forms';
import { map, startWith, switchMap } from 'rxjs';

@Component({
  selector: 'app-field-error',
  standalone: true,
  template: `
    @if (visibleErrors(); as errors) {
      <small class="field-error" role="alert">{{ message(errors) }}</small>
    }
  `,
})
export class FieldError {
  readonly control = input.required<AbstractControl>();
  readonly visibleErrors = toSignal(toObservable(this.control).pipe(
    switchMap(control => control.events.pipe(
      startWith(null),
      map(() => control.touched ? control.errors : null),
    )),
  ));

  message(errors: ValidationErrors): string {
    if (errors['required'] || errors['blank']) return 'This field is required.';
    if (errors['email']) return 'Enter a valid email address.';
    if (errors['minlength']) return 'Use at least ' + errors['minlength'].requiredLength + ' characters.';
    if (errors['maxlength']) return 'Use no more than ' + errors['maxlength'].requiredLength + ' characters.';
    if (errors['price']) return 'Enter a price greater than zero with at most two decimal places.';
    if (errors['quantity']) return 'Enter a whole number from 0 to 2,147,483,647.';
    return 'Check this value.';
  }
}

export function notWhitespace(control: AbstractControl): ValidationErrors | null {
  return typeof control.value === 'string' && control.value && !control.value.trim() ? { blank: true } : null;
}
