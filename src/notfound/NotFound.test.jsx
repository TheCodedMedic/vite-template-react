import { render, screen } from '@testing-library/react';
import NotFound from './NotFound';
import { isHome } from './route';

test('only the root path is home', () => {
  expect(isHome('/')).toBe(true);
  expect(isHome('/index.html')).toBe(true);
  expect(isHome('/missing')).toBe(false);
  expect(isHome('/404.html')).toBe(false);
  expect(isHome('/shop/', '/shop/')).toBe(true);
  expect(isHome('/shop', '/shop/')).toBe(true);
  expect(isHome('/shop/missing', '/shop/')).toBe(false);
});

test('still explains itself and links home without WebGL', async () => {
  render(<NotFound homeHref="/" />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('This page went overboard');
  expect(screen.getByRole('link', { name: 'Take me home' })).toHaveAttribute('href', '/');
  expect(await screen.findByText(/under the crab/)).toBeInTheDocument();
});
