import { Water } from './water';

const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

test('keeps its volume and stays finite when shaken hard', () => {
  const water = new Water(16, 4);
  for (let i = 0; i < 1200; i++) {
    if (i % 20 === 0) water.kick(i % 40 ? 7 : -7);
    water.step(1 / 60, Math.sin(i) * 12, 9.8);
  }
  expect([...water.h].every((v) => Number.isFinite(v) && v > 0)).toBe(true);
  expect(mean([...water.h])).toBeGreaterThan(3.3);
  expect(mean([...water.h])).toBeLessThan(4.7);
});

test('piles up on the side it is pushed towards, then settles flat', () => {
  const water = new Water(16, 4);
  for (let i = 0; i < 600; i++) water.step(1 / 60, 2, 9.8);
  expect(water.heightAt(7)).toBeGreaterThan(water.heightAt(-7) + 1);
  for (let i = 0; i < 1800; i++) water.step(1 / 60, 0, 9.8);
  expect(Math.abs(water.heightAt(7) - water.heightAt(-7))).toBeLessThan(0.05);
});

test('does not slosh while frozen', () => {
  const water = new Water(5, 4);
  for (let i = 0; i < 120; i++) water.step(1 / 60, 8, 9.8, 1);
  expect(Math.abs(water.heightAt(2) - water.heightAt(-2))).toBeLessThan(0.02);
});

test('follows the water level control', () => {
  const water = new Water(16, 4);
  water.level = 6;
  for (let i = 0; i < 600; i++) water.step(1 / 60, 0, 9.8);
  expect(mean([...water.h])).toBeCloseTo(6, 1);
});
