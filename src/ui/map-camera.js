import { Hex } from '../world/hex.js';

export const HEX_SIZE = 38;
export function hexPosition(hex) { return { x: HEX_SIZE * Math.sqrt(3) * (hex.q + hex.r / 2), y: HEX_SIZE * 1.5 * hex.r }; }

// Travel time is measured in screen pixels, independent of frame rate.
export const focusDuration = pixels => Math.min(1000, 460 + pixels * 0.48);
export function focusProgress(elapsed, duration) {
  const t = Math.min(1, Math.max(0, elapsed / duration));
  return t * t * (3 - 2 * t);
}

export class MapCamera {
  constructor() { this.x = 0; this.y = 0; this.zoom = 1; }
  centerOn(hex) { Object.assign(this, hexPosition(hex)); }
  centerInView(hex, radius, width, height, { right = 0, bottom = 0, toolbar = 0 } = {}) {
    this.centerOn(hex);
    this.x += right / (2 * this.zoom);
    this.y += (bottom - toolbar) / (2 * this.zoom);
    this.rememberPosition(radius, width, height);
  }
  rememberPosition(radius, width, height) {
    // A deliberate focus can put an edge tile beyond the usual drag limit.
    // Treat that position like a previous frame, so panning back stays smooth.
    this.lastFrame = { radius, width, height, zoom: this.zoom, x: this.x, y: this.y };
  }
  project(hex, width, height) {
    const p = hexPosition(hex);
    return { x: width / 2 + (p.x - this.x) * this.zoom, y: height / 2 + (p.y - this.y) * this.zoom };
  }
  worldAt(x, y, width, height) { return { x: this.x + (x - width / 2) / this.zoom, y: this.y + (y - height / 2) / this.zoom }; }
  hexAt(x, y, width, height) {
    const p = this.worldAt(x, y, width, height);
    const q = (Math.sqrt(3) / 3 * p.x - p.y / 3) / HEX_SIZE, r = 2 / 3 * p.y / HEX_SIZE;
    return Hex.round(q, r, -q - r);
  }
  setZoom(value, width, height, anchor = { x: width / 2, y: height / 2 }) {
    const before = this.worldAt(anchor.x, anchor.y, width, height);
    this.zoom = Math.max(1, Math.min(3, Math.round(value)));
    this.x = before.x - (anchor.x - width / 2) / this.zoom;
    this.y = before.y - (anchor.y - height / 2) / this.zoom;
  }
  clamp(radius, width, height, { right = 0, bottom = 0, toolbar = 0 } = {}) {
    // The canvas stays full size. Bring the outermost hex inside the usable
    // area, leaving room for its sprite and a little space to drag past it.
    const limit = (extent, span, covered = 0, opposite = 0) => {
      const visible = span - covered;
      const padding = Math.min((visible - opposite) / 2, Math.max(visible / 5, HEX_SIZE * this.zoom + 72));
      return Math.max(0, extent + (covered + padding - span / 2) / this.zoom);
    };
    const x = radius * Math.sqrt(3) * HEX_SIZE, y = radius * 1.5 * HEX_SIZE;
    // Closing a drawer must not snap the map back. Allow the current offset
    // until the player pans back in, but never extend it further.
    const prev = this.lastFrame;
    const same = prev && prev.radius === radius && prev.width === width && prev.height === height && prev.zoom === this.zoom;
    const maxX = Math.max(limit(x, width, right), same ? prev.x : 0);
    const maxY = Math.max(limit(y, height, bottom, toolbar), same ? prev.y : 0);
    const minX = Math.min(-limit(x, width), same ? prev.x : 0);
    const minY = Math.min(-limit(y, height), same ? prev.y : 0);
    this.x = Math.min(maxX, Math.max(minX, this.x)) || 0;
    this.y = Math.min(maxY, Math.max(minY, this.y)) || 0;
    this.rememberPosition(radius, width, height);
  }
}

// Invert the projection for each screen row. Preserve the q/r paint order
// of the world generator, including the two-hex margin for tall sprites.
export function visibleTiles(world,camera,width,height) {
  const pad=2*HEX_SIZE*camera.zoom;
  const a=camera.worldAt(-pad,-pad,width,height);
  const b=camera.worldAt(width+pad,height+pad,width,height);
  const row=1.5*HEX_SIZE, col=Math.sqrt(3)*HEX_SIZE;
  const minR=Math.max(-world.radius,Math.floor(a.y/row)+1);
  const maxR=Math.min(world.radius,Math.ceil(b.y/row)-1);
  const tiles=[];
  for (let q=Math.max(-world.radius,Math.floor(a.x/col-maxR/2)+1);
       q<=Math.min(world.radius,Math.ceil(b.x/col-minR/2)-1);q++) {
    const start=Math.max(minR,Math.floor(2*(a.x/col-q))+1);
    const end=Math.min(maxR,Math.ceil(2*(b.x/col-q))-1);
    for (let r=start;r<=end;r++) {
      const tile=world.tiles[q+','+r+','+(-q-r)];
      if (tile) tiles.push(tile);
    }
  }
  return tiles;
}
