import assert from 'node:assert/strict';
import { PROVINCES } from '../geography/vietnam.js';
import { currentAddress, currentProvince } from '../utils/currentAddress.js';
import { tileId } from '../routes/mapTilesRoutes.js';

assert.equal(PROVINCES.length, 34);
assert.equal(PROVINCES.flatMap((p) => p.legacyNames ?? []).length, 30); // 29 tỉnh nhập vào tỉnh khác, cộng tên cũ Thừa Thiên Huế
for (const [old, now] of [['Kiên Giang', 'An Giang'], ['Bình Định', 'Gia Lai'], ['Quảng Nam', 'Đà Nẵng'], ['Thừa Thiên Huế', 'Huế'], ['Bà Rịa - Vũng Tàu', 'Hồ Chí Minh'],
  ['Thành phố Hồ Chí Minh', 'Hồ Chí Minh'], ['Ninh Thuận', 'Khánh Hòa'], ['Lâm Đồng', 'Lâm Đồng'], ['Nơi lạ', 'Nơi lạ']]) assert.equal(currentProvince(old), now);
assert.equal(currentAddress('Phường Minh An, Hội An, Quảng Nam'), 'Phường Minh An, Hội An, Đà Nẵng');
assert.equal(currentAddress('5 Lê Lợi, Huế, Thừa Thiên Huế'), '5 Lê Lợi, Huế');
assert.equal(currentAddress('Bãi Dài, Thành phố Phú Quốc, Tỉnh Kiên Giang'), 'Bãi Dài, Đặc khu Phú Quốc, An Giang');
assert.equal(currentAddress('Bình Định, Phường 1, Đà Lạt, Lâm Đồng'), 'Bình Định, Phường 1, Đà Lạt, Lâm Đồng');
assert.equal(currentAddress('12 Nguyễn Phúc Chu, Phường Minh An, Thành phố Hội An, Hội An'), '12 Nguyễn Phúc Chu, Phường Minh An, Hội An');
assert.equal(currentAddress('Phường 1, Thành phố Đà Lạt'), 'Phường 1, Đà Lạt');
const once = currentAddress('Kỳ Co, Quy Nhơn, Bình Định, Việt Nam');
assert.equal(once, 'Kỳ Co, Quy Nhơn, Gia Lai, Việt Nam');
assert.equal(currentAddress(once), once);
assert.deepEqual([tileId(0, 0, 0), tileId(1, 0, 0), tileId(1, 0, 1), tileId(1, 1, 1), tileId(1, 1, 0), tileId(2, 0, 0)], [0, 1, 2, 3, 4, 5]);
console.log(JSON.stringify({ suite: 'current-address', passed: true, database: 'NOT USED' }));
