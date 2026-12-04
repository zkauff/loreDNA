const equivalents: Record<string, string> = { '‘': "'", '’': "'", '‛': "'", '′': "'", '“': '"', '”': '"', '„': '"', '″': '"', '…': '...', ' ': ' ' };

/** Fold typography and case so a model's lightly reformatted quote still finds its source. */
function fold(text: string): { folded: string; starts: number[] } {
  let folded = '';
  const starts: number[] = [];
  let space = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (/\s/.test(char)) {
      if (!space && folded) { folded += ' '; starts.push(i); }
      space = true; continue;
    }
    space = false;
    const mapped = (equivalents[char] ?? char).toLowerCase();
    for (const part of mapped) { folded += part; starts.push(i); }
  }
  if (folded.endsWith(' ')) { folded = folded.slice(0, -1); starts.pop(); }
  return { folded, starts };
}

/**
 * Find `quote` in `source`, ignoring case, whitespace runs, and curly vs straight quotes.
 * Returns the exact source text (so the editor can highlight it), or null if absent.
 */
export function locateQuote(source: string, quote: string): string | null {
  const needle = fold(quote.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')).folded;
  if (needle.length < 4) return null;
  const haystack = fold(source);
  const index = haystack.folded.indexOf(needle);
  if (index < 0) return null;
  const start = haystack.starts[index];
  const end = haystack.starts[index + needle.length - 1] + 1;
  return source.slice(start, end);
}
