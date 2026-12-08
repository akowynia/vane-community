/**
 * Escapes raw `<` characters outside fenced and inline code spans so the markdown
 * parser never triggers raw HTML block backtracking while keeping alert blockquotes working.
 */
export function escapeRawHtmlOutsideCode(raw: string): string {
  if (!raw || !raw.includes('<')) {
    return raw;
  }

  const lines = raw.split('\n');
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (!inFence) {
        const openMatch = trimmed.match(/^(`{3,}|~{3,})/);
        if (openMatch) {
          inFence = true;
          fenceChar = openMatch[1][0];
          fenceLen = openMatch[1].length;
          return line;
        }
      } else {
        const closeMatch = trimmed.match(/^(`{3,}|~{3,})\s*$/);
        if (
          closeMatch &&
          closeMatch[1][0] === fenceChar &&
          closeMatch[1].length >= fenceLen
        ) {
          inFence = false;
          fenceChar = '';
          fenceLen = 0;
        }
        return line;
      }

      let out = '';
      let i = 0;
      while (i < line.length) {
        if (line[i] === '`') {
          let tickLen = 1;
          while (i + tickLen < line.length && line[i + tickLen] === '`') {
            tickLen++;
          }
          const closer = '`'.repeat(tickLen);
          const closeIdx = line.indexOf(closer, i + tickLen);
          if (closeIdx !== -1) {
            out += line.slice(i, closeIdx + tickLen);
            i = closeIdx + tickLen;
            continue;
          }
        }

        if (line[i] === '<') {
          out += '&lt;';
        } else {
          out += line[i];
        }
        i++;
      }

      return out;
    })
    .join('\n');
}
