import type { Project, MediaAsset, Scene } from "../types";
import { supabase } from "./supabase";
const DB_NAME="flowcut_studio_db", STORE_PROJECTS="projects", PREFS_KEY="flowcut_studio_prefs_v1", BUCKET="flowcut-source";
function openDatabase():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const r=indexedDB.open(DB_NAME,1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(STORE_PROJECTS))r.result.createObjectStore(STORE_PROJECTS,{keyPath:"id"});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function localSave(p:Project){const db=await openDatabase();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction(STORE_PROJECTS,"readwrite");tx.objectStore(STORE_PROJECTS).put({...p,updatedAt:Date.now()});tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});}finally{db.close();}}
async function localLoad():Promise<Project[]>{const db=await openDatabase();try{return await new Promise((resolve,reject)=>{const tx=db.transaction(STORE_PROJECTS,"readonly"),r=tx.objectStore(STORE_PROJECTS).getAll();r.onsuccess=()=>resolve((r.result||[]) as Project[]);r.onerror=()=>reject(r.error);});}finally{db.close();}}
async function toBlob(data:string):Promise<Blob>{if(!data.startsWith("data:")){const response=await fetch(data);if(!response.ok)throw new Error("Could not read project media.");return response.blob();}const [meta,b64]=data.split(",");if(!b64)throw new Error("Invalid media data.");const mime=meta.match(/^data:([^;]+)/)?.[1]||"application/octet-stream";const raw=atob(b64),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return new Blob([bytes],{type:mime});}
async function upload(owner:string,projectId:string,id:string,name:string,data:string){const blob=await toBlob(data),path=`${owner}/${projectId}/${id}-${name.replace(/[^\w.-]/g,"_").slice(0,90)}`;const {error}=await supabase!.storage.from(BUCKET).upload(path,blob,{upsert:true,contentType:blob.type});if(error)throw error;return path;}
async function sign(path:string){const {data,error}=await supabase!.storage.from(BUCKET).createSignedUrl(path,3600);if(error)throw error;return data.signedUrl;}
export async function saveProject(p:Project):Promise<void>{
 if(!supabase){await localSave(p);return;}const {data:{user}}=await supabase.auth.getUser();if(!user)throw new Error("Sign in to save projects.");
 const {error:e}=await supabase.from("flowcut_projects").upsert({id:p.id,owner_id:user.id,title:p.title,aspect_ratio:p.aspectRatio,requested_style:p.requestedStyle,prompt:p.prompt,settings:{detectedStyle:p.detectedStyle,voice:p.voice,voiceStyle:p.voiceStyle,showCaptions:p.showCaptions,captionStyle:p.captionStyle,showHeadlines:p.showHeadlines,publishKit:p.publishKit,messages:p.messages.map(m=>({...m,images:undefined}))},updated_at:new Date().toISOString()});if(e)throw e;
 const paths=new Map<string,string>(),rows=[];
 for(const a of p.assets){const path=await upload(user.id,p.id,a.id,a.name,a.dataUrl);paths.set(a.id,path);rows.push({id:a.id,owner_id:user.id,project_id:p.id,bucket_id:BUCKET,object_path:path,original_name:a.name,mime_type:a.mimeType,byte_size:(await toBlob(a.dataUrl)).size,width:a.width,height:a.height,media_kind:"image"});}
 if(rows.length){const {error}=await supabase.from("flowcut_media_assets").upsert(rows);if(error)throw error;}
 const scenes=[];
 for(const [position,s] of p.scenes.entries()){const audioObjectPath=s.audioDataUrl?await upload(user.id,p.id,`${s.id}-audio`,`${s.id}.wav`,s.audioDataUrl):null;scenes.push({id:s.id,owner_id:user.id,project_id:p.id,asset_id:s.imageId,position,duration_seconds:s.durationSec,narration:s.narration,scene_data:{...s,imageUrl:undefined,audioDataUrl:undefined,audioObjectPath}});}
 const {error:del}=await supabase.from("flowcut_scenes").delete().eq("project_id",p.id);if(del)throw del;if(scenes.length){const {error}=await supabase.from("flowcut_scenes").insert(scenes);if(error)throw error;}
 await localSave(p);
}
export async function loadAllProjects():Promise<Project[]>{
 if(!supabase)return localLoad();const {data:{user}}=await supabase.auth.getUser();if(!user)return [];
 const {data:rows,error}=await supabase.from("flowcut_projects").select("*").order("updated_at",{ascending:false});if(error)throw error;const result:Project[]=[];
 for(const r of rows||[]){const [{data:assets,error:ae},{data:scenes,error:se}]=await Promise.all([supabase.from("flowcut_media_assets").select("*").eq("project_id",r.id),supabase.from("flowcut_scenes").select("*").eq("project_id",r.id).order("position")]);if(ae)throw ae;if(se)throw se;
 const media:MediaAsset[]=[];for(const a of assets||[])media.push({id:a.id,name:a.original_name,mimeType:a.mime_type,dataUrl:await sign(a.object_path),width:a.width||0,height:a.height||0});const map=new Map(media.map(a=>[a.id,a]));
 const sceneList:Scene[]=[];for(const s of scenes||[]){const d=s.scene_data||{},a=map.get(s.asset_id);sceneList.push({...d,id:s.id,imageUrl:a?.dataUrl||"",audioDataUrl:d.audioObjectPath?await sign(d.audioObjectPath):undefined,durationSec:Number(s.duration_seconds),narration:s.narration} as Scene);}
 const st=r.settings||{};result.push({id:r.id,title:r.title,updatedAt:new Date(r.updated_at).getTime(),aspectRatio:r.aspect_ratio,requestedStyle:r.requested_style,detectedStyle:st.detectedStyle||"",prompt:r.prompt,voice:st.voice||"Kore",voiceStyle:st.voiceStyle||"Calm, warm documentary storyteller",showCaptions:st.showCaptions??true,captionStyle:st.captionStyle||"cinema",showHeadlines:st.showHeadlines??true,assets:media,scenes:sceneList,publishKit:st.publishKit||null,messages:st.messages||[]});}
 return result;
}
export async function deleteProjectById(id:string):Promise<void>{if(supabase){const {error}=await supabase.from("flowcut_projects").delete().eq("id",id);if(error)throw error;return;}const db=await openDatabase();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction(STORE_PROJECTS,"readwrite");tx.objectStore(STORE_PROJECTS).delete(id);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});}finally{db.close();}}
export interface StudioPrefs{lastProjectId?:string}
export function loadPrefs():StudioPrefs{try{return JSON.parse(localStorage.getItem(PREFS_KEY)||"{}") as StudioPrefs;}catch{return {};}}
export function savePrefs(p:StudioPrefs):void{try{localStorage.setItem(PREFS_KEY,JSON.stringify(p));}catch{}}
