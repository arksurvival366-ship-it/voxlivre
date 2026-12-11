import type {AudioAsset,Book,Chapter,ConversionTask,NarrationSettings} from '../domain/models';
import type {TtsEngine} from './engines';
import {EngineCancelledError} from './engines';
import {androidTtsEngine} from './android-tts';
import {narrationUnits} from '../domain/narration';
import {concatenatePcm,decodeWav,encodeWav,type PcmAudio} from '../domain/audio';
import {readBytes,writeBytes,removeTemporaryFile} from './local-files';
export interface ConversionOptions {book:Book;chapters:Chapter[];task:ConversionTask;settings:NarrationSettings;existingAudio:AudioAsset[];signal:AbortSignal;onTask:(task:ConversionTask)=>Promise<void>;onAudio:(audio:AudioAsset)=>Promise<void>;engine?:TtsEngine;read?:(uri:string)=>Promise<Uint8Array>;write?:typeof writeBytes;remove?:(uri:string)=>void;}
export async function runConversion(options:ConversionOptions):Promise<ConversionTask>{
 const {book,chapters,signal,settings}=options;const engine=options.engine??androidTtsEngine;const read=options.read??readBytes;const write=options.write??writeBytes;const remove=options.remove??removeTemporaryFile;
 let task:ConversionTask={...options.task,settings,audioIds:[...(options.task.audioIds??[])],completedChapterIds:[...(options.task.completedChapterIds??[])]};
 const update=async(patch:Partial<ConversionTask>)=>{task={...task,...patch};await options.onTask(task);};
 const cancelled=()=>{if(signal.aborted)throw new EngineCancelledError(task.id);};
 try{
  cancelled();const discovery=await engine.discover();if(!discovery.available){await update({status:'blocked',message:discovery.unavailableReason??'Aucun moteur vocal local disponible.',progress:task.completedChapterIds!.length/Math.max(1,chapters.length)*100});return task;}
  if(!chapters.length)throw new Error('Le livre doit être analysé avant la synthèse.');
  if(!discovery.capabilities.voices.some(v=>v.id===settings.voiceId))throw new Error('Sélectionnez une voix locale réellement installée dans le Studio.');
  await update({status:'running',message:'Synthèse locale des chapitres'});
  for(const chapter of chapters){cancelled();const previous=options.existingAudio.find(a=>a.chapterId===chapter.id&&a.bookId===book.id&&task.completedChapterIds?.includes(chapter.id));if(previous){try{decodeWav(await read(previous.uri));continue;}catch{task.completedChapterIds=task.completedChapterIds?.filter(id=>id!==chapter.id);task.audioIds=task.audioIds?.filter(id=>id!==previous.id);}}
   const units=narrationUnits(chapter.paragraphs.length?chapter.paragraphs:[chapter.text],1800,settings.pauseMs);if(!units.length)continue;const pcm:PcmAudio[]=[];const temporary:string[]=[];
   try{
    for(let i=0;i<units.length;i++){cancelled();const operationId=`${task.id}-${chapter.index}-${i}`;const artifact=await engine.synthesize({operationId,text:units[i].text,settings,outputMimeType:'audio/wav'},{signal});temporary.push(artifact.uri);pcm.push(decodeWav(await read(artifact.uri)));const finished=task.completedChapterIds!.length;await update({progress:Math.min(99,(finished+i/units.length)/chapters.length*100),message:`Chapitre ${chapter.index+1}/${chapters.length} · passage ${i+1}/${units.length} synthétisé`});}
    cancelled();const combined=concatenatePcm(pcm,settings.pauseMs);const bytes=encodeWav(combined);const local=await write(bytes,`chapitre-${String(chapter.index+1).padStart(3,'0')}.wav`,'audio/wav');const audio:AudioAsset={id:`${task.id}-${chapter.id}`,title:chapter.title,fileName:`${book.title} — ${chapter.title}.wav`,...local,createdAt:new Date().toISOString(),bookId:book.id,chapterId:chapter.id,chapterIndex:chapter.index,durationSeconds:combined.samples.length/(combined.sampleRate*combined.channels),origin:'generated'};
    await options.onAudio(audio);task.completedChapterIds=[...new Set([...(task.completedChapterIds??[]),chapter.id])];task.audioIds=[...new Set([...(task.audioIds??[]),audio.id])];await update({progress:task.completedChapterIds.length/chapters.length*100,message:`${task.completedChapterIds.length}/${chapters.length} chapitre(s) enregistré(s)`,audioId:task.audioIds[0]});
   }finally{temporary.forEach(remove);}
  }
  cancelled();if(!task.audioIds?.length||task.completedChapterIds?.length!==chapters.length)throw new Error('La conversion n’a pas produit tous les chapitres attendus.');await update({status:'completed',progress:100,message:'Tous les chapitres audio ont été générés et enregistrés.'});
 }catch(error){await update({status:signal.aborted||error instanceof EngineCancelledError?'cancelled':'failed',message:error instanceof Error?error.message:'La conversion a échoué.'});}
 return task;
}
