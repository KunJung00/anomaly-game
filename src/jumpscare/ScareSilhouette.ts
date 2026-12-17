import { BoxGeometry, CylinderGeometry, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial } from 'three';

/**
 * ScareSilhouette — the dedicated scare figure: a faceless, flat, near-black, angular shape of about
 * 100 triangles. Built once, hidden, reused. It is not a player model and not an anomaly figure:
 * no face, no clothes, no outline of a person standing still (it only ever appears briefly).
 */
export class ScareSilhouette {
  readonly root = new Group();
  private readonly material = new MeshBasicMaterial({ color: 0x040505, transparent: true, opacity: 0, depthWrite: false, fog: false });
  private readonly geometries = [
    new CylinderGeometry(0.2, 0.3, 1.35, 6),
    new IcosahedronGeometry(0.17, 0),
    new BoxGeometry(0.62, 0.14, 0.2),
    new CylinderGeometry(0.05, 0.04, 0.85, 5),
  ];

  constructor() {
    this.root.name = 'ScareSilhouette';
    const [body, head, shoulders, arm] = this.geometries as [CylinderGeometry, IcosahedronGeometry, BoxGeometry, CylinderGeometry];
    const parts: Array<[Mesh, number, number, number, number]> = [
      [new Mesh(body, this.material), 0, 0.675, 0, 0],
      [new Mesh(head, this.material), 0, 1.58, 0, 0],
      [new Mesh(shoulders, this.material), 0, 1.3, 0, 0],
      [new Mesh(arm, this.material), -0.36, 0.9, 0, 0.08],
      [new Mesh(arm, this.material), 0.36, 0.9, 0, -0.08],
    ];
    for (const [mesh, x, y, z, rz] of parts) {
      mesh.position.set(x, y, z);
      mesh.rotation.z = rz;
      mesh.frustumCulled = false;
      this.root.add(mesh);
    }
    this.root.visible = false;
  }

  /** Triangle count of the whole figure (the arm mesh is used twice). */
  get triangleCount(): number {
    const tri = (g: { index: { count: number } | null; attributes: { position?: { count: number } } }): number =>
      g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3;
    const [body, head, shoulders, arm] = this.geometries as [CylinderGeometry, IcosahedronGeometry, BoxGeometry, CylinderGeometry];
    return tri(body) + tri(head) + tri(shoulders) + 2 * tri(arm);
  }

  setOpacity(opacity: number): void {
    this.material.opacity = opacity;
    this.root.visible = opacity > 0.01;
  }

  place(x: number, y: number, z: number, yaw: number): void {
    this.root.position.set(x, y, z);
    this.root.rotation.y = yaw;
  }

  hide(): void {
    this.setOpacity(0);
  }

  dispose(): void {
    this.root.removeFromParent();
    this.geometries.forEach((g) => g.dispose());
    this.material.dispose();
  }
}
