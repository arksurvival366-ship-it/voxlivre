export interface NarrationUnit {text:string;pauseAfterMs:number;isDialogue:boolean;}
export function narrationUnits(paragraphs:string[],maxLength=1800,pauseMs=500):NarrationUnit[]{
 if(!Number.isInteger(maxLength)||maxLength<100||maxLength>4000)throw new Error('Limite de narration invalide.');
 const result:NarrationUnit[]=[];
 for(const paragraph of paragraphs){const clean=paragraph.trim();if(!clean)continue;const sentences=clean.match(/[^.!?…]+(?:[.!?…]+[»”"']*|$)/gu)??[clean];let pending='';
  const add=()=>{if(pending.trim())result.push({text:pending.trim(),pauseAfterMs:Math.max(0,Math.min(2000,pauseMs)),isDialogue:/^[—–-]|^[«“]/.test(pending.trim())});pending='';};
  for(const sentence of sentences){const value=sentence.trim();if(!value)continue;if(pending&&pending.length+value.length+1>maxLength)add();if(value.length>maxLength){add();let rest=value;while(rest.length>maxLength){let cut=rest.lastIndexOf(' ',maxLength);if(cut<maxLength/2)cut=maxLength;result.push({text:rest.slice(0,cut).trim(),pauseAfterMs:0,isDialogue:/^[—–-]/.test(clean)});rest=rest.slice(cut).trim();}pending=rest;}else pending+=(pending?' ':'')+value;}add();
 }
 return result;
}
