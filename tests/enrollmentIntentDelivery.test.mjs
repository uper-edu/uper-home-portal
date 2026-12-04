import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
test('intent manual SQL is consistent across environments, has no foreign keys and checks verified-link column',()=>{
 const normalized=[];
 for(const env of ['dev','test','prod']){const dir=path.join(root,'releases/v20261204205333',env,'sql'),name=fs.readdirSync(path.join(dir,'increments'))[0];const sql=fs.readFileSync(path.join(dir,'increments',name),'utf8');assert.equal(fs.readFileSync(path.join(dir,'full.sql'),'utf8'),sql);assert(!/FOREIGN\s+KEY|\bREFERENCES\b/i.test(sql));assert.match(sql,/column_name='lead_id' AND LOWER\(column_type\)='varchar\(191\)'/);assert.match(sql,/uper_expected_database/);assert.match(sql,/uper_expected_environment/);assert.match(sql,/schema\.enrollment_intents_v1/);normalized.push(sql.replaceAll("'"+env+"'","'ENV'"));}
 assert.equal(normalized[0],normalized[1]);assert.equal(normalized[1],normalized[2]);
});
