import {matchesSlice} from './journeyFlow';
import type {JourneyPath,JourneyFacet,JourneySlice} from './journeyReport';

export type PathColumn=JourneyFacet|'registered'|'paid';
export type PathNode={id:string;count:number;buyers:number;registered:number;y:number};
export type PathBand={from:PathNode;to:PathNode;count:number;y1:number;y2:number;tone:'paid'|'registered'|'other'};
export type PathGroup={key:PathColumn;nodes:PathNode[];bands:PathBand[];extra:PathNode[]};
export const maxPathNodes=5;
const gap=6,minHeight=42;
const valueOf=(path:JourneyPath,key:PathColumn)=>String(path[key]);
const special=(id:string)=>['none','unmatched','unknown'].includes(id);

function nodeIndex(col:PathGroup,p:JourneyPath){
  const at=col.nodes.findIndex(n=>n.id===valueOf(p,col.key));
  return at<0?col.nodes.length-1:at;
}
const outcome=(p:JourneyPath)=>p.paid?'paid':p.registered?'registered':'other';

// A preview preserves the layout. Only portions contributed by the hovered cohort are highlighted.
export function traceJourney(columns:PathGroup[],paths:JourneyPath[],slice:JourneySlice){
  const nodes=new Map<PathNode,PathNode>(),bands=new Map<PathBand,number>();
  const edges=columns.map(c=>new Map(c.bands.map(b=>[JSON.stringify([b.from.id,b.to.id,b.tone]),b])));
  for(const p of paths)if(matchesSlice(p,slice)){
    const sequence=columns.map(c=>c.nodes[nodeIndex(c,p)]);
    for(const [i,n] of sequence.entries()){
      const subset=nodes.get(n)??{...n,count:0,registered:0,buyers:0};
      subset.count+=p.count;
      if(p.registered)subset.registered+=p.count;
      if(p.paid)subset.buyers+=p.count;
      nodes.set(n,subset);
      if(sequence[i+1]){
        const band=edges[i].get(JSON.stringify([n.id,sequence[i+1].id,outcome(p)]))!;
        bands.set(band,(bands.get(band)??0)+p.count);
      }
    }
  }
  return {nodes,bands};
}

// Bin only after matching a whole path. Aggregating pairwise totals first would invent
// paths such as buyers from one ad flowing through another ad's preferred class.
export function layoutJourney(paths:JourneyPath[]){
  if(!paths.length)return {columns:[],height:0,unit:0,total:0};
  const keys:PathColumn[]=['origin',...(paths[0].advert?['advert' as const]:[]),'level','format','registered','paid'];
  const total=paths.reduce((n,p)=>n+p.count,0);
  const columns:PathGroup[]=keys.map(key=>{
    const groups=new Map<string,PathNode>();
    for(const p of paths){
      const id=valueOf(p,key);
      const node=groups.get(id)??{id,count:0,registered:0,buyers:0,y:0};
      node.count+=p.count;
      if(p.registered)node.registered+=p.count;
      if(p.paid)node.buyers+=p.count;
      groups.set(id,node);
    }
    const binary=key==='registered'||key==='paid';
    const nodes=[...groups.values()].sort((a,b)=>binary?Number(b.id==='true')-Number(a.id==='true'):
      Number(special(a.id))-Number(special(b.id))||b.count-a.count||a.id.localeCompare(b.id));
    const extra=nodes.length>maxPathNodes?nodes.splice(maxPathNodes-1):[];
    if(extra.length){
      const rest={id:'rest',count:0,registered:0,buyers:0,y:0};
      for(const n of extra){
        rest.count+=n.count;rest.buyers+=n.buyers;rest.registered+=n.registered;
      }
      nodes.push(rest);
    }
    if(key==='level')nodes.sort((a,b)=>a.id.localeCompare(b.id));
    if(key==='advert'||key==='format')nodes.sort((a,b)=>Number(special(a.id))-Number(special(b.id)));
    if(extra.length)nodes.sort((a,b)=>Number(a.id==='rest')-Number(b.id==='rest'));
    return {key,nodes,extra,bands:[]};
  });
  // Text has a minimum height. Ribbon thickness uses the same people-to-pixel scale in every column.
  const max=Math.max(...columns.map(c=>c.nodes.length));
  const height=Math.max(160,max*(minHeight+gap)+9);
  let lo=0,hi=height/total;
  for(let i=0;i<24;i++){
    const mid=(lo+hi)/2;
    if(columns.every(c=>c.nodes.reduce((size,n)=>size+Math.max(minHeight,n.count*mid),gap*(c.nodes.length-1))<=height))lo=mid;
    else hi=mid;
  }
  const unit=lo;
  for(const column of columns){
    const used=column.nodes.reduce((sum,n)=>sum+Math.max(minHeight,n.count*unit),0);
    const space=(height-used)/column.nodes.length;
    let y=0;
    for(const node of column.nodes){
      const slot=Math.max(minHeight,node.count*unit)+space;
      node.y=y+slot/2;y+=slot;
    }
  }
  for(let i=0;i<columns.length-1;i++){
    const left=columns[i],right=columns[i+1];
    const parts=new Map<string,PathBand>();
    for(const p of paths){
      const a=nodeIndex(left,p),b=nodeIndex(right,p);
      const tone=outcome(p);
      const id=[a,b,tone].join('/');
      const band=parts.get(id)??{from:left.nodes[a],to:right.nodes[b],count:0,y1:0,y2:0,tone};
      band.count+=p.count;parts.set(id,band);
    }
    const offsets=(col:PathGroup)=>new Map(col.nodes.map(n=>[n,n.y-n.count*unit/2]));
    const starts=offsets(left),ends=offsets(right);
    // Position bands in consistent top-to-bottom order at both ends.
    for(let a=0;a<left.nodes.length;a++)for(let b=0;b<right.nodes.length;b++){
      for(const tone of ['paid','registered','other']){
        const band=parts.get([a,b,tone].join('/'));
        if(!band)continue;
        band.y1=starts.get(band.from)!;band.y2=ends.get(band.to)!;
        starts.set(band.from,band.y1+unit*band.count);
        ends.set(band.to,band.y2+unit*band.count);
        left.bands.push(band);
      }
    }
    left.bands.reverse();
  }
  return {columns,height,unit,total};
}
