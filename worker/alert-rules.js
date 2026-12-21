export function normalizePushRule(r){
 return {id:String(r.id||"").slice(0,80),scope:r.scope,target:String(r.target||"").slice(0,120),station:String(r.station||"").slice(0,120),event:r.event,lead:Number(r.lead),enabled:!!r.enabled,days:Array.isArray(r.days)?r.days.map(Number):[0,1,2,3,4,5,6],notifyBefore:r.notifyBefore!==false,notifyOnArrival:r.notifyOnArrival===true,notifyOnDepartureDetected:r.notifyOnDepartureDetected===true,scheduleType:r.scheduleType||"weekly",date:r.scheduleType==="date"?r.date:null,monthDay:r.scheduleType==="monthly"?Number(r.monthDay):null,year:r.scheduleType==="monthly"&&r.year?Number(r.year):null};
}
export function validPushRule(r){
 if(!r.id||!["station","train","combined"].includes(r.scope)||(r.scope==="combined"&&!r.station)||!r.target||!["arrival","departure","both"].includes(r.event)||!Number.isInteger(r.lead)||r.lead<0||r.lead>1440||!Array.isArray(r.days)||r.days.some(d=>!Number.isInteger(d)||d<0||d>6)||!["weekly","date","monthly"].includes(r.scheduleType))return false;
 if(r.scheduleType==="weekly"&&r.days.length===0)return false;
 if(r.scheduleType==="date"&&(!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||Number.isNaN(Date.parse(r.date))||new Date(r.date).toISOString().slice(0,10)!==r.date))return false;
 if(r.scheduleType==="monthly"&&(!Number.isInteger(r.monthDay)||r.monthDay<1||r.monthDay>31||(r.year!==null&&(!Number.isInteger(r.year)||r.year<2020||r.year>2100))))return false;
 if(r.notifyOnDepartureDetected&&(r.scope!=="combined"||r.event==="arrival"))return false;
 return r.notifyBefore||r.notifyOnArrival||r.notifyOnDepartureDetected;
}
