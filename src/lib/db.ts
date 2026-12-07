import { createClient } from "@supabase/supabase-js";
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const db = url && key ? createClient(url, key) : null;
export function api() {
  if (!db) throw new Error("Supabase configuration required");
  return db;
}
export async function rows(table: string) {
  const result: Record<string, unknown>[] = [];
  for (let start = 0; ; start += 500) {
    const { data, error } = await api()
      .from(table)
      .select("*")
      .order("id")
      .range(start, start + 499);
    if (error) throw error;
    result.push(...data);
    if (data.length < 500) return result;
  }
}
