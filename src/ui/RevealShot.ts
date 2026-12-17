import { PerspectiveCamera, Vector3 } from 'three';
import type { Scene } from 'three';
import { ANOMALY_DEFINITIONS } from '../anomalies/AnomalyDatabase';
import type { Renderer } from '../engine/Renderer';
import { areaAt, AREAS } from '../world/maps/abandoned-station/StationLayout';

const WIDTH = 480;
const HEIGHT = 270;

/**
 * Takes a picture of an anomaly for the result panel ("this is what was wrong"): a temporary camera looks at the
 * changed prop from a few metres away and the frame is copied into a small image with a red circle around the prop.
 * It only reads the scene; nothing in the game changes.
 */
export function makeRevealShot(renderer: Renderer, scene: Scene, positionOf: (targetId: string) => { x: number; y: number; z: number }) {
  const camera = new PerspectiveCamera(60, WIDTH / HEIGHT, 0.1, 80);
  return (anomalyId: string): string | null => {
    const def = ANOMALY_DEFINITIONS.find((d) => d.id === anomalyId);
    if (!def) return null;
    try {
      const p = positionOf(def.targetId);
      const target = new Vector3(p.x, p.y, p.z);
      const area = AREAS.find((a) => a.id === def.areaId);
      // Stand between the prop and the middle of its area, as far back as the area allows (at most 3.6 m).
      let dx = (area?.center.x ?? 0) - p.x;
      let dz = (area?.center.z ?? 0) - p.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.5) { dx = 0; dz = 1; } else { dx /= len; dz /= len; }
      let dist = 3.6;
      while (dist > 1.4 && areaAt(p.x + dx * dist, p.z + dz * dist)?.id !== def.areaId) dist -= 0.4;
      camera.aspect = renderer.canvas.width / Math.max(1, renderer.canvas.height);
      camera.updateProjectionMatrix();
      camera.position.set(p.x + dx * dist, Math.max(1.5, p.y + 0.3), p.z + dz * dist);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      // Render the frame into a 2D canvas right away (the WebGL buffer is only readable in the same task).
      renderer.render(scene, camera);
      const canvas = document.createElement('canvas');
      canvas.width = WIDTH;
      canvas.height = HEIGHT;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      const src = renderer.canvas;
      // Crop the centre of the frame to the picture's shape.
      const aspect = WIDTH / HEIGHT;
      let sw = src.width;
      let sh = src.width / aspect;
      if (sh > src.height) { sh = src.height; sw = sh * aspect; }
      const cx = (src.width - sw) / 2;
      const cy = (src.height - sh) / 2;
      ctx.drawImage(src, cx, cy, sw, sh, 0, 0, WIDTH, HEIGHT);
      // A red ring around the changed prop (the camera looks straight at it, so it is the centre unless the crop moved it).
      const ndc = target.clone().project(camera);
      const sx = (((ndc.x * 0.5 + 0.5) * src.width - cx) / sw) * WIDTH;
      const sy = (((-ndc.y * 0.5 + 0.5) * src.height - cy) / sh) * HEIGHT;
      if (ndc.z < 1) {
        ctx.strokeStyle = '#ff4a3a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sx, sy, 38, 0, Math.PI * 2);
        ctx.stroke();
      }
      return canvas.toDataURL('image/jpeg', 0.82);
    } catch {
      return null;
    }
  };
}
