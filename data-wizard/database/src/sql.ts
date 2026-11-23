export function toIdentifier(header: string, index = 0): string {
  const snake = header
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!snake) return `col_${index}`;
  return /^[0-9]/.test(snake) ? `c_${snake}` : snake;
}

export const firstLine = (text: string) => text.split(/\r\n|\n|\r/)[0] ?? "";

export const hasBareCarriageReturns = (text: string) => /\r(?!\n)/.test(text);

export function parseCsvLine(line: string): string[] {
  const input = line.replace(/^\uFEFF/, "").replace(/\r$/, "");
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"' && input[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      fields.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

export function toColumnNames(headers: string[]): string[] {
  const seen = new Map<string, number>();
  return headers.map((header, index) => {
    const base = toIdentifier(header, index);
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base}_${count}`;
  });
}

const quote = (identifier: string) => `"${identifier.replace(/"/g, '""')}"`;

export function buildRawTableSql(schema: string, table: string, columns: string[]): string {
  const target = `${quote(schema)}.${quote(table)}`;
  const columnDefs = columns.map((c) => `${quote(c)} text`).join(", ");
  return [
    `CREATE SCHEMA IF NOT EXISTS ${quote(schema)};`,
    `DROP TABLE IF EXISTS ${target};`,
    `CREATE TABLE ${target} (${columnDefs});`,
  ].join("\n");
}

export function buildCopySql(schema: string, table: string, columns: string[]): string {
  const columnList = columns.map(quote).join(", ");
  return `COPY ${quote(schema)}.${quote(table)} (${columnList}) FROM STDIN WITH (FORMAT csv, HEADER true)`;
}
