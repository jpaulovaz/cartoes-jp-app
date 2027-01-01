'use strict';
const performanceMonitor = require('../observability/performance');
function createPluggyScheduler(service,{initialDelayMs=20000,checkIntervalMs=5*60*1000,logger=console}={}){
  let initialHandle=null,intervalHandle=null,running=false;
  async function sweep(at=new Date()){
    if(running)return {skipped:true,reason:'already_running'};
    running=true;
    const result={processed:0,failed:0,items:[]};
    try{
      for(const item of service.dueItems(at)){
        try{
          const out=await performanceMonitor.measureAsync('pluggy.scheduledItem', () =>
            service.syncAndReconcile(item.user_id,item.item_id,{triggerKind:'scheduled'}));
          result.processed++;result.items.push({userId:item.user_id,itemId:item.item_id,ok:true,...out});
        }catch(error){
          result.failed++;result.items.push({userId:item.user_id,itemId:item.item_id,ok:false,error:error?.code||error?.message||'SYNC_FAILED'});
          logger.error?.(`[pluggy-l5] Falha na sincronizacao agendada do item ${String(item.item_id).slice(0,8)}...:`,error?.message||error);
        }
      }
      return result;
    }finally{running=false;}
  }
  function start(){
    stop();
    initialHandle=setTimeout(()=>{sweep().catch(e=>logger.error?.('[pluggy-l5] Falha no aquecimento:',e?.message||e));},Math.max(1000,initialDelayMs));
    intervalHandle=setInterval(()=>{sweep().catch(e=>logger.error?.('[pluggy-l5] Falha no ciclo:',e?.message||e));},Math.max(60000,checkIntervalMs));
    return true;
  }
  function stop(){
    if(initialHandle)clearTimeout(initialHandle);
    if(intervalHandle)clearInterval(intervalHandle);
    initialHandle=null;intervalHandle=null;
  }
  return {start,stop,sweep,isRunning:()=>running};
}
module.exports={createPluggyScheduler};
