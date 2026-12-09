// Deterministic improved Perlin noise and fractal height-field generation.
// This module is intentionally independent from Three.js so it can be tested in Node.

export function mulberry32(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) | 0;
    let t = Math.imul(value ^ (value >>> 15), 1 | value);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + (b - a) * t;

function gradient(hash, x, y) {
  switch (hash & 7) {
    case 0: return x + y;
    case 1: return -x + y;
    case 2: return x - y;
    case 3: return -x - y;
    case 4: return x;
    case 5: return -x;
    case 6: return y;
    default: return -y;
  }
}

export class PerlinNoise {
  constructor(seed = 1) {
    const random = mulberry32(seed);
    const permutation = Array.from({ length: 256 }, (_, index) => index);
    for (let i = permutation.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [permutation[i], permutation[j]] = [permutation[j], permutation[i]];
    }
    this.permutation = new Uint16Array(512);
    for (let i = 0; i < 512; i += 1) this.permutation[i] = permutation[i & 255];
  }

  noise(x, y) {
    const p = this.permutation;
    const xi = Math.floor(x) & 255;
    const yi = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = fade(xf);
    const v = fade(yf);
    const aa = p[p[xi] + yi];
    const ab = p[p[xi] + yi + 1];
    const ba = p[p[xi + 1] + yi];
    const bb = p[p[xi + 1] + yi + 1];
    const x1 = lerp(gradient(aa, xf, yf), gradient(ba, xf - 1, yf), u);
    const x2 = lerp(gradient(ab, xf, yf - 1), gradient(bb, xf - 1, yf - 1), u);
    return lerp(x1, x2, v) * 0.75;
  }

  fbm(x, y, octaves = 6, lacunarity = 2, persistence = 0.5) {
    let sum = 0;
    let amplitude = 1;
    let frequency = 1;
    let normalization = 0;
    for (let octave = 0; octave < octaves; octave += 1) {
      sum += this.noise(x * frequency, y * frequency) * amplitude;
      normalization += amplitude;
      amplitude *= persistence;
      frequency *= lacunarity;
    }
    return sum / normalization;
  }

  ridged(x, y, octaves = 5, lacunarity = 2, persistence = 0.5) {
    let sum = 0;
    let amplitude = 0.55;
    let frequency = 1;
    let normalization = 0;
    for (let octave = 0; octave < octaves; octave += 1) {
      const ridge = 1 - Math.abs(this.noise(x * frequency, y * frequency));
      sum += ridge * ridge * amplitude;
      normalization += amplitude;
      amplitude *= persistence;
      frequency *= lacunarity;
    }
    return sum / normalization;
  }
}

export const DEFAULT_TERRAIN = Object.freeze({
  seed: 2406100305,
  resolution: 192,
  worldSize: 400,
  amplitude: 42,
  noiseScale: 92,
  octaves: 6,
  persistence: 0.5,
  seaLevel: 0,
  snowLine: 22,
});

export function createHeightSampler(options = {}) {
  const params = { ...DEFAULT_TERRAIN, ...options };
  const noise = new PerlinNoise(params.seed);
  const scale = Math.max(20, params.noiseScale);

  function heightAt(x, z) {
    const nx = x / scale;
    const nz = z / scale;
    // Domain warp breaks the visibly grid-aligned look of plain fBm.
    const warpX = noise.noise(nx * 0.36 + 19.1, nz * 0.36 - 7.4);
    const warpZ = noise.noise(nx * 0.36 - 33.8, nz * 0.36 + 14.7);
    const base = noise.fbm(
      nx + warpX * 0.58,
      nz + warpZ * 0.58,
      params.octaves,
      2,
      params.persistence,
    );
    const ridges = noise.ridged(nx * 1.18 + warpX, nz * 1.18 + warpZ, 5);
    const continental = noise.noise(nx * 0.27 - 40.2, nz * 0.27 + 28.6);
    return (base * 1.15 + (ridges - 0.50) * 0.90 + continental * 0.50) * params.amplitude - 4;
  }

  function normalAt(x, z, epsilon = params.worldSize / params.resolution) {
    const dx = (heightAt(x + epsilon, z) - heightAt(x - epsilon, z)) / (2 * epsilon);
    const dz = (heightAt(x, z + epsilon) - heightAt(x, z - epsilon)) / (2 * epsilon);
    const length = Math.hypot(-dx, 1, -dz);
    return [-dx / length, 1 / length, -dz / length];
  }

  return { params, heightAt, normalAt };
}

export function createHeightfieldGeometry(THREE, sampler) {
  const { resolution, worldSize } = sampler.params;
  const row = resolution + 1;
  const vertexCount = row * row;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const indices = new Uint32Array(resolution * resolution * 6);
  const step = worldSize / resolution;
  const half = worldSize / 2;
  let minimum = Infinity;
  let maximum = -Infinity;

  for (let zIndex = 0; zIndex <= resolution; zIndex += 1) {
    for (let xIndex = 0; xIndex <= resolution; xIndex += 1) {
      const vertex = zIndex * row + xIndex;
      const x = xIndex * step - half;
      const z = zIndex * step - half;
      const y = sampler.heightAt(x, z);
      const normal = sampler.normalAt(x, z, step);
      positions.set([x, y, z], vertex * 3);
      normals.set(normal, vertex * 3);
      minimum = Math.min(minimum, y);
      maximum = Math.max(maximum, y);
    }
  }

  let offset = 0;
  for (let zIndex = 0; zIndex < resolution; zIndex += 1) {
    for (let xIndex = 0; xIndex < resolution; xIndex += 1) {
      const a = zIndex * row + xIndex;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.set([a, c, b, b, c, d], offset);
      offset += 6;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();
  return { geometry, minimum, maximum, triangles: indices.length / 3, vertices: vertexCount };
}
