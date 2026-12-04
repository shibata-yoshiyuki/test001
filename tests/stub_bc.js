(() => {
const bc = new BroadcastChannel('peerstub'); const peers = {}; let seq = 0;
class Conn { constructor(remote, cid, md){ this.peer=remote; this.cid=cid; this.metadata=md; this.h={}; this.open=false; }
  on(e,f){ this.h[e]=f; } emit(e,...a){ this.h[e] && this.h[e](...a); }
  send(d){ bc.postMessage({k:'data', to:this.peer, cid:this.cid, d: JSON.parse(JSON.stringify(d, (k,v)=> v===Infinity? 1e15 : v))}); }
  close(){ bc.postMessage({k:'close', to:this.peer, cid:this.cid}); } }
window.Peer = class { constructor(id){ this.id=id||('g'+Math.random().toString(36).slice(2)); this.h={}; this.conns={}; peers[this.id]=this; setTimeout(()=>this.f('open'),50); }
  on(e,f){ this.h[e]=f; } f(e,...a){ this.h[e] && this.h[e](...a); } destroy(){ delete peers[this.id]; } reconnect(){}
  connect(remote, opt){ const cid=this.id+':'+(++seq), c=new Conn(remote, cid, opt.metadata); this.conns[cid]=c; bc.postMessage({k:'conn', to:remote, from:this.id, cid, md:opt.metadata}); return c; } };
bc.onmessage = ({data:m}) => { const p = peers[m.to]; if (!p) return;
  if (m.k==='conn') { const c=new Conn(m.from, m.cid, m.md); p.conns[m.cid]=c; p.f('connection', c); setTimeout(()=>{ c.open=true; c.emit('open'); bc.postMessage({k:'ack', to:m.from, cid:m.cid}); }, 10); }
  else if (m.k==='ack') { const c=p.conns[m.cid]; if (c) { c.open=true; c.emit('open'); } }
  else if (m.k==='data') { const c=p.conns[m.cid]; if (c) c.emit('data', m.d); }
  else if (m.k==='close') { const c=p.conns[m.cid]; if (c) { c.open=false; c.emit('close'); } } };
})();
