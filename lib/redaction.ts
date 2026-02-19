export type RedactionMatch = {
  kind: string;
  before: string;
  after: string;
  context: string;
};

type Rule = { kind: string; regex: RegExp; mask: (v: string) => string };

const rules: Rule[] = [
  {
    kind: 'resident_id_like',
    regex: /\b\d{6}-?\d{7}\b/g,
    mask: (v) => `${v.slice(0, 2)}******-*******`
  },
  {
    kind: 'phone',
    regex: /\b01[016789]-?\d{3,4}-?\d{4}\b/g,
    mask: () => '010-****-****'
  },
  {
    kind: 'email',
    regex: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
    mask: () => '***@***.***'
  },
  {
    kind: 'address_like',
    regex: /\b(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)[^\n]{6,40}/g,
    mask: () => '[주소 마스킹]'
  }
];

function contextSnippet(source: string, start: number, end: number): string {
  const from = Math.max(0, start - 10);
  const to = Math.min(source.length, end + 10);
  return source.slice(from, to);
}

export function redactText(text: string): { sanitizedText: string; matches: RedactionMatch[] } {
  let sanitizedText = text;
  const matches: RedactionMatch[] = [];

  for (const rule of rules) {
    sanitizedText = sanitizedText.replace(rule.regex, (raw, offset: number) => {
      const after = rule.mask(raw);
      matches.push({
        kind: rule.kind,
        before: raw,
        after,
        context: contextSnippet(text, offset, offset + String(raw).length)
      });
      return after;
    });
  }

  return { sanitizedText, matches };
}
