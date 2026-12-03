import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const root=new URL('../releases/v20261203071737/',import.meta.url);
test('Meta release keeps three environment SQL bundles complete, manual and without foreign keys',()=>{
 let common;
 for(const environment of ['dev','test','prod']){
  const folder=new URL(environment+'/sql/',root),names=fs.readdirSync(new URL('increments/',folder)).sort();assert.deepEqual(names,['v20261203071737_meta_conversions.sql']);
  const sql=names.map(file=>fs.readFileSync(new URL('increments/'+file,folder),'utf8')).join('');assert.equal(fs.readFileSync(new URL('full.sql',folder),'utf8'),sql);
  assert.ok(!/FOREIGN\s+KEY|REFERENCES\s+|ON\s+(DELETE|UPDATE)\s+CASCADE/i.test(sql));assert.ok(sql.includes('@uper_expected_database'));assert.ok(sql.includes('@uper_expected_environment'));assert.ok(!/INSERT\s+INTO\s+trial_schema_versions/i.test(sql));
  const ddl=sql.match(/CREATE TABLE IF NOT EXISTS meta_conversion_[\s\S]+?(?=SET @uper_structure)/)?.[0]??sql.split('INSERT INTO')[0].replaceAll(environment,'ENV');if(common)assert.equal(ddl,common);else common=ddl;
  assert.ok(fs.readFileSync(new URL(environment+'/config.md',root),'utf8').includes('关闭'));
 }
});
