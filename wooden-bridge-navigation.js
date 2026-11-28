import {validateLakesideNavigation,checkedLakesidePolygons} from './lakeside-walkway-navigation.js?v=20261015-r32-lakeside-walkway';
const signature=value=>JSON.stringify(value);

// Polygon Boolean operations are authored and frozen with the model. Runtime
// replaces only byte-equivalent polygon coordinates; every other water parcel
// and interior hole stays intact. No general crossing/water bypass is used.
export function validateBridgeNavigation(nav,source){
 const state=validateLakesideNavigation(source);
 if(!nav||!Array.isArray(nav.obstacles)||!Array.isArray(nav.walkableCrossings)||!Array.isArray(nav.water))throw Error('Base bridge navigation is not initialized');
 if(!Array.isArray(source.replaceWaterPolygons)||!source.replaceWaterPolygons.length)throw Error('Exact bridge water cutouts are missing');
 const seen=new Set();
 state.replaceWaterPolygons=source.replaceWaterPolygons.map((item,index)=>{
  const before=checkedLakesidePolygons([item.before],`Bridge water source ${index}`)[0],after=checkedLakesidePolygons(item.after,`Bridge water replacement ${index}`),key=signature(before);
  if(seen.has(key))throw Error('Duplicate bridge water source polygon');seen.add(key);
  const matches=nav.water.filter(p=>signature(p)===key);if(matches.length!==1)throw Error('Bridge water source polygon does not match current navigation');
  return {before:matches[0],after};
 });
 for(const[key,items]of[['replaceObstacleIds',nav.obstacles],['replaceCrossingIds',nav.walkableCrossings]])for(const id of state[key])if(items.filter(item=>item.id===id).length!==1)throw Error(`Bridge replacement identity mismatch: ${id}`);
 const remainingObstacles=nav.obstacles.filter(item=>!state.replaceObstacleIds.includes(item.id));
 const remainingCrossings=nav.walkableCrossings.filter(item=>!state.replaceCrossingIds.includes(item.id));
 if(state.obstacles.some(item=>remainingObstacles.some(old=>old.id===item.id))||state.crossings.some(item=>remainingCrossings.some(old=>old.id===item.id)))throw Error('Bridge navigation overlaps an unrelated feature ID');
 return state;
}
function changeExactItems(nav,key,removed,added){
 const originals=nav[key].map((item,index)=>({item,index})).filter(({item})=>removed.has(item));
 nav[key]=nav[key].filter(item=>!removed.has(item)).concat(added);
 let active=true;
 return()=>{if(!active)return;active=false;const newSet=new Set(added),retained=nav[key].filter(item=>!newSet.has(item));for(const{item,index}of originals)if(!retained.includes(item))retained.splice(Math.min(index,retained.length),0,item);nav[key]=retained;};
}
export function installBridgeNavigation(nav,source){
 const state=validateBridgeNavigation(nav,source),old=nav.woodenBridge;
 const undoObstacles=changeExactItems(nav,'obstacles',new Set(nav.obstacles.filter(item=>state.replaceObstacleIds.includes(item.id))),state.obstacles);
 const undoCrossings=changeExactItems(nav,'walkableCrossings',new Set(nav.walkableCrossings.filter(item=>state.replaceCrossingIds.includes(item.id))),state.crossings);
 const undoWater=changeExactItems(nav,'water',new Set(state.replaceWaterPolygons.map(item=>item.before)),state.replaceWaterPolygons.flatMap(item=>item.after));
 nav.woodenBridge=state;let active=true;
 return {state,rollback(){if(!active)return;active=false;undoObstacles();undoCrossings();undoWater();if(nav.woodenBridge===state){if(old===undefined)delete nav.woodenBridge;else nav.woodenBridge=old;}}};
}
