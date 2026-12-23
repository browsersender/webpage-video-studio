import { randomUUID } from 'node:crypto';

// A client call can time out before GIS or a multi-pass review finishes.
// Keep a bounded set of promises in this stdio session. Polling never dispatches work.
export function operations(waitMs=15000) {
  const pending = new Map();
  async function poll({operationId}) {
    const task = pending.get(operationId);
    if (!task) throw Error('Unknown or expired operation. Check Studio for any previous attempt before trying again.');
    let timer;
    try {
      const outcome = await Promise.race([task,new Promise(resolve=>{
        timer = setTimeout(()=>resolve(null),waitMs);
      })]);
      if (!outcome) return {operationId,status:'running',next:'Call operation_status with this operationId. Do not repeat the original request.'};
      pending.delete(operationId);
      if (outcome.error) throw outcome.error;
      return outcome.value;
    } finally { clearTimeout(timer); }
  }
  function start(run) {
    if (pending.size>=4) throw Error('Collect the outstanding results with operation_status first.');
    const operationId = randomUUID();
    const task = Promise.resolve().then(run).then(value=>({value}),error=>({error}));
    pending.set(operationId,task);
    task.then(()=>{
      if (pending.has(operationId)) setTimeout(()=>pending.delete(operationId),10*60*1000).unref();
    });
    return poll({operationId});
  }
  return {start,poll};
}
