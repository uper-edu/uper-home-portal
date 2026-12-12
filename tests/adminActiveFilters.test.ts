import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {AdminSingleSelect} from '../src/components/admin/AdminSingleSelect';
import {CrmSelect} from '../src/components/crm/CrmSelect';
import {CrmLeadFilters} from '../src/components/crm/CrmLeadFilters';
import {defaultLeadFilters} from '../src/utils/crmLeadFilters';

const choices=[{value:'mine',label:'我负责的'},{value:'all',label:'全部'}];
const field={lang:'zh' as const,label:'负责人',value:'mine',options:choices,onChange:()=>{}};
const active=/crm-filter-dimension-button is-selected/;
const mark=/crm-choice-active-mark/;
const badge=/crm-choice-filter-count/;
for(const isLight of [true,false]){
  test('only applied filters mark the trigger, including nonempty and case-sensitive baselines, light='+isLight,()=>{
    const select=(props:Partial<Parameters<typeof AdminSingleSelect>[0]>)=>renderToStaticMarkup(createElement(AdminSingleSelect,{...field,isLight,...props}));
    for(const base of ['','all','All','month']){
      const current=select({filterBaseline:base});
      assert.match(current,active);
      assert.match(current,mark);
      assert.match(current,/筛选已启用/);
      assert.doesNotMatch(current,badge);
      assert.match(current,isLight?/data-theme="light"/:/data-theme="dark"/);
      const reset=select({value:base,filterBaseline:base});
      assert.doesNotMatch(reset,mark);
      assert.doesNotMatch(reset,active);
    }
    for(const props of [{},{required:true},{activeFilter:false},{multiple:true,values:['mine','all']}]) {
      const html=select(props);
      assert.doesNotMatch(html,active);
      assert.doesNotMatch(html,badge);
      assert.doesNotMatch(html,/筛选已启用/);
    }
    const campaign=(base?:string)=>renderToStaticMarkup(createElement(CrmSelect,{...field,isLight,filterBaseline:base,children:createElement('option',{value:'mine'},'我负责的')}));
    assert.match(campaign('All'),mark);
    assert.doesNotMatch(campaign(),mark);
  });

  test('customer filters keep counts visible and clear without marking sort or view, light='+isLight,()=>{
    const customers=(communication:string[])=>renderToStaticMarkup(createElement(CrmLeadFilters,{
      value:{...defaultLeadFilters('all'),communication},onChange:()=>{},lang:'zh',scope:'all',owners:[],count:2,
      isLight,loading:false,timezone:'Asia/Jakarta',viewMode:'worklist',onViewMode:()=>{}
    }));
    const choices=['established','unrecorded'];
    for(const n of [1,2,0]){
      const html=customers(choices.slice(0,n));
      assert.equal(html.match(/crm-choice-active-mark/g)?.length??0,n?1:0);
      assert.equal(html.match(/crm-choice-filter-count/g)?.length??0,n?1:0);
      if(n){
        assert.ok(html.includes('已选'+n+'项'));
        assert.match(html,new RegExp('crm-choice-filter-count"[^>]*>'+n+'</b>'));
      }
    }
  });
}
