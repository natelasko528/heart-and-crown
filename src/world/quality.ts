// Keep full material resolution in both paths. Software WebGL has no texture
// filtering hardware and can spend seconds sampling a single frame.
export function software(gl:WebGLRenderingContext | WebGL2RenderingContext) {
  if (new URLSearchParams(location.search).get('quality') === 'ultra') return false;
  const ext=gl.getExtension('WEBGL_debug_renderer_info');
  return !!ext && /SwiftShader|llvmpipe|softpipe|software|lavapipe/i.test(String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)));
}

// Sample sustained frame cost rather than an isolated shader compilation or
// network stall. Reduce the WebGL surface only. Labels and touch targets keep
// their native resolution. Leave extra headroom before raising quality again.
export class MatchResolution {
  scale = 1;
  // Keep solo and first-person detail crisper than the online safety
  // floor. HUD elements, hit-testing and the simulation retain full size.
  factor(online:boolean,field:boolean){
    return field?Math.max(.8,this.scale):online?this.scale:Math.max(.72,this.scale);
  }
  private seconds = 0;
  private frames = 0;
  private fast = 0;
  private slow = 0;
  get overloaded() { return this.slow >= 3; }
  sample(dt: number) {
    if (!(dt > 0 && dt <= .35)) return;
    this.seconds += dt;
    this.frames++;
    if (this.seconds < 1 || this.frames < 6) return;
    const ms = 1000 * this.seconds / this.frames;
    this.frames = this.seconds = 0;
    this.slow = this.scale === .6 && ms > 85 ? this.slow + 1 : 0;
    this.fast = ms < 22 ? this.fast + 1 : 0;
    if (ms > 38) this.scale = ms > 65 || this.scale <= .8 ? .6 : .8;
    else if (this.fast >= 5) {
      this.scale = Math.min(1, this.scale + .2);
      this.fast = 0;
    }
  }
}
