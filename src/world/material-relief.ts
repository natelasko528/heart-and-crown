// Derive fine relief from the sampled albedo in view space. The derivative
// shrinks naturally with the mip level. Limit steep gradients at thin edges,
// where neighbouring pixels can belong to unrelated surfaces.
export const relief=/* glsl */`
  #include <normal_fragment_maps>
  vec3 screenX=dFdx(-vViewPosition);
  vec3 screenY=dFdy(-vViewPosition);
  vec3 across=cross(screenY,normal);
  vec3 along=cross(normal,screenX);
  float area=dot(screenX,across);
  vec3 slope=(across*dFdx(heightDetail)+along*dFdy(heightDetail))*sign(area)/max(1e-9,abs(area));
  normal=normalize(normal-slope*inversesqrt(1.+7.*dot(slope,slope)));
`;
