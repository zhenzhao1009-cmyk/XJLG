/** Deterministic artistic wind deformation, not a physical cloth simulation.
 * Local space: +X is fly direction, +Y is up, +Z is the obverse normal.
 * u=0 is the entire fixed hoist edge; v=0 is the top edge. Units are metres.
 * No clocks, timers, DOM, renderer or asset dependencies: the caller owns time.
 */
export const NATIONAL_FLAG_MOTION_VERSION = 'prc-flag-wind-v1';
export const NATIONAL_FLAG_GRID = Object.freeze({columns:36,rows:24,vertices:925,triangles:1728});
const TAU = Math.PI * 2;
export function sampleNationalFlag(u,v,time,width,height,out=new Float32Array(3),offset=0){
 if(!Number.isFinite(u)||!Number.isFinite(v)||!Number.isFinite(time)||!Number.isFinite(width)||!Number.isFinite(height)||u<0||u>1||v<0||v>1||width<=0||height<=0)throw new TypeError('Flag samples need bounded UV, finite time and positive dimensions.');
 // This exact branch pins every hoist vertex, not just its two corners.
 if(u===0){out[offset]=0;out[offset+1]=-height*v;out[offset+2]=0;return out;}
 const envelope=Math.pow(u,1.35),gust=.84+.12*Math.sin(time*.71)+.04*Math.sin(time*1.37+.8);
 const primary=TAU*(1.20*u-.60*time)+.54*v;
 const secondary=TAU*(2.72*u-1.02*time)-1.45*v;
 const ripple=TAU*(4.65*u-1.43*time)+2.1*v;
 // A small projected shortening and sag keep the cloth from looking rigid.
 // X remains positive and monotone away from the pole for all times.
 out[offset]=width*u*(1-.028*u*(.5+.5*Math.sin(primary)));
 out[offset+1]=-height*v-.045*height*Math.pow(u,1.2)+.018*height*envelope*Math.sin(primary+.68+v*.7);
 out[offset+2]=.115*width*envelope*gust*(.72*Math.sin(primary)+.21*Math.sin(secondary)+.07*Math.sin(ripple));
 return out;
}
export function writeNationalFlagPositions(positions,{columns=NATIONAL_FLAG_GRID.columns,rows=NATIONAL_FLAG_GRID.rows,width,height,time=0}={}){
 if(!Number.isInteger(columns)||!Number.isInteger(rows)||columns<2||rows<2||columns>64||rows>48||positions.length!==(columns+1)*(rows+1)*3)throw new TypeError('Flag grid must be a bounded, exactly sized array.');
 let offset=0;for(let row=0;row<=rows;row++)for(let col=0;col<=columns;col++,offset+=3)sampleNationalFlag(col/columns,row/rows,time,width,height,positions,offset);
 return positions;
}
