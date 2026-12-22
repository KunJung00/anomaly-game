import { expect } from 'vitest';
import { readFileSync } from 'node:fs';

export interface Gltf {
  nodes: Array<{ name?: string; scale?: number[] }>;
  skins: Array<{ joints: number[] }>;
  animations: Array<{ name: string }>;
  meshes: Array<{ name?: string; primitives: Array<{ attributes: { POSITION: number }; indices?: number }> }>;
  accessors: Array<{ count: number; min?: number[]; max?: number[] }>;
  images?: Array<{ bufferView: number; mimeType: string }>;
  bufferViews: Array<{ byteOffset?: number; byteLength: number }>;
}

/** Read the JSON chunk and the binary chunk of a GLB (binary glTF) file. */
export function parseGlb(path: string): { json: Gltf; bin: Buffer; size: number } {
  const buf = readFileSync(path);
  expect(buf.toString('ascii', 0, 4)).toBe('glTF');
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen)) as Gltf;
  const binStart = 20 + jsonLen;
  const binLen = buf.readUInt32LE(binStart);
  return { json, bin: buf.subarray(binStart + 8, binStart + 8 + binLen), size: buf.length };
}

/** Pixel size of a PNG or lossy WebP image. */
export function imageSize(data: Buffer): { w: number; h: number } {
  if (data.toString('ascii', 8, 12) !== 'WEBP') return { w: data.readUInt32BE(16), h: data.readUInt32BE(20) }; // PNG
  expect(data.toString('ascii', 12, 16)).toBe('VP8 ');
  return { w: data.readUInt16LE(26) & 0x3fff, h: data.readUInt16LE(28) & 0x3fff };
}
