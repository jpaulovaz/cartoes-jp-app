'use strict';
// Compatibility fixture for existing DOMAIN tests. The production transport is
// Gemini; this helper adapts previous canned model messages to the provider-
// independent service interface. New wire-level tests cover Gemini separately.
const {definitions}=require('../../../src/acertta/query');
function domainModelMock(fakeFetch){
  if(typeof fakeFetch!=='function')return undefined;
  return async ({messages,withTools,limit})=>{
    const mock=await fakeFetch('mock://model',{
      body:JSON.stringify({messages,...(withTools?{tools:definitions}:{}),options:{num_predict:limit}})
    });
    if(!mock?.ok)throw new Error('MOCK_MODEL_HTTP');
    const data=await mock.json();
    return {...data.message,__finishReason:data.done_reason||'stop'};
  };
}
module.exports={domainModelMock};
