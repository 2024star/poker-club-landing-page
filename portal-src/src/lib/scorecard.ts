export function currentMonthScorecard(value:any,now=Date.now()){
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Tirane',year:'numeric',month:'2-digit'}).formatToParts(new Date(now)).map(x=>[x.type,x.value]));
 return value?.calculation==='positive_additions'&&value?.month_start===p.year+'-'+p.month+'-01'&&Array.isArray(value.board)&&Array.isArray(value.history)?value:null;
}
export function scorecardPeriodNote(value:any){
 if(!value)return 'Duke rifreskuar muajin…';
 const format=(s:string)=>new Intl.DateTimeFormat('sq-AL',{timeZone:'Europe/Tirane',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(s));
 const period=format(value.month_start+'T12:00:00Z')+' – '+format(value.as_of);
 return 'Vetëm pikët e shtuara · '+period+' · '+(value.basis==='gl_plus_app'?'GL deri '+(value.gl_through?format(value.gl_through+'T12:00:00Z'):'në pritje')+' + app':'Vetëm pikët nga stafi në app');
}
