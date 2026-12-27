'use strict';
// Persistencia das configuracoes da Acertta: somente leitura, parametros fixos.
function createAcerttaSettingsRepository(db){
  if(!db||typeof db.prepare!=='function')throw new Error('ACERTTA_SETTINGS_DB_REQUIRED');
  const find=db.prepare('SELECT value FROM app_settings WHERE key=? LIMIT 1');
  return {getValue(key,fallback){
    if(!/^ACERTTA_GEMINI_[A-Z_]+$/.test(String(key)))throw new Error('ACERTTA_SETTINGS_KEY_NOT_ALLOWED');
    const row=find.get(key);
    return row?.value==null?fallback:String(row.value);
  }};
}
module.exports={createAcerttaSettingsRepository};
