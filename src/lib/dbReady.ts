/** True when an error means a new table or column isn't in the database yet (update not applied). */
export function isNotSetUp(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  if (["42P01", "42703", "PGRST205", "PGRST204", "PGRST202"].includes(err.code ?? "")) return true;
  return /does not exist|could not find the (table|column|function)/i.test(err.message ?? "");
}

export const NOT_SET_UP =
  "This part isn't switched on yet. It needs a database update, which is waiting for your OK.";
