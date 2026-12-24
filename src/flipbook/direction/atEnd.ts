export function atEnd(field: HTMLTextAreaElement | HTMLInputElement | null) {
  field?.focus();
  field?.setSelectionRange(field.value.length, field.value.length);
}
