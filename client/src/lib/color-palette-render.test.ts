import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ColorPalette } from '../components/ColorPalette.js';
import { buildPaletteView } from './results-view.js';

const view = buildPaletteView({
  dominantColors: [
    { hex: '#211926', role: 'deep charcoal base' },
    { hex: '#593C66', role: 'muted plum accent' },
  ],
  colorGrading: {
    shadows: 'cool',
    midtones: 'neutral',
    highlights: 'soft',
    contrast: 'moderate',
    blackLevels: 'lifted',
  },
});

test('palette renders HEX and labeled index as separate text nodes', () => {
  const markup = renderToStaticMarkup(createElement(ColorPalette, { view }));

  assert.deepEqual(
    [...markup.matchAll(/>(#[^<]+)<\/span>/g)].map((match) => match[1]),
    ['#211926', '#593C66'],
  );
  assert.match(markup, />Color 01<\/span>/);
  assert.match(markup, />Color 02<\/span>/);
  assert.doesNotMatch(markup, /#21192601/);
  assert.doesNotMatch(markup, /#593C6602/);
});
