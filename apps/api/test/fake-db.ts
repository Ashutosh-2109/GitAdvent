/**
 * In-memory stand-in for the Supabase query builder: just the chain methods
 * the API uses. Embeds like `seasons!inner(timezone)` resolve through the
 * `<singular>_id` foreign key and return the whole related row.
 */
import { randomUUID } from "node:crypto";

type Row = Record<string, unknown>;
type Result = { data: unknown; error: { code?: string; message: string } | null };

/** Unique keys we rely on (mirrors the migrations). */
const UNIQUE: Record<string, string[][]> = {
  orgs: [["github_org_id"], ["login"]],
  repos: [["github_repo_id"]],
  members: [["github_user_id"]],
  stars: [["member_id", "challenge_id", "kind"]],
  pull_requests: [["repo_id", "number"]],
  webhook_deliveries: [["delivery_id"]],
  seasons: [["invite_code"]],
  season_members: [["season_id", "member_id"]],
};

/** Column defaults the API relies on reading back (nullable columns Postgres fills with null). */
const DEFAULTS: Record<string, Row> = {
  claims: { pr_number: null, comment_id: null, custom_comment: null, max_expires_at: null },
};

export class FakeDb {
  tables: Record<string, Row[]> = {};
  /** Make the next matching write fail, e.g. { table: "stars", op: "insert" }. */
  failOn: { table: string; op: string } | null = null;

  constructor(seed: Record<string, Row[]> = {}) {
    for (const [t, rows] of Object.entries(seed)) this.tables[t] = rows.map((r) => ({ ...r }));
  }

  rows(table: string): Row[] {
    return (this.tables[table] ??= []);
  }

  from(table: string) {
    return new Query(this, table);
  }
}

function splitTopLevel(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

class Query implements PromiseLike<Result> {
  private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private filters: ((r: Row) => boolean)[] = [];
  private columns = "*";
  private returning = false;
  private payload: Row | Row[] = {};
  private onConflict: string[] = [];
  private ignoreDuplicates = false;
  private mode: "many" | "single" | "maybe" = "many";

  constructor(
    private fake: FakeDb,
    private table: string,
  ) {}

  select(columns = "*") {
    this.columns = columns;
    if (this.op !== "select") this.returning = true;
    return this;
  }
  insert(v: Row | Row[]) {
    this.op = "insert";
    this.payload = v;
    return this;
  }
  update(v: Row) {
    this.op = "update";
    this.payload = v;
    return this;
  }
  upsert(v: Row | Row[], opts: { onConflict: string; ignoreDuplicates?: boolean }) {
    this.op = "upsert";
    this.payload = v;
    this.onConflict = opts.onConflict.split(",");
    this.ignoreDuplicates = !!opts.ignoreDuplicates;
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  eq(col: string, v: unknown) {
    this.filters.push((r) => this.value(r, col) === v);
    return this;
  }
  neq(col: string, v: unknown) {
    this.filters.push((r) => this.value(r, col) !== v);
    return this;
  }
  in(col: string, vs: readonly unknown[]) {
    this.filters.push((r) => vs.includes(this.value(r, col)));
    return this;
  }
  /** Row limits aren't modelled (callers here use them with single rows). */
  limit(_n: number) {
    return this;
  }

  /** `col`, or `embed.col` on an embedded table (e.g. eq("seasons.status", "active")). */
  private value(r: Row, col: string): unknown {
    const dot = col.indexOf(".");
    if (dot < 0) return r[col];
    const name = col.slice(0, dot);
    const related = this.fake.rows(name).find((x) => x.id === r[`${name.replace(/s$/, "")}_id`]);
    return related?.[col.slice(dot + 1)];
  }
  /** Only the escaped-literal patterns likeExact() builds: a case-insensitive equals. */
  ilike(col: string, pattern: string) {
    const want = pattern.replace(/\\(.)/g, "$1").toLowerCase();
    this.filters.push((r) => String(r[col]).toLowerCase() === want);
    return this;
  }
  /** Only not(col, "is", null). */
  not(col: string, _op: "is", _v: null) {
    this.filters.push((r) => r[col] !== null && r[col] !== undefined);
    return this;
  }
  /** Ordering isn't modelled; rows come back in insertion order. */
  order(_col: string, _opts?: { ascending?: boolean }) {
    return this;
  }
  lte(col: string, v: string) {
    this.filters.push((r) => String(r[col]) <= v);
    return this;
  }
  single() {
    this.mode = "single";
    return this;
  }
  maybeSingle() {
    this.mode = "maybe";
    return this;
  }

  then<A = Result, B = never>(ok?: ((r: Result) => A | PromiseLike<A>) | null, err?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve()
      .then(() => this.run())
      .then(ok, err);
  }

  private matches(r: Row) {
    return this.filters.every((f) => f(r));
  }

  /** Like Postgres, NULLs never collide. */
  private conflict(row: Row, keys: string[][], except?: Row): Row | undefined {
    return this.fake.rows(this.table).find((r) => r !== except && this.clashingKey(r, row, keys));
  }

  private clashingKey(a: Row, b: Row, keys: string[][]): string[] | undefined {
    return keys.find((k) => k.every((c) => b[c] !== null && b[c] !== undefined && a[c] === b[c]));
  }

  /** A unique-violation error naming the constraint, as Postgres does ("seasons_invite_code_key"). */
  private uniqueViolation(row: Row, except?: Row): Result {
    const keys = UNIQUE[this.table] ?? [];
    const clash = this.fake.rows(this.table).find((r) => r !== except && this.clashingKey(r, row, keys));
    const key = clash ? this.clashingKey(clash, row, keys)! : [];
    return {
      data: null,
      error: { code: "23505", message: `duplicate key value violates unique constraint "${this.table}_${key.join("_")}_key"` },
    };
  }

  private run(): Result {
    const rows = this.fake.rows(this.table);
    if (this.fake.failOn && this.fake.failOn.table === this.table && this.fake.failOn.op === this.op) {
      this.fake.failOn = null;
      return { data: null, error: { code: "XX000", message: `injected ${this.op} failure` } };
    }
    let touched: Row[];
    switch (this.op) {
      case "select":
        touched = rows.filter((r) => this.matches(r));
        break;
      case "insert": {
        touched = [];
        for (const v of [this.payload].flat()) {
          const row = { id: randomUUID(), ...DEFAULTS[this.table], ...v };
          if (this.conflict(row, UNIQUE[this.table] ?? [])) return this.uniqueViolation(row);
          rows.push(row);
          touched.push(row);
        }
        break;
      }
      case "upsert": {
        touched = [];
        for (const v of [this.payload].flat()) {
          const existing = this.conflict(v, [this.onConflict]);
          if (existing && this.ignoreDuplicates) continue;
          if (existing) Object.assign(existing, v);
          else rows.push({ id: randomUUID(), ...v });
          touched.push(existing ?? rows.at(-1)!);
        }
        break;
      }
      case "update":
        touched = rows.filter((r) => this.matches(r));
        for (const r of touched) {
          const next = { ...r, ...(this.payload as Row) };
          if (this.conflict(next, UNIQUE[this.table] ?? [], r)) return this.uniqueViolation(next, r);
        }
        for (const r of touched) Object.assign(r, this.payload);
        break;
      case "delete":
        touched = rows.filter((r) => this.matches(r));
        this.fake.tables[this.table] = rows.filter((r) => !touched.includes(r));
        break;
    }
    if (this.op !== "select" && !this.returning) return { data: null, error: null };

    const data = touched.map((r) => this.project(r, this.columns)).filter((r): r is Row => r !== null);
    if (this.mode === "many") return { data, error: null };
    if (data.length > 1) return { data: null, error: { message: "multiple rows returned" } };
    if (this.mode === "single" && data.length === 0) return { data: null, error: { message: "no rows returned" } };
    return { data: data[0] ?? null, error: null };
  }

  /** Whole row plus resolved embeds; null when an !inner embed is missing. */
  private project(row: Row, columns: string): Row | null {
    const out: Row = { ...row };
    for (const item of splitTopLevel(columns)) {
      const m = /^(\w+)(!inner)?\((.*)\)$/s.exec(item);
      if (!m) continue;
      const [, name, inner, sub] = m as unknown as [string, string, string | undefined, string];
      const related = this.fake.rows(name).find((r) => r.id === row[`${name.replace(/s$/, "")}_id`]);
      const embedded = related ? new Query(this.fake, name).project(related, sub) : null;
      if (!embedded && inner) return null;
      out[name] = embedded;
    }
    return out;
  }
}
