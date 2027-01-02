import * as T from 'three'

/** Open underneath so the sky never covers the paving. View direction keeps the clouds and moon fixed
 * at infinity while the enclosure stays inside the camera's far plane. */
export function nightSky(weather: T.Texture) {
  const geometry = new T.BoxGeometry(22, 12, 19)
  const faces = geometry.index!.array
  geometry.setIndex([...faces.slice(0, 18), ...faces.slice(24)])
  // The south backdrop must stop above the through passage. Otherwise it
  // would cover the view back into the north ward when the portal opens.
  const { position, normal } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    if (normal.getZ(i) > 0 && position.getY(i) < 0) position.setY(i, -2.2)
  }
  const material = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    uniforms: { weather: { value: weather } },
    vertexShader: /* glsl */ `
      varying vec3 ray;
      void main() {
        vec4 world = modelMatrix * vec4(position,1.0);
        ray = world.xyz-cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 ray;
      uniform sampler2D weather;
      void main(){
        vec3 v = normalize(ray);
        vec2 p = v.xz/max(v.y+0.19,0.19);
        float cloud = texture2D(weather,p*0.23).r*0.61 + texture2D(weather,p*0.64).g*0.39;
        float moon = length(v-normalize(vec3(0.179,0.42,-1.0)));
        float horizon = 1.0-smoothstep(0.0,0.59,v.y);
        vec3 sky = mix(vec3(0.008,0.019,0.04),vec3(0.076,0.125,0.182),horizon);
        sky += vec3(0.38,0.56,0.76)*(0.009/(moon*moon+0.026)+1.64*(1.0-smoothstep(0.027,0.031,moon)));
        sky *= 0.32+0.9*smoothstep(0.28,0.72,cloud);
        float woods = texture2D(weather,v.xz*0.78).b*0.185 + texture2D(weather,v.xz*3.7).g*0.103;
        float silhouette = smoothstep(woods-0.008,woods+0.009,v.y);
        vec3 mist = vec3(0.053,0.086,0.127)*(1.0-smoothstep(0.0,0.18,abs(v.y))*0.69);
        gl_FragColor = vec4(mix(mist,sky,silhouette),1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  const sky = new T.Mesh(geometry, material)
  sky.position.set(0, 6, -12.5)
  sky.name = 'Courtyard night'
  sky.userData.bodycamNoCollide = true
  sky.raycast = () => { }
  sky.renderOrder = 1
  return sky
}
