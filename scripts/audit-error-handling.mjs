import ts from 'typescript';
import {execFileSync} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';

const paths=execFileSync('git',['ls-files','-z','--cached','--others','--exclude-standard'],{encoding:'utf8'}).split('\0');
const totals={};
function classify(handler){
  if(!ts.isBlock(handler)&&!ts.isArrowFunction(handler)&&!ts.isFunctionExpression(handler))return 'delegated';
  const body=ts.isBlock(handler)?handler:handler.body;
  if(ts.isBlock(body)&&!body.statements.length)return 'empty';
  let logged=false,throws=false;
  function check(node){
    if(ts.isFunctionLike(node)||ts.isCatchClause(node))return;
    if(ts.isThrowStatement(node))throws=true;
    if(ts.isCallExpression(node)){
      const name=node.expression.getText();
      if(/^(?:log[.[]|console\.(?:error|warn)|report(?:HttpFailure|Failure|ClientFailure|WebhookFailure|RequestFailure|MysqlFailure)|onError$)/.test(name))logged=true;
      if(name==='Promise.reject')throws=true;
    }
    ts.forEachChild(node,check);
  }
  check(body);
  return logged?'reported':throws?'throws':'review';
}
for(const file of new Set(paths)){
  if(!/\.[cm]?[jt]sx?$/.test(file)||/(^|\/)(vendor|generated|\.idea)\//.test(file)||!existsSync(file))continue;
  const group=/^(tests?|e2e)\/|\.(test|spec)\./.test(file)?'tests':file.startsWith('src/')?'client':/^(server[./]|cloud\/)/.test(file)?'server':'other';
  const summary=totals[group]??={files:0,reported:0,throws:0,delegated:0,review:0,empty:0};
  summary.files++;
  const source=ts.createSourceFile(file,readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true);
  function visit(node){
    let handler;
    if(ts.isCatchClause(node))handler=node.block;
    if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)){
      const method=node.expression.name.text;
      if(method==='catch')handler=node.arguments[0];
      if(method==='then')handler=node.arguments[1];
    }
    if(handler){
      const category=classify(handler);
      summary[category]++;
      if(process.argv.includes('--details'))console.log(`${file}:${source.getLineAndCharacterOfPosition(handler.getStart()).line+1} ${category}`);
    }
    ts.forEachChild(node,visit);
  }
  visit(source);
}
console.table(totals);
