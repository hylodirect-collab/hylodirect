export function middleTruncateFilename(name: string, maxLength = 36): string {
  const characters = Array.from(name);
  if (characters.length <= maxLength || maxLength < 4) {
    return characters.slice(0, maxLength).join('');
  }

  const extensionStart = name.lastIndexOf('.');
  const versionMatch =
    extensionStart >= 0
      ? name.slice(0, extensionStart).match(/(?:[-_.]v\d+)$/i)
      : null;
  const suffixStart =
    versionMatch && extensionStart >= 0
      ? extensionStart - versionMatch[0].length
      : extensionStart;
  const suffix =
    suffixStart >= 0
      ? Array.from(name.slice(suffixStart))
      : characters.slice(-Math.ceil((maxLength - 1) / 2));
  const prefixLength = maxLength - suffix.length - 1;

  if (prefixLength <= 0) {
    return characters.slice(-maxLength).join('');
  }

  return `${characters.slice(0, prefixLength).join('')}…${suffix.join('')}`;
}

export function MiddleTruncate({
  name,
  maxLength = 36,
  className = '',
}: {
  name: string;
  maxLength?: number;
  className?: string;
}) {
  return (
    <span
      className={`block min-w-0 max-w-full overflow-hidden text-ellipsis whitespace-nowrap ${className}`}
      title={name}
      aria-label={name}
    >
      {middleTruncateFilename(name, maxLength)}
    </span>
  );
}
