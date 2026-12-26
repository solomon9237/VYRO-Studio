/** Saves a file made in the page. */
export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // The browser needs the address until it has started copying.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
