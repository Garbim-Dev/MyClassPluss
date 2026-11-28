// Preposições e conectivos que ficam em minúsculo em nomes de pessoas
const PERSON_LOWERCASE_WORDS = new Set([
  'da', 'das', 'de', 'do', 'dos', 'e', 'di', 'du',
]);

// Conectivos que ficam em minúsculo em títulos (disciplinas, cursos, salas, instituições)
const TITLE_LOWERCASE_WORDS = new Set([
  'a', 'as', 'o', 'os', 'ao', 'aos', 'à', 'às',
  'da', 'das', 'de', 'do', 'dos', 'e', 'em',
  'na', 'nas', 'no', 'nos', 'com', 'para', 'por', 'sem', 'sob', 'sobre',
]);

// Siglas técnicas e algarismos romanos que devem permanecer em MAIÚSCULAS
const PRESERVED_ACRONYMS = new Set([
  'NR', 'EPI', 'EPC', 'APR', 'LOTO', 'PEMT', 'SENAI', 'UNISA',
  'CAT', 'CIPA', 'SESMT', 'PGR', 'PCMSO', 'PDCA', 'OEE', 'ISO',
  'PDF', 'TI', 'EAD', 'CPF', 'RG', 'CNH',
  'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
]);

const ptBrCollator = new Intl.Collator('pt-BR', {
  sensitivity: 'base',
  numeric: true,
});

function capitalizeSegment(segment: string): string {
  if (!segment) return '';
  return (
    segment.charAt(0).toLocaleUpperCase('pt-BR') +
    segment.slice(1).toLocaleLowerCase('pt-BR')
  );
}

/**
 * Compara duas strings em ordem alfabética PT-BR (acentos e números corretos).
 */
export function comparePtBr(
  a?: string | null,
  b?: string | null,
): number {
  return ptBrCollator.compare(String(a || ''), String(b || ''));
}

/**
 * Formata nomes e sobrenomes de pessoas em português.
 * Ex.: "  MARIA   DA SILVA  E  SOUZA " -> "Maria da Silva e Souza"
 * Ex.: "ana-paula d'ávila" -> "Ana-Paula D'Ávila"
 */
export function formatPersonName(value?: string | null): string {
  const clean = String(value || '').trim().replace(/\s+/g, ' ');
  if (!clean) return '';

  return clean
    .split(' ')
    .map((word, index) => {
      const lower = word.toLocaleLowerCase('pt-BR');

      if (index > 0 && PERSON_LOWERCASE_WORDS.has(lower)) {
        return lower;
      }

      return lower
        .split('-')
        .map((hyphenPart) =>
          hyphenPart
            .split("'")
            .map((aposPart) => capitalizeSegment(aposPart))
            .join("'"),
        )
        .join('-');
    })
    .join(' ');
}

/**
 * Formata títulos acadêmicos (disciplinas, cursos, salas, instituições, aulas)
 * preservando siglas técnicas (NR-12, PEMT, SENAI, EPI, II, III).
 */
export function formatAcademicTitle(value?: string | null): string {
  const clean = String(value || '').trim().replace(/\s+/g, ' ');
  if (!clean) return '';

  return clean
    .split(' ')
    .map((word, index) => {
      const lower = word.toLocaleLowerCase('pt-BR');
      const upper = word.toLocaleUpperCase('pt-BR');

      if (index > 0 && TITLE_LOWERCASE_WORDS.has(lower)) {
        return lower;
      }

      if (PRESERVED_ACRONYMS.has(upper) || /^[A-Z]{2,}\d+[A-Z]?$/.test(upper)) {
        return upper;
      }

      return word
        .split('-')
        .map((part) => {
          const partUpper = part.toLocaleUpperCase('pt-BR');
          if (PRESERVED_ACRONYMS.has(partUpper) || /^[A-Z]{2,}\d+[A-Z]?$/.test(partUpper)) {
            return partUpper;
          }
          return capitalizeSegment(part);
        })
        .join('-');
    })
    .join(' ');
}

/**
 * Ordena qualquer lista em ordem alfabética PT-BR sem mutar o array original.
 */
export function sortAlphabeticallyPtBr<T>(
  items: T[],
  getText: (item: T) => string | null | undefined,
): T[] {
  return [...items].sort((a, b) => comparePtBr(getText(a), getText(b)));
}