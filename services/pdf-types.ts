export interface PdfPage {number:number;text:string;method:'text'|'ocr';}
export interface PdfExtraction {pages:PdfPage[];warnings:string[];ocrPages:number;}
export interface ExtractionOptions {operationId:string;signal?:AbortSignal;onProgress?:(percent:number,message:string)=>void;ocrEnabled?:boolean;}
