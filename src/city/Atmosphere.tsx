import * as T from "three";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { night, useStore } from "../state";
import { skyLight, dusk, sunDir } from "./materials";
const sky = `
varying vec3 ray;
uniform vec3 sun,topColor,horizon;
uniform float tick,day;
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){
 vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float fbm(vec2 p){
 float a=.5,v=0.;
 for(int i=0;i<6;i++){v+=a*noise(p); p=mat2(1.7,1.2,-1.2,1.7)*p;a*=.52;}
 return v;
}
void main(){
 vec3 d=normalize(ray);
 float h=max(0.,d.y);
 float s=length(d-sun);

 float noon=smoothstep(.16,.63,sun.y);
 float facing=exp(-s*2.35);
 vec3 base=mix(horizon,topColor,.77*(1.-facing)*(1.-noon));
 vec3 c=mix(base,topColor,smoothstep(-.013,.269,h));
 vec2 p=d.xz/(h+.084)*vec2(1.45,1.07)+tick*.015;
 float f=fbm(p+fbm(p*.72)*.47);
 float clouds=smoothstep(.445,.595,f)*smoothstep(.025,.145,h);
 vec3 rim=mix(horizon*1.44,vec3(1.25),noon);
 vec3 shadow=mix(topColor*.57,mix(horizon,vec3(1.),.5),noon);
 c=mix(c,mix(rim,shadow,smoothstep(.48,.69,f)),clouds*.82);
 c+=day*vec3(1.,.44,.132)*(.5*facing+.97*exp(-s*15.));
 c+=day*vec3(3.,2.2,1.55)*(1.-smoothstep(.017,.019,s));
 c+=vec3(.48,.57,.7)*step(.9991,hash(floor(d.xy*940.)))*smoothstep(.06,.34,h)*(1.-day);

 // Airlight increases through the longer viewing path near the horizon.
 float air=exp(-h*8.);
 float mu=max(0.,dot(d,sun));
 c=mix(c,base,air*.34)+day*air*(vec3(.03,.048,.086)*(1.+mu*mu)+vec3(.28,.135,.048)*pow(mu,14.));
 for(int i=0;i<3;i++){
 float b=float(i);
 vec2 az=d.xz*(2.45+.52*b)+b*7.;
 float m=.012+.042*noise(az)+.02*noise(az*2.6)+.011*noise(az*5.7)+.005*noise(az*9.3)-.013*b-.026*facing;
 vec3 ridge=mix(base,topColor*.63,.21+b*.127);
 c=mix(c,ridge,1.-smoothstep(m-.012,m+.006,d.y));
 }
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
}`;
export function Atmosphere({ tier }: { tier: number }) {
  const shadows = useStore((s) => s.shadows);
  const size = [512, 1024, 2048, 3072][tier];
  const light = useRef<T.DirectionalLight>(null!),
    fill = useRef<T.HemisphereLight>(null!),
    dome = useRef<T.Mesh>(null!);
  const u = useMemo(
    () => ({
      topColor: { value: new T.Color() },
      horizon: { value: new T.Color() },
      sun: { value: new T.Vector3() },
      day: { value: 1 },
      tick: { value: 0 },
    }),
    [],
  );
  // Only static city instances cast shadows. Camera position controls their LOD.
  const previous = useRef({
    time: NaN,
    position: new T.Vector3(),
    city: useStore.getState().city,
    greenery: false,
  });
  const clockTime = useRef(useStore.getState().time);
  useFrame(({ clock, scene, camera }, dt) => {
    const { time, rain, mode } = useStore.getState();
    const difference =
      T.MathUtils.euclideanModulo(time - clockTime.current + 12, 24) - 12;
    clockTime.current =
      mode === "Cycle"
        ? clockTime.current + difference * (1 - Math.exp(-dt * 9))
        : time;
    const t = clockTime.current;
    const { city, greenery } = useStore.getState();
    const last = previous.current;
    const shadow = light.current.shadow;
    shadow.autoUpdate = false;
    if (!shadows) last.time = NaN;
    else if (
      !shadow.map ||
      last.time !== t ||
      last.city !== city ||
      last.greenery !== greenery ||
      !last.position.equals(camera.position)
    ) {
      shadow.needsUpdate = true;
      last.time = t;
      last.city = city;
      last.greenery = greenery;
      last.position.copy(camera.position);
    }
    const angle = ((t - 6.82) * Math.PI) / 12;
    const elev = Math.sin(angle);
    const day = T.MathUtils.smoothstep(elev, -0.26, 0.085),
      noon = T.MathUtils.smoothstep(elev, 0.05, 0.56);
    night.value = 1 - T.MathUtils.smoothstep(elev, -0.075, 0.32);
    const live = (dome.current.material as T.ShaderMaterial).uniforms;
    live.tick.value = clock.elapsedTime;
    u.day.value = day;
    u.sun.value
      .set(
        Math.cos(angle) * 0.069,
        elev * 0.72,
        -0.86 + 0.62 * Math.max(elev, 0),
      )
      .normalize();
    u.topColor.value
      .set("#08112a")
      .lerp(new T.Color("#475682"), day)
      .lerp(new T.Color("#3182c3"), noon);
    u.horizon.value
      .set("#2a4269")
      .lerp(new T.Color("#ffb17b"), day)
      .lerp(new T.Color("#deedfa"), noon);
    if (rain) {
      u.horizon.value.lerp(new T.Color("#798699"), day * 0.85);
      u.topColor.value.lerp(new T.Color("#46536a"), day * 0.8);
      u.day.value *= 0.12;
    }
    live.day.value = u.day.value;
    skyLight.value.copy(u.topColor.value);
    dusk.value.copy(u.horizon.value);
    sunDir.value.copy(u.sun.value);
    const fog = scene.fog as T.FogExp2;
    fog.density = rain ? 0.013 : 0.0052;
    fog.color.copy(u.horizon.value).lerp(new T.Color("#747c99"), day * 0.58);
    dome.current.position.copy(camera.position);
    light.current.position.set(
      Math.cos(angle) * 22 + Math.max(0, elev) * 46,
      16 + Math.max(0, elev) * 69,
      -62 + Math.max(elev, 0) * 42,
    );
    light.current.intensity = day * (rain ? 0.6 : 4.2);
    light.current.color.set("#ffb064").lerp(new T.Color("#fff6de"), noon);
    fill.current.intensity = 0.46 + day * 1.13;
  });
  return (
    <>
      <fogExp2 attach="fog" args={["#ffcfaa", 0.0065]} />
      <mesh ref={dome} frustumCulled={false}>
        <sphereGeometry args={[600, 36, 24]} />
        <shaderMaterial
          side={T.BackSide}
          depthWrite={false}
          uniforms={u}
          vertexShader="varying vec3 ray; void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}"
          fragmentShader={sky}
        />
      </mesh>
      <hemisphereLight ref={fill} args={["#dbe7ff", "#a78d7d", 2]} />
      <directionalLight
        ref={light}
        key={size}
        castShadow={shadows}
        shadow-mapSize={[size, size]}
        shadow-camera-left={-64}
        shadow-camera-right={64}
        shadow-camera-top={64}
        shadow-camera-bottom={-64}
        shadow-camera-far={190}
        shadow-normalBias={0.026}
        shadow-bias={-0.00014}
        shadow-radius={2}
      />
    </>
  );
}
export function Rain() {
  const drops = useMemo(() => {
    const vertices = [];
    for (let i = 0; i < 3800; i++) {
      const x = Math.sin(i * 147.76) * 29,
        y = (i * 7.881) % 40,
        z = Math.cos(i * 279.311) * 29;
      vertices.push(x, y, z, x + 0.055, y - 0.38, z);
    }
    return new T.BufferAttribute(new Float32Array(vertices), 3);
  }, []);
  const rain = useRef<T.LineSegments>(null!);
  useFrame(({ camera }, dt) => {
    rain.current.position.copy(camera.position);
    rain.current.position.y -= 20;
    const offset = Math.min(dt, 0.12) * 20;
    for (let i = 0; i < drops.count; i += 2) {
      const y = (drops.getY(i) + 40 - offset) % 40;
      drops.setY(i, y);
      drops.setY(i + 1, y - 0.38);
    }
    drops.needsUpdate = true;
  });
  return (
    <lineSegments ref={rain} position-y={-20} frustumCulled={false}>
      <bufferGeometry>
        <primitive object={drops} attach="attributes-position" />
      </bufferGeometry>
      <lineBasicMaterial
        color="#dfecff"
        transparent
        opacity={0.25}
        depthWrite={false}
      />
    </lineSegments>
  );
}
export function River({ length, tier }: { length: number; tier: number }) {
  const size = [256, 512, 768, 1024][tier];
  const water = useMemo(() => {
    const w = new Reflector(new T.PlaneGeometry(38, length), {
      textureWidth: size,
      textureHeight: size,
      multisample: 0,
      color: 0x5285a0,
    });
    const m = w.material as T.ShaderMaterial;
    m.uniforms.tick = { value: 0 };
    m.uniforms.sunDir = sunDir;
    m.uniforms.night = night;
    m.vertexShader =
      "varying vec3 waterPos;\n" +
      m.vertexShader.replace(
        "vUv = textureMatrix",
        "waterPos=(modelMatrix*vec4(position,1.)).xyz; vUv = textureMatrix",
      );
    m.fragmentShader =
      `uniform float tick,night;
    uniform vec3 sunDir;
    varying vec3 waterPos;
    ` +
      sky.slice(sky.indexOf("float hash"), sky.indexOf("void main")) +
      m.fragmentShader
        .replace(
          "vec4 base = texture2DProj( tDiffuse, vUv );",
          `
    vec2 point=waterPos.xz;
    vec2 uv=vUv.xy/vUv.w;
    vec3 V=normalize(cameraPosition-waterPos);
    vec2 ripple=vec2(noise(point*vec2(4.,11.)+tick*.71),noise(point*vec2(1.8,6.)-tick*.6))-.5;
    ripple+=.45*(vec2(noise(point*vec2(12.,25.)+tick),noise(point*vec2(7.,34.)-tick))-.5);
    float resolve=1.-smoothstep(42.,130.,length(cameraPosition-waterPos));
    ripple*=mix(.22,1.,resolve);
    vec2 distortion=ripple*vec2(.005,.019);
    vec3 ref=texture2D(tDiffuse,uv+distortion).rgb;
    ref+=texture2D(tDiffuse,uv+distortion*.79).rgb;
    ref+=texture2D(tDiffuse,uv+distortion*1.21).rgb;
    float fresnel=pow(1.-abs(V.y),3.);
    vec3 water=mix(vec3(.022,.124,.151)*(1.-.87*night),ref/3.,.36+.59*fresnel);
    vec3 normal=normalize(vec3(ripple.x*.17,1.,ripple.y*.39));
    float glitter=pow(max(0.,dot(reflect(-V,normal),sunDir)),230.);
    water+=vec3(2.8,1.62,.77)*glitter*(1.-night)*(.14+resolve);
    vec4 base=vec4(water,1.);
    `,
        )
        .replace("blendOverlay( base.rgb, color )", "base.rgb");
    return w;
  }, [length, size]);
  useEffect(
    () => () => {
      water.geometry.dispose();
      water.dispose();
    },
    [water],
  );
  useFrame(({ clock }) => {
    (water.material as T.ShaderMaterial).uniforms.tick.value =
      clock.elapsedTime;
  });
  return (
    <primitive
      object={water}
      position={[18, -0.32, 0]}
      rotation-x={-Math.PI / 2}
    />
  );
}
