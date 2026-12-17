const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const etl = require('../../database/supabase/migrate-mysql-to-postgres');

const ROOT = path.resolve(__dirname, '../..');

function extractMysqlTablesAndColumns(csdlText) {
  const tables = new Map();
  const tableRegex = /CREATE TABLE IF NOT EXISTS (\w+)\s*\(([\s\S]*?)\)\s*(?:ENGINE=|;)/g;
  let match;
  while ((match = tableRegex.exec(csdlText)) !== null) {
    const tableName = match[1];
    const body = match[2];
    const cols = [];
    for (const rawLine of body.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      if (/^(CONSTRAINT|PRIMARY\s+KEY|UNIQUE\s+KEY|UNIQUE\s*\(|INDEX|KEY|FOREIGN\s+KEY|\))/i.test(line)) {
        continue;
      }
      const colMatch = line.match(
        /^([A-Za-z_][A-Za-z0-9_]*)\s+(?:INT|TINYINT|BIGINT|SMALLINT|VARCHAR|CHAR|TEXT|LONGTEXT|DATE|DATETIME|TIME|TIMESTAMP|DECIMAL|ENUM|BOOLEAN|JSON)\b/i
      );
      if (colMatch) cols.push(colMatch[1]);
    }
    tables.set(tableName.toLowerCase(), { rawName: tableName, columns: cols });
  }
  return tables;
}

function extractPostgresTablesAndColumns(pgSqlText) {
  const tables = new Map();
  const tableRegex = /CREATE TABLE IF NOT EXISTS public\.(\w+)\s*\(([\s\S]*?)\)\s*;/g;
  let match;
  while ((match = tableRegex.exec(pgSqlText)) !== null) {
    const tableName = match[1];
    const body = match[2];
    const cols = [];
    for (const rawLine of body.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('--')) continue;
      const colMatch = line.match(/^"([A-Za-z_][A-Za-z0-9_]*)"\s+/);
      if (colMatch) cols.push(colMatch[1]);
    }
    tables.set(tableName.toLowerCase(), { rawName: tableName, columns: cols });
  }
  return tables;
}

test('Supabase initial schema covers every table and column in CSDL.sql plus serverless auth additions', () => {
  const csdl = fs.readFileSync(path.join(ROOT, 'CSDL.sql'), 'utf8');
  const pgSchema = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/202612170001_initial_schema.sql'),
    'utf8'
  );

  const mysqlTables = extractMysqlTablesAndColumns(csdl);
  const pgTables = extractPostgresTablesAndColumns(pgSchema);

  assert.equal(mysqlTables.size, 36);
  assert.ok(pgTables.has('revoked_tokens'), 'Missing serverless revoked_tokens table');

  for (const [tableLower, mysqlDef] of mysqlTables.entries()) {
    const pgDef = pgTables.get(tableLower);
    assert.ok(pgDef, `Missing PostgreSQL table public.${tableLower}`);
    for (const col of mysqlDef.columns) {
      assert.ok(
        pgDef.columns.includes(col),
        `Missing column "${col}" on public.${tableLower}`
      );
    }
  }

  assert.ok(pgTables.get('taikhoan').columns.includes('TokenVersion'));
  assert.match(pgSchema, /CREATE OR REPLACE FUNCTION public\.set_updated_at_timestamp\(\)/);
  assert.match(pgSchema, /CREATE OR REPLACE FUNCTION public\.set_ngay_cap_nhat_timestamp\(\)/);
  assert.match(pgSchema, /INSERT INTO public\.cauhinhcheckin[\s\S]*ON CONFLICT \("ConfigID"\) DO NOTHING/);
});

test('Supabase maintenance cron migration defines Vietnam-timezone RPCs and safe pg_cron block', () => {
  const cronSql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/202612170002_maintenance_cron.sql'),
    'utf8'
  );

  for (const fn of [
    'public.close_stale_previous_days',
    'public.expire_elapsed_subscriptions',
    'public.cleanup_expired_revoked_tokens',
    'public.run_scheduled_maintenance',
  ]) {
    assert.match(cronSql, new RegExp(`CREATE OR REPLACE FUNCTION ${fn.replace('.', '\\.')}`));
    assert.match(cronSql, new RegExp(`REVOKE ALL ON FUNCTION ${fn.replace('.', '\\.')}`));
  }

  assert.match(cronSql, /Asia\/Ho_Chi_Minh/);
  assert.match(cronSql, /cron\.schedule\(/);
  assert.match(cronSql, /IF EXISTS \(SELECT 1 FROM pg_extension WHERE extname = 'pg_cron'\)/);
});

test('Supabase seed.sql is idempotent and aligns with core package & voucher seeds', () => {
  const seedSql = fs.readFileSync(path.join(ROOT, 'supabase/seed.sql'), 'utf8');
  assert.match(seedSql, /INSERT INTO public\.goitap/);
  assert.match(seedSql, /INSERT INTO public\.goitapthoihan/);
  assert.match(seedSql, /INSERT INTO public\.quyenloigoitap/);
  assert.match(seedSql, /'NEONGYM2026'/);
  assert.match(seedSql, /ON CONFLICT \("GoiTapID", "SoThang"\) DO UPDATE/);
  assert.match(seedSql, /ON CONFLICT \("GoiTapID", "MaQuyenLoi"\) DO UPDATE/);
  assert.match(seedSql, /ON CONFLICT \("MaKhuyenMai"\) DO UPDATE/);
});

test('ETL MIGRATION_TABLES matches all 36 CSDL tables in valid topological FK order', () => {
  const csdl = fs.readFileSync(path.join(ROOT, 'CSDL.sql'), 'utf8');
  const pgSchema = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/202612170001_initial_schema.sql'),
    'utf8'
  );

  const mysqlTables = extractMysqlTablesAndColumns(csdl);
  const pgTables = extractPostgresTablesAndColumns(pgSchema);

  assert.equal(etl.MIGRATION_TABLES.length, 36);
  assert.equal(etl.validateTableOrder(etl.MIGRATION_TABLES), true);

  for (const spec of etl.MIGRATION_TABLES) {
    assert.ok(mysqlTables.has(spec.table), `Unexpected table in ETL: ${spec.table}`);
    const pgCols = pgTables.get(spec.table).columns;
    for (const col of spec.columns) {
      assert.ok(pgCols.includes(col), `ETL column "${col}" not in Postgres table "${spec.table}"`);
    }
    for (const mysqlCol of mysqlTables.get(spec.table).columns) {
      assert.ok(spec.columns.includes(mysqlCol), `MySQL column "${mysqlCol}" missing in ETL spec for "${spec.table}"`);
    }
  }
});

test('ETL row normalization, upsert SQL generation, and sequence reset work accurately', () => {
  const cfgSpec = etl.MIGRATION_TABLES.find((t) => t.table === 'cauhinhcheckin');
  const normalizedCfg = etl.normalizeRow(cfgSpec, {
    ConfigID: 1,
    FaceMode: 'FACE_VERIFY',
    QrEnabled: 1,
    SimilarityThreshold: '70.00',
    DistanceThreshold: '0.5500',
    AutoCapture: 0,
    RequiredStableHits: 2,
    CooldownSeconds: 5,
    UpdatedAt: '2026-12-17 09:00:00',
  });
  assert.equal(normalizedCfg.QrEnabled, true);
  assert.equal(normalizedCfg.AutoCapture, false);
  assert.equal(normalizedCfg.UpdatedAt, '2026-12-17T09:00:00+07:00');

  const notifSpec = etl.MIGRATION_TABLES.find((t) => t.table === 'thongbao');
  const normalizedNotif = etl.normalizeRow(notifSpec, {
    ThongBaoID: 9,
    TaiKhoanID: 2,
    Loai: 'ORDER_STATUS',
    DanhMuc: 'TRANSACTION',
    TieuDe: 'Test',
    NoiDung: 'Body',
    DoUuTien: 'NORMAL',
    ActionType: 'ORDER',
    ActionPayload: '{"DonHangID":12}',
    NgayTao: '2026-12-17 08:30:00',
    NgayDoc: null,
  });
  assert.deepEqual(normalizedNotif.ActionPayload, { DonHangID: 12 });
  assert.equal(normalizedNotif.NgayDoc, null);

  const stmt = etl.buildUpsertStatement(notifSpec, [normalizedNotif]);
  assert.match(stmt.sql, /INSERT INTO public\.thongbao \("ThongBaoID"/);
  assert.match(stmt.sql, /OVERRIDING SYSTEM VALUE/);
  assert.match(stmt.sql, /ON CONFLICT \("ThongBaoID"\) DO UPDATE SET/);
  assert.equal(stmt.values.length, notifSpec.columns.length);

  const seqSql = etl.buildSequenceResetSql(notifSpec);
  assert.match(seqSql, /pg_get_serial_sequence\('public\.thongbao', 'ThongBaoID'\)/);
  assert.equal(etl.buildSequenceResetSql(cfgSpec), null);
});

test('ETL migrateDatabase processes subset cleanly, resets sequences, and detects row mismatches', async () => {
  const executed = [];
  const fakeMysql = {
    async query(sql) {
      if (sql.includes('information_schema.TABLES')) {
        return [[{ TABLE_NAME: 'taikhoan' }, { TABLE_NAME: 'kho' }]];
      }
      if (sql.startsWith('SELECT COUNT(*) AS cnt FROM `taikhoan`')) return [[{ cnt: 1 }]];
      if (sql.startsWith('SELECT COUNT(*) AS cnt FROM `kho`')) return [[{ cnt: 1 }]];
      if (sql.startsWith('SELECT * FROM `taikhoan`')) {
        return [[{
          TaiKhoanID: 5, Email: 'a@test.vn', MatKhau: 'hash',
          VaiTro: 'ADMIN', TrangThai: 'ACTIVE', NgayTao: '2026-12-17 07:00:00',
        }]];
      }
      if (sql.startsWith('SELECT * FROM `kho`')) {
        return [[{ KhoID: 2, TenKho: 'Kho A', DiaChi: null, MoTa: null, TrangThai: 'ACTIVE' }]];
      }
      return [[]];
    },
  };

  let pgCountOverride = 1;
  const fakePg = {
    async query(text, params = []) {
      executed.push({ text, params });
      if (text.startsWith('SELECT COUNT(*)')) return [{ cnt: pgCountOverride }];
      return [];
    },
    async begin(fn) {
      return fn({
        async query(text, params = []) {
          executed.push({ text, params });
          return [];
        },
      });
    },
  };

  const silent = { log() {}, error() {} };
  const okRun = await etl.migrateDatabase({
    mysqlConn: fakeMysql,
    pgClient: fakePg,
    databaseName: 'gym_management',
    options: { onlyTables: new Set(['taikhoan', 'kho']) },
    logger: silent,
  });

  assert.equal(okRun.mismatches, 0);
  assert.ok(executed.some((q) => q.text.includes('INSERT INTO public.taikhoan')));
  assert.ok(executed.some((q) => q.text.includes("pg_get_serial_sequence('public.taikhoan', 'TaiKhoanID')")));

  pgCountOverride = 0;
  const mismatchRun = await etl.migrateDatabase({
    mysqlConn: fakeMysql,
    pgClient: fakePg,
    databaseName: 'gym_management',
    options: { onlyTables: new Set(['taikhoan', 'kho']), verifyOnly: true },
    logger: silent,
  });
  assert.equal(mismatchRun.mismatches, 2);
});

test('ETL resolvePostgresClient unwraps real ESM default export of postgres package cleanly', async () => {
  const client = etl.resolvePostgresClient(
    'postgresql://postgres.ref:pw@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres'
  );
  assert.equal(typeof client.query, 'function');
  assert.equal(typeof client.begin, 'function');
  assert.equal(client.options.prepare, false);
  assert.equal(client.options.ssl, 'require');
  await client.close();
});
