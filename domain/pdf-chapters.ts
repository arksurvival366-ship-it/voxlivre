import type {Chapter} from './models';
import type {PdfPage} from '../services/pdf-types';
export function chaptersFromPdf(pages:PdfPage[],bookId:string):Chapter[]{
 const chapters:Chapter[]=[];let texts:string[]=[];let sourcePages:number[]=[];let title='';
 const flush=()=>{const text=texts.join('\n\n').trim();if(text){const paragraphs=text.split(/\n\s*\n/).map(p=>p.trim()).filter(Boolean);chapters.push({id:`${bookId}-pdf-${chapters.length}`,bookId,index:chapters.length,title:title||`Pages ${sourcePages[0]}–${sourcePages[sourcePages.length-1]}`,text,paragraphs,sourcePages:[...sourcePages]});}texts=[];sourcePages=[];title='';};
 for(const page of pages){const value=page.text.trim();if(!value)continue;const heading=value.split('\n').find(line=>/^(chapitre|partie|livre)\s+[\divxlcdm]+\b/i.test(line.trim()));if(heading&&texts.length)flush();if(!heading&&sourcePages.length>=10)flush();if(heading)title=heading.trim().slice(0,150);texts.push(value);sourcePages.push(page.number);}flush();
 if(!chapters.length)throw new Error('Aucun texte lisible n’a été extrait. Ce PDF nécessite peut-être l’OCR Android, ou sa qualité est insuffisante.');return chapters;
}
