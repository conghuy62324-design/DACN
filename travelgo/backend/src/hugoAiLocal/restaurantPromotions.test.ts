import assert from 'node:assert/strict';
import { parseRestaurantPromotion as parse } from './restaurantPromotions.js';
const v = { placeId:'a4d73a64-f6bb-48a9-9c8d-ecbc8aaaabbb', title:' Ưu đãi ', percentOff:20, minSpendVnd:100000, startsAt:'2026-12-20T00:00:00+07:00', endsAt:'2026-12-21T00:00:00+07:00' };
assert.equal(parse(v).title,'Ưu đãi');
for (const x of [{percentOff:0},{percentOff:101},{percentOff:1.001},{minSpendVnd:-1},{minSpendVnd:0.5},{startsAt:'2026-12-20T00:00:00'},{endsAt:v.startsAt},{placeId:'bad'},{title:'  '}]) assert.throws(() => parse({...v,...x}));
assert.equal(parse({...v,minSpendVnd:null}).min,null);
console.log('T023 promotion validation: 11 assertions passed');
