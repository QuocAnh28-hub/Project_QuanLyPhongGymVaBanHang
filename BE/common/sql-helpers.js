const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

function quoteIdent(name) {
  if (typeof name !== 'string' || !IDENT_RE.test(name)) {
    throw new Error(`Invalid SQL identifier: ${String(name)}`);
  }
  return `"${name}"`;
}

function tableName(name) {
  if (typeof name !== 'string' || !IDENT_RE.test(name)) {
    throw new Error(`Invalid SQL table name: ${String(name)}`);
  }
  return name.toLowerCase();
}

function definedEntries(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('SQL payload must be a plain object');
  }
  return Object.entries(data).filter(([, value]) => value !== undefined);
}

function buildInsert(table, data, { returning } = {}) {
  const entries = definedEntries(data);
  const target = tableName(table);
  const returningClause = returning ? ` RETURNING ${quoteIdent(returning)}` : '';

  if (!entries.length) {
    return {
      text: `INSERT INTO ${target} DEFAULT VALUES${returningClause}`,
      values: [],
    };
  }

  const cols = entries.map(([col]) => quoteIdent(col)).join(', ');
  const placeholders = entries.map((_, index) => `$${index + 1}`).join(', ');
  const values = entries.map(([, val]) => val);

  return {
    text: `INSERT INTO ${target} (${cols}) VALUES (${placeholders})${returningClause}`,
    values,
  };
}

function buildUpdate(table, data, whereCols, whereValues, { returning } = {}) {
  const entries = definedEntries(data);
  if (!entries.length) {
    throw new Error(`No columns provided to update ${table}`);
  }

  const whereList = Array.isArray(whereCols) ? whereCols : [whereCols];
  const whereVals = Array.isArray(whereValues) ? whereValues : [whereValues];
  if (whereList.length !== whereVals.length || !whereList.length) {
    throw new Error(`Invalid WHERE condition for update on ${table}`);
  }

  const target = tableName(table);
  const setParts = entries.map(([col], index) => `${quoteIdent(col)} = $${index + 1}`);
  const offset = entries.length;
  const whereParts = whereList.map(
    (col, index) => `${quoteIdent(col)} = $${offset + index + 1}`
  );
  const values = [...entries.map(([, val]) => val), ...whereVals];
  const returningClause = returning ? ` RETURNING ${quoteIdent(returning)}` : '';

  return {
    text: `UPDATE ${target} SET ${setParts.join(', ')} WHERE ${whereParts.join(' AND ')}${returningClause}`,
    values,
  };
}

function buildUpsert(table, insertData, conflictCols, updateData, { returning } = {}) {
  const entries = definedEntries(insertData);
  const target = tableName(table);
  const conflicts = (Array.isArray(conflictCols) ? conflictCols : [conflictCols]).map(quoteIdent);
  const updateEntries = definedEntries(updateData);

  const cols = entries.map(([col]) => quoteIdent(col)).join(', ');
  const placeholders = entries.map((_, index) => `$${index + 1}`).join(', ');
  const values = entries.map(([, val]) => val);

  const conflictAction = updateEntries.length
    ? `DO UPDATE SET ${updateEntries
        .map(([col]) => `${quoteIdent(col)} = EXCLUDED.${quoteIdent(col)}`)
        .join(', ')}`
    : 'DO NOTHING';

  const returningClause = returning ? ` RETURNING ${quoteIdent(returning)}` : '';

  return {
    text: `INSERT INTO ${target} (${cols}) VALUES (${placeholders}) ON CONFLICT (${conflicts.join(', ')}) ${conflictAction}${returningClause}`,
    values,
  };
}

function pgDayExpr(expr = 'NOW()') {
  return `((${expr}) AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;
}

module.exports = {
  quoteIdent,
  tableName,
  buildInsert,
  buildUpdate,
  buildUpsert,
  pgDayExpr,
};
