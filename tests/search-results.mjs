import assert from 'node:assert/strict';
import {localMatches,mergeSearchPage,searchStructures} from '../src/search.js';

const options={query:'rly-260',sort:'relevance',offset:0};
const initial={...options,results:localMatches(options),hint:''};
const ids=['8TSD','26NH','9XQJ','9XVY','9XW2'];
const empty={broad:true,items:[],total:0,hasMore:false,hint:''};
assert.equal(initial.results.length,0);

// Reproduce the archive's title suggestions and empty full-text follow-up.
const originalFetch=globalThis.fetch;
globalThis.fetch=async(url,init)=>{
 if(url.includes('/suggest?'))return Response.json({suggestions:{'struct.title':[
  {text:'Cryo-EM structure of RLY-2608-bound PI3K'},
  {text:'Human PI3K bound to RLY-2608'},
  {text:'Unrelated compound RLY-9999'}
 ]}});
 const body=JSON.parse(init.body);
 if(url.endsWith('/graphql'))return Response.json({data:{entries:body.variables.ids.map((id,i)=>({
  rcsb_id:id,struct:{title:'PI3K with RLY-2608'},
  polymer_entities:i<3?[]:[{rcsb_polymer_entity:{pdbx_description:'PI3K'}}]
 }))}});
 if(body.query.service==='full_text')return new Response(null,{status:204});
 const titles=body.query.nodes.filter(n=>n.parameters.attribute==='struct.title');
 assert.deepEqual(titles.map(n=>n.parameters.value),['rly-260','rly-2608']);
 return Response.json({total_count:ids.length,result_set:ids.map(identifier=>({identifier}))});
};
try{
 const direct=await searchStructures(options);
 assert.equal(direct.broad,false);
 assert.equal(direct.nextBroad,true);
 const first=mergeSearchPage(initial,direct);
 assert.equal(first.total,5);
 assert.equal(first.hint,'');
 const broad=await searchStructures({...options,broad:direct.nextBroad,offset:direct.next});
 assert.equal(broad.broad,true);
 assert.equal(broad.total,0);
 assert.deepEqual(mergeSearchPage({...initial,...first},broad),first);

 // Local results can remain visible even if both archive searches miss.
 const cached={...initial,results:localMatches(options)};
 assert.equal(cached.results.length,3);
 const localOnly=mergeSearchPage(cached,empty);
 assert.equal(localOnly.total,3);
 assert.equal(localOnly.hint,'');
 assert.deepEqual(mergeSearchPage(cached,direct),first);
}finally{globalThis.fetch=originalFetch;}

assert.deepEqual(mergeSearchPage(initial,empty),{results:[],total:0,hint:''});
const [a,b,c]=ids.map(id=>({id}));
const prior={...initial,results:[a,b],hint:'Searching for “hemoglobin”'};
const duplicatePage={...empty,items:[b],total:1};
assert.equal(mergeSearchPage(prior,duplicatePage).hint,prior.hint);
const mixed=mergeSearchPage(prior,{...empty,items:[b,c,c],total:3});
assert.deepEqual(mixed.results,[a,b,c]);
assert.equal(mixed.total,3);
assert.match(mixed.hint,/broader matches/i);
assert.deepEqual(mergeSearchPage({...initial,...mixed},empty),mixed);
assert.equal(mergeSearchPage(initial,{...empty,items:[a],total:50,hasMore:true}).total,50);
assert.equal(mergeSearchPage({...prior,query:''},{...empty,items:[b],total:1}).total,1);
console.log('PASS PDB title completions, distinct counts and broader search hints');
