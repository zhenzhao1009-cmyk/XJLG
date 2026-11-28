#!/usr/bin/env node
// Capture the rendered campus with north up and record its X/Z extent.
// Pass the URL of the running local preview to regenerate the map.
import {createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import puppeteer from 'puppeteer-core';

const url=new URL(process.argv[2]||'http://localhost:8080/');
url.searchParams.set('capture','campus-map');
const browser=await puppeteer.launch({
 executablePath:process.env.CAMPUS_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
 headless:true
});

try{
 const page=await browser.newPage();
 await page.setViewport({width:1800,height:1500,deviceScaleFactor:1});
 page.on('pageerror',error=>console.error(error));
 page.on('console',message=>{
  if(message.type()==='error')console.error(message.text());
 });
 const response=await page.goto(url.href,{waitUntil:'domcontentloaded'});
 if(!response?.ok())throw Error(`Campus preview returned HTTP ${response?.status()}`);
 const ready={
  loaded:'true',eastSportsGround:'ready',detailground:'ready',detailmaples:'ready',
  detailfullviewgrass:'ready',lotusFence:'ready',lakesideWalkway:'pbr-ready',
  woodenBridge:'pbr-ready',perimeterFence:'ready',sportsFences:'ready',goals:'ready'
 };
 try{
  await page.waitForFunction(required=>{
   const state=document.querySelector('#app')?.dataset;
   return state&&Object.entries(required).every(([key,value])=>state[key]===value);
  },{timeout:45000},ready);
 }catch(error){
  const state=await page.$eval('#app',app=>({...app.dataset}));
  console.error('Scene layers at capture deadline:',state);
  throw error;
 }
 const {bounds,png}=await page.evaluate(()=>window.captureCampusMap());
 const image=Buffer.from(png.slice(png.indexOf(',')+1),'base64');
 const width=image.readUInt32BE(16),height=image.readUInt32BE(20);
 if(image.length<20000||Math.abs((bounds.maxX-bounds.minX)*height/(bounds.maxZ-bounds.minZ)-width)>1){
  throw Error('Campus map capture has an invalid size or aspect ratio');
 }
 const revision=createHash('sha256').update(image).digest('hex').slice(0,12);
 await writeFile(new URL('./assets/campus-map.png',import.meta.url),image);
 await writeFile(new URL('./assets/campus-map.json',import.meta.url),JSON.stringify({bounds,width,height,revision},null,2)+'\n');
 console.log(`Campus map saved at ${width} × ${height} pixels`);
}finally{
 await browser.close();
}
