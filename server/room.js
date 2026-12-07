import { DurableObject } from "cloudflare:workers";
export default { async fetch(request, env) {
 const url=new URL(request.url);
 if(url.pathname==="/health")return Response.json({ok:true,version:2});
 const match=/^\/room\/([A-Z0-9]{8})$/.exec(url.pathname);
 if(!match)return new Response("Not found",{status:404});
 if(request.headers.get("Upgrade")?.toLowerCase()!=="websocket"||url.searchParams.get("v")!=="2")return new Response("Protocol 2 required",{status:426});
 return env.ROOMS.get(env.ROOMS.idFromName(match[1])).fetch(request);
}};
export class Room extends DurableObject {
 sockets(exclude){return this.ctx.getWebSockets().filter(s=>s!==exclude&&s.readyState===1)}
 send(ws,msg){try{ws.send(JSON.stringify(msg))}catch{}}
 async fetch(request) {
  const url=new URL(request.url),mode=url.searchParams.get("mode"),sockets=this.sockets(),states=sockets.map(s=>s.deserializeAttachment());
  if(!["create","join"].includes(mode))return new Response("Invalid mode",{status:400});
  if(mode==="create"&&sockets.length)return new Response("Room already exists",{status:409});
  if(mode==="join"&&!sockets.length)return new Response("Room not found",{status:404});
  if(states.some(p=>p?.started))return new Response("Match already started",{status:409});
  if(sockets.length>=4)return new Response("Room full",{status:409});
  const slot=[1,2,3,4].find(i=>!states.some(p=>p.slot===i));
  const name=(url.searchParams.get("name")||"").trim().replace(/[\u0000-\u001f\u007f]/g,"").slice(0,20)||"Jogador "+slot;
  const [client,server]=Object.values(new WebSocketPair());
  this.ctx.acceptWebSocket(server);
  const state={id:crypto.randomUUID(),name,slot,owner:mode==="create",started:false,x:1.5,y:1.5,a:0,level:0,dead:false,moving:false,sprint:false,crouch:false,light:true,action:"idle",last:0};
  server.serializeAttachment(state);
  this.send(server,{type:"welcome",version:2,id:state.id});
  this.broadcast();
  return new Response(null,{status:101,webSocket:client});
 }
 broadcast(exclude) {
  const sockets=this.sockets(exclude), states=sockets.map(s=>s.deserializeAttachment());
  if(states.length&&!states.some(p=>p.owner)){let i=states.reduce((best,p,i)=>p.slot<states[best].slot?i:best,0);states[i].owner=true;sockets[i].serializeAttachment(states[i])}
  const players=states.map(({last,...p})=>p).sort((a,b)=>a.slot-b.slot);
  const ownerId=players.find(p=>p.owner)?.id||null,started=players.some(p=>p.started);
  for(const s of sockets)this.send(s,{type:"players",players,ownerId,started});
 }
 webSocketMessage(ws,message) {
  if(typeof message!=="string"||message.length>512)return;
  let m;try{m=JSON.parse(message)}catch{return}
  if(!m||typeof m!=="object")return;
  const state=ws.deserializeAttachment();
  if(m.type==="start"){
   if(!state.owner){this.send(ws,{type:"error",message:"Somente o dono pode iniciar."});return}
   if(state.started)return;
   const sockets=this.sockets();
   for(const s of sockets)s.serializeAttachment({...s.deserializeAttachment(),started:true});
   this.broadcast();return;
  }
  if(!state.started||m.type!=="position")return;
  const now=Date.now();if(now-state.last<160)return;
  if(![m.x,m.y,m.a].every(Number.isFinite)||m.x<0||m.y<0||m.x>=19||m.y>=19||![0,1].includes(m.level))return;
  const actions=["idle","walk","run","crouch","lantern-up","lantern-down","pickup","open-door","close-door","use-item","reload","damage","death"];const action=actions.includes(m.action)?m.action:"idle";ws.serializeAttachment({...state,x:m.x,y:m.y,a:m.a%(2*Math.PI),level:m.level,dead:m.dead===true,moving:m.moving===true,sprint:m.sprint===true,crouch:m.crouch===true,light:m.light!==false,action,last:now});
  this.broadcast();
 }
 webSocketClose(ws,code){try{ws.close(code===1006?1000:code)}catch{}this.broadcast(ws)}
 webSocketError(ws){try{ws.close(1011)}catch{}this.broadcast(ws)}
}
