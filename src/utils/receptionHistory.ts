/** Fill the interval between an expanded transcript and its latest page. Each read is
 * cursor-bounded; a burst larger than one page must not silently leave a history gap.
 */
export async function bridgeReceptionHistory(previous:any[],latest:{messages:any[];nextBefore?:string|null},read:(cursor:string)=>Promise<{messages:any[];nextBefore?:string|null}>,current=()=>true){
 const known=new Set(previous.map(m=>m.direction+':'+m.id)),messages=[...latest.messages];
 if(!known.size||!messages.length)return messages;
 let before=latest.nextBefore;const visited=new Set<string>();
 while(before&&!messages.some(m=>known.has(m.direction+':'+m.id))){
  if(!current())return messages;
  if(visited.has(before))throw Error('reception_history_cursor_repeated');visited.add(before);
  const page=await read(before);messages.unshift(...page.messages);before=page.nextBefore;
 }
 return messages;
}
