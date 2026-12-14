/**
 * Silk, as GLSL: a long saree hanging in space.
 *
 * Fold geometry is evaluated three times per vertex so normals and thread directions are exact,
 * then lit per pixel as satin: highlights stretch across the floating threads instead of forming
 * round plastic spots, and the colour shifts with the viewing angle the way shot silk does.
 */
const noise = /* glsl */ `
vec3 hash3(vec2 p){ vec3 q = vec3(dot(p,vec2(127.1,311.7)), dot(p,vec2(269.5,183.3)), dot(p,vec2(419.2,371.9))); return fract(sin(q)*43758.5453); }
float vnoise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash3(i).x, hash3(i+vec2(1,0)).x, f.x), mix(hash3(i+vec2(0,1)).x, hash3(i+vec2(1,1)).x, f.x), f.y)*2.-1.;
}
`;

export const ribbonShape = /* glsl */ `
uniform float uTime, uSpread, uStir;
uniform vec3 uTouch;
${noise}
const float LEN = 11.;
vec3 ribbonAt(vec2 uv){
  float s = uv.x, w = uv.y - .5;
  float t = uTime;
  float x = (s-.5)*LEN;
  float br = .22*sin(t*.23);
  vec3 c = vec3(x, .40*sin(x*.62+br) + .08*sin(x*1.5+.8*sin(t*.2)), .62*cos(x*.48+.3+br));
  float th = .60*sin(x*.55+1.9+br) + .22*sin(x*1.15+.9*sin(t*.17));
  float width = 2.15*(1.-.16*(.5+.5*sin(x*.8+.7)));
  vec3 across = vec3(.10*sin(x*.7), cos(th), sin(th));
  vec3 face = normalize(cross(vec3(1.,.21*cos(x*.62+.5),-.3*sin(x*.48+.3)), across));
  // gathers run along the length and loosen towards the free end (the pallu)
  float loose = mix(1., .42, smoothstep(.36,.06,s));
  float q = w + .05*vnoise(vec2(x*.7, t*.10)) ;
  float p1 = q*17. + 1.5*vnoise(vec2(x*.42, q*1.3+t*.04));
  float p2 = q*33. + 2.1*vnoise(vec2(x*.8+4., q*2.));
  float a1 = .125*loose*(1.-uSpread*.45), a2 = .036*loose;
  float z = a1*sin(p1) + a2*sin(p2);
  float y = w - (.6*a1*cos(p1) + .4*a2*cos(p2))*.34;
  // wind: a travelling swell, strongest at the free end
  float wind = mix(.035,.16, smoothstep(.45,0.,s));
  z += wind*sin(x*1.9 + w*1.4 + t*.95) + .5*wind*vnoise(vec2(x*1.3+t*.35, w*2.4));
  vec3 p = c + across*(y*width) + face*z;
  vec2 d = p.xy - uTouch.xy;
  float g = exp(-dot(d,d)*2.6);
  p.z -= uStir*g*(.42 + .09*sin(length(d)*9. - t*4.5));
  return p;
}
`;

export const ribbonVertex = /* glsl */ `
varying vec2 vUv; varying vec3 vN, vT, vB, vP; varying float vZ;
${ribbonShape}
void main(){
  vUv = uv;
  vec3 p = ribbonAt(uv);
  vec3 du = ribbonAt(uv+vec2(.0009,0.)) - p, dv = ribbonAt(uv+vec2(0.,.003)) - p;
  vT = normalize(du); vB = normalize(dv);
  vN = normalize(cross(du,dv));
  vP = p; vZ = 0.;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
}
`;

/** Shared satin lighting + weave. MODE 0 = drape, 1 = ribbon. */
export const silkFragment = (mode: 0 | 1) => /* glsl */ `
precision highp float;
varying vec2 vUv; varying vec3 vN, vT, vB, vP; varying float vZ;
uniform vec3 uSilk, uShot, uEdge, uGold;
uniform sampler2D uBorderTex, uBodyTex, uPalluTex;
uniform float uTimeF, uFade;
uniform vec2 uKey;                                         // moves the window: the sweep of light as the cloth arrives, then the pointer

float satin(vec3 T, vec3 H, float n){ float d = dot(T,H); return pow(max(0.,1.-d*d), n); }
float h21(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
float sn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float grain(vec2 p){ return fract(sin(dot(floor(p),vec2(12.9898,78.233)))*43758.5453); }

void main(){
  vec3 V = normalize(cameraPosition - vP);
  vec3 N = normalize(vN); if(dot(N,V)<0.) N = -N;
  vec3 T = normalize(vT), B = normalize(vB);

  // ---- weave: where gold thread floats above the silk
  float gold = 0.; vec3 ground = uSilk; vec2 cell;
#if ${mode} == 0
  float along = vUv.y*4.2, depth = (1.-vUv.x)/.085;          // border on the leading edge
  if(depth < 1.){ gold = texture2D(uBorderTex, vec2(along, depth)).r; ground = mix(uEdge, uSilk, smoothstep(.62,1.,depth)); }
  cell = vUv*vec2(1500.,900.);
#else
  float s = vUv.x*11., w = vUv.y;
  float lower = w/.17, upper = (1.-w)/.10;
  gold = texture2D(uBodyTex, vec2(s*1.15, w*2.3)).r*.95;
  ground = uSilk;
  float pal = s/1.9;
  if(pal < 1.){ gold = texture2D(uPalluTex, vec2(pal, w*1.12)).r; ground = mix(uEdge, uSilk, smoothstep(.86,1.,pal)); }
  if(lower < 1.){ gold = texture2D(uBorderTex, vec2(s*.62, lower)).r; ground = mix(uEdge, uSilk, smoothstep(.66,1.,lower)*step(1.,pal)); }
  if(upper < 1.){ gold = texture2D(uBorderTex, vec2(s*1.05, upper)).r; ground = mix(uEdge, uSilk, smoothstep(.66,1.,upper)*step(1.,pal)); }
  cell = vec2(s*520., w*900.);
#endif
#if ${mode} == 0
  float roll = 1.-smoothstep(0.,.10,depth);                    // the hem is turned under, so its edge is round and casts inwards
  N = normalize(N + T*roll*.85);
#endif
  // individual threads: only resolved when close enough not to shimmer
  float px = max(fwidth(cell.x), fwidth(cell.y));
  float near = 1.-smoothstep(.35,1.1,px);
  float thread = (sin(cell.x*3.1416)*.5+.5)*(sin(cell.y*3.1416)*.5+.5);
  float jit = grain(cell)-.5;
  N = normalize(N + near*.10*(T*(sin(cell.x*3.1416)) + B*(sin(cell.y*3.1416))) + T*jit*.05*near);

  // slubs: the long uneven threads that tell handloom silk from satin print, plus fine hand creases
#if ${mode} == 0
  vec2 sl = vec2(vUv.x*620., vUv.y*9.); vec2 sw = vec2(vUv.x*14., vUv.y*420.); vec2 cr = vec2(vUv.x*38.+vUv.y*5., vUv.y*7.);
#else
  vec2 sl = vec2(vUv.x*70., vUv.y*330.); vec2 sw = vec2(vUv.x*1500., vUv.y*7.); vec2 cr = vec2(vUv.x*30., vUv.y*26.+vUv.x*9.);
#endif
  float slub = (sn(sl)-.5)*(1.-smoothstep(.5,1.4,max(fwidth(sl.x),fwidth(sl.y)))) + .6*(sn(sw)-.5)*(1.-smoothstep(.5,1.4,max(fwidth(sw.x),fwidth(sw.y))));
  N = normalize(N + (sn(cr)-.5)*.20*B + (sn(cr*2.3+7.)-.5)*.11*T + slub*.045*T);
  ground *= 1.+slub*.11;

  // ---- light: a tall warm window from the right, a soft rose bounce from the left
  vec3 L1 = normalize(vec3(.62+uKey.x,.50+uKey.y,.66)), L2 = normalize(vec3(-.80,.18,.50)), L3 = normalize(vec3(.05,-.75,.55));
  vec3 C1 = vec3(1.0,.93,.83)*1.75, C2 = vec3(.95,.66,.66)*.62, C3 = vec3(.75,.55,.62)*.22;
  float d1 = max(0.,dot(N,L1)), d2 = max(0.,dot(N,L2)), d3 = max(0.,dot(N,L3));
  vec3 H1 = normalize(L1+V), H2 = normalize(L2+V);
  float ndv = max(0.,dot(N,V));
  float fres = pow(1.-ndv,3.);

  // shot silk: warp and weft of different colour, traded by angle
  float shot = clamp(fres*1.15 + .30*pow(1.-abs(dot(T,V)),2.)*(1.-d1), 0., 1.);
  vec3 albedo = mix(ground, uShot, shot*.42);
  float occl = mix(.34, 1., smoothstep(.15,.95,ndv));
#if ${mode} == 0
  occl *= mix(.42,1.,smoothstep(-.11,.075,vZ));
#endif

  vec3 diff = albedo*(C1*pow(d1,1.25)*.85 + C2*d2*.8 + C3*d3 + vec3(.075,.055,.065));
  float s1 = satin(T,H1,70.)*smoothstep(0.,.35,d1), s1b = satin(B,H1,12.)*pow(d1,2.), s2 = satin(T,H2,30.)*d2;
  vec3 sheen = mix(albedo*2.5+.03, vec3(1.,.86,.78), .10);
  vec3 col = diff*occl + sheen*(C1*(s1*.40+s1b*.12)*(1.+slub*.5) + C2*s2*.26)*occl + uShot*fres*.10*occl;

  // ---- zari: metal-wrapped thread, brighter and tighter than silk, with a broken glint
  float glint = .72 + .5*grain(cell*.5) ;
  vec3 gcol = uGold*(C1*(pow(d1,1.4)*.62 + satin(B,H1,70.)*1.25*glint + satin(T,H1,24.)*.5) + C2*(d2*.5+satin(B,H2,40.)*.6) + vec3(.10,.075,.05));
  gcol += vec3(1.,.9,.68)*pow(max(0.,dot(N,H1)),90.)*.9*glint;
  col = mix(col, gcol*mix(.55,1.,occl)*mix(1.,.82+.36*thread,near), smoothstep(.25,.7,gold)*.94);

  col = col/(1.+col*.32);                                   // gentle shoulder, keeps burgundy saturated
  gl_FragColor = vec4(col, uFade);
  #include <colorspace_fragment>
}
`;
