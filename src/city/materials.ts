import * as T from "three";
import { night } from "../state";
import type { City } from "./model";
import type { Shape, Finish } from "./architecture";

export const skyLight = { value: new T.Color() };
export const sunDir = { value: new T.Vector3() };
export const dusk = { value: new T.Color() };

// A static urban height field gives low-cost local sky visibility and a
// coarse skyline for the glass. It stays valid when the camera or sun moves.
export function heights(city: City) {
  const n = 1024,
    extent = (city.r * 16 + 34) * 2;
  const data = new Uint8Array(n * n);
  const radius = Math.ceil((n * 1.08) / extent);
  for (const f of city.lots) {
    const x = Math.round((f.x / extent + 0.5) * n),
      z = Math.round((f.z / extent + 0.5) * n);
    for (let j = -radius; j <= radius; j++)
      data.fill(
        Math.round(f.h * 10),
        (z + j) * n + x - radius,
        (z + j) * n + x + radius + 1,
      );
  }
  const tex = new T.DataTexture(data, n, n, T.RedFormat);
  tex.minFilter = tex.magFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return { tex, extent };
}

export function shapeGeometry(kind: Shape, reduced = false) {
  if (kind === "leaf") {
    const g = new T.IcosahedronGeometry(1, reduced ? 0 : 1);
    const v = g.attributes.position;
    for (let i = 0; i < v.count; i++) {
      const p = new T.Vector3().fromBufferAttribute(v, i);
      p.multiplyScalar(1 + 0.145 * Math.sin(p.x * 32 + p.z * 13 + p.y * 41));
      v.setXYZ(i, p.x, p.y, p.z);
    }
    return g;
  }
  if (kind === "disc") return new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  if (kind === "street") return new T.BoxGeometry(1, 1, 1, 1, 1, 96);
  if (kind === "box") return new T.BoxGeometry();
  const g = new T.CylinderGeometry(0.5, 0.5, 1, reduced ? 8 : 24);
  if (kind === "soft") {
    const v = g.attributes.position,
      n = g.attributes.normal;
    const round = (x: number) => Math.sign(x) * Math.abs(x) ** 0.42;
    for (let i = 0; i < v.count; i++) {
      const x = round(v.getX(i) * 2),
        z = round(v.getZ(i) * 2);
      v.setXYZ(i, x * 0.5, v.getY(i), z * 0.5);
      if (Math.abs(n.getY(i)) < 0.5) {
        const normal = new T.Vector3(
          Math.sign(x) * Math.abs(x) ** 3.76,
          0,
          Math.sign(z) * Math.abs(z) ** 3.76,
        ).normalize();
        n.setXYZ(i, normal.x, 0, normal.z);
      }
    }
  }
  return g;
}
const shared = `
varying vec3 wp;
varying vec3 panel;
varying float id;
varying float level;
uniform float night;
`;
const setup = `
vec4 cityPos=instanceMatrix*vec4(position,1.);
wp=cityPos.xyz;
level=uv.y;
id=dot(instanceMatrix[3].xz,vec2(9.23,32.76));
float floors=max(1.,floor(instanceMatrix[1].y*2.08+.45));
panel=vec3(uv*vec2(PANES,floors),abs(normal.y));
`;
const environment = `
uniform vec3 sunDir,skyLight,dusk;
uniform sampler2D field;
uniform float extent;
float sampleHeight(vec2 point){return texture2D(field,point/extent+.5).r*25.5;}
float rand2(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*.1031);
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float grain(vec2 p){
 vec2 a=floor(p),b=fract(p); b=b*b*(3.-2.*b);
 return mix(mix(rand2(a),rand2(a+vec2(1,0)),b.x),mix(rand2(a+vec2(0,1)),rand2(a+1.),b.x),b.y);
}
float occlusion(vec3 p){
 float blocked=0.;
 for(int j=0;j<6;j++){
 float angle=float(j)*1.0472;
 vec2 v=vec2(sin(angle),cos(angle));
 blocked+=smoothstep(p.y,p.y+5.,sampleHeight(p.xz+v*3.3));
 }
 return 1.-blocked*.079;
}
`;
const windows = `
vec2 windowCell=floor(panel.xy);
vec2 q=fract(panel.xy);
float room=rand2(windowCell+id);
float blind=rand2(vec2(windowCell.x,id));
float zone=rand2(vec2(floor(windowCell.x*.25),windowCell.y)+id);
vec2 dd=clamp(fwidth(panel.xy)*.42,vec2(.003),vec2(.18));
vec2 bands=smoothstep(vec2(.039,.068)-dd,vec2(.039,.068)+dd,min(q,1.-q));
float pane=bands.x*bands.y*(1.-panel.z);
float openBlind=smoothstep(.11,.16,q.y)*(1.-smoothstep(.93-room*.23,.97-room*.23,q.y));
float occupancy=.105*rand2(vec2(id,42.));
float lit=smoothstep(.84-night*.28+occupancy,.94-night*.28+occupancy,room*.66+zone*.34)*night;
lit*=.41+.59*rand2(vec2(id,windowCell.y));
diffuseColor.rgb*=mix(.38,.35+.32*blind,pane);
`;
const reflection = `
vec3 viewDir=normalize(wp-cameraPosition);
vec3 N=inverseTransformDirection(normal,viewMatrix);
vec3 R=reflect(viewDir,N);
R.y+=.009*(room-.5);
float cover=0.;
for(int i=1;i<6;i++){
 float dist=float(i*i)*1.35+1.5;
 float obs=sampleHeight(wp.xz+R.xz*dist);
 cover=max(cover,smoothstep(-.12,.28,obs-wp.y-dist*R.y)*(.92-.085*float(i)));
}
vec3 environment=mix(dusk,skyLight,smoothstep(-.04,.52,R.y));
environment=mix(environment,vec3(.025,.04,.059)*(1.-night*.85),max(cover,1.-smoothstep(-.25,.05,R.y)));
float aspect=clamp(dot(R.xz,sunDir.xz),0.,1.);
environment=mix(environment,mix(skyLight,vec3(.14,.24,.32),.38)*(.25+level)*(1.-night*.91),.55*(1.-aspect));
environment*=.62+.59*grain(R.xz*6.+R.y*12.);
float glint=pow(max(0.,dot(R,sunDir)),190.);
float fresnel=pow(1.-abs(dot(N,-viewDir)),3.);
vec3 image=environment*(.5+.55*fresnel)+vec3(1.,.58,.28)*glint*3.*(1.-night);
float ceiling=smoothstep(.71,.79,q.y)*(1.-smoothstep(.83,.91,q.y));
vec3 interior=mix(vec3(1.,.27,.048),vec3(1.,.65,.29),zone);
float lobby=1.-smoothstep(.38,1.05,wp.y);
totalEmissiveRadiance+=lobby*pane*vec3(1.13,.45,.13)*night*(.26+.73*room);
totalEmissiveRadiance+=pane*(image*(.54+blind*.33)+lit*interior*(.14+openBlind*1.37+ceiling*1.31));
`;

export function finishMaterial(
  type: Finish,
  shape: Shape,
  field: ReturnType<typeof heights>,
): T.Material {
  if (shape === "disc") {
    const pool = type === "pool";
    return new T.ShaderMaterial({
      uniforms: { night },
      transparent: true,
      depthWrite: false,
      blending: pool ? T.AdditiveBlending : T.NormalBlending,
      vertexShader:
        "varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);}",
      fragmentShader: `uniform float night;varying vec2 v;void main(){
 float weight=1.-smoothstep(.0,.5,length(v-.5));
 gl_FragColor=${pool ? "vec4(1.,.5,.14,.85*weight*night)" : "vec4(.012,.017,.023,weight*.64)"};
 }`,
    });
  }
  const glass = type === "curtain",
    metal = type === "metal";
  const mat = new T.MeshStandardMaterial({
    roughness: glass ? 0.18 : metal ? 0.39 : 0.82,
    metalness: glass ? 0.38 : metal ? 0.42 : 0,
  });
  mat.customProgramCacheKey = () => type + shape;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      night,
      skyLight,
      dusk,
      sunDir,
      field: { value: field.tex },
      extent: { value: field.extent },
    });
    const bend =
      shape === "street"
        ? "float curve=2.6+4.2*sin(wp.z*.115-2.5);transformed.x+=curve/instanceMatrix[0].x; wp.x+=curve;"
        : "";
    s.vertexShader =
      shared +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
 ${setup.replace("PANES", shape === "box" ? "7." : "24.")}
 ${bend}`,
      );
    const variation =
      type === "pavement"
        ? `
 vec2 pavement=wp.xz*vec2(2.75,3.2);
 pavement.x+=.5*mod(floor(pavement.y),2.);

 vec2 grid=abs(fract(pavement)-.5);
 float seam=smoothstep(.477,.499,max(grid.x,grid.y))*(1.-smoothstep(.08,.4,fwidth(pavement.y)));
 float sidewalk=step(.07,wp.y);
 float patina=grain(wp.xz*3.);
 diffuseColor.rgb*=.85+.1*patina+.09*rand2(floor(wp.xz*470.))+sidewalk*(.12*rand2(floor(pavement))-.34*seam);

 `
        : type === "foliage"
          ? `
 float leaves=grain(wp.xz*13.+wp.y*6.)*.65+grain(wp.xz*28.-wp.y*19.)*.35;
 if(leaves<.22)discard;
 diffuseColor.rgb*=mix(.14,1.58,leaves)*(.68+normal.y*.35);`
          : type === "stone"
            ? `
 diffuseColor.rgb*=.89+.19*rand2(floor(wp.xz*171.+wp.y*158.));`
            : "";
    s.fragmentShader =
      shared +
      environment +
      s.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
 ${glass ? windows : variation.replace("normal.y", "level")}`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
 ${glass ? reflection : type === "lamp" ? "totalEmissiveRadiance+=night*vec3(4.95,2.09,.47);" : ""}`,
        )
        .replace(
          "#include <aomap_fragment>",
          `#include <aomap_fragment>
 ${type !== "lamp" ? "reflectedLight.indirectDiffuse*=occlusion(wp);" : ""}`,
        );
  };
  return mat;
}

export function landscape(shader: T.WebGLProgramParametersWithUniforms) {
  shader.vertexShader =
    "varying vec3 terrain;\n" +
    shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
 terrain=position;`,
    );
  shader.fragmentShader =
    "varying vec3 terrain;\n" +
    environment +
    shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
 vec2 land=terrain.xz+terrain.y*.46;
 float grove=grain(land*.2)*.43+grain(land*.48)*.27+grain(land*1.2)*.21+grain(land*2.)*.09;
 float clearing=smoothstep(.28,.79,grove);
 diffuseColor.rgb*=mix(vec3(.45,.54,.62),vec3(.83,.92,.81),clearing)*(.57+grove*.85);
 `,
    );
}
