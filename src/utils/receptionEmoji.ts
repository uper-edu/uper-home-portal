export type ReceptionEmojiVariant={u:string;en:string;zh:string;id:string};
export type ReceptionEmoji=ReceptionEmojiVariant&{g:number;q:string;vs?:ReceptionEmojiVariant[]};
export function emojiSearch(rows:ReceptionEmoji[],query:string){
 const terms=query.normalize('NFKC').toLocaleLowerCase().replace(/\ufe0f/g,'').trim().split(/\s+/).filter(Boolean);
 return terms.length?rows.filter(row=>{const text=[row.q,row.u,...(row.vs??[]).map(v=>v.u)].join(' ').normalize('NFKC').toLocaleLowerCase().replace(/\ufe0f/g,'');return terms.every(term=>text.includes(term));}).map(row=>{const exact=row.vs?.find(v=>v.u.replace(/\ufe0f/g,'')===query.trim().replace(/\ufe0f/g,''));return exact?{...row,...exact}:row;}):rows;
}
export function emojiWithTone(row:ReceptionEmoji,tone:number):ReceptionEmojiVariant{
 if(tone<1||tone>5)return row;
 const wanted=String.fromCodePoint(0x1f3fa+tone);
 return row.vs?.find(v=>{const tones=[...v.u].filter(c=>{const cp=c.codePointAt(0)!;return cp>=0x1f3fb&&cp<=0x1f3ff;});return tones.length>0&&tones.every(c=>c===wanted);})??row;
}
export function emojiInsert(text:string,emoji:string,start:number,end:number,maxLength=4000){
 const from=Math.max(0,Math.min(text.length,start)),to=Math.max(from,Math.min(text.length,end));
 const value=text.slice(0,from)+emoji+text.slice(to);return value.length>maxLength?undefined:{value,caret:from+emoji.length};
}
export function emojiRecent(previous:string[],value:string){return [value,...previous.filter(v=>v!==value)].slice(0,30);}
