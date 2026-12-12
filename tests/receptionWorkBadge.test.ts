import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Headset} from 'lucide-react';
import {ReceptionWorkBadge} from '../src/components/crm/ReceptionWorkBadge';
import {receptionWork,type ReceptionWorkState} from '../src/utils/receptionWork';
const now=Date.parse('2026-12-07T10:10:00Z');
const work=(state:ReceptionWorkState)=>({...receptionWork({canReply:true},'me',now),state,rank:['waiting_human','mine_waiting'].includes(state)?1:state.startsWith('assistance')?2:state==='mine_replied'?3:4,tone:state==='waiting_human'?'danger' as const:state.startsWith('mine_')?'info' as const:state.startsWith('assistance')?'warning' as const:'muted' as const,since:state==='automatic'?null:'2026-12-07T10:00:00Z'});
const html=(state:ReceptionWorkState,extra:Record<string,unknown>={})=>renderToStaticMarkup(createElement(ReceptionWorkBadge,{work:work(state),lang:'zh',now,compact:true,...extra}));
test('compact reply indicators retain the robot beside support, and remove it when staff must take over',()=>{
 const automatic=html('automatic');assert.match(automatic,/lucide-bot/);assert.doesNotMatch(automatic,/lucide-hand-helping|lucide-headset/);
 for(const state of ['assistance','assistance_blocked'] as const){const support=html(state);assert.match(support,/lucide-bot/);assert.match(support,/lucide-hand-helping/);assert.ok(support.indexOf('lucide-bot')<support.indexOf('lucide-hand-helping'));assert.match(support,/aria-label="AI自动回复"/);assert.match(support,/aria-label="需要人工支持"/);}
 const waiting=html('waiting_human');assert.match(waiting,/lucide-headset/);assert.doesNotMatch(waiting,/lucide-bot/);assert.match(waiting,/aria-label="等待人工接手"/);
});
test('an authorised waiting action replaces the passive headset without duplicating it or the timer',()=>{
 const waitingAction=createElement('button',{'aria-label':'接手并回复：测试'},createElement(Headset));const waiting=html('waiting_human',{waitingAction});assert.equal((waiting.match(/<button/g)||[]).length,1);assert.equal((waiting.match(/lucide-headset/g)||[]).length,1);assert.equal((waiting.match(/<time/g)||[]).length,1);assert.match(waiting,/10:00/);
 assert.doesNotMatch(html('automatic',{waitingAction}),/aria-label="接手并回复/);
 assert.match(html('automatic',{waitingAction}),/class="reception-hint-icon/);
});
test('full badges retain their text while compact icons have translated accessible meanings',()=>{
 assert.match(html('assistance',{compact:false}),/>自动·待协助<\/span>/);
 for(const [lang,ai,support,waiting] of [['en','AI replies','Staff support needed','Waiting for staff'],['id','Balasan AI','Perlu bantuan staf','Menunggu staf']]){const assist=html('assistance',{lang});assert.ok(assist.includes('aria-label="'+ai+'"'));assert.ok(assist.includes('aria-label="'+support+'"'));assert.ok(html('waiting_human',{lang}).includes('aria-label="'+waiting+'"'));}
});

test('my handling keeps the same compact conversation icon before and after a reply, without claiming resolution',()=>{
 for(const state of ['mine_waiting','mine_replied'] as const){const markup=html(state);assert.match(markup,/lucide-message-circle/);assert.doesNotMatch(markup,/lucide-check|lucide-bot/);assert.match(markup,/aria-label="我处理中"/);assert.doesNotMatch(markup,/>我正在接待<|>我处理中</);}
 assert.match(html('mine_waiting'),/<time/);assert.doesNotMatch(html('mine_replied'),/<time/);
 assert.match(html('mine_replied',{compact:false}),/我正在接待/);
});
