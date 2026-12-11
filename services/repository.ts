import AsyncStorage from '@react-native-async-storage/async-storage';
import {Platform} from 'react-native';
import {z} from 'zod';
import type {AppData} from '../domain/models';
import {INITIAL_DATA} from '../domain/models';
import {validateSettings} from '../domain/library';
const KEY='@voxlivre/library/v1';
const settings=z.object({voiceId:z.string(),rate:z.number(),pitch:z.number(),pauseMs:z.number()});
const local=z.object({id:z.string(),title:z.string(),fileName:z.string(),uri:z.string(),size:z.number().nonnegative(),createdAt:z.string(),storage:z.enum(['persistent','session'])});
const audio=local.extend({bookId:z.string().optional(),chapterId:z.string().optional(),chapterIndex:z.number().int().nonnegative().optional(),durationSeconds:z.number().nonnegative().optional(),origin:z.enum(['imported','generated']).optional()});
const schema=z.object({
 books:z.array(local.extend({format:z.enum(['epub','pdf']),status:z.literal('imported')})),audio:z.array(audio),
 tasks:z.array(z.object({id:z.string(),bookId:z.string(),bookTitle:z.string(),status:z.enum(['blocked','queued','running','completed','failed','cancelled']),progress:z.number().min(0).max(100),createdAt:z.string(),message:z.string(),audioId:z.string().optional(),audioIds:z.array(z.string()).optional(),completedChapterIds:z.array(z.string()).optional(),settings:settings.optional()})),settings,
 selectedBookId:z.string().nullable().default(null),selectedAudioId:z.string().nullable().default(null),
 chapters:z.array(z.object({id:z.string(),bookId:z.string(),index:z.number().int().nonnegative(),title:z.string(),text:z.string(),paragraphs:z.array(z.string()),sourcePages:z.array(z.number().int().positive()).optional()})).default([]),
 processing:z.record(z.string(),z.object({status:z.enum(['idle','extracting','ready','failed']),progress:z.number().min(0).max(100),method:z.enum(['epub','pdf-text','ocr','mixed']),chapterCount:z.number().int().nonnegative(),message:z.string(),updatedAt:z.string()})).default({}),
 bookmarks:z.record(z.string(),z.object({position:z.number().nonnegative(),duration:z.number().nonnegative(),rate:z.number().min(.5).max(2),updatedAt:z.string()})).default({}),
 exports:z.array(local.extend({format:z.enum(['wav','mp3','zip']),sourceAudioIds:z.array(z.string())})).default([]),
});
export function encodeData(data:AppData,web:boolean){
 const books=web?data.books.filter(b=>b.storage==='persistent'):data.books;
 const audio=web?data.audio.filter(a=>a.storage==='persistent'):data.audio;
 const exports=web?data.exports.filter(a=>a.storage==='persistent'):data.exports;
 const bookIds=new Set(books.map(b=>b.id));const audioIds=new Set(audio.map(a=>a.id));
 const value={...data,books,audio,exports,tasks:data.tasks.filter(t=>bookIds.has(t.bookId)),selectedBookId:data.selectedBookId&&bookIds.has(data.selectedBookId)?data.selectedBookId:null,selectedAudioId:data.selectedAudioId&&audioIds.has(data.selectedAudioId)?data.selectedAudioId:null,chapters:data.chapters.filter(c=>bookIds.has(c.bookId)),processing:Object.fromEntries(Object.entries(data.processing).filter(([id])=>bookIds.has(id))),bookmarks:Object.fromEntries(Object.entries(data.bookmarks).filter(([id])=>audioIds.has(id)))};
 return JSON.stringify({version:2,data:value});
}
export function decodeData(raw:string|null):AppData{
 if(!raw)return {...INITIAL_DATA};
 const envelope=JSON.parse(raw);
 if(envelope.version!==1&&envelope.version!==2)throw new Error('Cette sauvegarde utilise une version non prise en charge.');
 const data=schema.parse(envelope.data);
 const result:AppData={...data,settings:validateSettings(data.settings)};
 result.tasks=result.tasks.map(t=>t.status==='running'?{...t,status:'queued',message:'Conversion interrompue. Reprenez depuis les chapitres déjà enregistrés.'}:t);
 result.processing=Object.fromEntries(Object.entries(result.processing).map(([id,p])=>[id,p.status==='extracting'?{...p,status:'failed',message:'Extraction interrompue. Relancez l’analyse du livre.'}:p]));
 if(!result.books.some(b=>b.id===result.selectedBookId))result.selectedBookId=null;
 if(!result.audio.some(a=>a.id===result.selectedAudioId))result.selectedAudioId=null;
 return result;
}
let pending=Promise.resolve();
export const repository={async load():Promise<AppData>{return decodeData(await AsyncStorage.getItem(KEY));},save(data:AppData):Promise<void>{const value=encodeData(data,Platform.OS==='web');const next=pending.catch(()=>undefined).then(()=>AsyncStorage.setItem(KEY,value));pending=next;return next;}};
