// Exercise return availability and preview using the existing dashboard code.
const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict'), path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../dashboard/dashboard.js'),'utf8');
const page=fs.readFileSync(path.join(__dirname,'../dashboard/index.html'),'utf8');
const body=source.match(/function homeAvailability\([\s\S]*?\n\}/)?.[0];
assert.ok(body, 'Return button must explain unavailable conditions');
const sandbox={};vm.runInNewContext(body+';this.availability=homeAvailability;',sandbox);
const valid={navigation:{source:'cup',home_route:{live_ready:true}},status:{mode:'live',state:'completed',car_connection:'online'}};
assert.equal(sandbox.availability(valid),'');
assert.match(sandbox.availability({...valid,status:null}),/后端/);
assert.match(sandbox.availability({...valid,inactive:true}),/导航场景/);
assert.match(sandbox.availability({...valid,stale:true}),/变更/);
assert.match(sandbox.availability({...valid,status:{...valid.status,state:'running'}}),/结束/);
assert.match(sandbox.availability({...valid,status:{...valid.status,car_connection:'offline'}}),/连通/);
assert.match(sandbox.availability({...valid,navigation:{source:'unknown'}}),/位置/);
assert.match(sandbox.availability({...valid,navigation:{source:'start'}}),/起点/);
assert.match(sandbox.availability({...valid,navigation:{source:'cup',home_unavailable_reason:'车身受阻'}}),/受阻/);
assert.match(sandbox.availability({...valid,navigation:{source:'cup',home_route:{live_ready:false}}}),/标定/);
assert.equal(sandbox.availability({...valid,status:{mode:'preview',state:'previewed'},navigation:{source:'cup',home_route:{live_ready:false}}}),'');
assert.match(page,/id="navigation-home"[^>]*>回到起点/);

const preview=source.match(/function previewHome\([\s\S]*?\n\}/)?.[0];
assert.ok(preview);
const calls=[], elements={};
const homeRoute={live_ready:true,geometry:{start:[1,2,0],front:[1,3,0],up:[0,0,1],stop:[0,0,0],target:[0,0,0]},gs_geometry:{}};
const ui={...sandbox,scene:{web_navigation_configured:true},viewingResult:false,
  gatewayStatus:{...valid.status,navigation:{source:'cup',home_route:homeRoute}},
  sceneMatchesStatus:()=>true,get:id=>elements[id]??=( {} ),
  selectTarget:(item,show)=>calls.push([item,show])};
vm.runInNewContext(preview+';this.preview=previewHome;',ui);
ui.preview();
assert.equal(calls.length,1);
assert.equal(calls[0][0].id,'__home');
assert.equal(calls[0][1],true);
assert.equal(calls[0][0].web_ready,true);
ui.gatewayStatus=null;ui.preview();assert.equal(calls.length,1);
const showSteps = source.match(/function showMotionSteps\([\s\S]*?\n\}/)[0];
const steps = [];
const motion = {addStep:(label,amount)=>steps.push([label,amount]), number:new Intl.NumberFormat('zh-CN')};
vm.runInNewContext(showSteps+';this.render=showMotionSteps;',motion);
motion.render({distance_cm:30,legs:[{backward:true,distance_cm:7},{turn_deg:120,distance_cm:16},{turn_deg:-50,distance_cm:7}]});
assert.deepEqual(steps,[['倒车','7 cm'],['左转','120°'],['前进','16 cm'],['右转','50°'],['前进','7 cm']]);
assert.ok(page.includes('id="contact-reminder"'));
assert.ok(!source.includes('needs_scene_refresh'));
console.log('Return home, contact departure and preview checks passed');
