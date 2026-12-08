import { neon } from "@neondatabase/serverless";
import type { DatabaseLike, DatabaseStatementLike } from "./api.js";

export interface NeonQueryResult {
  rows: Array<Record<string, unknown>>;
  rowCount: number;
}

export interface NeonQueryPort {
  query(statement: string, values?: unknown[], options?: { fullResults: true }): Promise<NeonQueryResult>;
}

function numberedParameters(statement: string): string {
  let result = "";
  let parameter = 0;
  let quote: "single" | "double" | null = null;
  let lineComment = false;
  let blockComment = false;

  for (let index = 0; index < statement.length; index += 1) {
    const current = statement[index];
    const next = statement[index + 1];

    if (lineComment) {
      result += current;
      if (current === "\n") lineComment = false;
      continue;
    }
    if (blockComment) {
      result += current;
      if (current === "*" && next === "/") {
        result += next;
        index += 1;
        blockComment = false;
      }
      continue;
    }
    if (quote) {
      result += current;
      if (current === (quote === "single" ? "'" : '"')) {
        if (next === current) {
          result += next;
          index += 1;
        } else {
          quote = null;
        }
      }
      continue;
    }
    if (current === "-" && next === "-") {
      result += "--";
      index += 1;
      lineComment = true;
      continue;
    }
    if (current === "/" && next === "*") {
      result += "/*";
      index += 1;
      blockComment = true;
      continue;
    }
    if (current === "'") {
      quote = "single";
      result += current;
      continue;
    }
    if (current === '"') {
      quote = "double";
      result += current;
      continue;
    }
    if (current === "?") {
      parameter += 1;
      result += `$${parameter}`;
      continue;
    }
    result += current;
  }
  return result;
}

export function toPostgresStatement(statement: string): string {
  const ignoresConflict = /^\s*INSERT\s+OR\s+IGNORE\s+INTO\b/i.test(statement);
  const compatible = ignoresConflict
    ? statement.replace(/^\s*INSERT\s+OR\s+IGNORE\s+INTO\b/i, "INSERT INTO")
    : statement;
  const normalized = numberedParameters(compatible).trim().replace(/;\s*$/, "");
  return ignoresConflict ? `${normalized} ON CONFLICT DO NOTHING` : normalized;
}

class NeonStatement implements DatabaseStatementLike {
  private values: unknown[] = [];

  constructor(private readonly database: NeonDatabase, private readonly statement: string) {}

  bind(...values: unknown[]): DatabaseStatementLike {
    this.values = values;
    return this;
  }

  async first<T>(): Promise<T | null> {
    const result = await this.database.execute(this.statement, this.values);
    return (result.rows[0] as T | undefined) ?? null;
  }

  async all<T>(): Promise<{ results: T[] }> {
    const result = await this.database.execute(this.statement, this.values);
    return { results: result.rows as T[] };
  }

  async run(): Promise<{ meta: { changes: number } }> {
    const result = await this.database.execute(this.statement, this.values);
    return { meta: { changes: result.rowCount } };
  }
}

export class NeonDatabase implements DatabaseLike {
  constructor(private readonly queryPort: NeonQueryPort) {}

  prepare(statement: string): DatabaseStatementLike {
    return new NeonStatement(this, statement);
  }

  execute(statement: string, values: unknown[] = []): Promise<NeonQueryResult> {
    return this.queryPort.query(toPostgresStatement(statement), values, { fullResults: true });
  }
}

export function createNeonDatabase(databaseUrl: string): NeonDatabase {
  const sql = neon(databaseUrl, { fullResults: true });
  const queryPort: NeonQueryPort = {
    query: async (statement, values = [], options = { fullResults: true }) => {
      const result = await sql.query(statement, values, options);
      return result as NeonQueryResult;
    },
  };
  return new NeonDatabase(queryPort);
}
