const noise = /* glsl */ `
float h3(vec3 p){ p=fract(p*.3183099+vec3(.71,.113,.419)); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vn(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=.5; } return s; }
float fbm3(vec3 p){ float a=.55,s=0.; for(int i=0;i<3;i++){ s+=a*vn(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=.5; } return s; }
`;

export const planetVert = /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec3 vW;
void main(){ vP=normalize(position); vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;

export const planetFrag = /* glsl */ `
precision highp float;
uniform vec3 uSea,uLand,uPeak,uSky,uGlow,uSun; uniform vec3 uSeed;
uniform float uLevel,uRough,uCloud,uLights,uTime,uReveal,uPulse; uniform int uType; uniform mat3 uRot;
varying vec3 vP; varying vec3 vN; varying vec3 vW;
${noise}
vec2 cell(vec3 p){ vec3 i=floor(p),f=fract(p); float a=9.,b=9.,id=0.;
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 g=vec3(x,y,z);
    vec3 o=vec3(h3(i+g),h3(i+g+7.3),h3(i+g+3.9)); vec3 r=g+o-f; float d=dot(r,r);
    if(d<a){b=a;a=d;id=h3(i+g+1.1);} else if(d<b) b=d; }
  return vec2(sqrt(b)-sqrt(a),id); }
float height(vec3 p){
  vec3 q=p*(1.5+uRough*.12)+uSeed;
  if(uType==1) return .32*fbm(q)+.3*(.5+.5*sin(p.y*24.+9.*fbm3(q*1.4)))+.15;
  if(uType==2) return fbm(q)*.75+.2*pow(1.-abs(2.*vn(q*2.6)-1.),6.);
  if(uType==3) return 1.-abs(2.*fbm(q*1.2)-1.)*2.2;
  if(uType==5){ vec2 c=cell(p*3.2+uSeed); return .25+.5*c.y+.1*smoothstep(0.,.12,c.x); }
  if(uType==6) return fbm(q*1.15+.6*fbm3(q*2.));
  return fbm(q+.35*fbm3(q*1.7)); }
void main(){
  float edge=fbm3(vP*4.+uSeed);
  float cut=uReveal*1.15-.08-edge; if(cut<0.) discard;
  vec3 N=normalize(vN), V=normalize(cameraPosition-vW);
  vec3 col; float spec=0.; vec3 emit=vec3(0.); vec3 n=N;
  float sunRaw=dot(N,uSun);
  if(uType==4){
    float w=fbm(vP*vec3(2.,5.,2.)+uSeed+vec3(uTime*.012,0.,0.));
    float y=vP.y*(5.+uRough*.5)+w*1.7; float b=.5+.5*sin(y*2.4), c=.5+.5*sin(y*5.1+1.3);
    col=mix(uSea,uLand,smoothstep(.2,.8,b)); col=mix(col,uPeak,smoothstep(.62,1.,c)*.75);
    float st=length((vP-normalize(vec3(.7,-.32,.62)))*vec3(1.,1.9,1.)); 
    col=mix(col,uGlow,smoothstep(.27,.12,st+.12*(w-.5))*.75);
  } else {
    float e=.006, h=height(vP);
    vec3 t=normalize(cross(vP,abs(vP.y)>.95?vec3(1,0,0):vec3(0,1,0))), bt=cross(vP,t);
    float hx=height(normalize(vP+t*e)), hy=height(normalize(vP+bt*e));
    float L=.22+uLevel*.045; float landM=smoothstep(L,L+.012,h);
    vec3 grad=(t*(hx-h)+bt*(hy-h))/e;
    float bump=(.12+uRough*.035)*(uType==5?.35:1.);
    n=normalize(uRot*normalize(vP-grad*bump*landM));
    float k=clamp((h-L)/(.82-L),0.,1.);
    vec3 grd=mix(uLand,uPeak,smoothstep(.32,.72,k)); grd*=.8+.4*vn(vP*38.+uSeed);
    vec3 sea=mix(uSea*.45,uSea*1.05,smoothstep(L-.22,L,h));
    if(uType==3){ float m=1.-landM; col=mix(grd,uSea,m); emit=uSea*m*(.75+.5*vn(vP*9.+uTime*.12))+uSea*exp(-max(h-L,0.)*34.)*.5; }
    else { col=mix(sea,grd,landM); spec=(1.-landM); }
    if(uType==2){ col=mix(col,uPeak,smoothstep(.45,.8,abs(vP.y)+.35*(h-.5))*.85); spec=max(spec,.5); }
    if(uType==5){ vec2 c=cell(vP*3.2+uSeed); col=mix(uSea,uLand,c.y); col=mix(col,uPeak,smoothstep(.75,.95,c.y)); emit=uGlow*smoothstep(.07,0.,c.x)*.65; spec=1.; }
    if(uType==6) emit+=uGlow*landM*smoothstep(.8,.9,vn(vP*30.+uSeed))*.35*(.6+.4*sin(uTime*.8+h*30.));
    if(uLights>0.){ float g=smoothstep(.62-uLights*.025,.8,fbm3(vP*7.+uSeed*2.)); vec2 c=cell(vP*(uType==7?26.:34.)); 
      float dots=smoothstep(.45,.8,c.x)*step(.35,c.y); float night=smoothstep(.12,-.18,sunRaw);
      emit+=uGlow*landM*g*dots*night*(uType==7?2.6:1.7); }
  }
  float dif=max(dot(n,uSun),0.); float soft=smoothstep(-.12,.35,sunRaw);
  float cl=0.;
  if(uCloud>0.&&uType!=4){ vec3 cp=vP*vec3(2.2,3.4,2.2)+uSeed*1.7+vec3(uTime*.014,0.,uTime*.008);
    float c=fbm(cp+.7*fbm3(cp*1.3)); cl=smoothstep(.72-uCloud*.032,.86-uCloud*.02,c)*.88; }
  vec3 lit=col*(dif*1.25*soft+.035);
  lit+=spec*pow(max(dot(reflect(-uSun,n),V),0.),48.)*.34*soft*(uType==5?uPeak:vec3(1.,.96,.88));
  lit=mix(lit,mix(vec3(1.),uSky,.25)*(max(sunRaw,0.)*1.05+.03),cl);
  emit*=(1.-cl*.8);
  float f=pow(1.-max(dot(N,V),0.),3.);
  lit+=uSky*f*(.12+.9*soft)*(1.+uPulse*.6);
  vec3 o=lit+emit;
  o+=uGlow*smoothstep(.07,0.,cut)*step(uReveal,.995)*2.2;
  gl_FragColor=vec4(o,1.); }`;

export const airFrag = /* glsl */ `
precision highp float; uniform vec3 uSky,uSun; uniform float uReveal,uPulse; varying vec3 vP; varying vec3 vN; varying vec3 vW;
void main(){ vec3 V=normalize(cameraPosition-vW), N=normalize(vN); float d=max(-dot(N,V),0.);
  float a=pow(smoothstep(0.,.62,d),2.6)*smoothstep(-.45,.6,dot(N,uSun));
  gl_FragColor=vec4(uSky*a*(1.05+uPulse*.8)*uReveal,1.); }`;

export const ringFrag = /* glsl */ `
precision highp float; uniform vec3 uLand,uPeak,uSun,uCenter,uSeed; uniform float uReveal; varying vec3 vP; varying vec3 vW; varying vec3 vL;
${noise}
void main(){ float r=length(vL.xy); float u=(r-1.45)/.95; float b=fbm(vec3(u*16.,uSeed.x,0.));
  float a=smoothstep(0.,.06,u)*smoothstep(1.,.86,u)*(.12+.95*smoothstep(.28,.7,b));
  vec3 q=vW-uCenter; float s=dot(q,uSun); float d=length(q-uSun*s); float sh=s<0.?smoothstep(.93,1.06,d):1.;
  gl_FragColor=vec4(mix(uLand,uPeak,b)*(.08+.95*sh),a*.85*smoothstep(u,u+.05,uReveal*1.1)); }`;
export const ringVert = /* glsl */ `
varying vec3 vP; varying vec3 vW; varying vec3 vL;
void main(){ vL=position; vP=position; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;

export const dustVert = /* glsl */ `
attribute vec3 aFrom; attribute vec3 aDir; attribute vec4 aRnd;
uniform float uFly,uFall,uAlpha,uTime,uScale; uniform vec3 uA,uB,uC; varying vec3 vC; varying float vA;
void main(){
  float k=smoothstep(aRnd.x*.45,aRnd.x*.45+.55,uFly);
  float r=.35+2.3*pow(aRnd.y,.75); float an=aRnd.z*6.2832+uTime*(.9/(r+.25))+floor(aRnd.w*3.)*2.094+r*1.9;
  vec3 sw=vec3(cos(an)*r,(aRnd.x-.5)*.5*exp(-r*.5)+.12*sin(an*2.+uTime),sin(an)*r);
  sw.yz=mat2(.90,-.43,.43,.90)*sw.yz;
  vec3 arc=vec3(sin(aRnd.z*9.),cos(aRnd.w*9.),sin(aRnd.y*7.))*sin(k*3.1416)*.9;
  vec3 p=mix(aFrom,sw,k)+arc;
  float c=smoothstep(aRnd.y*.4,aRnd.y*.4+.6,uFall);
  p=mix(p,aDir*1.01,c*c);
  vC=mix(mix(uA,uB,aRnd.w),uC,step(.8,aRnd.z)); vA=uAlpha*(.35+.65*aRnd.x);
  vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
  gl_PointSize=uScale*(.6+1.5*aRnd.w*aRnd.w)/-mv.z; }`;
export const dustFrag = /* glsl */ `
precision highp float; varying vec3 vC; varying float vA;
void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(vC*1.2,smoothstep(.5,.05,d)*vA); }`;
