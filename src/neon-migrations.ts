export interface MigrationFile {
  name: string;
  sql: string;
}

export type MigrationQuery = (statement: string) => Promise<unknown>;

export function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let quote: "single" | "double" | null = null;
  let dollarQuote: string | null = null;
  let lineComment = false;
  let blockComment = false;

  for (let index = 0; index < sql.length; index += 1) {
    const char = sql[index];
    const next = sql[index + 1];
    if (lineComment) {
      current += char;
      if (char === "\n") lineComment = false;
      continue;
    }
    if (blockComment) {
      current += char;
      if (char === "*" && next === "/") {
        current += next;
        index += 1;
        blockComment = false;
      }
      continue;
    }
    if (dollarQuote) {
      if (sql.startsWith(dollarQuote, index)) {
        current += dollarQuote;
        index += dollarQuote.length - 1;
        dollarQuote = null;
      } else current += char;
      continue;
    }
    if (quote) {
      current += char;
      if (char === (quote === "single" ? "'" : '"')) {
        if (next === char) {
          current += next;
          index += 1;
        } else quote = null;
      }
      continue;
    }
    if (char === "-" && next === "-") {
      current += "--";
      index += 1;
      lineComment = true;
    } else if (char === "/" && next === "*") {
      current += "/*";
      index += 1;
      blockComment = true;
    } else if (char === "'") {
      quote = "single";
      current += char;
    } else if (char === '"') {
      quote = "double";
      current += char;
    } else if (char === "$") {
      const delimiter = sql.slice(index).match(/^\$[A-Za-z_0-9]*\$/)?.[0];
      if (delimiter) {
        dollarQuote = delimiter;
        current += delimiter;
        index += delimiter.length - 1;
      } else current += char;
    } else if (char === ";") {
      if (current.trim()) statements.push(current.trim());
      current = "";
    } else current += char;
  }
  if (current.trim()) statements.push(current.trim());
  if (quote || dollarQuote || blockComment) throw new Error("SQL migration contains an unterminated string or comment.");
  return statements;
}

export async function applyNeonMigrations(files: MigrationFile[], query: MigrationQuery): Promise<string[]> {
  const applied: string[] = [];
  for (const file of [...files].sort((left, right) => left.name.localeCompare(right.name))) {
    for (const statement of splitSqlStatements(file.sql)) await query(statement);
    applied.push(file.name);
  }
  return applied;
}
