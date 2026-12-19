// Sao chép thẻ sơ cứu đã kiểm duyệt từ app AI sang public/so-cuu/<ngôn ngữ>/<ma>.json (+ index.json) để xem offline.
// Chạy: node scripts/sync-so-cuu.mjs [thư-mục-nguồn]   (mặc định C:\HUGO-AI\app\data\so_cuu hoặc biến HUGO_SO_CUU_DIR)
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(process.argv[2] || process.env.HUGO_SO_CUU_DIR || 'C:/HUGO-AI/app/data/so_cuu');
const out = resolve(here, '../public/so-cuu');
const LANGS = ['en', 'ko', 'zh', 'ja'];
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const KEEP = ['ma', 'ten', 'muc_do', 'goi_115', 'dau_hieu', 'cac_buoc', 'khong_lam', 'khi_nao_goi_115', 'nguon'];

if (!existsSync(src)) { console.error('Không thấy thư mục nguồn:', src); process.exit(1); }
const files = readdirSync(src).filter(f => f.endsWith('.json')).sort();
rmSync(out, { recursive: true, force: true });
const codes = files.map(f => f.replace(/\.json$/, ''));
const base = new Map(files.map(f => [f.replace(/\.json$/, ''), read(join(src, f))]));
const pick = card => Object.fromEntries(KEEP.filter(k => card[k] !== undefined).map(k => [k, card[k]]));

const langs = ['vi', ...LANGS.filter(l => existsSync(join(src, '_dich', l)))];
for (const lang of langs) {
  const dir = join(out, lang);
  mkdirSync(dir, { recursive: true });
  const index = [];
  for (const ma of codes) {
    const vi = base.get(ma);
    const tr = lang === 'vi' ? {} : (existsSync(join(src, '_dich', lang, `${ma}.json`)) ? read(join(src, '_dich', lang, `${ma}.json`)) : {});
    const card = pick({ ...vi, ...tr, ma, muc_do: vi.muc_do, nguon: tr.nguon ?? vi.nguon });
    writeFileSync(join(dir, `${ma}.json`), JSON.stringify(card));
    index.push({ ma, ten: card.ten, muc_do: card.muc_do });
  }
  writeFileSync(join(dir, 'index.json'), JSON.stringify(index));
}
writeFileSync(join(out, 'index.json'), JSON.stringify({ langs, ma: codes }));
console.log(`Đã sao chép ${codes.length} thẻ x ${langs.length} ngôn ngữ vào ${out}`);
