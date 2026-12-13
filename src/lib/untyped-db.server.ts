import { supabaseAdmin } from "@/integrations/supabase/client.server";

/**
 * Akses tabel yang belum ada di types.ts hasil generate (migration
 * Batch B belum tentu sudah dijalankan user). Cast sempit seperti pola
 * audit.server.ts/devices.server.ts, dipusatkan di sini untuk tabel baru.
 * Semua tabel ini server-only (RLS service role saja).
 */

export type DbError = { message: string; code?: string } | null;

type FilterBuilder<Row> = {
  eq: (col: string, val: unknown) => FilterBuilder<Row>;
  neq: (col: string, val: unknown) => FilterBuilder<Row>;
  is: (col: string, val: null) => FilterBuilder<Row>;
  in: (col: string, vals: unknown[]) => FilterBuilder<Row>;
  gte: (col: string, val: string) => FilterBuilder<Row>;
  lt: (col: string, val: string) => FilterBuilder<Row>;
  order: (col: string, opts: { ascending: boolean; nullsFirst?: boolean }) => FilterBuilder<Row>;
  limit: (n: number) => FilterBuilder<Row>;
  range: (from: number, to: number) => FilterBuilder<Row>;
  select: (cols: string) => {
    single: () => PromiseLike<{ data: Row | null; error: DbError }>;
    maybeSingle: () => PromiseLike<{ data: Row | null; error: DbError }>;
  };
  maybeSingle: () => PromiseLike<{ data: Row | null; error: DbError }>;
  single: () => PromiseLike<{ data: Row | null; error: DbError }>;
  then: PromiseLike<{ data: Row[] | null; error: DbError; count: number | null }>["then"];
};

export type UntypedTable<Row> = {
  select: (cols: string, opts?: { count: "exact"; head: true }) => FilterBuilder<Row>;
  insert: (row: Record<string, unknown>) => {
    select: (cols: string) => {
      single: () => PromiseLike<{ data: Row | null; error: DbError }>;
      select: (cols: string) => {
        single: () => PromiseLike<{ data: Row | null; error: DbError }>;
        maybeSingle: () => PromiseLike<{ data: Row | null; error: DbError }>;
      };
      maybeSingle: () => PromiseLike<{ data: Row | null; error: DbError }>;
    };
    then: PromiseLike<{ error: DbError }>["then"];
  };
  update: (row: Record<string, unknown>) => FilterBuilder<Row> & {
    select: (cols: string) => {
      select: (cols: string) => {
        single: () => PromiseLike<{ data: Row | null; error: DbError }>;
        maybeSingle: () => PromiseLike<{ data: Row | null; error: DbError }>;
      };
      maybeSingle: () => PromiseLike<{ data: Row | null; error: DbError }>;
      single: () => PromiseLike<{ data: Row | null; error: DbError }>;
    };
  };
  upsert: (
    row: Record<string, unknown>,
    opts: { onConflict: string },
  ) => {
    select: (cols: string) => {
      single: () => PromiseLike<{ data: Row | null; error: DbError }>;
      maybeSingle: () => PromiseLike<{ data: Row | null; error: DbError }>;
    };
    then: PromiseLike<{ error: DbError }>["then"];
  };
  delete: () => FilterBuilder<Row>;
};

export function untypedTable<Row>(name: string): UntypedTable<Row> {
  const fromTable = supabaseAdmin.from.bind(supabaseAdmin) as unknown as (
    table: string,
  ) => UntypedTable<Row>;
  return fromTable(name);
}

/** Tabel belum ada karena migration belum dijalankan user. */
export function isTableMissing(error: DbError): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /does not exist|could not find the table|schema cache/i.test(error.message)
  );
}
