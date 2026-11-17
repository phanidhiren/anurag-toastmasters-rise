// Small helpers shared by the three.js scenes: soft glow and dot textures drawn on a canvas,
// the coin face, and a studio-style environment map so glass and gold have real reflections.
import type * as T from "three";

type Three = typeof import("three");

/** A soft round glow, white in the middle. Used with additive blending. */
export function glowTexture(
  THREE: Three,
  inner = "rgba(255,240,190,1)",
  outer = "rgba(255,190,40,0)",
) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.25, inner.replace(/[\d.]+\)$/, "0.55)"));
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A small soft dot for particles. */
export function dotTexture(THREE: Three) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.8)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** A vertical fade, bright at the bottom: for light beams. */
export function beamTexture(THREE: Three) {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 128, 0, 0);
  grad.addColorStop(0, "rgba(255,225,130,0.9)");
  grad.addColorStop(0.5, "rgba(255,215,100,0.25)");
  grad.addColorStop(1, "rgba(255,215,100,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The face of the club coin: an embossed gold disc with "ATM" and a star. */
export function coinFaceTexture(THREE: Three) {
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const base = g.createRadialGradient(S * 0.38, S * 0.32, 10, S / 2, S / 2, S / 2);
  base.addColorStop(0, "#fff3b8");
  base.addColorStop(0.45, "#ffcf3a");
  base.addColorStop(1, "#c88a00");
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  // Raised rim
  g.lineWidth = 14;
  g.strokeStyle = "rgba(160,100,0,0.55)";
  g.beginPath();
  g.arc(S / 2, S / 2, S / 2 - 16, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 4;
  g.strokeStyle = "rgba(255,248,210,0.8)";
  g.beginPath();
  g.arc(S / 2, S / 2, S / 2 - 26, 0, Math.PI * 2);
  g.stroke();
  // Star
  const star = (cx: number, cy: number, r: number) => {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r * 0.45 : r;
      g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    g.closePath();
  };
  g.fillStyle = "rgba(150,90,0,0.35)";
  star(S / 2 + 2, S * 0.36 + 2, 34);
  g.fill();
  g.fillStyle = "#fff6cf";
  star(S / 2, S * 0.36, 34);
  g.fill();
  // Lettering
  g.font = "800 60px Montserrat, 'Segoe UI', sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "rgba(150,90,0,0.45)";
  g.fillText("ATM", S / 2 + 2, S * 0.66 + 3);
  g.fillStyle = "#8a5a00";
  g.fillText("ATM", S / 2, S * 0.66);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A soft studio environment so metal and glass reflect light instead of looking flat. */
export async function studioEnvironment(THREE: Three, renderer: T.WebGLRenderer) {
  const { RoomEnvironment } = await import("three/examples/jsm/environments/RoomEnvironment.js");
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  return env;
}

/** True when the visitor asked their device for less motion. */
export const prefersStill = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
