import {Platform} from 'react-native';
import {requireOptionalNativeModule} from 'expo';
import {zipSync,strToU8} from 'fflate';
import type {AudioAsset,ExportArtifact} from '../domain/models';
import {decodeWav,encodeWav,encodeMp3,segmentPcm,type PcmAudio} from '../domain/audio';
import {readBytes,writeBytes} from './local-files';
interface Decoder {decodeAudio(uri:string,operationId:string):Promise<{uri:string;size:number}>;}
function safeName(value:string){return value.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001F]/g,'_').replace(/^\.+/,'').slice(0,130)||'audio';}
export async function decodeAudioAsset(audio:AudioAsset):Promise<PcmAudio>{
 const bytes=await readBytes(audio.uri);
 if(String.fromCharCode(...bytes.slice(0,4))==='RIFF')return decodeWav(bytes);
 if(Platform.OS==='web'){
  if(bytes.length>30*1024*1024)throw new Error('Dans l’aperçu web, choisissez un fichier inférieur à 30 Mo pour le transcodage. La build Android utilise son décodeur natif.');
  const context=new AudioContext();try{const buffer=await context.decodeAudioData(new Uint8Array(bytes).buffer);const channels=Math.min(2,buffer.numberOfChannels);if(buffer.length*channels*2>250*1024*1024)throw new Error('L’audio décodé dépasse 250 Mo.');const samples=new Int16Array(buffer.length*channels);for(let c=0;c<channels;c++){const data=buffer.getChannelData(c);for(let i=0;i<buffer.length;i++)samples[i*channels+c]=Math.round(Math.max(-1,Math.min(1,data[i]))*(data[i]<0?32768:32767));}return{sampleRate:buffer.sampleRate,channels,samples};}finally{await context.close();}
 }
 const module=Platform.OS==='android'?requireOptionalNativeModule<Decoder>('VoxlivreLocal'):null;
 if(!module)throw new Error('Le transcodage de ce format nécessite la build Android avec le décodeur local. Les WAV PCM sont exportables directement.');
 const result=await module.decodeAudio(audio.uri,`decode-${Date.now()}`);return decodeWav(await readBytes(result.uri));
}
export async function createAudioExports(audio:AudioAsset,options:{format:'mp3'|'wav';segmentMinutes?:number;onProgress?:(message:string)=>void}):Promise<ExportArtifact[]>{
 options.onProgress?.('Décodage local du fichier audio');const pcm=await decodeAudioAsset(audio);const segments=options.segmentMinutes?segmentPcm(pcm,options.segmentMinutes):[pcm];const output:ExportArtifact[]=[];
 for(let i=0;i<segments.length;i++){options.onProgress?.(`Encodage ${options.format.toUpperCase()} · ${i+1}/${segments.length}`);await new Promise<void>(resolve=>setTimeout(resolve,0));const bytes=options.format==='wav'?encodeWav(segments[i]):encodeMp3(segments[i]);const base=safeName(audio.title);const fileName=`${base}${segments.length>1?' — segment '+String(i+1).padStart(2,'0'):''}.${options.format}`;const local=await writeBytes(bytes,fileName,options.format==='wav'?'audio/wav':'audio/mpeg');output.push({id:`export-${Date.now()}-${i}-${Math.random().toString(36).slice(2,7)}`,title:audio.title,fileName,...local,createdAt:new Date().toISOString(),format:options.format,sourceAudioIds:[audio.id]});}
 return output;
}
export async function createZip(audio:AudioAsset[],exports:ExportArtifact[]):Promise<ExportArtifact>{
 const files:Record<string,Uint8Array>={};const ids:string[]=[];let bytes=0;
 const sources=exports.length?exports:audio;
 if(!sources.length)throw new Error('Aucun fichier audio à archiver.');
 for(let i=0;i<sources.length;i++){const source=sources[i];const data=await readBytes(source.uri);bytes+=data.length;if(bytes>150*1024*1024)throw new Error('Cette version limite les archives à 150 Mo de fichiers pour préserver la mémoire du téléphone.');files[`${String(i+1).padStart(3,'0')}-${safeName(source.fileName)}`]=data;ids.push(...('sourceAudioIds'in source?source.sourceAudioIds:[source.id]));}
 files['LISEZ-MOI.txt']=strToU8('VOXLIVRE AI\nArchive de fichiers audio existants. Aucun moteur vocal ni modèle n’est inclus.\n');await new Promise<void>(resolve=>setTimeout(resolve,0));const zipped=zipSync(files,{level:0});const fileName='VOXLIVRE-audio.zip';const local=await writeBytes(zipped,fileName,'application/zip');return{id:`zip-${Date.now()}`,title:'Archive VOXLIVRE',fileName,...local,createdAt:new Date().toISOString(),format:'zip',sourceAudioIds:[...new Set(ids)]};
}
