// What's on TV (DECISIONS.md 88): while a figure watches, the screen shows
// one of five programmes, drawn small (40×26 pixels) and shown pixelated, as
// a toy TV would: the news (a reader at a desk, a ticker), an animal
// programme, a cartoon, football and a music show. Each has its own sounds,
// played now and then while it's on (props.ts `sounds`, world.ts `tv`).

import * as THREE from "three";

/** A programme: its sounds (world.ts `tv`), and how it's drawn at time t (seconds). */
export interface Show {
  id: "news" | "animals" | "cartoon" | "sport" | "music";
  sounds: readonly string[];
  draw: (g: CanvasRenderingContext2D, t: number) => void;
}

const W = 40,
  H = 26;

const rect = (g: CanvasRenderingContext2D, c: string, x: number, y: number, w: number, h: number) => {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};

export const SHOWS: readonly Show[] = [
  {
    id: "news",
    sounds: ["tv_news", "news", "news", "news"],
    draw(g, t) {
      rect(g, "#1d3f8f", 0, 0, W, H);
      rect(g, "#2a5bc4", 0, 0, W, 6);
      // A picture over the shoulder, changing now and then.
      const pic = ["#e8a33a", "#4fb36b", "#d9534f", "#7fc8f8"][Math.floor(t / 3) % 4]!;
      rect(g, "#f4f4f4", 25, 3, 12, 9);
      rect(g, pic, 26, 4, 10, 7);
      // The reader: hair, face, mouth, suit and tie.
      rect(g, "#3b2416", 9, 3, 10, 4);
      rect(g, "#e9b48a", 10, 5, 8, 8);
      rect(g, "#222", 12, 8, 1, 1);
      rect(g, "#222", 15, 8, 1, 1);
      const talking = Math.sin(t * 14) + Math.sin(t * 9.3) > 0;
      rect(g, "#7a2b2b", 13, 11, 2, talking ? 1.4 : 0.6);
      rect(g, "#2d2d3a", 6, 13, 16, 8);
      rect(g, "#f4f4f4", 13, 13, 2, 3);
      rect(g, "#c0392b", 13.5, 14, 1, 4);
      // The desk, and the ticker running under it.
      rect(g, "#8b5a2b", 0, 18, W, 4);
      rect(g, "#c0392b", 0, 22, W, 4);
      g.fillStyle = "#fff";
      for (let i = 0; i < 12; i++) {
        const x = ((i * 7 - t * 12) % (W + 14)) + W + 14;
        g.fillRect(Math.round((x % (W + 14)) - 7), 23, 3 + (i % 3), 2);
      }
    },
  },
  {
    id: "animals",
    sounds: ["tv_birds", "moo", "tv_birds", "trumpet", "tv_birds", "roar"],
    draw(g, t) {
      rect(g, "#8fd3ff", 0, 0, W, H);
      rect(g, "#ffe27a", 31, 2, 5, 5);
      rect(g, "#6cc24a", 0, 16, W, 10);
      rect(g, "#58a83b", 0, 14 + Math.sin(t * 0.3), 18, 4);
      // An elephant ambling across, legs swinging.
      const x = ((t * 4) % (W + 20)) - 14;
      const step = Math.sin(t * 6) > 0;
      rect(g, "#9aa3ad", x, 9, 11, 6);
      rect(g, "#9aa3ad", x + 10, 7, 5, 5);
      rect(g, "#9aa3ad", x + 14, 10, 1.5, 5);
      rect(g, "#222", x + 12, 8, 1, 1);
      for (const [lx, up] of [
        [x + 1, step],
        [x + 4, !step],
        [x + 7, step],
        [x + 9, !step],
      ] as const)
        rect(g, "#868e97", lx, 15, 2, up ? 2 : 3);
      // Birds.
      g.fillStyle = "#333";
      for (let i = 0; i < 3; i++) {
        const bx = (t * (5 + i) + i * 13) % W,
          by = 3 + i * 2 + Math.sin(t * 3 + i) * 1.5;
        g.fillRect(Math.round(bx), Math.round(by), 2, 1);
      }
    },
  },
  {
    id: "cartoon",
    sounds: ["tv_cartoon", "boing", "tv_cartoon", "boing"],
    draw(g, t) {
      rect(g, "#b05cff", 0, 0, W, H);
      for (let i = 0; i < 5; i++) rect(g, i % 2 ? "#ff6fb5" : "#ffd447", i * 8, 20, 8, 6);
      // A bouncing ball with a face, squashed as it lands.
      const p = (t * 1.6) % 1;
      const h = 4 * p * (1 - p);
      const squash = p < 0.08 || p > 0.92 ? 1.4 : 1;
      const x = 6 + ((t * 5) % 28),
        y = 20 - h * 14;
      const r = 4;
      rect(g, "#ffe14d", x - r * squash, y - (2 * r) / squash, 2 * r * squash, (2 * r) / squash);
      rect(g, "#222", x - 2, y - r - 1, 1, 2);
      rect(g, "#222", x + 1, y - r - 1, 1, 2);
      rect(g, "#e0443a", x - 1.5, y - r + 2, 3, 1);
      // Stars that twinkle.
      g.fillStyle = "#fff";
      for (let i = 0; i < 4; i++)
        if (Math.sin(t * 5 + i * 2) > 0.3) g.fillRect(4 + i * 10, 3 + (i % 2) * 3, 1, 1);
    },
  },
  {
    id: "sport",
    sounds: ["tv_sport", "tv_sport", "tv_sport"],
    draw(g, t) {
      for (let i = 0; i < 8; i++) rect(g, i % 2 ? "#3f9b3a" : "#47ad41", i * 5, 0, 5, H);
      g.fillStyle = "#e9f5e6";
      g.fillRect(19, 0, 1, H);
      g.strokeStyle = "#e9f5e6";
      g.lineWidth = 1;
      g.strokeRect(1.5, 1.5, W - 3, H - 3);
      g.strokeRect(16.5, 9.5, 6, 6);
      // Players chasing the ball.
      const bx = 20 + Math.sin(t * 0.9) * 14 + Math.sin(t * 2.3) * 3,
        by = 13 + Math.sin(t * 1.3) * 7;
      for (let i = 0; i < 8; i++) {
        const k = 0.3 + (i % 4) * 0.15;
        const px = bx + Math.sin(t * 0.7 + i * 1.7) * (6 + i) * k + (i < 4 ? -3 : 3),
          py = by + Math.cos(t * 0.8 + i * 2.1) * (4 + i * 0.5) * k;
        rect(g, i < 4 ? "#e23b3b" : "#2f6be0", px, py, 2, 2);
      }
      rect(g, "#fff", bx, by, 1, 1);
      // The score.
      rect(g, "#111", 1, 1, 9, 4);
      rect(g, "#e23b3b", 2, 2, 3, 2);
      rect(g, "#2f6be0", 6, 2, 3, 2);
    },
  },
  {
    id: "music",
    sounds: ["tv_music", "tv_music", "tv_music"],
    draw(g, t) {
      rect(g, "#160f2e", 0, 0, W, H);
      // Disco lights sweeping.
      const cols = ["#ff4d6d", "#ffd447", "#4dd8ff", "#8dff6b", "#c77dff"];
      for (let i = 0; i < 5; i++) {
        const x = 20 + Math.sin(t * (1 + i * 0.3) + i) * 18;
        rect(g, cols[i]!, x, 0, 2, 3);
      }
      // A singer with a microphone, swaying.
      const sx = 18 + Math.sin(t * 3) * 1.5;
      rect(g, "#f4c27a", sx, 6, 4, 4);
      rect(g, "#ff4d6d", sx - 1, 10, 6, 6);
      rect(g, "#ddd", sx + 5, 8, 1, 4);
      // The equaliser.
      for (let i = 0; i < 10; i++) {
        const h = 2 + Math.abs(Math.sin(t * (4 + (i % 3)) + i * 1.3)) * 7;
        rect(g, cols[i % 5]!, 1 + i * 4, H - h, 3, h);
      }
    },
  },
];

/** The picture on one TV: a small canvas on a plane over its screen. */
export class TvScreen {
  readonly mesh: THREE.Mesh;
  private canvas = document.createElement("canvas");
  private g: CanvasRenderingContext2D;
  private tex: THREE.CanvasTexture;
  private show: Show | null = null;
  private t = 0;
  private drawn = -1;
  /** Seconds until its next sound. */
  private nextSound = 0;
  private soundIndex = 0;

  /** `screen`: the screen's middle and size in the model's space (it faces +z). */
  constructor(centre: THREE.Vector3, width: number, height: number) {
    this.canvas.width = W;
    this.canvas.height = H;
    this.g = this.canvas.getContext("2d")!;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.magFilter = THREE.NearestFilter;
    this.tex.minFilter = THREE.NearestFilter;
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.generateMipmaps = false;
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
    this.mesh.position.copy(centre);
    this.mesh.visible = false;
  }

  /** Switched on: a programme at random (or the one named: the harness's pictures). */
  switchOn(id?: Show["id"]): Show {
    this.show = SHOWS.find((s) => s.id === id) ?? SHOWS[Math.floor(Math.random() * SHOWS.length)]!;
    this.t = 0;
    this.drawn = -1;
    this.nextSound = 0.5;
    this.soundIndex = 0;
    this.mesh.visible = true;
    return this.show;
  }

  switchOff() {
    this.show = null;
    this.mesh.visible = false;
  }

  /** On: draws the next frame (a dozen a second), and returns a sound to play now, if one is due. */
  tick(dt: number): string | null {
    const show = this.show;
    if (!show) return null;
    this.t += dt;
    const frame = Math.floor(this.t * 12);
    if (frame !== this.drawn) {
      this.drawn = frame;
      if (this.t < 0.35) this.static();
      else show.draw(this.g, this.t);
      this.tex.needsUpdate = true;
    }
    this.nextSound -= dt;
    if (this.nextSound > 0) return null;
    this.nextSound = 1.9 + Math.random() * 0.8;
    return show.sounds[this.soundIndex++ % show.sounds.length]!;
  }

  /** Snow, as it warms up. */
  private static() {
    const img = this.g.createImageData(W, H);
    for (let i = 0; i < W * H; i++) {
      const v = Math.random() * 255;
      img.data.set([v, v, v, 255], i * 4);
    }
    this.g.putImageData(img, 0, 0);
  }

  dispose() {
    this.tex.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.geometry.dispose();
  }
}
