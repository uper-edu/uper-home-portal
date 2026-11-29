import assert from 'node:assert/strict';
import test from 'node:test';
import {selectBusinessSeedCampaigns} from '../scripts/prepare-empty-portal-business.mts';
import {promotionIndexEntries} from '../cloud/mysql/promotion-index.mjs';
test('explicit campaign exclusion removes only its exported links and leaves source records intact',()=>{
 const rows=['organic','social-bio','mock','other'].map(id=>({id,code:id,config:{id,code:id,promotionLinks:[{id:id+'-link'}]}}));
 const before=structuredClone(rows);
 const selected=selectBusinessSeedCampaigns(rows,['mock']);
 assert.deepEqual(selected.map(row=>row.id),['organic','social-bio','other']);
 assert.equal(promotionIndexEntries(selected).has('mock-link'),false);
 assert.equal(promotionIndexEntries(selected).get('other-link'),'other');
 assert.deepEqual(rows,before);
 assert.deepEqual(selectBusinessSeedCampaigns(rows),rows);
 for(const excluded of [['organic'],['social-bio'],['missing'],['mock','mock'],['bad/id']])
  assert.throws(()=>selectBusinessSeedCampaigns(rows,excluded),/existing non-system/);
});
