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
 * Formata nomes e sobrenomes de pessoas em português.
 * Ex.: "  JOÃO   DA SILVA  e  souza " -> "João da Silva e Souza"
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

      // Trata nomes compostos com hífen ou apóstrofo (Ana-Paula, D'Ávila)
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
 * Formata títulos acadêmicos (disciplinas, cursos, salas, instituições)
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

      // Preserva siglas exatas (PEMT, SENAI, II) ou com hífen (NR-12, NR-35)
      if (PRESERVED_ACRONYMS.has(upper)) {
        return upper;
      }

      return word
        .split('-')
        .map((part) => {
          const partUpper = part.toLocaleUpperCase('pt-BR');
          if (PRESERVED_ACRONYMS.has(partUpper)) return partUpper;
          return capitalizeSegment(part);
        })
        .join('-');
    })
    .join(' ');
}

/**
 * Ordena qualquer lista em ordem alfabética PT-BR (acentos e números corretos).
 */
export function sortAlphabeticallyPtBr<T>(
  items: T[],
  getText: (item: T) => string | null | undefined,
): T[] {
  return [...items].sort((a, b) =>
    ptBrCollator.compare(String(getText(a) || ''), String(getText(b) || '')),
  );
}