import test from 'node:test';
import assert from 'node:assert/strict';
import { coordinatesValid, coordinateInputValid, mapUrls } from '../src/features/locations/mapData.ts';
test('map links require a complete finite coordinate pair and preserve valid zero coordinates', () => {
  for (const [latitude, longitude] of [[null, null], [null, 0], [0, null], [NaN, 1], [1, Infinity], [91, 0], [0, -181]] as const) {
    assert.equal(coordinatesValid(latitude, longitude), false);
    assert.equal(mapUrls({ latitude, longitude }), null);
  }
  assert.equal(coordinatesValid(0, 0), true);
  const urls = mapUrls({ latitude: -90, longitude: 180 })!;
  const embed = new URL(urls.embed);
  assert.equal(embed.origin, 'https://www.openstreetmap.org');
  assert.equal(embed.searchParams.get('marker'), '-90,180');
  assert.equal(embed.searchParams.get('bbox'), '179.97,-90,180,-89.98');
  assert.equal(new URL(urls.external).origin, embed.origin);
});
test('optional coordinate fields accept neither partial pairs nor out of range values', () => {
  for (const pair of [['', ''], ['0', '0'], ['-34.5', '-58.5'], ['90', '-180']]) assert.equal(coordinateInputValid(...pair as [string, string]), true);
  for (const pair of [['', '0'], ['0', ''], ['abc', '1'], ['91', '1'], ['1', '-181']]) assert.equal(coordinateInputValid(...pair as [string, string]), false);
});
