/**
 * R6 · Parser CSV mínimo (sem dependências externas — package-lock intocado).
 * Suporta: separador vírgula/ponto-e-vírgula detectado, aspas duplas com
 * escape interno ("") e quebras de linha CRLF/LF dentro de aspas.
 */

export interface CsvTable {
  headers: string[];
  rows: string[][];
}

function detectDelimiter(firstLine: string): ',' | ';' {
  const commas = (firstLine.match(/,/g) ?? []).length;
  const semis = (firstLine.match(/;/g) ?? []).length;
  return semis > commas ? ';' : ',';
}

export function parseCsv(text: string): CsvTable {
  const src = text.replace(/^﻿/, '');
  if (!src.trim()) throw new Error('CSV vazio.');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const delim = detectDelimiter(firstLine);

  const rows: string[][] = [];
  let field = '';
  let row: string[] = [];
  let inQuotes = false;
  let i = 0;
  const pushField = () => {
    row.push(field);
    field = '';
  };
  const pushRow = () => {
    pushField();
    // ignora linhas totalmente vazias
    if (!(row.length === 1 && row[0].trim() === '')) rows.push(row);
    row = [];
  };
  while (i < src.length) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += c;
      i += 1;
      continue;
    }
    if (c === '"' && field === '') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (c === delim) {
      pushField();
      i += 1;
      continue;
    }
    if (c === '\n') {
      pushRow();
      i += 1;
      continue;
    }
    if (c === '\r') {
      i += 1;
      continue;
    }
    field += c;
    i += 1;
  }
  if (field !== '' || row.length > 0) pushRow();
  if (rows.length < 2) throw new Error('CSV precisa de cabeçalho e ao menos uma linha de dados.');
  const headers = (rows[0] ?? []).map((h) => h.trim());
  return { headers, rows: rows.slice(1) };
}
