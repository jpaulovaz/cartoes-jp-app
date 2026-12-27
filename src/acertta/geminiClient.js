'use strict';

// Gemini (Google AI Studio) provider. HTTP transport only: no SQL, user IDs or
// direct database access. The caller owns authorization and tool execution.
const {definitions}=require('./query');
const ENDPOINT_ROOT='https://generativelanguage.googleapis.com/v1beta/models/';
const MODELS=Object.freeze(['gemini-3.1-flash-lite','gemini-3.5-flash-lite']);
const ALLOWED=new Set(MODELS);
const MAX_ANSWER_TOKENS=2400;

function configuration(value){
  if(!value || typeof value!=='object')throw new Error('ACERTTA_GEMINI_CONFIG_MISSING');
  const model=String(value.model||'').trim();
  if(!ALLOWED.has(model))throw new Error('ACERTTA_GEMINI_MODEL_NOT_APPROVED');
  const timeoutMs=Number(value.timeoutMs||45000);
  const maxOutputTokens=Number(value.maxOutputTokens||1400);
  const dailyRequests=Number(value.dailyRequests||120);
  if(!Number.isSafeInteger(timeoutMs)||timeoutMs<10000||timeoutMs>90000 ||
     !Number.isSafeInteger(maxOutputTokens)||maxOutputTokens<500||maxOutputTokens>MAX_ANSWER_TOKENS ||
     !Number.isSafeInteger(dailyRequests)||dailyRequests<10||dailyRequests>5000){
    throw new Error('ACERTTA_GEMINI_CONFIG_INVALID');
  }
  return {enabled:value.enabled===true,model,timeoutMs,maxOutputTokens,dailyRequests,
    apiKey:String(value.apiKey||'').trim()};
}
function declaredTools(){
  return [{functionDeclarations:definitions.map(({function:f})=>({
    name:f.name,description:f.description,
    // Gemini OpenAPI function declarations do not accept additionalProperties.
    // The backend executor still enforces a closed allowlist of tool arguments.
    parameters:{...f.parameters,additionalProperties:undefined}
  }))}];
}
function contentFor(message){
  const role=message?.role;
  if(role==='system')return null;
  if(role==='tool'){
    const name=String(message.tool_name||'');
    return {role:'user',parts:[{functionResponse:{name,response:{result:String(message.content||'')}}}]};
  }
  if(role==='assistant'){
    // Preserve opaque thoughtSignature values from Gemini functionCall parts.
    // Required for multi-step Gemini 3 function calling.
    if(Array.isArray(message.__rawParts)&&message.__rawParts.length){
      return {role:'model',parts:message.__rawParts};
    }
    const parts=[];
    if(message.content)parts.push({text:String(message.content)});
    for(const tool of message.tool_calls||[]){
      if(typeof tool?.function?.name!=='string')continue;
      parts.push({functionCall:{name:tool.function.name,args:tool.function.arguments||{}}});
    }
    return {role:'model',parts:parts.length?parts:[{text:' '} ]};
  }
  if(role==='user')return {role:'user',parts:[{text:String(message.content||'')}]};
  throw new Error('ACERTTA_GEMINI_UNSUPPORTED_ROLE');
}
function buildPayload(messages,withTools,maxOutputTokens){
  if(!Array.isArray(messages)||messages.length===0)throw new Error('ACERTTA_GEMINI_MESSAGES_REQUIRED');
  const systemText=messages.filter(m=>m.role==='system').map(m=>String(m.content||'')).join('\n\n').slice(0,11000);
  const contents=messages.filter(m=>m.role!=='system').map(contentFor).filter(Boolean);
  if(!contents.length)throw new Error('ACERTTA_GEMINI_USER_REQUIRED');
  return {contents,
    ...(systemText?{systemInstruction:{parts:[{text:systemText}]}}:{}),
    generationConfig:{temperature:0.1,maxOutputTokens},
    ...(withTools?{tools:declaredTools()}:{}),
  };
}
function parseResponse(body){
  const candidate=body?.candidates?.[0];
  const parts=candidate?.content?.parts;
  if(!Array.isArray(parts))throw new Error('ACERTTA_GEMINI_EMPTY_RESPONSE');
  const text=parts.filter(p=>p?.thought!==true&&typeof p?.text==='string').map(p=>p.text).join('').trim();
  const toolCalls=parts.filter(p=>p?.functionCall && typeof p.functionCall.name==='string')
    .map(p=>({function:{name:p.functionCall.name,arguments:p.functionCall.args||{}}}));
  return {content:text,tool_calls:toolCalls,__rawParts:parts,
    __finishReason: String(candidate?.finishReason||'')==='MAX_TOKENS'?'length':'stop',
    __usage:body?.usageMetadata?{
      inputTokens:Number(body.usageMetadata.promptTokenCount||0),
      outputTokens:Number(body.usageMetadata.candidatesTokenCount||0)
    }:null};
}
function createGeminiClient({getConfig,fetchImpl=global.fetch,now=()=>new Date()}={}){
  if(typeof getConfig!=='function')throw new Error('ACERTTA_GEMINI_CONFIG_PROVIDER_REQUIRED');
  if(typeof fetchImpl!=='function')throw new Error('ACERTTA_GEMINI_FETCH_REQUIRED');
  let utcDay='',requests=0;
  return async function ask({messages,withTools=true,limit}={}){
    const cfg=configuration(getConfig());
    if(!cfg.enabled)throw new Error('ACERTTA_GEMINI_NOT_ENABLED');
    if(cfg.apiKey.length<8)throw new Error('ACERTTA_GEMINI_KEY_REQUIRED');
    const currentDay=now().toISOString().slice(0,10);
    if(utcDay!==currentDay){utcDay=currentDay;requests=0;}
    if(requests>=cfg.dailyRequests)throw new Error('ACERTTA_GEMINI_DAILY_LIMIT');
    const outputLimit=limit==null?cfg.maxOutputTokens:Math.min(cfg.maxOutputTokens,Math.max(200,Number(limit)||0));
    const payload=buildPayload(messages,withTools,outputLimit);
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),cfg.timeoutMs);
    requests++;
    try{
      // The domain is a compile-time constant. No URL may come from a prompt or Admin.
      const response=await fetchImpl(`${ENDPOINT_ROOT}${cfg.model}:generateContent`,{
        method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':cfg.apiKey},
        body:JSON.stringify(payload),signal:controller.signal
      });
      if(!response?.ok)throw new Error(`ACERTTA_GEMINI_HTTP_${Number(response?.status)||0}`);
      // Never include provider response body in logs: it could contain financial data.
      return parseResponse(await response.json());
    }finally{clearTimeout(timer);}
  };
}
module.exports={createGeminiClient,buildPayload,parseResponse,configuration,MODELS};
