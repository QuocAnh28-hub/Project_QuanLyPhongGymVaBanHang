#!/usr/bin/env node
const fs = require('node:fs/promises');
const path = require('node:path');

const BE_DIR = path.resolve(__dirname, '../../BE');
const dotenv = require(require.resolve('dotenv', { paths: [BE_DIR, __dirname] }));
dotenv.config({ path: path.join(BE_DIR, '.env') });

const {
  UPLOADS_ROOT,
  EXT_TO_MIME,
  isValidImageBuffer,
  uploadImageObject,
  resolveStorageProvider,
  resolveCloudPublicBase,
} = require('../../BE/common/cloud-storage');

const UPLOAD_FOLDERS = ['pt', 'members', 'products', 'equipment'];
const DB_IMAGE_TARGETS = [
  { table: 'pt', column: 'AnhDaiDien' },
  { table: 'hoivien', column: 'AnhDaiDien' },
  { table: 'hoivienkhuonmat', column: 'AnhNguon' },
  { table: 'sanpham', column: 'HinhAnh' },
  { table: 'maytap', column: 'HinhAnh' },
];

async function collectUploadFiles(uploadsRoot = UPLOADS_ROOT, folders = UPLOAD_FOLDERS) {
  const files = [];
  const skipped = [];
  for (const folder of folders) {
    const dirPath = path.join(uploadsRoot, folder);
    let entries = [];
    try {
      entries = await fs.readdir(dirPath, { withFileTypes: true });
    } catch (err) {
      if (err?.code === 'ENOENT') continue;
      throw err;
    }
    for (const entry of entries) {
      if (!entry.isFile() || entry.name.startsWith('.')) continue;
      const ext = path.extname(entry.name).toLowerCase();
      const contentType = EXT_TO_MIME[ext];
      const fullPath = path.join(dirPath, entry.name);
      if (!contentType) {
        skipped.push({ folder, filename: entry.name, reason: 'UNSUPPORTED_EXT' });
        continue;
      }
      const buffer = await fs.readFile(fullPath);
      if (!isValidImageBuffer(buffer, contentType)) {
        skipped.push({ folder, filename: entry.name, reason: 'INVALID_MAGIC_BYTES' });
        continue;
      }
      files.push({
        folder,
        filename: entry.name,
        key: `${folder}/${entry.name}`,
        legacyPath: `/uploads/${folder}/${entry.name}`,
        contentType,
        sizeBytes: buffer.length,
        buffer,
      });
    }
  }
  files.sort((a, b) => a.key.localeCompare(b.key));
  return { files, skipped };
}

async function rewriteDatabaseImageUrls(sqlClient, mappings) {
  if (!Array.isArray(mappings) || !mappings.length) {
    return { updatedRows: 0, byTable: {} };
  }
  for (const { targetUrl, legacyPath } of mappings) {
    if (String(targetUrl || '').length > 255) {
      throw new Error(`URL ảnh vượt quá giới hạn VARCHAR(255) cho ${legacyPath}: ${targetUrl}`);
    }
  }
  const byTable = {};
  let updatedRows = 0;

  await sqlClient.begin(async (tx) => {
    for (const { table, column } of DB_IMAGE_TARGETS) {
      let count = 0;
      for (const { legacyPath, targetUrl } of mappings) {
        const result = await tx.unsafe(
          `UPDATE ${table} SET "${column}" = $1 WHERE "${column}" = $2`,
          [targetUrl, legacyPath],
        );
        count += Number(result?.count ?? result?.length ?? 0);
      }
      byTable[`${table}.${column}`] = count;
      updatedRows += count;
    }
  });

  return { updatedRows, byTable };
}

function connectPostgres(dbUrl) {
  const pgExport = require(require.resolve('postgres', { paths: [BE_DIR, __dirname] }));
  const postgres = typeof pgExport === 'function' ? pgExport : pgExport?.default;
  if (typeof postgres !== 'function') {
    throw new TypeError('Driver "postgres" không export hàm khởi tạo kết nối hợp lệ.');
  }
  const local = /@(?:localhost|127\.0\.0\.1|host\.docker\.internal)(?::\d+)?\//i.test(dbUrl);
  const pooled = /:6543(?:\/|\?|$)|pooler\.supabase\.com/i.test(dbUrl);
  return postgres(dbUrl, {
    max: 3,
    prepare: !pooled,
    ssl: local ? false : 'require',
  });
}

async function migrateUploadsToCloud({
  uploadsRoot = UPLOADS_ROOT,
  dryRun = false,
  rewriteDbUrls = false,
  env = process.env,
  fetchImpl = fetch,
  sqlClient = null,
} = {}) {
  const provider = resolveStorageProvider(env);
  if (!dryRun && provider === 'local') {
    throw new Error('Chưa cấu hình R2 hoặc Supabase Storage trong BE/.env (hoặc thêm --dry-run để xem danh sách file).');
  }

  const { files, skipped } = await collectUploadFiles(uploadsRoot);
  const publicBase = resolveCloudPublicBase(env);
  const mappings = [];
  const uploaded = [];

  for (const file of files) {
    if (dryRun) {
      const previewUrl = publicBase ? `${publicBase}/${file.key}` : file.legacyPath;
      mappings.push({ legacyPath: file.legacyPath, targetUrl: previewUrl });
      uploaded.push({ key: file.key, sizeBytes: file.sizeBytes, url: previewUrl, storage: provider, dryRun: true });
      continue;
    }

    const result = await uploadImageObject(
      { folder: file.folder, filename: file.filename, buffer: file.buffer, contentType: file.contentType },
      { env, fetchImpl, uploadsRoot },
    );
    mappings.push({ legacyPath: file.legacyPath, targetUrl: result.url });
    uploaded.push({ key: file.key, sizeBytes: file.sizeBytes, url: result.url, storage: result.storage, dryRun: false });
  }

  let dbSummary = null;
  if (rewriteDbUrls && !dryRun && mappings.length) {
    const dbUrl = String(env.SUPABASE_DB_URL || env.DATABASE_URL || '').trim();
    if (!sqlClient && !dbUrl) {
      throw new Error('Cần SUPABASE_DB_URL (hoặc DATABASE_URL) khi bật --rewrite-db-urls.');
    }
    const ownClient = !sqlClient;
    const client = sqlClient || connectPostgres(dbUrl);
    try {
      dbSummary = await rewriteDatabaseImageUrls(client, mappings);
    } finally {
      if (ownClient) await client.end({ timeout: 5 });
    }
  }

  return {
    provider,
    dryRun,
    scanned: files.length + skipped.length,
    validCount: files.length,
    skipped,
    uploadedCount: uploaded.length,
    uploaded,
    mappings,
    dbSummary,
  };
}

if (require.main === module) {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has('--dry-run');
  const rewriteDbUrls = args.has('--rewrite-db-urls');

  migrateUploadsToCloud({ dryRun, rewriteDbUrls })
    .then((summary) => {
      console.log(
        JSON.stringify(
          {
            provider: summary.provider,
            dryRun: summary.dryRun,
            scanned: summary.scanned,
            validCount: summary.validCount,
            uploadedCount: summary.uploadedCount,
            skippedCount: summary.skipped.length,
            dbSummary: summary.dbSummary,
          },
          null,
          2,
        ),
      );
    })
    .catch((err) => {
      console.error('❌ Migration media thất bại:', err.message);
      process.exit(1);
    });
}

module.exports = {
  UPLOAD_FOLDERS,
  DB_IMAGE_TARGETS,
  collectUploadFiles,
  rewriteDatabaseImageUrls,
  connectPostgres,
  migrateUploadsToCloud,
};
