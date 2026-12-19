import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Logo } from './Logo';

describe('Penrose branding', () => {
  it('uses the same SVG for the logo and the browser favicon', () => {
    const logo = readFileSync(new URL('../../public/logo.svg', import.meta.url), 'utf8');
    const favicon = readFileSync(new URL('../../public/favicon.svg', import.meta.url), 'utf8');
    expect(logo).toContain('<svg');
    expect(favicon).toBe(logo);
  });

  it('renders the shared accessible logo at the requested sizes', () => {
    for (const [size, idPrefix] of [[128, 'login'], [92, 'side']] as const) {
      const html = renderToStaticMarkup(createElement(Logo, { size, idPrefix }));
      expect(html).toContain('src="/logo.svg"');
      expect(html).toContain('alt="Penrose BloodlinkMw logo"');
      expect(html).toContain(`width="${size}"`);
      expect(html).toContain(`height="${size}"`);
    }
  });
});
