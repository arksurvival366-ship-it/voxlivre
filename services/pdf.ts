import {Platform} from 'react-native';
import {requireOptionalNativeModule} from 'expo';
import type {ExtractionOptions,PdfExtraction} from './pdf-types';
interface PdfNative {extractPdf(uri:string,operationId:string,ocrEnabled:boolean):Promise<PdfExtraction>;cancel(id:string):Promise<void>;addListener(event:string,listener:(event:{operationId:string;percent:number;message:string})=>void):{remove():void};}
export async function extractPdf(uri:string,options:ExtractionOptions):Promise<PdfExtraction>{
 const module=Platform.OS==='android'?requireOptionalNativeModule<PdfNative>('VoxlivreLocal'):null;
 if(!module)throw new Error('L’extraction PDF et l’OCR locaux nécessitent la build Android avec le module VOXLIVRE. Ils ne sont pas disponibles dans Expo Go.');
 const listener=module.addListener('onNativeProgress',event=>{if(event.operationId===options.operationId)options.onProgress?.(event.percent,event.message);});
 const cancel=()=>{void module.cancel(options.operationId).catch(()=>{});};
 if(options.signal?.aborted)throw new Error('Extraction annulée.');options.signal?.addEventListener('abort',cancel);
 try{return await module.extractPdf(uri,options.operationId,options.ocrEnabled!==false);}finally{listener.remove();options.signal?.removeEventListener('abort',cancel);}
}
