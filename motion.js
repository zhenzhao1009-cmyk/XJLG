import {moveWithCollision} from './navigation.js?v=20261015-g22-r4';
// Arcade touring physics in model metres; this is not a real-world route/speed guide.
export function advanceRider({position,yaw,speed,inputX,inputZ,throttle,boost=false,dt,nav}){
 dt=Math.max(0,Math.min(.05,dt));throttle=Math.max(0,Math.min(1,throttle));const targetSpeed=(boost?12:8.5)*throttle;
 speed+=(targetSpeed-speed)*Math.min(1,dt*(targetSpeed>speed?3:7));let steer=0;
 if(throttle>.04){const desiredYaw=Math.atan2(inputX,-inputZ),turn=Math.atan2(Math.sin(desiredYaw-yaw),Math.cos(desiredYaw-yaw)),maxTurn=dt*(2.8-Math.min(speed,12)*.09);yaw+=Math.max(-maxTurn,Math.min(maxTurn,turn));steer=Math.max(-1,Math.min(1,turn));}
 const next=moveWithCollision(position,Math.sin(yaw)*speed*dt,-Math.cos(yaw)*speed*dt,nav,.94);const actualSpeed=Math.hypot(next[0]-position[0],next[2]-position[2])/Math.max(dt,.001);
 if(actualSpeed<speed*.4)speed=actualSpeed;
 return {position:next,yaw,speed,actualSpeed,steer};
}
