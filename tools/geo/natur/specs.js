import oakM from './ezt/presets/oak_medium.json'; import ashM from './ezt/presets/ash_medium.json'; import bush1 from './ezt/presets/bush_1.json'; import bush2 from './ezt/presets/bush_2.json'; import pineM from './ezt/presets/pine_medium.json';
const cl=(o)=>JSON.parse(JSON.stringify(o)); const mg=(a,b)=>{ for(const k in b) if(b[k]&&typeof b[k]==='object'&&a[k]) mg(a[k],b[k]); else a[k]=b[k]; return a; };
const S=(base,o,m)=>({o:mg(mg(cl(base),{leaves:{billboard:'single'}}),o),...m});
// leaf: 0 Eiche, 1 Esche/Laub, 2 Olive, 3 Nadel
export const SPECS=[
 // Laubbäume
 S(oakM,{seed:35729,leaves:{count:11,size:3.1}},{n:'laub',leaf:0,h:9}),
 S(oakM,{seed:8841,leaves:{count:11,size:3.1},branch:{angle:{1:48,2:52},length:{0:33,1:13}}},{n:'laub',leaf:0,h:8.5}),
 S(oakM,{seed:27111,leaves:{count:11,size:3.0},branch:{angle:{1:62},start:{1:.4},length:{0:35,1:14}}},{n:'laub',leaf:0,h:9}),
 S(ashM,{seed:1234,leaves:{count:9,size:3.4}},{n:'laub',leaf:1,h:10}),
 S(ashM,{seed:5150,leaves:{count:9,size:3.4}},{n:'laub',leaf:1,h:10}),
 // Oliven
 ...[911,4242,7788,1203].map((s,i)=>S(oakM,{seed:s,branch:{angle:{1:46+i*4,2:48,3:40},children:{0:5,1:4,2:4},length:{0:9,1:12,2:9,3:5.5},radius:{0:1.9,1:.62,2:.6,3:.8},start:{1:.62,2:.12,3:.05},gnarliness:{0:.10,1:.16,2:.14,3:.12},taper:{0:.35,1:.5},sections:{0:6,1:6}},leaves:{type:'ash',count:9,size:2.5,start:.0,angle:50}},{n:'olive',leaf:2,h:4.2})),
 // Allee: Steineiche/Linde mit hohem Stamm
 ...[606,1977,3021].map((s)=>S(oakM,{seed:s,branch:{angle:{1:44,2:46},children:{0:7,1:4,2:3},length:{0:34,1:13,2:11,3:7},radius:{0:1.35},start:{1:.52,2:.1,3:.1}},leaves:{count:12,size:3.0}},{n:'allee',leaf:0,h:9.5})),
 // Büsche
 S(bush1,{seed:45590,leaves:{count:7,size:3.2}},{n:'busch',leaf:1,h:2.2}), S(bush1,{seed:1313,leaves:{type:'oak',count:7,size:3.0}},{n:'busch',leaf:0,h:2.4}),
 // Zypressen
 ...[31,77].map((s)=>S(pineM,{seed:s,branch:{levels:1,angle:{1:24},children:{0:190},force:{strength:.02},length:{0:60,1:9.5},radius:{0:1.1,1:.35},sections:{0:10,1:4},segments:{0:6,1:3},start:{1:.02},gnarliness:{0:.01,1:.06}},leaves:{type:'pine',count:9,size:3.6,angle:18,start:.1}},{n:'zypresse',leaf:3,h:11})),
];
