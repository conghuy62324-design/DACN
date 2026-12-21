const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

// Chỉ tải các hàm thuần, không khởi tạo Express hoặc kết nối cơ sở dữ liệu.
const source = fs.readFileSync(__dirname + '/feedback.ts', 'utf8');
const start = source.indexOf('export function redact(');
const end = source.indexOf('const SESSION_RE', start);
assert.ok(start >= 0 && end > start);
const compiled = ts.transpileModule("const MASK = '[đã ẩn]';\n" + source.slice(start, end), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const context = { exports: {} };
vm.runInNewContext(compiled, context);
const { redact, safeLogText, safeParams } = context.exports;
assert.equal(redact('contact: demo@example.invalid'), 'contact: [đã ẩn]');
assert.equal(redact('tel 0912 345 678'), 'tel [đã ẩn]');
assert.equal(safeLogText('Tôi bị khó thở', 100), null);
assert.equal(safeLogText('16.0544, 108.2022', 100), null);
assert.equal(safeLogText('Khách sạn ở Huế', 100), 'Khách sạn ở Huế');
assert.equal(JSON.stringify(safeParams({ category: 'hotel', phone: '0912345678', location: { lat: 1, lon: 2 } })), '{"category":"hotel"}');
assert.equal(safeParams({ category: 'free text' }), null);

assert.equal(safeLogText('Tôi muốn tìm quán ăn ở đâu?', 100), 'Tôi muốn tìm quán ăn ở đâu?');
assert.equal(safeLogText('Tôi đau bụng', 100), null);
assert.equal(safeLogText('My phone is private', 100), null);
console.log('Privacy checks passed');
