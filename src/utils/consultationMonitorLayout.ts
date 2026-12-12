export const monitorOverviewBlocks=['attention','conversion','summary','topics'] as const;
export type MonitorOverviewBlock=typeof monitorOverviewBlocks[number];
export type MonitorLayout={order:MonitorOverviewBlock[];revision:number};

export function monitorLayoutOrder(value:unknown):MonitorOverviewBlock[]|undefined {
  if(!Array.isArray(value)||value.length!==monitorOverviewBlocks.length||
    new Set(value).size!==monitorOverviewBlocks.length||
    value.some(id=>!monitorOverviewBlocks.includes(id)))return undefined;
  return [...value];
}

export function moveMonitorBlock(order:MonitorOverviewBlock[],id:MonitorOverviewBlock,index:number){
  const next=[...order],from=next.indexOf(id);
  if(from<0||!Number.isInteger(index)||index<0||index>=next.length||from===index)return order;
  next.splice(from,1);
  next.splice(index,0,id);
  return next;
}

export function readMonitorLayout(value:any):MonitorLayout {
  return {order:monitorLayoutOrder(value?.order)??[...monitorOverviewBlocks],
    revision:Number.isSafeInteger(value?.revision)&&value.revision>=0?value.revision:0};
}
