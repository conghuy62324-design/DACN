import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readMealSwap} from '../agent/adaptivePlanEdit.js';
import type {GeneratedItinerary} from '../services/tourPlannerService.js';

const plan={days:[{activities:[]},{activities:[]}]} as unknown as GeneratedItinerary;

test('meal swap reads day, slot and dish with Vietnamese diacritics kept',()=>{
  assert.deepEqual(readMealSwap('ngày 1 đổi quán ăn tối sang quán khác đi, mình muốn ăn ốc',plan),{dayNumber:1,slot:'dinner',dish:'ốc'});
  assert.deepEqual(readMealSwap('đổi quán ăn trưa ngày 2, muốn ăn mì quảng',plan),{dayNumber:2,slot:'lunch',dish:'mì quảng'});
  assert.deepEqual(readMealSwap('thay quán ăn trưa ngày hai',plan),{dayNumber:2,slot:'lunch',dish:undefined});
});

test('meal swap asks instead of guessing when slot or day is missing',()=>{
  assert.match(readMealSwap('đổi quán ăn đi',plan)!.question!,/trưa hay bữa tối/);
  assert.match(readMealSwap('đổi quán ăn tối',plan)!.question!,/ngày mấy/);
  assert.match(readMealSwap('đổi quán ăn tối ngày 5',plan)!.question!,/ngày mấy/);
});

test('meal swap ignores searches, hotels and shown-list picks',()=>{
  assert.equal(readMealSwap('tìm quán ăn tối ngon ở đà nẵng',plan),undefined);
  assert.equal(readMealSwap('đổi khách sạn ngày 1',plan),undefined);
  assert.equal(readMealSwap('đổi sang nhà hàng số 2',plan),undefined);
  assert.equal(readMealSwap('tôi muốn đổi ngày đi',plan),undefined);
});
