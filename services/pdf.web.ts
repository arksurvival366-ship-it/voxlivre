import type {ExtractionOptions,PdfExtraction} from './pdf-types';
interface PdfJsLike {getDocument(options:Record<string,unknown>):{promise:Promise<{numPages:number;getPage(n:number):Promise<{getTextContent():Promise<{items:({str?:string;hasEOL?:boolean;transform?:number[]})[]}>;cleanup():void}>;destroy():Promise<void>}>};}
declare global {interface Window {voxPdfJs?:PdfJsLike;}}
let loading:Promise<PdfJsLike>|null=null;
function pdfLibrary(){if(window.voxPdfJs)return Promise.resolve(window.voxPdfJs);if(loading)return loading;loading=new Promise((resolve,reject)=>{const script=document.createElement('script');script.type='module';script.src='/pdfjs/bootstrap.mjs';script.onload=()=>window.voxPdfJs?resolve(window.voxPdfJs):reject(new Error('Le module PDF local n’a pas pu être chargé.'));script.onerror=()=>reject(new Error('Le module PDF local est indisponible dans cet aperçu.'));document.head.appendChild(script);}).catch(error=>{loading=null;throw error;}) as Promise<PdfJsLike>;return loading;}
export async function extractPdf(uri:string,options:ExtractionOptions):Promise<PdfExtraction>{
 const bytes=await (await fetch(uri)).arrayBuffer();
 if(bytes.byteLength>100*1024*1024)throw new Error('Le PDF dépasse 100 Mo.');
 const library=await pdfLibrary();const doc=await library.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,useSystemFonts:true,disableFontFace:true}).promise;
 try{
  if(doc.numPages>500)throw new Error('Ce PDF dépasse la limite de traitement de 500 pages de cette version.');
  const pages:PdfExtraction['pages']=[];let count=0;
  for(let n=1;n<=doc.numPages;n++){
   if(options.signal?.aborted)throw new Error('Extraction annulée.');
   const page=await doc.getPage(n);const content=await page.getTextContent();let text='';let y:number|undefined;
   for(const item of content.items){if(item.str===undefined)continue;const nextY=item.transform?.[5];if(y!==undefined&&nextY!==undefined&&Math.abs(nextY-y)>4)text+='\n';text+=item.str+(item.hasEOL?'\n':' ');y=nextY;}
   text=text.replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();count+=text.length;
   if(count>2_000_000)throw new Error('Le texte dépasse la limite de deux millions de caractères.');
   pages.push({number:n,text,method:'text'});page.cleanup();options.onProgress?.(n/doc.numPages*100,`Page ${n} sur ${doc.numPages} analysée`);
  }
  const empty=pages.filter(p=>p.text.length<30).length;
  return {pages,ocrPages:0,warnings:empty?[`${empty} page(s) avec peu ou pas de texte. L’OCR embarqué nécessite la version Android native ; il n’est pas exécuté dans l’aperçu.`]:[]};
 }finally{await doc.destroy();}
}
