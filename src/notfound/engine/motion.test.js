import { Motion, toScreenAxes } from './motion';

const moveTo = (x, y) => {
  Object.defineProperty(window, 'screenX', { value: x, configurable: true });
  Object.defineProperty(window, 'screenY', { value: y, configurable: true });
};

test('dragging the window right throws the water left', () => {
  let total = 0;
  const motion = new Motion((dx) => { total += dx; });
  moveTo(100, 100);
  motion.watchWindow(1 / 60, 0.01);
  for (let i = 1; i < 6; i++) {
    moveTo(100 + i * 30, 100);
    motion.watchWindow(1 / 60, 0.01);
  }
  expect(total).toBeLessThan(-1);
});

test('ignores the window being snapped across the screen', () => {
  let kicks = 0;
  const motion = new Motion(() => { kicks += 1; });
  moveTo(0, 0);
  motion.watchWindow(1 / 60, 0.01);
  moveTo(1200, 0);
  motion.watchWindow(1 / 60, 0.01);
  expect(kicks).toBe(0);
});

test('follows the phone when it is turned to landscape', () => {
  expect(toScreenAxes(1, 2, 0)).toEqual([1, 2]);
  expect(toScreenAxes(1, 2, 90)).toEqual([-2, 1]);
  expect(toScreenAxes(1, 2, 270)).toEqual([2, -1]);
});
