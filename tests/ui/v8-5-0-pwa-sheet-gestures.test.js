'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const math=require('../../public/pwa-sheet-gestures-v850.js');
const js=fs.readFileSync(path.join(root,'public/pwa-sheet-gestures-v850.js'),'utf8');
const css=fs.readFileSync(path.join(root,'public/pwa-sheet-gestures-v850.css'),'utf8');

test('8.5.0: painéis longos oferecem posições inferior, média e expandida',()=>{
  const snaps=math.snaps(800,730,'global');
  assert.equal(snaps.length,3);
  assert.deepEqual(snaps,[368,600,788]);
});
test('8.5.0: painel curto preserva o tamanho natural sem espaço vazio',()=>{
  assert.deepEqual(math.snaps(800,275,'standard'),[275]);
});
test('8.5.0: snap de gesto para cima expande',()=>{
  const s=math.snaps(800,740,'standard');
  assert.deepEqual(math.release(s,600,-160,-.2,800),{action:'snap',height:788});
});
test('8.5.0: swipe moderado para baixo recolhe sem excluir ou fechar',()=>{
  const s=math.snaps(800,730,'standard');
  assert.deepEqual(math.release(s,788,120,.2,800),{action:'snap',height:600});
});
test('8.5.0: arrastar pela primeira vez em painel recolhido, intencionalmente, fecha',()=>{
  const s=math.snaps(800,730,'standard');
  assert.deepEqual(math.release(s,368,130,.5,800),{action:'close'});
});
test('8.5.0: um pequeno deslocamento não fecha ou desloca de forma arbitrária',()=>{
  const s=math.snaps(800,730,'standard');
  assert.deepEqual(math.release(s,600,15,.1,800),{action:'snap',height:600});
});
test('8.5.0: flick longo e deliberado pode fechar sem vários gestos',()=>{
  const s=math.snaps(800,740,'global');
  assert.deepEqual(math.release(s,700,150,1.5,800),{action:'close'});
});
test('8.5.0: gesto veloz ajusta um único nível',()=>{
  const s=math.snaps(800,740,'standard');
  assert.deepEqual(math.release(s,600,-40,-1.1,800),{action:'snap',height:788});
});
test('8.5.0: pequeno viewport não produz altura acima do limite',()=>{
  const s=math.snaps(240,210,'global');
  assert.ok(s.every(h=>h<=228));
});
test('8.5.0: os gestos usam alça isolada da rolagem de conteúdo',()=>{
  assert.match(js,/handle\.addEventListener\('pointerdown'/);
  assert.doesNotMatch(js,/panel\.addEventListener\('pointerdown'/);
  assert.match(css,/touch-action:none;user-select:none/);
  assert.match(css,/overscroll-behavior:contain/);
});
test('8.5.0: conteúdo do modal mantém altura natural até o primeiro gesto',()=>{
  assert.match(js,/Keep the baseline's natural height until the first actual drag/);
  assert.match(js,/state\.manualSized = false;/);
  assert.match(js,/if \(!state\.manualSized\)/);
});
test('8.5.0: fechamento é delegado ao botão original, sem submit ou navegação',()=>{
  assert.match(js,/close\.click\(\)/);
  assert.doesNotMatch(js,/form\.submit\(|fetch\(|XMLHttpRequest|location\.href\s*=/);
  assert.match(js,/hasUncommittedChanges\(state\)/);
  assert.match(js,/isBusy\(state\)/);
});
test('8.5.0: inclui formulário global, modal compartilhado e Central de Notificações',()=>{
  assert.match(js,/\[data-global-purchase-modal\]/);
  assert.match(js,/\[data-notification-center\]/);
  assert.match(js,/\[data-ap-form-sheet\]/);
});
test('8.5.0: recálculo ignora mudanças do teclado quando editando campo',()=>{
  assert.match(js,/if \(isEditable\(focus\) && state\.panel\.contains\(focus\)\) return;/);
  assert.match(js,/window\.visualViewport\?\.addEventListener\('resize'/);
});
test('8.5.0: painel com redução de movimento continua operável',()=>{
  assert.match(css,/@media \(prefers-reduced-motion:reduce\)/);
  assert.match(js,/if \(!mobile\(\) \|\| !visible\(state\.root\)/);
});
