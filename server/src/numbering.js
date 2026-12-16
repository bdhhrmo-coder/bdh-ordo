// Reference numbers, issued inside the caller's transaction with a row lock.
// Numbers are never reused: records are voided, never deleted.

export async function nextNumber(client, series, year) {
  await client.query('INSERT INTO sequences(series, year, last_value) VALUES ($1,$2,0) ON CONFLICT DO NOTHING', [series, year]);
  const { rows } = await client.query(
    'UPDATE sequences SET last_value = last_value + 1 WHERE series = $1 AND year = $2 RETURNING last_value', [series, year]);
  return rows[0].last_value;
}

export const documentNo = (direction, year, n) => `BDH-${direction}-${year}-${String(n).padStart(6, '0')}`;
export const endorsementNo = (year, n) => `C-${year}-${String(n).padStart(4, '0')}`;
export const projectCode = (year, n) => `PRJ-${year}-${String(n).padStart(3, '0')}`;
