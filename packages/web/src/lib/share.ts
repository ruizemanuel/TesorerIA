/** Every character goes encoded, so a "#", a "&" or a "+" in a name or a note can't cut it short or change it. */
export function whatsAppLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
