/**
 * The figures printed on the desk, all from computer science, maths, data and AI. Each is a small shader function: for a
 * point u it answers how bright the letter there is, how gold, and whether it is on the figure at all. Brightness alone
 * draws the picture, which is how ASCII art works. What moves in them comes from demos.ts.
 *
 * A corner of the desk has three. The first is the one every page shows; on the sign-in page they turn into each other.
 */
import { BINS, bars, descent, galton, type Hand, hanoi, kmeans, network, routes, type Spin, slide, tree } from "./demos";

export type Figure = {
  name: string;
  says: string;
  /** What pointing at it does. */
  play: string;
  /** Numbers for the shader, four at a time; always the same amount. It reads them with D(at + i). */
  data?: (t: number, spin: Spin, hand: Hand) => number[];
  /** Body of vec3 f(vec2 u, vec3 l, float fall, float t, vec2 spin, vec3 hand): u about -1.5 to 1.5, l towards the lamp, t its own clock. */
  glsl: (at: number) => string;
};

/** The world's land, 120 x 60 dots, one bit each. From Natural Earth's 1:110m land outline (public domain). */
export const LAND =
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAfwP8AAAAAAAAAAAAAAAD////ADwAAAYAAAAAAAFB8f/+AAAAAAHgAAAAAA4K4B/+AAAAgH/9BAAA+AX2/g/8AAMAD////+Ah////54/gAB/n///////B////xweDgHv////////B///+DAMAAPf///////8AYP/+D4AAAPP/////+BAAAD//z8AACGf/////8DAAAB//7+AAFf///////CAAAA///7AAB////////AAAAAf//4AAB///////8AAAAAf//gAAH/4d////5AAAAAf//AAAHB/+////gAAAAAf/+AAAHAX+///8iAAAAAP/8AAAD8A////8MAAAAAH/4AAAH+b////+AAAAAAD8IAAAP//9///+AAAAAAA8AAAAf//+f//8AAAAAAAYAAAA///fx//wAAAAAAAcggAA////g+eAAAAAAAAHgAAA///vA4PCAAAAAAAAwAAA///8AYHAAAAAAAAAR4AAf//+AYBAAAAAAAAAD8AAP//+AAEBAAAAAAAAD/gAEP/8AAMIAAAAAAAAD/gAAH/4AAGYAAAAAAAAH/4AAH/wAAGaIAAAAAAAH//AAD/gAACAHAAAAAAAH//AAD/gAAAADgAAAAAAD//AAD/gAAAAAAAAAAAAD/+AAD/yAAAAZAAAAAAAA/+AAD/mAAAB9gAAAAAAAf+AAD/EAAAD/gAAAAAAAf8AAB/MAAAP/wAAAAAAA/wAAB+AAAAP/4AAAAAAA/wAAB+AAAAP/4AAAAAAA/gAAA8AAAAP/4AAAAAAA/AAAAgAAAAEDwAAAAAAA+AAAAAAAAAABwCAAAAAB4AAAAAAAAAAAACAAAAABwAAAAAAAAAAAAMAAAAABwAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIAAAAAD0H///gAAAAAAA4AAAP//+/////AAAAAP18AAf/////////wAB////gAH//////////gAD///+AY///////////AAH////9////////////g////////////////////////////////////////";

export const TOOLS = `
const vec3 SUN=vec3(-.49,.64,.59);
#define D(i) texelFetch(data,ivec2(i,0),0)
// the line of sight through u, and both lights, seen from a turned object: straight on, no perspective
#define LOOK(tilt,yaw) vec3 o=turn(vec3(u,3.),tilt,yaw),d=turn(vec3(0,0,-1),tilt,yaw),s=turn(SUN,tilt,yaw),w=turn(l,tilt,yaw);
mat2 R(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
vec3 turn(vec3 v,float tilt,float yaw){v.yz=R(tilt)*v.yz;v.xz=R(yaw)*v.xz;return v;}
// a flat drawing, turned
vec2 flat2(vec2 u,vec2 spin){vec3 o=turn(vec3(u,3.),spin.y,spin.x),d=turn(vec3(0,0,-1),spin.y,spin.x);return (o-d*o.z/d.z).xy;}
// how bright a surface facing n is, in light from the window and from the lamp
float shade(vec3 n,vec3 sun,vec3 lampward,float fall){float d=max(0.,dot(n,sun));return .16+1.05*d*d+.6*max(0.,dot(n,lampward))*fall;}
// how far q is from the line a to b (x), and how far along it (y)
vec2 along(vec2 q,vec2 a,vec2 b){b-=a;q-=a;float k=clamp(dot(q,b)/max(dot(b,b),1e-5),0.,1.);return vec2(length(q-b*k),k);}
float loss(vec2 p){return .62*cos(1.9*p.x+.5)*cos(1.7*p.y-.4)+.16*dot(p,p)-.35;}
// n lines, then where the signal is on each
vec3 lines(vec2 u,int at,int n,float dim){vec3 r=vec3(0);for(int i=0;i<n;i++){vec4 e=D(at+i);vec2 k=along(u,e.xy,e.zw);if(k.x>.045)continue;float s=D(at+n+i).x,lit=s>0.&&s<1.?smoothstep(.2,.0,abs(k.y-s)):0.;vec3 c=vec3(dim+.8*lit,lit,1.);if(c.x>r.x)r=c;}return r;}
// n balls over what is already drawn
vec3 balls(vec3 r,vec2 u,vec3 l,float fall,int at,int n,float size){float depth=-9.;for(int i=0;i<n;i++){vec4 c=D(at+i);vec2 q=(u-c.xy)/size;float k=dot(q,q);if(k<1.&&c.z>depth){depth=c.z;vec3 n=vec3(q,sqrt(1.-k));float g=clamp(c.w,0.,1.);r=vec3(shade(n,SUN,l,fall)*(1.+.12*c.z)+g*(.2+.35*n.z),g,1.);}}return r;}
// an upright drum round the origin, h high each way: distance, and which way its surface faces
vec4 drum(vec3 o,vec3 d,float r,float h){float a=dot(d.xz,d.xz),b=dot(o.xz,d.xz),q=b*b-a*(dot(o.xz,o.xz)-r*r);if(q<0.)return vec4(99.);
 float z=(-b-sqrt(q))/a;vec3 p=o+d*z;if(abs(p.y)<h)return vec4(z,p.x/r,0.,p.z/r);z=(-sign(d.y)*h-o.y)/d.y;p=o+d*z;return dot(p.xz,p.xz)<r*r?vec4(z,0.,-sign(d.y),0.):vec4(99.);}
// a pyramid cut into smaller pyramids n times
float cut(vec3 p,int n){float k=1.;for(int i=0;i<n;i++){if(p.x+p.y<0.)p.xy=-p.yx;if(p.x+p.z<0.)p.xz=-p.zx;if(p.y+p.z<0.)p.yz=-p.zy;p=p*2.-1.;k*=2.;}return (max(abs(p.x+p.y)-p.z,abs(p.x-p.y)+p.z)-1.)/(1.7320508*k);}`;

const SLIDE = "Slide across it to run it forwards and backwards.";

const GRADIENT_DESCENT: Figure = {
  name: "Gradient descent",
  says: "The ball rolls down to the lowest point. This is how AI learns.",
  play: "Point anywhere to drop the ball there.",
  data: descent,
  glsl: (at) => `LOOK(.62+spin.y,t*.16+spin.x)vec3 ball=D(${at}).xyz;
 vec3 c=o-ball-vec3(0,.17,0);float b=dot(c,d),q=b*b-dot(c,c)+.05;float near=q>0.?-b-sqrt(q):99.;
 float z=1.2,last=1.;for(int i=0;i<44;i++){vec3 p=o+d*z;last=p.y-loss(p.xz);if(last<0.)break;z+=max(.03,last*.5);if(z>5.)break;}
 vec3 p=o+d*z;if(near<z&&near<9.){vec3 n=normalize(o+d*near-ball-vec3(0,.17,0));return vec3(.55+.5*max(0.,dot(n,s)),1.,1.);}
 if(last>=0.||max(abs(p.x),abs(p.z))>1.5)return vec3(0);float e=.03;vec3 n=normalize(vec3(loss(p.xz-vec2(e,0))-loss(p.xz+vec2(e,0)),2.*e,loss(p.xz-vec2(0,e))-loss(p.xz+vec2(0,e))));
 vec2 g=abs(fract(p.xz*2.+.5)-.5);float grid=smoothstep(.16,.08,min(g.x,g.y)),high=smoothstep(-.8,.75,p.y);return vec3((.05+.3*pow(max(0.,dot(n,s)),2.)+.3*max(0.,dot(n,w))*fall)+grid*(.12+.62*high),smoothstep(.45,.0,length(p-ball)),1.);`,
};

const DONUT: Figure = {
  name: "donut.c",
  says: "A famous C program that draws a spinning donut out of letters.",
  play: "Point at it to take a bite.",
  glsl: () => `u*=.8;vec2 m=u-hand.xy*.8;float bite=min(length(m),min(length(m-vec2(.3,.16)),length(m-vec2(.2,-.28))))-.32*hand.z;if(bite<0.)return vec3(0);
 LOOK(1.+.28*sin(t*.55)+spin.y,t*.5+spin.x)float z=1.3,q=1.;vec3 p=o;for(int i=0;i<40;i++){p=o+d*z;q=length(vec2(length(p.xz)-.86,p.y))-.4;if(q<.01||z>4.7)break;z+=q;}
 if(q>.03)return vec3(0);vec2 c=normalize(p.xz)*.86;vec3 n=normalize(p-vec3(c.x,0,c.y));float light=max(0.,dot(n,s)),crumb=hand.z*smoothstep(.1,.05,bite);
 return vec3(.1+.95*pow(light,1.6)+.5*max(0.,dot(n,w))*fall+.45*crumb,(1.-crumb)*smoothstep(-.03,.03,p.y-.17-.09*sin(atan(p.x,p.z)*6.)),1.);`,
};

const MANDELBROT: Figure = {
  name: "The Mandelbrot set",
  says: "One short formula, z² + c, repeated. One of its first pictures was printed in plain characters too.",
  play: "Point at it: every spot has its own Julia set.",
  glsl: () => `vec2 mid=vec2(-.62,0),p=flat2(u,spin+vec2(.25*sin(t*.4),.15*sin(t*.31)))*.86,c=mix(p,hand.xy*.86,hand.z)+mid,z=p*1.25*hand.z;float n=0.;for(int i=0;i<60;i++){z=vec2(z.x*z.x-z.y*z.y,2.*z.x*z.y)+c;if(dot(z,z)>16.)break;n+=1.;}
 if(n>59.)return vec3(.56+.24*sin(9.*length(z)-t),0,1);n+=1.-log2(log2(dot(z,z))*.5);float k=clamp((n-2.6)/9.,0.,1.),wave=.5+.5*sin(n*1.1-t*1.6);return vec3(k*(.55+.6*wave),k*(.4+.6*wave),step(.06,k));`,
};

const BUBBLE_SORT: Figure = {
  name: "Bubble sort",
  says: "Compares two neighbours and swaps them if they are in the wrong order.",
  play: SLIDE,
  data: (t, _, hand) => bars(slide(t, hand, 20)),
  glsl: (at) => `LOOK(.42+spin.y,.42+.16*sin(t*.2)+spin.x)float best=99.,gold=0.;vec3 n=vec3(0);
 for(int i=0;i<8;i++){vec4 bar=D(${at}+i);float h=bar.y*.5;vec3 c=o-vec3(bar.x,h-.85,bar.z),a=(-c-sign(d)*vec3(.145,h,.145))/d,b=(-c+sign(d)*vec3(.145,h,.145))/d;
  float i0=max(a.x,max(a.y,a.z)),i1=min(b.x,min(b.y,b.z));if(i0<i1&&i0<best){best=i0;gold=bar.w;n=-sign(d)*step(a.yzx,a)*step(a.zxy,a);}}
 return best>90.?vec3(0):vec3(shade(n,s,w,fall)*1.15+.2+.2*gold,gold,1.);`,
};

const HANOI: Figure = {
  name: "Tower of Hanoi",
  says: "Move the tower one disc at a time, never a big disc on a small one.",
  play: SLIDE,
  data: (t, _, hand) => hanoi(slide(t, hand, 18)),
  glsl: (at) => `LOOK(.38+spin.y,.3*sin(t*.2)+spin.x)vec4 best=vec4(99.);vec2 look=vec2(0);
 for(int i=0;i<3;i++){float x=float(i-1)*.96;vec4 h=drum(o-vec3(x,-.26,0),d,.055,.56);if(h.x<best.x){best=h;look=vec2(.7,0);}h=drum(o-vec3(x,-.86,0),d,.5,.05);if(h.x<best.x){best=h;look=vec2(.62,0);}}
 for(int i=0;i<4;i++){vec4 c=D(${at}+i),h=drum(o-vec3(c.xy,0),d,c.z,.085);if(h.x<best.x){best=h;look=vec2(1.1,c.w);}}
 return best.x>90.?vec3(0):vec3((shade(best.yzw,s,w,fall)+.12)*look.x+.2*look.y,look.y,1.);`,
};

const GALTON: Figure = {
  name: "The bell curve",
  says: "Each ball goes left or right by chance. Together they always pile up like this.",
  play: SLIDE,
  data: (t, _, hand) => galton(slide(t, hand, 22)),
  glsl: (
    at,
  ) => `vec2 p=flat2(u,spin);vec3 r=vec3(0);float row=floor((1.16-p.y)/.17),i=floor(p.x/.34+${BINS / 2}),x=p.x-(i-${(BINS - 1) / 2}.)*.34;
 if(row>=0.&&row<6.&&abs(p.x)<row*.17+.1){vec2 q=vec2((fract(p.x/.34+.5*mod(row,2.)+.5)-.5)*.34,(fract((1.16-p.y)/.17)-.5)*.17);if(length(q)<.062)r=vec3(.5,0,1);}
 if(i>=0.&&i<${BINS}.){float h=D(${at}+int(i)).x*.054-1.2,top=h-.05*x*x/.017;if(abs(x)<.13&&p.y<top&&p.y>-1.2)r=vec3(.3+.35*smoothstep(-1.2,-.1,p.y)+.4*smoothstep(.1,.0,top-p.y)-1.4*x,0,1);}
 float bell=1.08*exp(-p.x*p.x*2.88);if(abs(p.x)<1.35&&abs(p.y+1.16-bell)/sqrt(1.+pow(5.76*p.x*bell,2.))<.035)r=vec3(max(r.x,.55),1,1);
 return balls(r,p,l,fall,${at + BINS},7,.085);`,
};

const NETWORK: Figure = {
  name: "A neural network",
  says: "Numbers go in on the left, an answer comes out on the right.",
  play: "Point at an input to fire it.",
  data: (t, spin, hand) => network(t, -spin[0], hand),
  glsl: (at) => `return balls(lines(u,${at + 9},20,.32),u,l,fall,${at},9,.215);`,
};

const INTERNET: Figure = {
  name: "The internet",
  says: "Messages leaving Mysuru, hopping across the world in under a second.",
  play: "Point at a place to send it a message.",
  data: routes,
  glsl: (at) => `float yaw=.62+t*.075+spin.x,ti=.3+spin.y;LOOK(ti,yaw)float q=dot(u,u);vec3 r=vec3(0);
 if(q<1.32){vec3 p=(o+d*(3.-sqrt(1.32-q)))/1.149;vec2 at=vec2(atan(p.x,p.z),asin(clamp(p.y,-1.,1.)));float land=smoothstep(.4,.6,textureLod(map,vec2(at.x/6.2832+.5,.5-at.y/3.1416),0.).r);
  vec2 g=abs(fract(at*1.9099+.5)-.5)*vec2(cos(at.y),1.);r=vec3(mix(.08+.13*smoothstep(.09,.04,min(g.x,g.y))+.16*smoothstep(.75,1.32,q),.12+.85*shade(p,s,w,fall),land),0,1);}
 vec3 ex=turn(vec3(1,0,0),ti,yaw),ey=turn(vec3(0,1,0),ti,yaw),ez=turn(vec3(0,0,1),ti,yaw);
 for(int i=0;i<3;i++){vec4 a=D(${at}+i*2);vec3 b=D(${at + 1}+i*2).xyz,was=vec3(0);float high=.28*length(b-a.xyz);
  for(int j=0;j<=12;j++){float k=float(j)/12.;vec3 p=normalize(mix(a.xyz,b,k))*(1.17+high*k*(1.-k)*2.);p=vec3(dot(p,ex),dot(p,ey),dot(p,ez));
   if(j>0&&(p.z>0.||dot(p.xy,p.xy)>1.32)){vec2 h=along(u,was.xy,p.xy);float s=k-(1.-h.y)/12.;if(h.x<.045&&s<a.w&&s>a.w-1.)r=vec3(max(r.x,1.-.6*(a.w-s)),1,1);}was=p;}
  vec3 c=vec3(dot(b,ex),dot(b,ey),dot(b,ez))*1.15;if(c.z>0.&&length(u-c.xy)<.075)r=vec3(.9,1,1);c=vec3(dot(a.xyz,ex),dot(a.xyz,ey),dot(a.xyz,ez))*1.15;if(c.z>0.&&length(u-c.xy)<.1)r=vec3(1);}
 return r;`,
};

const KMEANS: Figure = {
  name: "Finding groups",
  says: "Each gold centre moves to the middle of its own points until the groups settle.",
  play: "Pull a gold centre and watch the points change sides.",
  data: (t, _, hand) => kmeans(t, hand),
  glsl: (at) =>
    `vec2 p=flat2(u,spin+vec2(.2*sin(t*.3),0));return balls(balls(lines(p,${at + 27},24,.34),p,l,fall,${at},24,.115),p,l,fall,${at + 24},3,.2);`,
};

const TREE_SEARCH: Figure = {
  name: "Binary tree search",
  says: "Smaller goes left, bigger goes right, until the number is found.",
  play: "Point at a ball at the bottom to search for it.",
  data: (t, spin, hand) => tree(t, -spin[0], hand),
  glsl: (at) => `return balls(lines(u,${at + 7},6,.5),u,l,fall,${at},7,.25);`,
};

const FOURIER: Figure = {
  name: "Fourier series",
  says: "Add up more and more spinning circles, and a smooth wave turns square.",
  play: "Slide across it to add or remove circles.",
  glsl: () => `vec2 p=flat2(u,spin)*1.04,c=vec2(-.8,0);float a=t*1.1,grown=mix(t,clamp(hand.x*.4+.5,0.,1.)*14.4,hand.z),b=0.,g=0.,x=p.x-.05,y=0.,slope=0.;
 for(int i=0;i<5;i++){float n=float(2*i+1),on=i==0?1.:smoothstep(0.,1.2,grown-3.2*float(i)),r=.62*on/n;if(r<.01)continue;b=max(b,.55*smoothstep(.055,.03,abs(length(p-c)-r)));
  vec2 e=c+r*vec2(cos(n*a),sin(n*a));b=max(b,.85*smoothstep(.05,.03,along(p,c,e).x));c=e;float f=n*(a-x*2.7);y+=r*sin(f);slope-=2.7*n*r*cos(f);}
 if(x>0.&&x<1.45){float on=smoothstep(.075,.045,abs(p.y-y)/sqrt(1.+slope*slope))*smoothstep(1.45,1.,x);if(on>.1){b=max(b,on);g=smoothstep(.9,.1,x);}}
 if(along(p,c,vec2(.05,c.y)).x<.03){b=max(b,.45);g=max(g,.8);}if(length(p-c)<.085){b=1.;g=1.;}return vec3(b,g,step(.08,b));`,
};

const PYRAMID: Figure = {
  name: "Recursion",
  says: "A pyramid made of smaller pyramids, each made of smaller ones again.",
  play: "Move up to cut it finer, down to undo.",
  glsl: () => `u*=.92;LOOK(.22+spin.y,t*.3+spin.x)float cycle=mod(t,24.);int n=int(clamp(mix(cycle/2.6,2.+hand.y*2.6,hand.z),0.,4.));
 mat3 up=mat3(.7071,-.7071,0,.5774,.5774,.5774,.4082,.4082,-.8165);
 #define PYRAMID(p) (cut(up*((p)+vec3(0,.38,0))/.8,n)*.8)
 float z=1.2,q=1.;vec3 p=o;for(int i=0;i<60;i++){p=o+d*z;q=PYRAMID(p);if(q<.004||z>4.8)break;z+=q;}if(q>.02)return vec3(0);
 vec2 e=vec2(.008,0);vec3 m=normalize(vec3(PYRAMID(p+e.xyy)-PYRAMID(p-e.xyy),PYRAMID(p+e.yxy)-PYRAMID(p-e.yxy),PYRAMID(p+e.yyx)-PYRAMID(p-e.yyx)));
 float fresh=n>0&&cycle<13.?exp(-3.*mod(cycle,2.6))*(1.-hand.z):0.;float light=max(0.,dot(m,s));return vec3(.2+1.05*light*light+.5*max(0.,dot(m,w))*fall+.4*fresh,max(fresh,smoothstep(.8,.95,p.y)),1.);`,
};

/** Where the figures can be played with. Everywhere else, the code editor above all, they stay as they are. */
export function playground(path: string): "sign-in" | "dashboard" | undefined {
  if (path === "/login") return "sign-in";
  if (path === "/student") return "dashboard";
}

/** Top left, bottom left, top right, bottom right. On a phone only the second (below the books) and the fourth (above). */
export const CORNERS: Figure[][] = [
  [GRADIENT_DESCENT, DONUT, MANDELBROT],
  [BUBBLE_SORT, HANOI, GALTON],
  [NETWORK, INTERNET, KMEANS],
  [TREE_SEARCH, FOURIER, PYRAMID],
];
