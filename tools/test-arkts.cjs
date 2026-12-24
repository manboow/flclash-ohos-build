// Node 24+. The only production code loaded is the indicated local source.
const { stripTypeScriptTypes } = require('node:module')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { test } = require('node:test')
const root = path.join(process.argv[2] || '../FlClash-ohos', 'ohos/entry/src/main/ets')
function load(file, name, env = {}) {
  const code = readFileSync(path.join(root, file + '.ets'), 'utf8')
    .replace(/^import [^']*'[^']+'\r?$/gm, '').replace(/export (default )?/g, '')
  return Function(...Object.keys(env), stripTypeScriptTypes(code, {mode:'transform'}) + '\nreturn ' + name)(...Object.values(env))
}
const quiet = { log(){}, error(){}, warn(){} }
function network() {
  const handlers = {}, delayed = new Map()
  let nets = [], id = 0, fail = false
  const NetBearType = { BEARER_WIFI:1, BEARER_CELLULAR:2, BEARER_VPN:3 }
  const connection = { NetBearType, getDefaultNetSync:()=>nets[0] || {netId:0}, getAllNetsSync:()=>nets,
    getNetCapabilitiesSync:n=>n, getConnectionPropertiesSync:n=>n,
    createNetConnection:()=>({on:(k,f)=>{handlers[k]=f}, register:f=>f(), unregister:f=>f()}) }
  const Network = load('models/Network','Network')
  const Manager = load('managers/NetworkManager','NetworkManager',{ connection, Network, console:quiet,
    setTimeout:(f,ms)=>{delayed.set(++id,[f,ms]); return id}, clearTimeout:i=>delayed.delete(i) })
  const mgr = new Manager(), events=[]
  const emit = (netId,bearer,dns='1.1.1.1') => {
    const net = {netId,bearerTypes:[bearer],dnses:dns?[{address:dns},{address:dns}]:[]}
    nets=[net]; handlers.netAvailable(net)
  }
  return { mgr, handlers, delayed, emit, events, failing:v=>fail=v,
    init: async()=>{ await mgr.subscribe(async (dns,c)=>{ events.push([dns,c]); if(fail)throw Error('offline') }); await mgr.pendingUpdate },
    tick: async ms=>{assert.equal(delayed.size,1); const [i,[fn,delay]]=[...delayed][0]; assert.equal(delay,ms); delayed.delete(i); fn(); await mgr.pendingUpdate} }
}
test('Wi-Fi loss and cellular arrival coalesce, identical DNS still resets once',async()=>{
  const x=network(); await x.init(); x.emit(1,1); await x.tick(500)
  x.handlers.netLost({netId:1}); x.emit(2,2); await x.tick(500)
  x.emit(2,2); await x.tick(500)
  assert.deepEqual(x.events,[[['1.1.1.1:53'],false],[['1.1.1.1:53'],true]])
})
test('VPN ignored, empty DNS still tracks interface, recovery resets once',async()=>{
  const x=network(); await x.init(); x.emit(1,1,''); await x.tick(500)
  x.emit(8,3); await x.tick(500); x.handlers.netLost({netId:1}); await x.tick(500)
  x.emit(2,2,''); await x.tick(500)
  assert.deepEqual(x.events,[[[],false],[[],false],[[],true]])
})
test('DNS only, IPv6, duplicate addresses',async()=>{
  const x=network(); await x.init(); x.emit(1,1); await x.tick(500)
  x.emit(1,1,'2001:db8::1'); await x.tick(500)
  assert.deepEqual(x.events.at(-1),[['[2001:db8::1]:53'],false])
})
test('failed updates back off and stop, new events recover',async()=>{
  const x=network(); await x.init(); x.failing(true); x.emit(1,1)
  for(const delay of [500,1000,3000,10000]) await x.tick(delay)
  assert.equal(x.delayed.size,0); assert.equal(x.events.length,4)
  x.failing(false); x.emit(1,1); await x.tick(500); assert.equal(x.events.length,5)
  x.failing(true); x.emit(2,2); await x.tick(500); await x.mgr.unsubscribe()
  x.emit(4,1); assert.equal(x.delayed.size,0)
})
test('only one network RPC in flight',async()=>{
  const x=network(); let release, calls=0
  const block=new Promise(r=>release=r)
  await x.mgr.subscribe(async()=>{calls++;await block})
  x.emit(1,1); const first=x.mgr.refresh(); await new Promise(setImmediate)
  x.emit(2,2); const second=x.mgr.refresh(); await new Promise(setImmediate)
  assert.equal(calls,1); release(); await Promise.all([first,second]); assert.equal(calls,2)
})
function notification() {
  const Lock=load('utils/Lock','Lock')
  const store=new Map(), calls=[]
  let receive, cancel
  const bg={BackgroundMode:{TASK_KEEPING:9}, on:(k,f)=>{cancel=f}, off:()=>{cancel=undefined},
    startBackgroundRunning:async()=>{calls.push('start')}, stopBackgroundRunning:async()=>{calls.push('stop')}}
  const cls=load('managers/NotificationManager','NotificationManager',{Lock,console:quiet,
    commonEventManager:{createSubscriberSync:()=>({}), subscribeToEvent:async(s,f)=>{receive=f}, unsubscribe:()=>{}},
    AppStorage:{has:k=>store.has(k),get:k=>store.get(k),setOrCreate:(k,v)=>store.set(k,v)},
    wantAgent:{OperationType:{},WantAgentFlags:{},getWantAgent:async()=>({})},
    globalState:{runState:1},RunState:{start:1}, backgroundTaskManager:bg})
  const mgr=new cls({applicationInfo:{name:'a'},abilityInfo:{name:'b'}})
  return {mgr,calls,send:event=>receive({event}),cancel:()=>cancel({})}
}
test('background task is idempotent and released on stop',async()=>{
  const x=notification(); await x.mgr.subscribe(); x.send('SERVICE_START'); await x.mgr.pending
  x.send('SERVICE_STOP'); await x.mgr.pending; await x.mgr.unsubscribe()
  assert.deepEqual(x.calls,['start','stop'])
})
test('cancellation never rearms an automatic retry',async()=>{
  const x=notification(); await x.mgr.subscribe(); await x.mgr.pending; x.cancel()
  await x.mgr.unsubscribe(); assert.deepEqual(x.calls,['start'])
})
function vpn() {
  const calls=[]
  const cls=load('extensionAbility/VpnExtAbility','VpnExtAbility',{rpc:{RemoteObject:class{}},
    ChunkedSender:class{},ConcordClient:class{},VpnExtensionAbility:class{},console:quiet})
  const v=new cls(); v.toVpnConfig=()=>({}); v.toTunAddresses=()=>[]; v.sendResult=(_,t)=>calls.push(t)
  v.vpnConnection={create:async()=>{calls.push('create');return 3},destroy:async()=>{await new Promise(setImmediate);calls.push('destroy')}}
  v.concord={startTun:async()=>calls.push('start'),stopTun:async()=>calls.push('stop'),close:()=>calls.push('close')}
  return {v,calls}
}
test('overlapping start and stop finish in order',async()=>{
  const {v,calls}=vpn(); v.handleStartService({enable:true},10,{});v.handleStopService({})
  await v.transitions; assert.deepEqual(calls,['create','start',10,'stop','destroy',0])
})
test('failed start destroys old VPN before retry',async()=>{
  const {v,calls}=vpn(); let fail=true
  v.concord.startTun=async()=>{if(fail){fail=false;throw Error('start')}calls.push('start')}
  v.handleStartService({enable:true},10,{});v.handleStartService({enable:true},20,{})
  await v.transitions;assert.deepEqual(calls,['create','destroy',0,'create','start',20])
})
test('closing rejects queued start',async()=>{
  const {v,calls}=vpn();v.handleStartService({enable:true},10,{});v.onDestroy()
  await v.transitions;assert.deepEqual(calls,['close'])
})
test('switching to proxy mode releases the old TUN without creating a replacement',async()=>{
  const {v,calls}=vpn()
  v.handleStartService({enable:true},10,{})
  v.handleStartService({enable:false},20,{})
  v.handleStopService({})
  await v.transitions
  assert.deepEqual(calls,['create','start',10,'stop','destroy',20,0])
})
function plugin() {
  const RunState={stop:0,pending:1,start:2}, state={runTime:0,runState:0}
  const calls=[],events=[],timers=new Map()
  let id=0
  const parent={
    setOnDisconnected:f=>{parent.lost=f},
    handleInit:async()=>'',
    handleShutdown:async()=>{},
    handleGetRunTime:async()=>state.runTime,
    handleStartService:async(options,previous,callback)=>{calls.push(callback)},
    handleStopService:async callback=>{calls.push(callback)}
  }
  const Service=load('plugins/ServicePlugin','ServicePlugin',{
    RunState,globalState:state,VpnOptions:class{},console:quiet,
    ResultStub:class{constructor(op,finish){this.op=op;this.finish=finish}},
    publishEvent:(name,arg)=>events.push([name,arg]),
    setTimeout:(f,ms)=>{timers.set(++id,[f,ms]);return id},
    clearTimeout:i=>timers.delete(i)
  })
  const service=new Service(parent)
  service.channel={invokeMethod:(name,arg)=>events.push([name,arg])}
  const request=method=>{
    const values=[]
    service.onMethodCall({method},{success:v=>values.push(v)})
    return values
  }
  return {state,calls,events,parent,timers,request}
}
test('plugin serializes requests, acknowledges once and handles idempotent calls',()=>{
  const x=plugin()
  const start=x.request('start')
  assert.deepEqual(x.request('stop'),[false])
  assert.equal(x.calls.length,1)
  x.calls[0].finish(101); x.calls[0].finish(0)
  assert.deepEqual(start,[true]);assert.equal(x.state.runTime,101)
  assert.deepEqual(x.request('start'),[true])
  const stop=x.request('stop')
  assert.deepEqual(x.calls.map(c=>c.op),['handleStart','handleStop'])
  x.calls[1].finish(0);assert.deepEqual(stop,[true])
  assert.deepEqual(x.request('stop'),[true]);assert.equal(x.timers.size,0)
})
test('plugin rejects start on timeout and late callbacks cannot overwrite the next start',()=>{
  const x=plugin(), first=x.request('start')
  const [[expire,ms]]=[...x.timers.values()]
  assert.equal(ms,45000);expire()
  assert.deepEqual(first,[false])
  assert.deepEqual(x.events,[['disconnected','VpnExtAbility timed out']])
  const next=x.request('start'); x.calls[0].finish(11)
  assert.deepEqual(next,[]);assert.equal(x.state.runTime,0)
  x.calls[1].finish(22)
  assert.equal(x.state.runTime,22);assert.deepEqual(next,[true]);assert.equal(x.timers.size,0)
})
test('stale runtime read cannot overwrite an acknowledged transition',async()=>{
  const x=plugin(); let resolve
  x.parent.handleGetRunTime=()=>new Promise(r=>resolve=r)
  const read=x.request('getRunTime')
  const start=x.request('start');x.calls[0].finish(31)
  resolve(0);await new Promise(setImmediate)
  assert.deepEqual(start,[true]);assert.deepEqual(read,[31]);assert.equal(x.state.runTime,31)
})
test('stop RPC rejection preserves runtime and permits a retry',async()=>{
  const x=plugin()
  x.request('start');x.calls[0].finish(41)
  const stop=x.parent.handleStopService
  x.parent.handleStopService=async()=>{throw Error('transport')}
  const result=x.request('stop');await new Promise(setImmediate)
  assert.deepEqual(result,[false]);assert.equal(x.state.runTime,41)
  assert.equal(x.timers.size,0);x.parent.handleStopService=stop
  const retry=x.request('stop');x.calls[1].finish(0)
  assert.deepEqual(retry,[true]);assert.equal(x.state.runTime,0)
})
test('extension disconnect ends a pending start and emits one stop event',async()=>{
  const x=plugin(), init=x.request('init');await new Promise(setImmediate)
  assert.deepEqual(init,[''])
  const start=x.request('start');x.parent.lost('gone');x.calls[0].finish(55)
  assert.deepEqual(start,[false]);assert.deepEqual(x.state,{runTime:0,runState:0})
  assert.equal(x.timers.size,0)
  assert.deepEqual(x.events,[['disconnected','gone'],['SERVICE_STOP','']])
})
test('shutdown cancels an in-flight start even when its callback comes back late',async()=>{
  const x=plugin(), start=x.request('start'), end=x.request('shutdown')
  await new Promise(setImmediate);x.calls[0].finish(67)
  assert.deepEqual(start,[false]); assert.deepEqual(end,[true])
  assert.equal(x.state.runTime,0);assert.equal(x.timers.size,0)
})
