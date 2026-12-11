import type {Book,BookProcessing,Chapter} from '../domain/models';
import {extractEpub} from '../domain/epub';
import {chaptersFromPdf} from '../domain/pdf-chapters';
import {readBytes} from './local-files';
import {extractPdf} from './pdf';
export async function extractBook(book:Book,options:{operationId:string;signal?:AbortSignal;onProgress?:(percent:number,message:string)=>void}):Promise<{chapters:Chapter[];processing:BookProcessing;warnings:string[]}>{
 const now=()=>new Date().toISOString();
 if(options.signal?.aborted)throw new Error('Analyse annulée.');
 if(book.format==='epub'){options.onProgress?.(0,'Lecture de l’archive EPUB');const result=extractEpub(await readBytes(book.uri),book.id);options.onProgress?.(100,`${result.chapters.length} chapitre(s) extrait(s)`);return {chapters:result.chapters,warnings:result.warnings,processing:{status:'ready',progress:100,method:'epub',chapterCount:result.chapters.length,message:`${result.chapters.length} chapitre(s) · texte extrait localement`,updatedAt:now()}};}
 const pdf=await extractPdf(book.uri,{...options,ocrEnabled:true});const chapters=chaptersFromPdf(pdf.pages,book.id);const method=pdf.ocrPages===0?'pdf-text':pdf.ocrPages===pdf.pages.length?'ocr':'mixed';return {chapters,warnings:pdf.warnings,processing:{status:'ready',progress:100,method,chapterCount:chapters.length,message:`${chapters.length} chapitre(s) · ${pdf.ocrPages?pdf.ocrPages+' page(s) OCR':'PDF texte'}`,updatedAt:now()}};
}
