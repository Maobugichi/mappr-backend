import assert from 'node:assert/strict';
// The frozen R8 privacy contract adds these headers to the existing shared diff
// endpoint. Assert the exact historical/current transition on comparison COPIES;
// retain all old packet bytes, bodies, statuses, metadata and raw numeric text.
export function reconcileReadmeR8DiffHeaders(historical,current,path){
  if(!/\/diff\?/.test(path))return;
  assert.equal(historical.status,current.status);
  assert.equal(historical.headers['cache-control'],undefined);
  assert.equal(current.headers['cache-control'],'no-store');
  historical.headers['cache-control']='no-store';
  if(Object.hasOwn(current.headers,'vary')){
    assert.equal(historical.headers.vary,'Origin');assert.equal(current.headers.vary,'Origin, Cookie');historical.headers.vary=current.headers.vary;
  }
}
