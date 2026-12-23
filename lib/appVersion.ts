/** The line at the bottom of Settings: the app's version, and when the over-the-air update it's running was published. */
export function versionLine(
  version: string | undefined,
  updatedAt: Date | null | undefined,
  locales: Intl.LocalesArgument = []
): string {
  const name = version ? `good eats ${version}` : 'good eats';
  if (!updatedAt || Number.isNaN(updatedAt.getTime())) return name;
  const day = updatedAt.toLocaleDateString(locales, { month: 'short', day: 'numeric' });
  const time = updatedAt.toLocaleTimeString(locales, { hour: 'numeric', minute: '2-digit' });
  return `${name} · updated ${day}, ${time}`.toLowerCase();
}
