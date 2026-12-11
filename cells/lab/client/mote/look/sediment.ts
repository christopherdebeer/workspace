import { seeded } from '../../kit/rng';

/** A tile of embedded sand, baked once. RG stores the bed normal in the ground plane,
 * B the mineral reflectance and A its ochre content. Mips integrate grit below a pixel. */
export function sedimentTexture(gl: WebGL2RenderingContext, seed: number): WebGLTexture {
  const size = 256, mask = size - 1, r = seeded(seed ^ 0x8149ad);
  const heights = new Float32Array(size * size);
  const mineral = new Uint8Array(size * size), ochre = new Uint8Array(size * size);
  for (let i = 0; i < heights.length; i++) {
    heights[i] = r() * 0.55;
    mineral[i] = 13 + 24 * r();
    ochre[i] = 100 + 60 * r();
  }
  // Interlocking fragments. A tilted fracture plane cuts across each rounded face.
  for (const [count, scale] of [[6100, 1.55], [1700, 3.1], [340, 6.8]]) {
    for (let i = 0; i < count; i++) {
      const x = size * r(), z = size * r(), a = r() * Math.PI;
      const cos = Math.cos(a), sin = Math.sin(a);
      const length = scale * (0.5 + r()), width = length * (0.43 + r() * 0.54);
      const tilt = (r() - 0.5) * 0.6, cap = 0.45 + r() * 0.6;
      const depth = length * (0.32 + r() * 0.45), bury = r() * depth * 0.42;
      const tone = 18 + 177 * r() ** 2.3, rust = r() ** 1.5;
      for (let j = Math.floor(z - length); j <= z + length; j++) {
        for (let k = Math.floor(x - length); k <= x + length; k++) {
          const u = ((k - x) * cos + (j - z) * sin) / length;
          const v = ((j - z) * cos - (k - x) * sin) / width;
          const disc = 1 - u * u - v * v;
          if (disc <= 0) continue;
          const h = depth * Math.min(Math.sqrt(disc), cap + tilt * u) - bury;
          const at = (j & mask) * size + (k & mask);
          if (h <= heights[at]) continue;
          heights[at] = h;
          mineral[at] = tone * (0.73 + 0.27 * disc);
          ochre[at] = 255 * rust;
        }
      }
    }
  }
  const data = new Uint8Array(4 * heights.length);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const at = j * size + i;
    const dx = heights[j * size + ((i - 1) & mask)] - heights[j * size + ((i + 1) & mask)];
    const dz = heights[((j - 1) & mask) * size + i] - heights[((j + 1) & mask) * size + i];
    const n = 1 / Math.hypot(dx, 1.65, dz);
    data.set([127.5 + 127.5 * dx * n, 127.5 + 127.5 * dz * n, mineral[at], ochre[at]], at * 4);
  }
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  return texture;
}
