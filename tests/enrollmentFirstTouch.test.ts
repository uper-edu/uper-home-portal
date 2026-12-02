import './helpers/mockPortalDatabase.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {recordEnrollmentFirstTouch} from '../server/portal/enrollmentAttribution.ts';

const link={id:'instagram-social-workshop-1',source:'instagram',medium:'social',name:'Workshop'};
const campaign={id:'campaign-1',code:'camp-261126130053',config:{name:'Test 123',promotionLinks:[link]}};
const verified={verified:true,promotionId:link.id,campaignId:campaign.code,source:'instagram',medium:'social'};

function database({profile,attribution=verified,records=[{kind:'order',record_id:'order-1'}]}:{profile:any;attribution?:any;records?:{kind:string;record_id:string}[]}) {
  const updates:any[]=[];
  const db={async query(sql:string,params:unknown[]=[]){
    if(sql.includes('FROM enrollment_customer_records r'))return {rows:[{lead_id:'lead-1',attribution}]};
    if(sql.startsWith('SELECT kind,record_id FROM enrollment_customer_records'))return {rows:records.slice(0,1)};
    if(sql.startsWith('SELECT profile FROM portal_leads'))return {rows:[{profile}]};
    if(sql.startsWith('SELECT campaign_id FROM campaign_promotion_index'))
      return {rows:params[0]===link.id?[{campaign_id:campaign.id}]:[]};
    if(sql.startsWith('SELECT id,code,config FROM trial_campaigns'))return {rows:[campaign]};
    if(sql.startsWith('UPDATE portal_leads')){updates.push(params[1]);return {rows:[]};}
    throw Error('Unexpected SQL: '+sql);
  }};
  return {db,updates};
}

const newCustomer={id:'lead-1',entryPoint:'enrollment',identityLifecycle:'independent',owner:'Fadhil'};

test('a customer created by a learner enrollment takes the verified campaign of that order as first touch', async () => {
  const {db,updates}=database({profile:newCustomer});
  assert.equal(await recordEnrollmentFirstTouch(db,'order','order-1'),true);
  assert.equal(updates.length,1);
  assert.deepEqual(updates[0],{...newCustomer,campaignId:campaign.code,campaign:'Test 123',rawPromotionLinkId:link.id,
    promotionLinkId:link.id,promotionLinkStatus:'verified',promotionSnapshot:link,placement:'social'});
  assert.equal(updates[0].entryPoint,'enrollment','the customer still entered through enrollment');
});

test('existing, merged, already attributed and unverified customers keep their first touch', async () => {
  const cases=[
    {profile:{...newCustomer,entryPoint:'homepage_widget'}},
    {profile:{...newCustomer,identityMergedInto:'lead-0'}},
    {profile:{...newCustomer,campaignId:'organic',campaign:'organic'}},
    {profile:{...newCustomer,promotionLinkStatus:'unverified'}},
    {profile:newCustomer,attribution:{...verified,verified:false}},
    {profile:newCustomer,attribution:{...verified,campaignId:'another-campaign'}},
    {profile:newCustomer,records:[{kind:'waitlist',record_id:'earlier'}]},
  ];
  for(const fixture of cases){
    const {db,updates}=database(fixture);
    assert.equal(await recordEnrollmentFirstTouch(db,'order','order-1'),false);
    assert.deepEqual(updates,[]);
  }
});
