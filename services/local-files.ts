import {Platform} from 'react-native';
import {Directory,File,Paths} from 'expo-file-system';
import type {StorageMode} from '../domain/models';
export async function readBytes(uri:string):Promise<Uint8Array>{if(Platform.OS==='web'){const result=await fetch(uri);if(!result.ok)throw new Error('Le fichier n’est plus accessible.');return new Uint8Array(await result.arrayBuffer());}return new File(uri).bytes();}
export async function writeBytes(bytes:Uint8Array,name:string,mimeType:string):Promise<{uri:string;size:number;storage:StorageMode}>{
 if(!bytes.length)throw new Error('Aucun contenu à enregistrer.');
 if(Platform.OS==='web'){const copy=new Uint8Array(bytes);return {uri:URL.createObjectURL(new Blob([copy],{type:mimeType})),size:bytes.length,storage:'session'};}
 const directory=new Directory(Paths.document,'voxlivre','audio');directory.create({idempotent:true,intermediates:true});const safe=name.replace(/[^\w.-]/g,'_');const file=new File(directory,`${Date.now()}-${Math.random().toString(36).slice(2,8)}-${safe}`);file.write(bytes);if(!file.exists||file.size!==bytes.length)throw new Error('Le fichier n’a pas pu être enregistré intégralement.');return{uri:file.uri,size:file.size,storage:'persistent'};
}
export function removeTemporaryFile(uri:string){if(Platform.OS==='web'){if(uri.startsWith('blob:'))URL.revokeObjectURL(uri);return;}try{new File(uri).delete();}catch{/* Ne jamais masquer une conversion terminée pour une erreur de nettoyage. */}}
