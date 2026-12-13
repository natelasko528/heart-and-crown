// Keep full material resolution in both paths. Software WebGL has no texture
// filtering hardware and can spend seconds sampling a single frame.
export function software(gl:WebGLRenderingContext | WebGL2RenderingContext) {
  if (new URLSearchParams(location.search).get('quality') === 'ultra') return false;
  const ext=gl.getExtension('WEBGL_debug_renderer_info');
  return !!ext && /SwiftShader|llvmpipe|softpipe|software|lavapipe/i.test(String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)));
}
