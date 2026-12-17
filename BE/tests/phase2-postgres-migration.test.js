const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  quoteIdent,
  tableName,
  buildInsert,
  buildUpdate,
  buildUpsert,
  pgDayExpr,
} = require("../common/sql-helpers");
const { sendDbError } = require("../common/controller-helpers");

test("sql-helpers safely quote identifiers, lowercase tables, and build parameterized queries", () => {
  assert.equal(quoteIdent("TaiKhoanID"), '"TaiKhoanID"');
  assert.throws(() => quoteIdent("TaiKhoanID; DROP TABLE taikhoan"));
  assert.throws(() => tableName("hoivien-test"));
  assert.equal(tableName("GoiTapThoiHan"), "goitapthoihan");
  assert.equal(pgDayExpr("NOW()"), "((NOW()) AT TIME ZONE 'Asia/Ho_Chi_Minh')::date");

  const ins = buildInsert(
    "TaiKhoan",
    { Email: "a@b.com", MatKhau: "hash", Optional: undefined, Count: 0, Active: false },
    { returning: "TaiKhoanID" },
  );
  assert.equal(
    ins.text,
    'INSERT INTO taikhoan ("Email", "MatKhau", "Count", "Active") VALUES ($1, $2, $3, $4) RETURNING "TaiKhoanID"',
  );
  assert.deepEqual(ins.values, ["a@b.com", "hash", 0, false]);

  const emptyIns = buildInsert("giohang", {}, { returning: "GioHangID" });
  assert.equal(emptyIns.text, 'INSERT INTO giohang DEFAULT VALUES RETURNING "GioHangID"');
  assert.deepEqual(emptyIns.values, []);

  const upd = buildUpdate("donhang", { TrangThai: "CONFIRMED", GhiChu: null }, ["DonHangID", "HoiVienID"], [10, 5]);
  assert.equal(
    upd.text,
    'UPDATE donhang SET "TrangThai" = $1, "GhiChu" = $2 WHERE "DonHangID" = $3 AND "HoiVienID" = $4',
  );
  assert.deepEqual(upd.values, ["CONFIRMED", null, 10, 5]);
  assert.throws(() => buildUpdate("donhang", { a: undefined }, "DonHangID", 1));

  const ups = buildUpsert(
    "tonkho",
    { KhoID: 1, SanPhamID: 2, SoLuongTon: 5 },
    ["KhoID", "SanPhamID"],
    { SoLuongTon: 5 },
  );
  assert.equal(
    ups.text,
    'INSERT INTO tonkho ("KhoID", "SanPhamID", "SoLuongTon") VALUES ($1, $2, $3) ON CONFLICT ("KhoID", "SanPhamID") DO UPDATE SET "SoLuongTon" = EXCLUDED."SoLuongTon"',
  );
  assert.deepEqual(ups.values, [1, 2, 5]);

  const doNothing = buildUpsert("demkhachngay", { Ngay: "2026-12-17", SoKhachRa: 0 }, "Ngay", {});
  assert.match(doNothing.text, /ON CONFLICT \("Ngay"\) DO NOTHING$/);
});

test("db adapter handles pooler detection, local SSL, RETURNING insertId, and reserved transactions", async () => {
  const dbPath = require.resolve("../common/db");
  const pgPath = require.resolve("postgres");
  const prevDbCache = require.cache[dbPath];
  const prevPgCache = require.cache[pgPath];
  const prevUrl = process.env.SUPABASE_DB_URL;

  const events = [];
  let createdOpts = null;
  const mockSql = Object.assign(
    {
      async unsafe(sql, values = []) {
        events.push({ kind: "unsafe", sql, values });
        if (sql.includes("RETURNING")) {
          const rows = [{ GoiTapID: 77 }];
          rows.count = 1;
          return rows;
        }
        const rows = [];
        rows.count = sql.startsWith("UPDATE") ? 2 : 0;
        return rows;
      },
      async reserve() {
        return {
          async unsafe(sql, values = []) {
            events.push({ kind: "reserved", sql, values });
            if (sql.startsWith("INSERT")) {
              const rows = [{ DonHangID: 99 }];
              rows.count = 1;
              return rows;
            }
            const rows = [{ ok: 1 }];
            rows.count = 1;
            return rows;
          },
          release() {
            events.push({ kind: "release" });
          },
        };
      },
      async end() {
        events.push({ kind: "end" });
      },
    },
  );

  try {
    delete require.cache[dbPath];
    require.cache[pgPath] = {
      id: pgPath,
      filename: pgPath,
      loaded: true,
      exports: (_url, opts) => {
        createdOpts = opts;
        return mockSql;
      },
    };
    process.env.SUPABASE_DB_URL = "postgresql://postgres.abc:secret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres";

    const db = require("../common/db");
    assert.equal(db.usesTransactionPooler("postgresql://u:p@aws-0.pooler.supabase.com:6543/postgres"), true);
    assert.equal(db.usesTransactionPooler("postgresql://u:p@db.abc.supabase.co:5432/postgres"), false);
    assert.equal(db.isLocalConnection("postgresql://postgres:pw@127.0.0.1:54322/postgres"), true);
    assert.equal(db.isLocalConnection(process.env.SUPABASE_DB_URL), false);
    assert.equal(createdOpts.prepare, false);
    assert.equal(createdOpts.ssl, "require");

    const [insRows, insMeta] = await db.promise().query('INSERT INTO goitap ("TenGoi") VALUES ($1) RETURNING "GoiTapID"', ["VIP"]);
    assert.equal(insRows[0].GoiTapID, 77);
    assert.equal(insRows.insertId, 77);
    assert.equal(insMeta.insertId, 77);
    assert.equal(insRows.affectedRows, 1);

    const conn = await db.promise().getConnection();
    await conn.beginTransaction();
    const [txRows] = await conn.query('INSERT INTO donhang ("HoiVienID") VALUES ($1) RETURNING "DonHangID"', [3]);
    assert.equal(txRows.insertId, 99);
    await conn.commit();
    conn.release();

    await new Promise((resolve, reject) => {
      db.getConnection(async (err, cbConn) => {
        if (err) return reject(err);
        try {
          const q = cbConn.promise();
          await q.beginTransaction();
          const [rows] = await q.query('SELECT 1 AS ok');
          assert.equal(rows[0].ok, 1);
          await q.rollback();
          cbConn.release();
          resolve();
        } catch (txErr) {
          reject(txErr);
        }
      });
    });

    assert.ok(events.some((e) => e.sql === "BEGIN"));
    assert.ok(events.some((e) => e.sql === "COMMIT"));
    assert.ok(events.some((e) => e.sql === "ROLLBACK"));
    assert.ok(events.some((e) => e.kind === "release"));

    await new Promise((resolve) => db.end(resolve));
    assert.ok(events.some((e) => e.kind === "end"));

    // Verify db.js also unwraps ESM namespace default export from real postgres@4.x package
    delete require.cache[dbPath];
    require.cache[pgPath] = {
      id: pgPath,
      filename: pgPath,
      loaded: true,
      exports: {
        __esModule: true,
        default: (_url, opts) => {
          createdOpts = opts;
          return mockSql;
        },
      },
    };
    const dbFromEsmNamespace = require("../common/db");
    const [nsRows] = await dbFromEsmNamespace.promise().query('INSERT INTO goitap ("TenGoi") VALUES ($1) RETURNING "GoiTapID"', ["VIP"]);
    assert.equal(nsRows.insertId, 77);
    await new Promise((resolve) => dbFromEsmNamespace.end(resolve));

    delete require.cache[pgPath];
    const realPg = require("postgres");
    assert.equal(typeof (typeof realPg === "function" ? realPg : realPg?.default), "function");
  } finally {
    delete require.cache[dbPath];
    if (prevDbCache) require.cache[dbPath] = prevDbCache;
    if (prevPgCache) require.cache[pgPath] = prevPgCache;
    else delete require.cache[pgPath];
    if (prevUrl === undefined) delete process.env.SUPABASE_DB_URL;
    else process.env.SUPABASE_DB_URL = prevUrl;
  }
});

test("sendDbError maps PostgreSQL SQLSTATE error codes accurately", () => {
  const mkRes = (method = "POST") => ({
    req: { method },
    statusCode: 200,
    body: null,
    status(c) {
      this.statusCode = c;
      return this;
    },
    json(b) {
      this.body = b;
      return this;
    },
  });

  const dup = mkRes("POST");
  sendDbError(dup, { code: "23505" }, "fail");
  assert.equal(dup.statusCode, 409);
  assert.equal(dup.body.code, "DUPLICATE_ENTRY");

  const refDel = mkRes("DELETE");
  sendDbError(refDel, { code: "23503", detail: 'Key (id)=(1) is still referenced from table "donhang".' }, "fail");
  assert.equal(refDel.statusCode, 409);
  assert.equal(refDel.body.code, "REFERENCED_RECORD");

  const refIns = mkRes("POST");
  sendDbError(refIns, { code: "23503", detail: 'Key (id)=(999) is not present in table "goitap".' }, "fail");
  assert.equal(refIns.statusCode, 400);
  assert.equal(refIns.body.code, "INVALID_REFERENCE");
});

test("BE runtime files contain zero mysql2 imports or MySQL-specific SQL constructs", () => {
  const beRoot = path.resolve(__dirname, "..");
  const dirs = ["common", "controllers", "middleware", "models", "routes", "services"];
  const files = [path.join(beRoot, "app.js")];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".js")) files.push(full);
    }
  };
  for (const dir of dirs) walk(path.join(beRoot, dir));

  const forbidden = [
    /require\(['"]mysql2/,
    /\bCURDATE\s*\(/i,
    /\bDATE_FORMAT\s*\(/i,
    /\bTIME_FORMAT\s*\(/i,
    /\bDATE_ADD\s*\(/i,
    /\bDATE_SUB\s*\(/i,
    /\bTIMESTAMPDIFF\s*\(/i,
    /\bMAKETIME\s*\(/i,
    /\bGROUP_CONCAT\s*\(/i,
    /\bFROM_UNIXTIME\s*\(/i,
    /ON DUPLICATE KEY UPDATE/i,
    /\bINSERT IGNORE\b/i,
    /\bSET\s+\?/,
    /\bVALUES\s+\?/,
    /\bIN\s*\(\?\)/,
  ];

  const violations = [];
  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    const rel = path.relative(beRoot, file);
    for (const pattern of forbidden) {
      if (pattern.test(content)) {
        violations.push(`${rel}: matched ${pattern}`);
      }
    }
    if (/`\s*(?:SELECT|INSERT|UPDATE|DELETE)\b[^`]*`[A-Za-z_][A-Za-z0-9_]*`/.test(content)) {
      violations.push(`${rel}: contains SQL backtick identifiers`);
    }
  }

  assert.deepEqual(violations, []);
});
