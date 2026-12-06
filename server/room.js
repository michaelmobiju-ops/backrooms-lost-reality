import { DurableObject } from "cloudflare:workers";
export default { async fetch(request, env) {
 const url=new URL(request.url);
 if(url.pathname==="/health")return Response.json({ok:true,version:1});
 const match=/^\/room\/([A-Z0-9]{8})$/.exec(url.pathname);
 if(!match)return new Response("Not found",{status:404});
 if(request.headers.get("Upgrade")?.toLowerCase()!=="websocket")return new Response("WebSocket required",{status:426});
 return env.ROOMS.get(env.ROOMS.idFromName(match[1])).fetch(request);
}};
export class Room extends DurableObject {
 async fetch(request) {
  if(this.ctx.getWebSockets().length>=4)return new Response("Room full",{status:409});
  const [client,server]=Object.values(new WebSocketPair());
  this.ctx.acceptWebSocket(server);
  server.serializeAttachment({id:crypto.randomUUID(),x:1.5,y:1.5,a:0,level:0,dead:false,last:0});
  server.send(JSON.stringify({type:"welcome",id:server.deserializeAttachment().id}));
  this.broadcast();
  return new Response(null,{status:101,webSocket:client});
 }
 broadcast(exclude) {
  const sockets=this.ctx.getWebSockets().filter(s=>s!==exclude&&s.readyState===1);
  const players=sockets.map(s=>{const {last,...player}=s.deserializeAttachment();return player});
  const payload=JSON.stringify({type:"players",players});
  for(const s of sockets){try{s.send(payload)}catch{}}
 }
 webSocketMessage(ws,message) {
  if(typeof message!=="string"||message.length>512)return;
  const state=ws.deserializeAttachment(),now=Date.now();
  if(now-state.last<160)return;
  let m;try{m=JSON.parse(message)}catch{return}
  if(!m||m.type!=="position"||![m.x,m.y,m.a].every(Number.isFinite)||m.x<0||m.y<0||m.x>=19||m.y>=19||![0,1].includes(m.level))return;
  ws.serializeAttachment({...state,x:m.x,y:m.y,a:m.a%(2*Math.PI),level:m.level,dead:m.dead===true,last:now});
  this.broadcast();
 }
 webSocketClose(ws,code){try{ws.close(code===1006?1000:code)}catch{}this.broadcast(ws)}
 webSocketError(ws){try{ws.close(1011)}catch{}this.broadcast(ws)}
}
