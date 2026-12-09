import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PerlinNoise, createHeightSampler, createHeightfieldGeometry, DEFAULT_TERRAIN } from '../src/noise.js';

test('Perlin noise is deterministic for the same seed', () => {
  const a = new PerlinNoise(12345);
  const b = new PerlinNoise(12345);
  const c = new PerlinNoise(54321);
  for (let i = 0; i < 100; i += 1) {
    const x = i * 0.137;
    const y = i * -0.219;
    assert.equal(a.noise(x, y), b.noise(x, y));
    assert.ok(Number.isFinite(a.noise(x, y)));
  }
  assert.notEqual(a.noise(1.27, 8.93), c.noise(1.27, 8.93));
});

test('height field is reproducible and responds to seed changes', () => {
  const a = createHeightSampler({ ...DEFAULT_TERRAIN, seed: 42 });
  const b = createHeightSampler({ ...DEFAULT_TERRAIN, seed: 42 });
  const c = createHeightSampler({ ...DEFAULT_TERRAIN, seed: 43 });
  for (let i = -10; i <= 10; i += 1) {
    assert.equal(a.heightAt(i * 7.3, i * -4.9), b.heightAt(i * 7.3, i * -4.9));
    assert.ok(Number.isFinite(a.heightAt(i, i)));
  }
  assert.notEqual(a.heightAt(13, 27), c.heightAt(13, 27));
});

test('center-difference normals are unit length and point upward', () => {
  const sampler = createHeightSampler(DEFAULT_TERRAIN);
  for (let i = 0; i < 50; i += 1) {
    const normal = sampler.normalAt(i * 3.1 - 70, i * -2.7 + 55);
    assert.ok(Math.abs(Math.hypot(...normal) - 1) < 1e-10);
    assert.ok(normal[1] > 0);
  }
});

test('indexed geometry has the expected vertex and triangle counts', () => {
  const sampler = createHeightSampler({ ...DEFAULT_TERRAIN, resolution: 32 });
  const result = createHeightfieldGeometry(THREE, sampler);
  assert.equal(result.vertices, 33 * 33);
  assert.equal(result.triangles, 32 * 32 * 2);
  assert.equal(result.geometry.attributes.position.count, result.vertices);
  assert.equal(result.geometry.attributes.normal.count, result.vertices);
  assert.equal(result.geometry.index.count, result.triangles * 3);
  assert.ok(result.maximum > result.minimum);
  assert.ok(result.geometry.boundingSphere.radius > 0);
});
