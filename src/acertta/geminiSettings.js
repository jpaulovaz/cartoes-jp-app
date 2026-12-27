'use strict';
const {parseBooleanSetting,parseIntegerSetting}=require('../appConfig');
const {MODELS}=require('./geminiClient');
const {createAcerttaSettingsRepository}=require('./settingsRepository');

function createGeminiSettings(db,{getPdfConfig}={}){
  const repository=createAcerttaSettingsRepository(db);
  const getPdf = getPdfConfig || (()=>require('../repositories/statementPdf.repository').getPdfImportRuntimeConfig());
  const get=(key,fallback)=>{
    try{return repository.getValue(key,fallback);}catch{return fallback;}
  };
  return ()=>{
    const pdf=getPdf();
    const model=get('ACERTTA_GEMINI_MODEL','gemini-3.1-flash-lite');
    return {enabled:parseBooleanSetting(get('ACERTTA_GEMINI_ENABLED','0'),false),
      // Reuse existing backend credential without reflecting it to the browser.
      apiKey:String(pdf?.geminiApiKey||''),
      model:MODELS.includes(model)?model:'invalid',
      timeoutMs:parseIntegerSetting(get('ACERTTA_GEMINI_TIMEOUT_MS','45000'),45000,{min:10000,max:90000}),
      maxOutputTokens:parseIntegerSetting(get('ACERTTA_GEMINI_OUTPUT_TOKENS','1400'),1400,{min:500,max:2400}),
      dailyRequests:parseIntegerSetting(get('ACERTTA_GEMINI_DAILY_REQUESTS','120'),120,{min:10,max:5000})};
  };
}
module.exports={createGeminiSettings};
