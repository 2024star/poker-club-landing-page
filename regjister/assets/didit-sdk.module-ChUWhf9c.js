function e(e){let t=[],n=e.userAgent,r=0;return typeof navigator<`u`&&navigator.webdriver&&(t.push(`webdriver`),r=.9),/HeadlessChrome|PhantomJS|Selenium|puppeteer|playwright/i.test(n)&&(t.push(`headless-ua`),r=.9),e.uaDataMobile===!1&&/Android|iPhone|iPad/i.test(n)&&(t.push(`ua-mobile-mismatch`),r||=.3),{score:r,flags:t}}var t=`ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_`;function n(e){let n=``,r=0;for(;r+2<e.length;r+=3){let i=e[r]<<16|e[r+1]<<8|e[r+2];n+=t[i>>18&63],n+=t[i>>12&63],n+=t[i>>6&63],n+=t[i&63]}if(r<e.length){let i=e.length-r,a=e[r],o=i>1?e[r+1]:0,s=a<<16|o<<8;n+=t[s>>18&63],n+=t[s>>12&63],i>1&&(n+=t[s>>6&63])}return n}function r(e){return typeof e==`string`?new TextEncoder().encode(e):e}async function i(e){if(typeof crypto>`u`||!crypto.subtle)throw Error(`WebCrypto SubtleCrypto is not available`);let t=r(e),n=new Uint8Array(t.byteLength);n.set(t);let i=await crypto.subtle.digest(`SHA-256`,n);return new Uint8Array(i)}async function a(e){return n((await i(e)).slice(0,16))}function o(e){if(typeof crypto<`u`&&typeof crypto.getRandomValues==`function`){let t=new Uint8Array(e);return crypto.getRandomValues(t),t}let t=new Uint8Array(e);for(let n=0;n<e;n++)t[n]=Math.floor(Math.random()*256);return t}function s(e){return n(o(e))}var c=4;function l(e){return e==null?JSON.stringify(e??null):Array.isArray(e)?`[${e.map(e=>l(e)).join(`,`)}]`:typeof e==`object`?`{${Object.keys(e).sort().map(t=>`${JSON.stringify(t)}:${l(e[t])}`).join(`,`)}}`:JSON.stringify(e)}function ee(e){return e.replace(/\/[\w.]+/g,``).replace(/\d+(?:[._]\d+)+/g,``).replace(/\bAndroid \d+/g,`Android`)}function te(e){return e.map(ne).filter(e=>!re(e)).sort()}function ne(e){let t=e.lastIndexOf(`:`);return t<0?e:e.slice(0,t)}function re(e){let t=e.toLowerCase(),n=t.indexOf(`not`);return n>=0&&t.indexOf(`brand`,n+3)>=0}function ie(e){let t=[e.screenWidth,e.screenHeight].sort((e,t)=>(e??0)-(t??0));return{ua:ee(e.userAgent),platform:e.platform,lang:e.language.split(`-`)[0],languages:[...e.languages].sort(),concurrency:e.hardwareConcurrencyQuantized,memory:e.deviceMemory,maxTouch:e.maxTouchPoints,dpr:e.devicePixelRatio,screen:t,colorDepth:e.colorDepth,timeZone:e.timeZone,uaDataPlatform:e.uaDataPlatform,uaDataBrands:te(e.uaDataBrands)}}async function ae(e){try{return await a(l(e))}catch{return``}}function oe(e){if(!e)return{};let t={"X-Didit-FP-V2":`1`};return e.persistentId&&(t[`X-Didit-PID`]=e.persistentId),e.compositeHash&&(t[`X-Didit-FP-Hash`]=e.compositeHash),e.legacyCompatibilityHash&&(t[`X-Didit-FP-Legacy`]=e.legacyCompatibilityHash),e.signals?.webview?.kind&&(t[`X-Didit-FP-Webview`]=e.signals.webview.kind),e.bot?.score&&(t[`X-Didit-FP-Bot-Score`]=e.bot.score.toFixed(2)),t}function u(e,t){try{let n=e();return n===void 0?t:n}catch{return t}}function se(e){return e===null?null:e<=1?1:e<=2?2:e<=4?4:e<=6?6:e<=8?8:e<=12?12:e<=16?16:20}function ce(e){return e.replace(/(\d+)(\.\d+)+/g,`$1`)}function le(){let e=typeof navigator<`u`,t=e?navigator:{},n=u(()=>t.userAgent||``,``),r=u(()=>t.hardwareConcurrency??null,null),i=u(()=>t.connection||t.mozConnection||t.webkitConnection||null,null),a=e&&typeof screen<`u`?screen:null,o=u(()=>t.userAgentData,void 0);return{userAgent:n,userAgentNormalized:ce(n),platform:u(()=>t.platform||``,``),language:u(()=>t.language||``,``),languages:u(()=>t.languages?[...t.languages]:[],[]),hardwareConcurrency:r,hardwareConcurrencyQuantized:se(r),deviceMemory:u(()=>t.deviceMemory??null,null),maxTouchPoints:u(()=>t.maxTouchPoints??null,null),devicePixelRatio:u(()=>e&&typeof window<`u`?window.devicePixelRatio??null:null,null),screenWidth:a?.width??null,screenHeight:a?.height??null,availWidth:a?.availWidth??null,availHeight:a?.availHeight??null,colorDepth:a?.colorDepth??null,pixelDepth:a?.pixelDepth??null,orientation:a&&`orientation`in a?a.orientation?.type??null:null,timeZone:u(()=>e&&typeof Intl<`u`&&Intl.DateTimeFormat&&Intl.DateTimeFormat().resolvedOptions().timeZone||``,``),connectionEffectiveType:i?.effectiveType??null,connectionDownlink:i?.downlink??null,uaDataMobile:o?.mobile??null,uaDataPlatform:o?.platform??null,uaDataBrands:o?.brands?o.brands.map(e=>`${e.brand}:${e.version}`).sort():[],cookieEnabled:u(()=>t.cookieEnabled??null,null),doNotTrack:u(()=>t.doNotTrack??null,null)}}function ue(e){if(!e)return{kind:`browser`,hostAppVersion:null,isStandaloneBrowser:!0};let t=e,n=t.match(/WA(?:4[A]|4iOS)\/([\d.]+)/);if(n)return{kind:`whatsapp`,hostAppVersion:n[1],isStandaloneBrowser:!1};let r=t.match(/GSA\/([\d.]+)/);if(r)return{kind:`gsa`,hostAppVersion:r[1],isStandaloneBrowser:!1};let i=t.match(/Instagram\s+([\d.]+)/);if(i)return{kind:`instagram`,hostAppVersion:i[1],isStandaloneBrowser:!1};if(/FBAN|FBAV/.test(t))return{kind:`facebook`,hostAppVersion:t.match(/FBAV\/([\d.]+)/)?.[1]??null,isStandaloneBrowser:!1};if(/MessengerLiteForiOS|MessengerForiOS|FB_IAB\/Messenger/.test(t))return{kind:`messenger`,hostAppVersion:null,isStandaloneBrowser:!1};let a=t.match(/(?:musical_ly|TikTok|trill)_(\d+)/i);if(a)return{kind:`tiktok`,hostAppVersion:a[1],isStandaloneBrowser:!1};let o=t.match(/Line\/([\d.]+)/);return o?{kind:`line`,hostAppVersion:o[1],isStandaloneBrowser:!1}:/MicroMessenger/.test(t)?{kind:`wechat`,hostAppVersion:t.match(/MicroMessenger\/([\d.]+)/)?.[1]??null,isStandaloneBrowser:!1}:/Telegram/i.test(t)?{kind:`telegram`,hostAppVersion:null,isStandaloneBrowser:!1}:/Twitter|TwitterAndroid/i.test(t)?{kind:`twitter`,hostAppVersion:null,isStandaloneBrowser:!1}:/LinkedInApp/i.test(t)?{kind:`linkedin`,hostAppVersion:null,isStandaloneBrowser:!1}:/Snapchat/i.test(t)?{kind:`snapchat`,hostAppVersion:null,isStandaloneBrowser:!1}:/\bwv\)|\bWebView\b/i.test(t)?{kind:`generic-wv`,hostAppVersion:null,isStandaloneBrowser:!1}:{kind:`browser`,hostAppVersion:null,isStandaloneBrowser:!0}}var d=`didit-pid-v1`,f=`didit_pid`,de=3600*24*365*2,fe=16,p=null;function m(e){return typeof e==`string`&&/^[A-Za-z0-9_-]{20,32}$/.test(e)}var h=[{source:`localStorage`,read(){try{if(typeof localStorage>`u`)return null;let e=localStorage.getItem(d);return m(e)?e:null}catch{return null}},write(e){try{return typeof localStorage>`u`?!1:(localStorage.setItem(d,e),!0)}catch{return!1}}},{source:`cookie`,read(){try{if(typeof document>`u`||!document.cookie)return null;let e=`${f}=`;for(let t of document.cookie.split(`;`)){let n=t.trim();if(n.startsWith(e)){let t=decodeURIComponent(n.substring(e.length));return m(t)?t:null}}return null}catch{return null}},write(e){try{if(typeof document>`u`)return!1;let t=typeof location<`u`&&location.protocol===`https:`,n=[`${f}=${encodeURIComponent(e)}`,`Path=/`,`Max-Age=${de}`,`SameSite=Lax`];return t&&n.push(`Secure`),document.cookie=n.join(`; `),!0}catch{return!1}}}];function pe(e){let t=new Map;for(let{id:n,source:r}of e){let e=t.get(n);e?e.push(r):t.set(n,[r])}let n=e[0].id,r=0;for(let[e,i]of t)i.length>r&&(r=i.length,n=e);return{id:n,sources:t.get(n)||[]}}function me(e,t,n){let r=[];if(t.forEach((t,n)=>{t&&r.push({id:t,source:e[n].source})}),!r.length&&m(n))return{result:{id:n,sources:[`embedder`],wasCreated:!1},stale:[]};!r.length&&p&&m(p)&&r.push({id:p,source:`memory`});let i;if(r.length){let e=pe(r);i={id:e.id,sources:e.sources,wasCreated:!1}}else i={id:s(fe),sources:[`fresh`],wasCreated:!0};return p=i.id,{result:i,stale:e.filter((e,n)=>t[n]!==i.id)}}function he(){let e=h,{result:t,stale:n}=me(e,e.map(e=>e.read()));return n.forEach(e=>e.write(t.id)),t}function ge(){for(let e of h){let t=e.read();if(t)return t}return null}var g=null,_=null,_e=null,v=null,y=0;async function ve(){let t=he(),n=le(),r=ue(n.userAgent),i={version:2,schema:`didit-fp-v2`,platform:`web`,collectedAt:new Date().toISOString(),persistentId:t.id,persistentIdSources:t.sources,persistentIdWasCreated:t.wasCreated,signals:{platform:`web`,tier:`lite`,compositeHashVersion:c,navigator:n,webview:r},bot:e(n),compositeHash:``};_e=i;let a=await ae({navigator:ie(n),webview:r.kind});return{...i,compositeHash:a}}function ye(){return typeof window<`u`&&typeof navigator<`u`&&typeof document<`u`}async function b(){if(!ye())return null;if(_)return _;if(!v){let e=y;v=(g?g.get():ve()).then(t=>e===y?(_=t,t):b(),t=>{if(e!==y)return b();throw v=null,t})}return v}function be(){return _??(g?g.peek():_e)}var xe=oe,Se=ge,Ce=`https://verification.didit.me`,we=`/v1/events/batch/`,Te=6e4,Ee=64*1024,De=/^(security|payment|dispute|responsible_gambling)\.|^gameplay\.(bet_placed|bet_settled|p2p_settlement)$/,Oe=/^session\.(page_view|sdk_heartbeat|sdk_loaded|device_seen|bot_signal_observed)$|^bonus\.promotion_viewed$|^affiliate\.referral_clicked$/,x=2,ke=/^[\t\x20-\x7e\x80-\xff]+$/,S=class extends Error{constructor(e,t,n){super(t),this.name=`DiditEventError`,this.type=e,this.status=n?.status,this.eventIds=n?.eventIds??[],this.errors=n?.errors}},C={baseUrl:Ce,batchSize:25,flushIntervalMs:5e3,maxQueueSize:1e3},w=[],T,E=0,D=0,O=Promise.resolve(),k=!1,A=!1,j=0;function Ae(e){let t=e.length;for(;t>0&&e.charCodeAt(t-1)===47;)--t;return e.slice(0,t)}function M(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function N(e){return Object.fromEntries(Object.entries(e).filter(([,e])=>e!==void 0))}function je(){try{return Intl.DateTimeFormat().resolvedOptions().timeZone||void 0}catch{return}}function Me(){return typeof crypto<`u`&&typeof crypto.randomUUID==`function`?crypto.randomUUID():s(16)}function Ne(e,t){let{session:n,transactionContext:r,subject:i,occurredAt:a}=e;return N({event_id:t,event_category:e.category,action_type:e.actionType,occurred_at:a instanceof Date?a.toISOString():a??new Date().toISOString(),time_zone:e.timeZone??je(),subject:i&&N({full_name:i.fullName,email:i.email,phone:i.phone,country:i.country}),business:e.business,session:n&&N({session_id:n.sessionId,sequence:n.sequence,page_url:n.pageUrl,referrer:n.referrer}),transaction_context:r&&N({amount:r.amount,currency:r.currency,direction:r.direction,payment_reference_id:r.paymentReferenceId}),payload:e.payload,custom_values:e.customValues})}function P(e){try{C.onError?.(e)}catch{}}function F(){return w.filter(e=>!e.sending)}function Pe(e){T===void 0&&(T=setTimeout(()=>{T=void 0,Je().catch(()=>void 0)},e))}function I(){T!==void 0&&clearTimeout(T),T=void 0}function L(){D||!F().length||Pe(E?Math.min(Math.max(1e3,C.flushIntervalMs)*2**E,Te):C.flushIntervalMs)}function Fe(e){let t;if(w.length>=C.maxQueueSize){for(let e of F())(!t||e.priority<t.priority)&&(t=e);(!t||e.priority<t.priority)&&(t=e),t.priority===x&&(t=void 0)}t&&t!==e&&w.splice(w.indexOf(t),1),t!==e&&w.push(e),t&&P(new S(`dropped`,`The event queue is full, so the event was dropped before it was sent.`,{eventIds:[t.id]}))}function Ie(e=1/0,t=0){let n=[],r=t;for(let t of w){if(n.length===C.batchSize)break;t.sending||r+t.bytes+ +!!n.length>e||n.length&&(t.token!==n[0].token||t.url!==n[0].url)||(r+=t.bytes+ +!!n.length,n.push(t))}return n}function Le(e){return M(e)&&typeof e.detail==`string`?e.detail:void 0}function Re(e,t,n){let r=Le(t),i=M(t)&&typeof t.code==`string`?t.code:``,a=`validation`;return i===`event_monitoring_disabled`?a=`monitoring_disabled`:(e===401||e===403)&&(a=/expired/i.test(`${r} ${i}`)?`expired_token`:`invalid_token`),new S(a,r??`Didit refused the events with status ${e}.`,{status:e,eventIds:n,errors:a===`validation`&&M(t)?t:void 0})}function ze(e){return e===408||e===429||e>=500}async function Be(e){try{return await e.json()}catch{return null}}function R(e){return encodeURIComponent(e).replace(/%[\dA-F]{2}/g,`-`).length}function z(e,t){let n=t?`,"fingerprint_v2":${JSON.stringify(t)}`:``;return`{"events":[${e.map(e=>e.json).join(`,`)}]${n}}`}async function Ve(e,t,n,r=!1){let i=z(e,n),a=r?R(i):0,o=new Set,s=[],c=(e,n)=>{t.results.push({eventId:e.id,outcome:`rejected`,error:n}),t.rejectedCount++,o.add(e)};for(let t of e)t.sending=!0;j+=a;try{let a=await fetch(e[0].url,{method:`POST`,redirect:`error`,keepalive:r,headers:{"Content-Type":`application/json`,"X-Monitoring-Token":e[0].token,...xe(n)},body:i}),l=await Be(a);if(ze(a.status)||!M(l))return!1;if(!a.ok){let t=Re(a.status,l,e.map(e=>e.id));for(let n of e)c(n,t);return s.push(t),!0}let ee=M(l)&&Array.isArray(l.results)?l.results:[];return e.forEach((e,n)=>{let r=ee.filter(e=>M(e)&&e.index===n),i=r[0];if(!(r.length!==1||!M(i))){if(i.outcome===`accepted`||i.outcome===`replayed`){if(typeof i.event_uuid!=`string`||!i.event_uuid)return;let n={eventId:e.id,outcome:i.outcome,eventUuid:i.event_uuid};typeof i.status==`string`&&(n.status=i.status),(typeof i.score==`number`||i.score===null)&&(n.score=i.score),t.results.push(n),t[i.outcome===`accepted`?`acceptedCount`:`replayedCount`]++,o.add(e)}else if(i.outcome===`rejected`&&M(i.errors)){let t=new S(`validation`,`Didit rejected the event; see errors for the details.`,{status:a.status,eventIds:[e.id],errors:i.errors});c(e,t),s.push(t)}}}),o.size===e.length}catch{return!1}finally{j-=a,w=w.filter(e=>!o.has(e));for(let t of e)t.sending=!1;E=o.size===e.length?0:E+1,r&&L(),s.forEach(P)}}function B(){return{acceptedCount:0,replayedCount:0,rejectedCount:0,pendingCount:0,results:[]}}async function He(){let e=B(),t=await b().catch(()=>null);I();let n;for(;(n=Ie()).length&&await Ve(n,e,t););return e.pendingCount=w.length,e}async function Ue(){if(!A){A=!0,I();try{let e=be(),t=R(z([],e)),n;for(;(n=Ie(Ee-j,t)).length;)Ve(n,B(),e,!0).catch(()=>void 0)}finally{A=!1,L()}}}function We(){Ue().catch(()=>void 0)}function Ge(){document.visibilityState===`hidden`&&We()}function Ke(){k||typeof window>`u`||typeof document>`u`||(k=!0,window.addEventListener(`pagehide`,We),document.addEventListener(`visibilitychange`,Ge))}function qe(e){let t=typeof e?.monitoringToken==`string`?e.monitoringToken.trim():``,n=e?.event;if(!t)throw new S(`invalid_token`,`monitoringToken is required.`);if(!ke.test(t))throw new S(`invalid_token`,`monitoringToken is not a value a header can carry.`);if(!M(n)||!n.category||typeof n.actionType!=`string`||!n.actionType.trim())throw new S(`validation`,`event.category and event.actionType are required.`);if(n.occurredAt instanceof Date&&Number.isNaN(n.occurredAt.getTime()))throw new S(`validation`,`event.occurredAt must be a valid date.`);if(typeof fetch!=`function`)throw new S(`network`,`fetch is not available in this environment.`);let r=n.eventId||Me(),i=JSON.stringify(Ne(n,r)),a=`${n.category}.${n.actionType}`;return Fe({id:r,json:i,bytes:R(i),token:t,url:`${Ae(e.baseUrl??C.baseUrl)}${we}`,priority:De.test(a)?x:+!Oe.test(a),sending:!1}),Ke(),b().catch(()=>null),!D&&!E&&F().length>=C.batchSize?Je().catch(()=>void 0):L(),r}function Je(){D++;let e=O.then(He).catch(()=>({...B(),pendingCount:w.length})).finally(()=>{D--,L()});return O=e,e}var V={zIndex:9999,showCloseButton:!0,showExitConfirmation:!0,loggingEnabled:!1},H={overlay:`didit-modal-overlay`,container:`didit-modal-container`,iframe:`didit-verification-iframe`,closeButton:`didit-close-button`,closeIcon:`didit-close-icon`,closeIconLegacy:`didit-close-icon-legacy`,flowSized:`didit-flow-sized`,sizeAnimated:`didit-size-animated`,loading:`didit-loading`,confirmOverlay:`didit-confirm-overlay`,confirmBox:`didit-confirm-box`,embedded:`didit-embedded`,curtain:`didit-modal-curtain`},Ye=`camera; microphone; fullscreen; autoplay; encrypted-media; geolocation; clipboard-write; digital-credentials-get`,Xe={defaultDocumentCamera:`document_camera`,defaultLivenessCamera:`liveness_camera`,showDocumentCameraSwitchButton:`document_camera_switch`,showLivenessCameraSwitchButton:`liveness_camera_switch`},Ze=[`front`,`back`],U={presentation:`sdk_presentation`,closeButton:`sdk_close_button`},Qe=`sdk_device_id`,$e=`didit:layout`,et=[`ar`,`fa`,`he`],W=`ar.bg.bn.ca.cnr.cs.da.de.el.en.es.et.fa.fi.fr.he.hi.hr.hu.hy.id.it.ja.ka.ko.lt.lv.mk.mn.ms.nl.no.pl.pt-BR.pt.ro.ru.sk.sl.so.sr.sv.th.tr.uk.uz.vi.zh-CN.zh-TW.zh`.split(`.`),G=class{static get isEnabled(){return this._enabled}static set isEnabled(e){this._enabled=e}static log(...e){this._enabled&&console.log(`[DiditSDK]`,...e)}static warn(...e){this._enabled&&console.warn(`[DiditSDK]`,...e)}static error(...e){this._enabled&&console.error(`[DiditSDK]`,...e)}};G._enabled=!1;function tt(){return`didit-modal-${Date.now()}-${Math.random().toString(36).substr(2,9)}`}function nt(e,t){try{let n=new URL(e),r=new URL(t);return n.hostname.endsWith(`.didit.me`)||n.hostname===r.hostname}catch{return!1}}function rt(e,t){return{type:e,message:t||{sessionExpired:`Your verification session has expired.`,networkError:`A network error occurred. Please try again.`,cameraAccessDenied:`Camera access is required for verification.`,unknown:t||`An unknown error occurred.`}[e]}}function it(e){return Ze.includes(e)}var at=[`defaultDocumentCamera`,`defaultLivenessCamera`],ot=[`showDocumentCameraSwitchButton`,`showLivenessCameraSwitchButton`];function st(e,t={},n=null){let r=ct(t);n&&r.push([Qe,n]);for(let e of at){let n=t[e];if(n!==void 0){if(!it(n)){G.warn(`Ignoring ${e}: expected "front" or "back", got`,n);continue}r.push([Xe[e],n])}}for(let e of ot){let n=t[e];if(n!==void 0){if(typeof n!=`boolean`){G.warn(`Ignoring ${e}: expected a boolean, got`,n);continue}r.push([Xe[e],n?`true`:`false`])}}try{let t=new URL(e);return r.forEach(([e,n])=>t.searchParams.set(e,n)),t.toString()}catch{return e}}function ct(e){if(e.embedded)return[[U.presentation,`embedded`]];let t=e.showCloseButton??V.showCloseButton;return[[U.presentation,`modal`],[U.closeButton,t?`true`:`false`]]}function lt(e){return et.includes(e.split(`-`)[0])}function ut(e){try{let{pathname:t}=new URL(e),n=t.split(`/`).filter(Boolean)[0];if(n&&W.includes(n))return n}catch{}let t=navigator.language;if(W.includes(t))return t;let n=t.split(`-`)[0];return W.includes(n)?n:`en`}var dt={exitTitle:`Exit verification?`,exitMessage:`Exiting will end your verification process. Are you sure?`,continueButton:`Continue`,exitButton:`Exit`,ariaLabelModal:`Didit Verification`,ariaLabelClose:`Close verification`},ft={ar:{exitTitle:`الخروج من التحقق؟`,exitMessage:`سيؤدي الخروج إلى إنهاء عملية التحقق الخاصة بك. هل أنت متأكد؟`,continueButton:`متابعة`,exitButton:`خروج`,ariaLabelModal:`التحقق من Didit`,ariaLabelClose:`إغلاق التحقق`},bg:{exitTitle:`Излизане от верификацията?`,exitMessage:`Излизането ще прекрати процеса на верификация. Сигурни ли сте?`,continueButton:`Продължи`,exitButton:`Изход`,ariaLabelModal:`Верификация Didit`,ariaLabelClose:`Затваряне на верификацията`},bn:{exitTitle:`যাচাইকরণ থেকে বের হবেন?`,exitMessage:`বের হলে আপনার যাচাইকরণ প্রক্রিয়া শেষ হয়ে যাবে। আপনি কি নিশ্চিত?`,continueButton:`চালিয়ে যান`,exitButton:`বের হন`,ariaLabelModal:`Didit যাচাইকরণ`,ariaLabelClose:`যাচাইকরণ বন্ধ করুন`},bs:{exitTitle:`Izaći iz verifikacije?`,exitMessage:`Izlaskom ćete prekinuti proces verifikacije. Jeste li sigurni?`,continueButton:`Nastavi`,exitButton:`Izađi`,ariaLabelModal:`Didit verifikacija`,ariaLabelClose:`Zatvori verifikaciju`},ca:{exitTitle:`Sortir de la verificació?`,exitMessage:`Sortir finalitzarà el procés de verificació. N'esteu segur?`,continueButton:`Continua`,exitButton:`Sortir`,ariaLabelModal:`Verificació Didit`,ariaLabelClose:`Tancar verificació`},cnr:{exitTitle:`Izaći iz verifikacije?`,exitMessage:`Izlaskom ćete prekinuti proces verifikacije. Jeste li sigurni?`,continueButton:`Nastavi`,exitButton:`Izađi`,ariaLabelModal:`Didit verifikacija`,ariaLabelClose:`Zatvori verifikaciju`},cs:{exitTitle:`Opravdu chcete odejít?`,exitMessage:`Když odejdete, proces ověření se přeruší. Opravdu chcete skončit?`,continueButton:`Zůstat`,exitButton:`Odejít`,ariaLabelModal:`Ověření Didit`,ariaLabelClose:`Zavřít ověření`},da:{exitTitle:`Forlad verifikation?`,exitMessage:`Hvis du forlader, afsluttes din verifikationsproces. Er du sikker?`,continueButton:`Fortsæt`,exitButton:`Forlad`,ariaLabelModal:`Didit-verifikation`,ariaLabelClose:`Luk verifikation`},de:{exitTitle:`Verifizierung verlassen?`,exitMessage:`Das Verlassen beendet Ihren Verifizierungsprozess. Sind Sie sicher?`,continueButton:`Fortfahren`,exitButton:`Verlassen`,ariaLabelModal:`Didit-Verifizierung`,ariaLabelClose:`Verifizierung schließen`},el:{exitTitle:`Έξοδος από την επαλήθευση;`,exitMessage:`Η έξοδος θα τερματίσει τη διαδικασία επαλήθευσης. Είστε σίγουροι;`,continueButton:`Συνέχεια`,exitButton:`Έξοδος`,ariaLabelModal:`Επαλήθευση Didit`,ariaLabelClose:`Κλείσιμο επαλήθευσης`},en:dt,es:{exitTitle:`¿Salir de la verificación?`,exitMessage:`Salir terminará tu proceso de verificación. ¿Estás seguro?`,continueButton:`Continuar`,exitButton:`Salir`,ariaLabelModal:`Verificación Didit`,ariaLabelClose:`Cerrar verificación`},et:{exitTitle:`Lahkuda kinnitamisest?`,exitMessage:`Lahkumine lõpetab teie kinnitamisprotsessi. Kas olete kindel?`,continueButton:`Jätka`,exitButton:`Lahku`,ariaLabelModal:`Didit kinnitus`,ariaLabelClose:`Sulge kinnitus`},fa:{exitTitle:`خروج از تأیید هویت؟`,exitMessage:`خروج باعث پایان فرآیند تأیید هویت شما می‌شود. آیا مطمئن هستید؟`,continueButton:`ادامه`,exitButton:`خروج`,ariaLabelModal:`تأیید هویت Didit`,ariaLabelClose:`بستن تأیید هویت`},fi:{exitTitle:`Poistu vahvistuksesta?`,exitMessage:`Poistuminen päättää vahvistusprosessisi. Oletko varma?`,continueButton:`Jatka`,exitButton:`Poistu`,ariaLabelModal:`Didit-vahvistus`,ariaLabelClose:`Sulje vahvistus`},fr:{exitTitle:`Quitter la vérification ?`,exitMessage:`Quitter mettra fin à votre processus de vérification. Êtes-vous sûr ?`,continueButton:`Continuer`,exitButton:`Quitter`,ariaLabelModal:`Vérification Didit`,ariaLabelClose:`Fermer la vérification`},he:{exitTitle:`לצאת מהאימות?`,exitMessage:`יציאה תסיים את תהליך האימות שלך. האם אתה בטוח?`,continueButton:`המשך`,exitButton:`יציאה`,ariaLabelModal:`אימות Didit`,ariaLabelClose:`סגירת אימות`},hi:{exitTitle:`सत्यापन से बाहर निकलें?`,exitMessage:`बाहर निकलने से आपकी सत्यापन प्रक्रिया समाप्त हो जाएगी। क्या आप सुनिश्चित हैं?`,continueButton:`जारी रखें`,exitButton:`बाहर निकलें`,ariaLabelModal:`Didit सत्यापन`,ariaLabelClose:`सत्यापन बंद करें`},hr:{exitTitle:`Izaći iz verifikacije?`,exitMessage:`Izlaskom ćete prekinuti proces verifikacije. Jeste li sigurni?`,continueButton:`Nastavi`,exitButton:`Izađi`,ariaLabelModal:`Didit verifikacija`,ariaLabelClose:`Zatvori verifikaciju`},hu:{exitTitle:`Kilépés az ellenőrzésből?`,exitMessage:`A kilépés befejezi az ellenőrzési folyamatot. Biztos benne?`,continueButton:`Folytatás`,exitButton:`Kilépés`,ariaLabelModal:`Didit ellenőrzés`,ariaLabelClose:`Ellenőrzés bezárása`},hy:{exitTitle:`Դուրս գա՞լ ստուգումից`,exitMessage:`Դուրս գալը կավարտի ձեր ստուգման գործընթացը։ Համոզված ե՞ք?`,continueButton:`Շարունակել`,exitButton:`Դուրս գալ`,ariaLabelModal:`Didit ստուգում`,ariaLabelClose:`Փակել ստուգումը`},id:{exitTitle:`Keluar dari verifikasi?`,exitMessage:`Keluar akan mengakhiri proses verifikasi Anda. Apakah Anda yakin?`,continueButton:`Lanjutkan`,exitButton:`Keluar`,ariaLabelModal:`Verifikasi Didit`,ariaLabelClose:`Tutup verifikasi`},it:{exitTitle:`Uscire dalla verifica?`,exitMessage:`L'uscita terminerà il processo di verifica. Sei sicuro?`,continueButton:`Continua`,exitButton:`Esci`,ariaLabelModal:`Verifica Didit`,ariaLabelClose:`Chiudi verifica`},ja:{exitTitle:`認証を終了しますか？`,exitMessage:`終了すると認証プロセスが中断されます。よろしいですか？`,continueButton:`続ける`,exitButton:`終了`,ariaLabelModal:`Didit 認証`,ariaLabelClose:`認証を閉じる`},ka:{exitTitle:`გამოსვლა შემოწმებიდან?`,exitMessage:`გამოსვლა დაასრულებს თქვენს შემოწმების პროცესს. დარწმუნებული ხართ?`,continueButton:`გაგრძელება`,exitButton:`გამოსვლა`,ariaLabelModal:`Didit შემოწმება`,ariaLabelClose:`შემოწმების დახურვა`},kk:{exitTitle:`Растаудан шығасыз ба?`,exitMessage:`Шығу растау процесін аяқтайды. Сенімдісіз бе?`,continueButton:`Жалғастыру`,exitButton:`Шығу`,ariaLabelModal:`Didit растауы`,ariaLabelClose:`Растауды жабу`},ko:{exitTitle:`인증을 종료하시겠습니까?`,exitMessage:`종료하면 인증 절차가 중단됩니다. 확실하십니까?`,continueButton:`계속`,exitButton:`종료`,ariaLabelModal:`Didit 인증`,ariaLabelClose:`인증 닫기`},ky:{exitTitle:`Текшерүүдөн чыгасызбы?`,exitMessage:`Чыгуу текшерүү процессин токтотот. Ишенесизби?`,continueButton:`Улантуу`,exitButton:`Чыгуу`,ariaLabelModal:`Didit текшерүүсү`,ariaLabelClose:`Текшерүүнү жабуу`},lt:{exitTitle:`Išeiti iš patvirtinimo?`,exitMessage:`Išėjimas nutrauks jūsų patvirtinimo procesą. Ar esate tikri?`,continueButton:`Tęsti`,exitButton:`Išeiti`,ariaLabelModal:`Didit patvirtinimas`,ariaLabelClose:`Uždaryti patvirtinimą`},lv:{exitTitle:`Iziet no verifikācijas?`,exitMessage:`Iziešana pārtrauks jūsu verifikācijas procesu. Vai esat pārliecināts?`,continueButton:`Turpināt`,exitButton:`Iziet`,ariaLabelModal:`Didit verifikācija`,ariaLabelClose:`Aizvērt verifikāciju`},mk:{exitTitle:`Излези од верификацијата?`,exitMessage:`Излегувањето ќе го прекине процесот на верификација. Дали сте сигурни?`,continueButton:`Продолжи`,exitButton:`Излези`,ariaLabelModal:`Верификација Didit`,ariaLabelClose:`Затвори верификација`},mn:{exitTitle:`Баталгаажуулалтаас гарах уу?`,exitMessage:`Гарвал таны баталгаажуулалтын процесс дуусна. Та итгэлтэй байна уу?`,continueButton:`Үргэлжлүүлэх`,exitButton:`Гарах`,ariaLabelModal:`Didit баталгаажуулалт`,ariaLabelClose:`Баталгаажуулалтыг хаах`},ms:{exitTitle:`Keluar dari pengesahan?`,exitMessage:`Keluar akan menamatkan proses pengesahan anda. Adakah anda pasti?`,continueButton:`Teruskan`,exitButton:`Keluar`,ariaLabelModal:`Pengesahan Didit`,ariaLabelClose:`Tutup pengesahan`},nl:{exitTitle:`Verificatie verlaten?`,exitMessage:`Verlaten beëindigt uw verificatieproces. Weet u het zeker?`,continueButton:`Doorgaan`,exitButton:`Verlaten`,ariaLabelModal:`Didit-verificatie`,ariaLabelClose:`Verificatie sluiten`},no:{exitTitle:`Forlat verifisering?`,exitMessage:`Å forlate vil avslutte verifiseringsprosessen. Er du sikker?`,continueButton:`Fortsett`,exitButton:`Forlat`,ariaLabelModal:`Didit-verifisering`,ariaLabelClose:`Lukk verifisering`},pl:{exitTitle:`Czy wyjść z weryfikacji?`,exitMessage:`Wyjście zakończy proces weryfikacji. Czy na pewno?`,continueButton:`Kontynuuj`,exitButton:`Wyjdź`,ariaLabelModal:`Weryfikacja Didit`,ariaLabelClose:`Zamknij weryfikację`},"pt-BR":{exitTitle:`Sair da verificação?`,exitMessage:`Sair encerrará seu processo de verificação. Tem certeza?`,continueButton:`Continuar`,exitButton:`Sair`,ariaLabelModal:`Verificação Didit`,ariaLabelClose:`Fechar verificação`},pt:{exitTitle:`Sair da verificação?`,exitMessage:`Sair terminará o seu processo de verificação. Tem a certeza?`,continueButton:`Continuar`,exitButton:`Sair`,ariaLabelModal:`Verificação Didit`,ariaLabelClose:`Fechar verificação`},ro:{exitTitle:`Ieși din verificare?`,exitMessage:`Ieșirea va încheia procesul de verificare. Ești sigur?`,continueButton:`Continuă`,exitButton:`Ieși`,ariaLabelModal:`Verificare Didit`,ariaLabelClose:`Închide verificarea`},ru:{exitTitle:`Выйти из верификации?`,exitMessage:`Выход завершит процесс верификации. Вы уверены?`,continueButton:`Продолжить`,exitButton:`Выйти`,ariaLabelModal:`Верификация Didit`,ariaLabelClose:`Закрыть верификацию`},sk:{exitTitle:`Opustiť overenie?`,exitMessage:`Odchodom ukončíte proces overenia. Ste si istí?`,continueButton:`Pokračovať`,exitButton:`Odísť`,ariaLabelModal:`Overenie Didit`,ariaLabelClose:`Zavrieť overenie`},sl:{exitTitle:`Zapustiti preverjanje?`,exitMessage:`Izhod bo prekinil postopek preverjanja. Ali ste prepričani?`,continueButton:`Nadaljuj`,exitButton:`Izhod`,ariaLabelModal:`Preverjanje Didit`,ariaLabelClose:`Zapri preverjanje`},so:{exitTitle:`Ka baxdo xaqiijinta?`,exitMessage:`Ka bixitaanku wuxuu dhammayn doonaa habka xaqiijintaada. Ma hubtaa?`,continueButton:`Sii wad`,exitButton:`Ka bax`,ariaLabelModal:`Xaqiijinta Didit`,ariaLabelClose:`Xir xaqiijinta`},sq:{exitTitle:`Dilni nga verifikimi?`,exitMessage:`Dalja do të përfundojë procesin tuaj të verifikimit. A jeni të sigurt?`,continueButton:`Vazhdo`,exitButton:`Dil`,ariaLabelModal:`Verifikimi Didit`,ariaLabelClose:`Mbyll verifikimin`},sr:{exitTitle:`Изаћи из верификације?`,exitMessage:`Изласком ћете прекинути процес верификације. Да ли сте сигурни?`,continueButton:`Настави`,exitButton:`Изађи`,ariaLabelModal:`Верификација Didit`,ariaLabelClose:`Затвори верификацију`},sv:{exitTitle:`Lämna verifiering?`,exitMessage:`Att lämna avslutar din verifieringsprocess. Är du säker?`,continueButton:`Fortsätt`,exitButton:`Lämna`,ariaLabelModal:`Didit-verifiering`,ariaLabelClose:`Stäng verifiering`},th:{exitTitle:`ออกจากการยืนยันตัวตน?`,exitMessage:`การออกจะสิ้นสุดกระบวนการยืนยันตัวตนของคุณ คุณแน่ใจหรือไม่?`,continueButton:`ดำเนินการต่อ`,exitButton:`ออก`,ariaLabelModal:`การยืนยันตัวตน Didit`,ariaLabelClose:`ปิดการยืนยันตัวตน`},tr:{exitTitle:`Doğrulamadan çıkmak istiyor musunuz?`,exitMessage:`Çıkış, doğrulama sürecinizi sonlandıracak. Emin misiniz?`,continueButton:`Devam et`,exitButton:`Çıkış`,ariaLabelModal:`Didit doğrulama`,ariaLabelClose:`Doğrulamayı kapat`},uk:{exitTitle:`Вийти з верифікації?`,exitMessage:`Вихід завершить процес верифікації. Ви впевнені?`,continueButton:`Продовжити`,exitButton:`Вийти`,ariaLabelModal:`Верифікація Didit`,ariaLabelClose:`Закрити верифікацію`},uz:{exitTitle:`Tekshiruvdan chiqasizmi?`,exitMessage:`Chiqish tekshiruv jarayonini tugatadi. Ishonchingiz komilmi?`,continueButton:`Davom etish`,exitButton:`Chiqish`,ariaLabelModal:`Didit tekshiruvi`,ariaLabelClose:`Tekshiruvni yopish`},vi:{exitTitle:`Thoát khỏi xác minh?`,exitMessage:`Thoát sẽ kết thúc quá trình xác minh của bạn. Bạn có chắc không?`,continueButton:`Tiếp tục`,exitButton:`Thoát`,ariaLabelModal:`Xác minh Didit`,ariaLabelClose:`Đóng xác minh`},"zh-CN":{exitTitle:`退出验证？`,exitMessage:`退出将结束您的验证流程。确定要退出吗？`,continueButton:`继续`,exitButton:`退出`,ariaLabelModal:`Didit 验证`,ariaLabelClose:`关闭验证`},"zh-TW":{exitTitle:`退出驗證？`,exitMessage:`退出將結束您的驗證流程。確定要退出嗎？`,continueButton:`繼續`,exitButton:`退出`,ariaLabelModal:`Didit 驗證`,ariaLabelClose:`關閉驗證`},zh:{exitTitle:`退出验证？`,exitMessage:`退出将结束您的验证流程。确定要退出吗？`,continueButton:`继续`,exitButton:`退出`,ariaLabelModal:`Didit 验证`,ariaLabelClose:`关闭验证`}};function pt(e){return ft[e]??dt}var mt=300,ht=3e3,gt=160,K={light:`#ffffff`,dark:`#0b0b0d`},q=class e{constructor(e,t){this.state={isOpen:!1,isLoading:!0,showConfirmation:!1},this.overlay=null,this.container=null,this.iframe=null,this.loadingEl=null,this.confirmOverlay=null,this.confirmationTrigger=null,this.boundHandleMessage=null,this.boundHandleKeydown=null,this.boundHandleFocusChange=null,this.confirmationFocusTimeout=null,this.firstLayoutTimeout=null,this.sizeTimeout=null,this.embedded=!1,this.embeddedContainer=null,this.language=`en`,this.curtain=null,this.boundPlaceCurtain=null,this.modalId=tt(),this.config={zIndex:e?.zIndex??V.zIndex,showCloseButton:e?.showCloseButton??V.showCloseButton,showExitConfirmation:e?.showExitConfirmation??V.showExitConfirmation},this.callbacks=t,this.containerElement=e?.containerElement??document.body,this.embedded=e?.embedded??!1,this.embedded&&e?.embeddedContainerId&&(this.embeddedContainer=document.getElementById(e.embeddedContainerId))}injectStyles(){let e=`didit-sdk-styles`;if(document.getElementById(e))return;let t=document.createElement(`style`);t.id=e,t.textContent=`
      .${H.overlay} {
        display: none;
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.6);
        z-index: ${this.config.zIndex};
        justify-content: center;
        align-items: center;
        padding: 1rem;
        opacity: 0;
        transition: opacity 0.2s ease-out;
      }

      .${H.overlay}.active {
        display: flex;
        opacity: 1;
      }

      .${H.container} {
        position: relative;
        width: 100%;
        max-width: 440px;
        height: min(860px, calc(100vh - 2rem));
        height: min(860px, calc(100dvh - 2rem));
        border-radius: 16px;
        overflow: hidden;
        background: transparent;
      }

      .${H.overlay}.active .${H.container} {
        transform: scale(1);
      }

      .${H.iframe} {
        width: 100%;
        height: 100%;
        border: none;
        display: block;
      }

      .${H.closeButton} {
        position: absolute;
        top: 4px;
        right: 4px;
        width: 24px;
        height: 24px;
        background: transparent;
        border: none;
        cursor: pointer;
        padding: 0;
        z-index: 10;
        outline: none;
      }

      .${H.closeButton}:hover,
      .${H.closeButton}:focus {
        background: transparent;
        opacity: 0.5;
      }

      .${H.closeButton} svg {
        stroke: #666;
        stroke-width: 2;
        stroke-linecap: round;
      }

      .${H.loading} {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        /* The flow's ground, so a phone's loader meets the ground below the viewport without a seam. */
        background: ${K.light};
        z-index: 5;
      }

      @media (prefers-color-scheme: dark) {
        .${H.loading} {
          background: ${K.dark};
        }
      }

      .${H.loading}.hidden {
        display: none;
      }

      .${H.loading} svg {
        width: 4rem;
        height: 4rem;
        animation: didit-spin 1s linear infinite;
      }

      .${H.loading} circle {
        stroke: #e5e5e5;
        stroke-width: 2.5;
        fill: none;
      }

      .${H.loading} path {
        stroke: #525252;
        stroke-width: 2.5;
        stroke-linecap: round;
        fill: none;
      }

      @keyframes didit-spin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }

      .${H.confirmOverlay} {
        display: none;
        position: absolute;
        inset: 0;
        background: rgba(0, 0, 0, 0.5);
        z-index: 20;
        justify-content: center;
        align-items: center;
        opacity: 0;
        transition: opacity 0.15s ease-out;
      }

      .${H.confirmOverlay}.active {
        display: flex;
        opacity: 1;
      }

      .${H.confirmBox} {
        background: #fff;
        border-radius: 12px;
        padding: 1.5rem;
        text-align: center;
        max-width: 300px;
        margin: 1rem;
        transform: scale(0.95);
        transition: transform 0.15s ease-out;
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
        outline: none;
      }

      .${H.confirmOverlay}.active .${H.confirmBox} {
        transform: scale(1);
      }

      .${H.confirmBox} h3 {
        color: #1a1a2e;
        margin: 0 0 0.5rem 0;
        font-size: 1.125rem;
        font-weight: 600;
      }

      .${H.confirmBox} p {
        color: #666;
        font-size: 0.875rem;
        margin: 0 0 1.25rem 0;
        line-height: 1.5;
      }

      .didit-confirm-actions {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 1rem;
      }

      .didit-confirm-actions [data-action="continue"] {
        background: #2563eb;
        color: #fff;
        border: none;
        padding: 0.625rem 1.25rem;
        border-radius: 8px;
        font-size: 0.875rem;
        font-weight: 500;
        cursor: pointer;
        transition: background 0.15s ease;
      }

      .didit-confirm-actions [data-action="continue"]:hover {
        background: #1d4ed8;
      }

      .didit-confirm-actions [data-action="exit"] {
        background: transparent;
        border: none;
        font-family: inherit;
        font-weight: inherit;
        line-height: inherit;
        color: #666;
        font-size: 0.875rem;
        cursor: pointer;
        padding: 0.625rem;
        transition: color 0.15s ease;
      }

      .didit-confirm-actions [data-action="exit"]:hover {
        color: #1a1a2e;
      }

      .didit-confirm-actions button:focus-visible {
        outline: 2px solid #2567ff;
        outline-offset: 2px;
      }

      /*
       * Steps are phone-sized (440 x 860, above). On a computer the handoff card is wider
       * (board Start-Embedded): 960 x 660 on a window of 1000px or more, never wider than the
       * window less its margin and never taller than 90% of it. In a narrower window the
       * page stacks and the height follows its content (--didit-content-height, set from the
       * flow's layout message). Until the flow reports what it shows, the modal is the handoff
       * card at its final size with the spinner inside it (the flow stays hidden and lays itself
       * out for that size): it never opens small and grows. The first change of kind (a step
       * instead of the handoff, or the person continues on this computer) animates once.
       */
      @media (min-width: 541px) {
        .${H.container}[data-didit-kind="handoff"],
        .${H.container}[data-didit-kind="pending"] {
          max-width: min(960px, calc(100vw - 2rem));
          height: min(var(--didit-content-height, 660px), calc(100vh * 0.9));
          height: min(var(--didit-content-height, 660px), calc(100dvh * 0.9));
        }

        .${H.container}.${H.sizeAnimated} {
          transition: max-width 0.25s ease, height 0.25s ease;
        }

        .${H.container}[data-didit-kind="pending"] .${H.iframe} {
          visibility: hidden;
        }
      }

      /*
       * While pending the card already looks like the first screen (ground, radius, shadow and
       * close button come from the flow-sized rules below, with the device theme); the loader
       * sits inside it on the card's own ground.
       */
      .${H.container}[data-didit-kind="pending"] .${H.loading} {
        background: transparent;
      }

      .${H.container}[data-didit-kind="pending"][data-didit-theme="dark"] .${H.loading} circle {
        stroke: rgba(255, 255, 255, 0.16);
      }

      .${H.container}[data-didit-kind="pending"][data-didit-theme="dark"] .${H.loading} path {
        stroke: #f5f5f7;
      }

      @media (min-width: 1000px) {
        .${H.container}[data-didit-kind="handoff"],
        .${H.container}[data-didit-kind="pending"] {
          height: min(660px, calc(100vh * 0.9));
          height: min(660px, calc(100dvh * 0.9));
        }
      }

      @media (max-width: 540px) {
        .${H.overlay} {
          padding: 0;
        }

        .${H.container} {
          max-width: 100%;
          height: 100vh;
          height: 100dvh;
          border-radius: 0;
        }
      }

      /*
       * The flow's ground right below the layout viewport, in the page itself (see showCurtain):
       * on a phone, iOS browsers with their toolbars collapsed show a band of the page there,
       * below every fixed element, the full-screen modal included.
       */
      .${H.curtain} {
        display: none;
        position: absolute;
        top: 0;
        left: 0;
        width: 100vw;
        height: 100vh;
        margin: 0;
        pointer-events: none;
        /* Under the modal where they meet for a frame while the toolbars move, above the page. */
        z-index: ${this.config.zIndex-1};
        background: ${K.light};
      }

      .${H.curtain}[data-didit-theme="dark"] {
        background: ${K.dark};
      }

      /* The exit confirmation's dimming continues over the ground below the viewport. */
      .${H.curtain}[data-didit-dimmed] {
        background-image: linear-gradient(rgba(0, 0, 0, 0.5), rgba(0, 0, 0, 0.5));
      }

      @media (max-width: 540px) {
        .${H.curtain} {
          display: block;
        }
      }

      /*
       * The hosted flow's layout message (didit:layout) brings the modal's size
       * (see above), theme and direction. Colours are the design system tokens
       * named beside them.
       */
      .${H.container}.${H.flowSized} {
        --didit-ground: #ffffff; /* site-ground */
        --didit-heading: #1a1a1a; /* c-heading */
        --didit-accent: #2567ff; /* c-accent */
        --didit-hover: rgba(120, 120, 128, 0.08); /* c-hover */
        --didit-close-fill: rgba(0, 0, 0, 0.06);
        --didit-drop: rgba(17, 24, 39, 0.35);
        --didit-ring: rgba(0, 0, 0, 0.06);
        background: var(--didit-ground);
        box-shadow: 0 30px 80px -24px var(--didit-drop), 0 0 0 1px var(--didit-ring);
      }

      .${H.container}.${H.flowSized}[data-didit-theme="dark"] {
        --didit-ground: #0b0b0d;
        --didit-heading: #f5f5f7;
        --didit-accent: #4d8bff;
        --didit-hover: rgba(255, 255, 255, 0.06);
        --didit-close-fill: rgba(255, 255, 255, 0.06);
        --didit-drop: rgba(0, 0, 0, 0.55); /* c-shadow-pop, dark */
        --didit-ring: rgba(255, 255, 255, 0.08); /* c-shadow-pop, dark */
      }

      .${H.closeIcon} {
        display: none;
      }

      .${H.flowSized} .${H.closeButton} {
        top: calc(8px + var(--didit-top-inset, 0px));
        right: 8px;
        width: 44px;
        height: 44px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 50%;
        background: var(--didit-close-fill);
        color: var(--didit-heading);
      }

      .${H.flowSized}[data-didit-dir="rtl"] .${H.closeButton} {
        right: auto;
        left: 8px;
      }

      .${H.flowSized} .${H.closeButton}:hover,
      .${H.flowSized} .${H.closeButton}:focus {
        background: var(--didit-close-fill);
        opacity: 1;
      }

      .${H.flowSized} .${H.closeButton}:hover {
        background-image: linear-gradient(var(--didit-hover), var(--didit-hover));
      }

      .${H.flowSized} .${H.closeButton}:focus-visible {
        outline: 2px solid var(--didit-accent);
        outline-offset: 2px;
      }

      .${H.flowSized} .${H.closeIconLegacy} {
        display: none;
      }

      .${H.flowSized} .${H.closeButton} .${H.closeIcon} {
        display: block;
        stroke: currentColor;
        stroke-width: 1.75;
        stroke-linejoin: round;
      }

      /*
       * The exit confirmation is sized in rem, so with a large text size it
       * can be taller than a short flow: it scrolls inside the modal instead
       * of being clipped, and its width and actions follow a larger text size.
       * It never grows wider than the modal: a long word wraps instead.
       */
      .${H.flowSized} .${H.confirmOverlay} {
        padding: 1rem;
        overflow-y: auto;
      }

      .${H.flowSized} .${H.confirmBox} {
        min-width: 0;
        max-width: max(300px, 18.75rem);
        margin: auto;
        overflow-wrap: anywhere;
        /* Focusing the dialog scrolls it into view start-aligned; this keeps
         * the overlay's top padding visible so the title is never clipped. */
        scroll-margin-top: 1rem;
      }

      .${H.flowSized} .didit-confirm-actions {
        flex-wrap: wrap;
      }

      @media (max-width: 540px) {
        .${H.container}.${H.flowSized} {
          max-width: 100%;
          box-shadow: none;
        }
      }

      .${H.embedded} {
        position: relative;
        width: 100%;
        height: 100%;
      }

      .${H.embedded} .${H.iframe} {
        width: 100%;
        height: 100%;
        max-height: none;
      }

      .${H.embedded} .${H.loading} {
        border-radius: 0;
      }
    `,document.head.appendChild(t)}createDOM(){if(this.injectStyles(),this.embedded&&this.embeddedContainer){this.createEmbeddedDOM();return}let e=pt(this.language);if(this.overlay=document.createElement(`div`),this.overlay.id=this.modalId,this.overlay.className=H.overlay,this.overlay.setAttribute(`role`,`dialog`),this.overlay.setAttribute(`aria-modal`,`true`),this.overlay.setAttribute(`aria-label`,e.ariaLabelModal),this.container=document.createElement(`div`),this.container.className=H.container,this.loadingEl=document.createElement(`div`),this.loadingEl.className=H.loading,this.loadingEl.innerHTML=`
      <svg viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10" />
        <path d="M12 2a10 10 0 0 1 10 10" />
      </svg>
    `,this.config.showCloseButton){let t=document.createElement(`button`);t.className=H.closeButton,t.setAttribute(`aria-label`,e.ariaLabelClose),t.innerHTML=`
        <svg class="${H.closeIconLegacy}" width="14" height="14" viewBox="0 0 14 14">
          <line x1="1" y1="1" x2="13" y2="13" />
          <line x1="13" y1="1" x2="1" y2="13" />
        </svg>
        <svg class="${H.closeIcon}" width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path d="M7 7.03882L17 16.9611" />
          <path d="M7.03968 17L16.9619 7" />
        </svg>
      `,t.addEventListener(`click`,()=>this.handleCloseRequest(t)),this.container.appendChild(t)}this.iframe=document.createElement(`iframe`),this.iframe.className=H.iframe,this.iframe.setAttribute(`allow`,Ye),this.iframe.setAttribute(`title`,e.ariaLabelModal),this.iframe.addEventListener(`load`,()=>this.handleIframeLoad()),this.confirmOverlay=document.createElement(`div`),this.confirmOverlay.className=H.confirmOverlay,this.confirmOverlay.innerHTML=`
      <div class="${H.confirmBox}" role="dialog" aria-modal="true" tabindex="-1"
        aria-labelledby="${this.modalId}-exit-title" aria-describedby="${this.modalId}-exit-message">
        <h3 id="${this.modalId}-exit-title">${e.exitTitle}</h3>
        <p id="${this.modalId}-exit-message">${e.exitMessage}</p>
        <div class="didit-confirm-actions">
          <button type="button" data-action="continue">${e.continueButton}</button>
          <button type="button" data-action="exit">${e.exitButton}</button>
        </div>
      </div>
    `,this.confirmOverlay.querySelector(`[data-action="continue"]`)?.addEventListener(`click`,()=>{this.hideConfirmation()}),this.confirmOverlay.querySelector(`[data-action="exit"]`)?.addEventListener(`click`,()=>{this.confirmExit()}),this.container.appendChild(this.loadingEl),this.container.appendChild(this.iframe),this.container.appendChild(this.confirmOverlay),this.overlay.appendChild(this.container),this.overlay.addEventListener(`click`,e=>{e.target===this.overlay&&this.handleCloseRequest()}),this.containerElement.appendChild(this.overlay)}createEmbeddedDOM(){this.embeddedContainer&&(this.container=document.createElement(`div`),this.container.id=this.modalId,this.container.className=H.embedded,this.loadingEl=document.createElement(`div`),this.loadingEl.className=H.loading,this.loadingEl.innerHTML=`
      <svg viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10" />
        <path d="M12 2a10 10 0 0 1 10 10" />
      </svg>
    `,this.iframe=document.createElement(`iframe`),this.iframe.className=H.iframe,this.iframe.setAttribute(`allow`,Ye),this.iframe.setAttribute(`title`,pt(this.language).ariaLabelModal),this.iframe.addEventListener(`load`,()=>this.handleIframeLoad()),this.container.appendChild(this.loadingEl),this.container.appendChild(this.iframe),this.embeddedContainer.appendChild(this.container))}setupEventListeners(){this.boundHandleMessage||this.boundHandleKeydown||(this.boundHandleMessage=this.handleMessage.bind(this),window.addEventListener(`message`,this.boundHandleMessage),this.boundHandleKeydown=this.handleKeydown.bind(this),document.addEventListener(`keydown`,this.boundHandleKeydown),this.boundHandleFocusChange=()=>{!this.state.showConfirmation||!this.isTopmost()||(this.confirmationFocusTimeout!==null&&window.clearTimeout(this.confirmationFocusTimeout),this.confirmationFocusTimeout=window.setTimeout(()=>{this.confirmationFocusTimeout=null,this.state.showConfirmation&&this.isTopmost()&&!this.confirmOverlay?.contains(document.activeElement)&&this.focusConfirmation()},0))},document.addEventListener(`focusin`,this.boundHandleFocusChange),document.addEventListener(`focusout`,this.boundHandleFocusChange),window.addEventListener(`blur`,this.boundHandleFocusChange))}removeEventListeners(){this.boundHandleMessage&&=(window.removeEventListener(`message`,this.boundHandleMessage),null),this.boundHandleKeydown&&=(document.removeEventListener(`keydown`,this.boundHandleKeydown),null),this.boundHandleFocusChange&&=(document.removeEventListener(`focusin`,this.boundHandleFocusChange),document.removeEventListener(`focusout`,this.boundHandleFocusChange),window.removeEventListener(`blur`,this.boundHandleFocusChange),null)}pushToTop(){let t=e.openModals,n=t.indexOf(this);n!==-1&&t.splice(n,1),t.push(this)}removeFromStack(){let t=e.openModals,n=t.indexOf(this);n!==-1&&t.splice(n,1)}isTopmost(){let t=e.openModals;return t.length>0&&t[t.length-1]===this}handleMessage(e){if(!this.iframe?.src)return;if(!nt(e.origin,this.iframe.src))return G.warn(`Received postMessage from unallowed origin:`,e.origin);if(!this.iframe||e.source!==this.iframe.contentWindow)return;G.log(`Received postMessage:`,e.data);let t;try{t=typeof e.data==`string`?JSON.parse(e.data):e.data}catch{G.warn(`Failed to parse postMessage:`,e.data);return}if(t.type===`didit:close_request`){this.handleCloseRequest();return}if(t.type===$e){let e=this.readFlowLayout(t.data);e?this.applyFlowLayout(e):G.warn(`Ignoring a layout message without a positive contentHeight:`,t.data);return}this.callbacks.onMessage(t)}readFlowLayout(e){let{contentHeight:t,colorScheme:n,dir:r,kind:i,topInset:a}=typeof e==`object`&&e?e:{};if(typeof t!=`number`||!Number.isFinite(t)||t<=0)return null;let o=window.matchMedia?.(`(prefers-color-scheme: dark)`).matches??!1;return{kind:i===`handoff`?`handoff`:`step`,contentHeight:Math.ceil(t),colorScheme:n===`light`||n===`dark`?n:o?`dark`:`light`,dir:r===`ltr`||r===`rtl`?r:lt(this.language)?`rtl`:`ltr`,topInset:typeof a==`number`&&a>0&&a<=gt?Math.ceil(a):0}}applyFlowLayout(e){if(this.embedded||!this.container)return;G.log(`Flow layout:`,e),this.container.classList.add(H.flowSized),this.container.dataset.diditTheme=e.colorScheme,this.container.dataset.diditDir=e.dir;let t=this.container.offsetHeight;this.container.style.setProperty(`--didit-content-height`,`${e.contentHeight}px`),this.container.style.setProperty(`--didit-top-inset`,`${e.topInset}px`),this.matchPageBackground(e.colorScheme),this.curtain&&(this.curtain.dataset.diditTheme=e.colorScheme),this.setModalKind(e.kind,e.kind===`handoff`&&this.handoffHeight(e)===t)}isPhoneWindow(){return window.matchMedia?.(`(max-width: 540px)`).matches??!1}handoffHeight(e){let t=window.innerHeight*.9;return Math.round(Math.min(window.innerWidth>=1e3?660:e.contentHeight,t))}setModalKind(e,t=!1){if(!this.container)return;let n=this.container.dataset.diditKind;n!==e&&(this.firstLayoutTimeout!==null&&e!==`pending`&&(window.clearTimeout(this.firstLayoutTimeout),this.firstLayoutTimeout=null),n!==void 0&&!(n===`pending`&&e===`handoff`&&t)&&this.animateSizeOnce(),this.container.dataset.diditKind=e,n===`pending`&&!this.state.isLoading&&this.loadingEl?.classList.add(`hidden`))}animateSizeOnce(){this.container?.classList.add(H.sizeAnimated),this.sizeTimeout!==null&&window.clearTimeout(this.sizeTimeout),this.sizeTimeout=window.setTimeout(()=>{this.sizeTimeout=null,this.container?.classList.remove(H.sizeAnimated)},mt)}waitForFirstLayout(){this.container&&(this.container.classList.add(H.flowSized),this.container.dataset.diditTheme=window.matchMedia?.(`(prefers-color-scheme: dark)`).matches?`dark`:`light`,this.setModalKind(`pending`),this.firstLayoutTimeout=window.setTimeout(()=>{this.firstLayoutTimeout=null,this.container?.classList.remove(H.flowSized),delete this.container?.dataset.diditTheme,this.setModalKind(`step`)},ht))}matchPageBackground(t){window.matchMedia?.(`(max-width: 540px)`).matches&&(e.pageBackground??={saved:{root:document.documentElement.style.backgroundColor,body:document.body.style.backgroundColor},grounds:new Map},e.pageBackground.grounds.set(this,t),e.paintPageBackground())}restorePageBackground(){let t=e.pageBackground;if(t?.grounds.delete(this)){if(t.grounds.size>0){e.paintPageBackground();return}e.pageBackground=null,document.documentElement.style.backgroundColor=t.saved.root,document.body.style.backgroundColor=t.saved.body}}static paintPageBackground(){let t=e.pageBackground;if(!t)return;let n=[...e.openModals].reverse().find(e=>t.grounds.has(e)),r=n?t.grounds.get(n):[...t.grounds.values()].pop();r&&(document.documentElement.style.backgroundColor=K[r],document.body.style.backgroundColor=K[r])}lockPageScroll(){let t=e.pageScrollLock;if(t){t.holders.add(this);return}let n=document.documentElement,r=document.body,i=e=>e!==``&&e!==`visible`,a=i(window.getComputedStyle(n).overflowY)&&i(window.getComputedStyle(r).overflowY);e.pageScrollLock={holders:new Set([this]),root:{overflow:n.style.overflow,overscrollBehavior:n.style.overscrollBehavior},body:a?{overflow:r.style.overflow}:null},n.style.overflow=`hidden`,n.style.overscrollBehavior=`none`,a&&(r.style.overflow=`hidden`)}unlockPageScroll(){let t=e.pageScrollLock;if(!t||!t.holders.delete(this)||t.holders.size>0)return;e.pageScrollLock=null;let n=document.documentElement;n.style.overflow=t.root.overflow,n.style.overscrollBehavior=t.root.overscrollBehavior,t.body&&(document.body.style.overflow=t.body.overflow)}showCurtain(){if(!this.curtain){let e=document.createElement(`div`);e.className=H.curtain,e.setAttribute(`aria-hidden`,`true`),document.body.appendChild(e),this.curtain=e,this.boundPlaceCurtain=()=>this.placeCurtain(),window.addEventListener(`resize`,this.boundPlaceCurtain),window.addEventListener(`scroll`,this.boundPlaceCurtain),window.visualViewport?.addEventListener(`resize`,this.boundPlaceCurtain)}this.curtain.dataset.diditTheme=window.matchMedia?.(`(prefers-color-scheme: dark)`).matches?`dark`:`light`,this.placeCurtain()}placeCurtain(){let e=this.curtain;if(!e)return;e.style.top=`0px`,e.style.left=`0px`;let t=e.getBoundingClientRect();e.style.top=`${window.innerHeight-t.top}px`,e.style.left=`${-t.left}px`}removeCurtain(){this.boundPlaceCurtain&&=(window.removeEventListener(`resize`,this.boundPlaceCurtain),window.removeEventListener(`scroll`,this.boundPlaceCurtain),window.visualViewport?.removeEventListener(`resize`,this.boundPlaceCurtain),null),this.curtain?.remove(),this.curtain=null}resetFlowLayout(){this.embedded||!this.container||(this.restorePageBackground(),this.container.classList.remove(H.flowSized,H.sizeAnimated),delete this.container.dataset.diditTheme,delete this.container.dataset.diditDir,delete this.container.dataset.diditKind,this.container.style.removeProperty(`--didit-content-height`),this.container.style.removeProperty(`--didit-top-inset`),this.firstLayoutTimeout!==null&&(window.clearTimeout(this.firstLayoutTimeout),this.firstLayoutTimeout=null),this.sizeTimeout!==null&&(window.clearTimeout(this.sizeTimeout),this.sizeTimeout=null))}handleKeydown(e){if(this.state.isOpen&&this.isTopmost()){if(e.key===`Tab`&&this.state.showConfirmation){let t=Array.from(this.confirmOverlay?.querySelectorAll(`button`)??[]);if(t.length){e.preventDefault();let n=t.findIndex(e=>e===document.activeElement);t[e.shiftKey?n<=0?t.length-1:n-1:(n+1)%t.length].focus()}return}e.key===`Escape`&&(e.preventDefault(),this.state.showConfirmation?this.hideConfirmation():this.handleCloseRequest())}}handleIframeLoad(){this.iframe?.src&&this.iframe.src!==`about:blank`&&(this.state.isLoading=!1,this.container?.dataset.diditKind!==`pending`&&this.loadingEl?.classList.add(`hidden`),this.callbacks.onIframeLoad())}handleCloseRequest(e){this.config.showExitConfirmation?this.showConfirmation(e):this.callbacks.onCloseConfirmed()}showConfirmation(e){if(!this.confirmOverlay||this.state.showConfirmation)return;let t=document.activeElement;this.confirmationTrigger=e??(t instanceof HTMLElement&&t!==document.body?t:this.container?.querySelector(`.${H.closeButton}`)??this.iframe),this.state.showConfirmation=!0,this.confirmOverlay.classList.add(`active`),this.curtain?.setAttribute(`data-didit-dimmed`,``),this.iframe&&(this.iframe.inert=!0);let n=this.container?.querySelector(`.${H.closeButton}`);n&&(n.inert=!0),this.confirmOverlay.scrollTop=0,this.isTopmost()&&this.focusConfirmation(),this.callbacks.onClose()}focusConfirmation(){this.confirmOverlay?.querySelector(`.${H.confirmBox}`)?.focus({preventScroll:!0})}hideConfirmation(e=!0){if(this.confirmationFocusTimeout!==null&&(window.clearTimeout(this.confirmationFocusTimeout),this.confirmationFocusTimeout=null),!this.state.showConfirmation)return;this.state.showConfirmation=!1,this.confirmOverlay?.classList.remove(`active`),this.curtain?.removeAttribute(`data-didit-dimmed`),this.iframe&&(this.iframe.inert=!1);let t=this.container?.querySelector(`.${H.closeButton}`);t&&(t.inert=!1);let n=this.confirmationTrigger;this.confirmationTrigger=null,e&&this.isTopmost()&&n?.isConnected&&(n===this.iframe?this.confirmationFocusTimeout=window.setTimeout(()=>{this.confirmationFocusTimeout=null,this.state.isOpen&&!this.state.showConfirmation&&this.isTopmost()&&n.isConnected&&n.focus({preventScroll:!0})},0):n.focus({preventScroll:!0}))}confirmExit(){this.hideConfirmation(),this.callbacks.onCloseConfirmed()}open(e){this.language=ut(e),!this.overlay&&!this.container&&this.createDOM(),this.setupEventListeners(),G.log(`Opening with URL:`,e),this.state.isLoading=!0,this.hideConfirmation(),this.loadingEl?.classList.remove(`hidden`),this.resetFlowLayout(),!this.embedded&&!this.isPhoneWindow()&&this.waitForFirstLayout(),this.iframe&&(this.iframe.src=e),this.state.isOpen=!0,this.pushToTop(),!this.embedded&&(this.overlay?.classList.add(`active`),this.lockPageScroll(),this.showCurtain())}close(){G.log(`Closing`),this.hideConfirmation(!1),this.state.isOpen=!1,this.state.isLoading=!0,this.state.showConfirmation=!1,this.removeFromStack(),this.removeEventListeners(),this.resetFlowLayout(),this.iframe&&(this.iframe.src=`about:blank`),!this.embedded&&(this.overlay?.classList.remove(`active`),this.removeCurtain(),this.unlockPageScroll())}destroy(){G.log(`Destroying`),this.close(),this.removeEventListeners(),this.embedded&&this.container&&this.container.parentNode?this.container.parentNode.removeChild(this.container):this.overlay&&this.overlay.parentNode&&this.overlay.parentNode.removeChild(this.overlay),this.overlay=null,this.container=null,this.iframe=null,this.loadingEl=null,this.confirmOverlay=null}isOpen(){return this.state.isOpen}isLoading(){return this.state.isLoading}};q.openModals=[],q.pageBackground=null,q.pageScrollLock=null;var _t=1500,vt=10,yt={invalid_token:`The transaction token is invalid.`,expired_token:`The transaction token has expired.`,validation:`The transaction payload failed validation.`,network:`A network error occurred while contacting the Didit API.`},J=class extends Error{constructor(e,t,n){super(t||yt[e]),this.name=`DiditTransactionError`,this.type=e,this.status=n?.status,this.fieldErrors=n?.fieldErrors}};function Y(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function X(e){let t={};for(let[n,r]of Object.entries(e))r!==void 0&&(t[n]=r);return t}function bt(e){return X({direction:e.direction,amount:e.amount,currency:e.currency,currencyType:e.currencyType,amountInDefaultCurrency:e.amountInDefaultCurrency,defaultCurrencyCode:e.defaultCurrencyCode,paymentDetails:e.paymentDetails,paymentTxnId:e.paymentTxnId,type:e.actionType,cryptoParams:e.cryptoParams})}function xt(e){if(e)return X({type:e.type,externalUserId:e.externalUserId,fullName:e.fullName,firstName:e.firstName,lastName:e.lastName,dob:e.dob,address:e.address,institutionInfo:e.institutionInfo,device:e.device,paymentMethod:e.paymentMethod?X({type:e.paymentMethod.type,accountId:e.paymentMethod.accountId,issuingCountry:e.paymentMethod.issuingCountry}):void 0})}function St(e){if(e)return X({status:e.status,protocol:e.protocol,required:e.required,obligationsCount:e.obligationsCount,originatorData:e.originatorData,beneficiaryData:e.beneficiaryData,metadata:e.metadata})}function Ct(e){return X({txnId:e.txnId,txnDate:e.txnDate,zoneId:e.zoneId,type:e.category,info:bt(e.details),subject:xt(e.subject),counterparty:xt(e.counterparty),props:e.customProperties,travelRule:St(e.travelRule),includeCryptoScreening:e.includeCryptoScreening})}function Z(e,...t){for(let n of t){let t=e[n];if(typeof t==`string`&&t)return t}}function wt(e){if(!Y(e))return;let t=Z(e,`type`),n=Z(e,`url`);if(!t||!n)return;let r={type:t,url:n},i=Z(e,`session_id`,`sessionId`);i&&(r.sessionId=i);let a=Z(e,`session_token`,`sessionToken`);a&&(r.sessionToken=a);let o=Z(e,`status`);o&&(r.status=o);let s=Z(e,`widget_session_id`,`widgetSessionId`);s&&(r.widgetSessionId=s);let c=Z(e,`expires_at`,`expiresAt`);return c&&(r.expiresAt=c),r}function Tt(e){let t=e.travel_rule??e.travelRule;if(Y(t)){let e=Z(t,`status`);if(e)return e}let n=e.props;if(Y(n)){let e=Z(n,`travel_rule_status`,`travelRuleStatus`);if(e)return e}return Z(e,`travel_rule_status`,`travelRuleStatus`)}function Et(e){let t=Z(e,`uuid`,`transaction_id`,`transactionId`),n=Z(e,`status`);if(!t||!n)throw new J(`network`,`Unexpected response shape from the Didit API: missing transaction id or status.`);let r={transactionId:t,status:n},i=Tt(e);i&&(r.travelRuleStatus=i);let a=wt(e.action_required??e.actionRequired);return a&&(r.actionRequired=a),r}function Dt(e){if(Y(e))return Z(e,`detail`,`message`,`error`)}function Ot(e,t){let n=Dt(t);if(e===401||e===403){let r=`${n??``} ${Z(Y(t)?t:{},`code`)??``}`;return/expired/i.test(r)?new J(`expired_token`,n,{status:e}):new J(`invalid_token`,n,{status:e})}return e===400||e===422?new J(`validation`,n,{status:e,fieldErrors:Y(t)?t:void 0}):new J(`network`,`Request failed with status ${e}.`,{status:e})}async function kt(e){try{return await e.json()}catch{return null}}async function Q(e,t){if(typeof fetch!=`function`)throw new J(`network`,`fetch is not available in this environment.`);let n;try{n=await fetch(e,t)}catch{throw new J(`network`)}let r=await kt(n);if(!n.ok)throw Ot(n.status,r);if(!Y(r))throw new J(`network`,`Unexpected empty response from the Didit API.`,{status:n.status});return Et(r)}async function At(e){let t=await b().catch(()=>null),n=Ct(e.transaction);return t&&(n.fingerprint_v2=t),Q(`${e.baseUrl}/v1/transactions/`,{method:`POST`,headers:{"Content-Type":`application/json`,"X-Transaction-Token":e.transactionToken,...xe(t)},body:JSON.stringify(n)})}async function jt(e){return Q(`${e.baseUrl}/v1/transactions/${e.transactionId}/`,{method:`GET`,headers:{"X-Transaction-Token":e.transactionToken}})}function Mt(e){return new Promise(t=>setTimeout(t,e))}function Nt(e){return e instanceof J&&(e.type===`invalid_token`||e.type===`expired_token`)}async function Pt(e){let t=e.intervalMs??_t,n=Math.max(1,e.maxAttempts??vt),r=null;for(let i=0;i<n;i++){if(e.isAborted?.()||(i>0&&await Mt(t),e.isAborted?.()))return r;try{r=await jt(e);let t=!r.actionRequired,n=e.initialStatus!==void 0&&r.status!==e.initialStatus;if(t||n)return r}catch(e){if(Nt(e))throw e}}return r}function Ft(e){if(!e?.embedded)return;let t=e.embeddedContainerId;if(!t)throw Error(`Embedded mode requires embeddedContainerId: the id of the element that hosts the verification.`);if(typeof document>`u`||!document.getElementById(t))throw Error(`Embedded container "#${t}" was not found in the page.`)}function It(){try{return Se()}catch{return null}}var $=class e{static get shared(){return e._instance||=new e,e._instance}static reset(){e._instance&&=(e._instance.destroy(),null)}get state(){return this._state}get configuration(){return this._configuration}get isPresented(){return this._modal?.isOpen()??!1}get isActionModalPresented(){return this._actionModal?.isOpen()??!1}get errorMessage(){return this._errorMessage}constructor(){this._state=`idle`,this._modal=null,this._actionModal=null,this._actionModalSettle=null,this._actionGeneration=0,G.log(`DiditSdk initialized`)}async startVerification(e){let t=e.configuration;this._configuration=t,G.isEnabled=t?.loggingEnabled??V.loggingEnabled,G.log(`Starting verification with options:`,e),this._modal&&=(this._modal.destroy(),null),this._errorMessage=void 0;try{let{url:n}=e;if(!n||typeof n!=`string`)throw Error(`Invalid options: url is required`);Ft(t),this._modal=new q(t,{onClose:()=>this.handleModalClose(),onCloseConfirmed:()=>this.handleModalCloseConfirmed(),onMessage:e=>this.handleVerificationEvent(e),onIframeLoad:()=>this.handleIframeLoad()}),this._url=st(n,t,It()),this.setState(`loading`),this.emitInternalEvent(`didit:started`,{}),this._modal?.open(this._url)}catch(e){this.handleError(e)}}async submitTransaction(e){if(!e?.transactionToken||typeof e.transactionToken!=`string`)throw new J(`invalid_token`,`transactionToken is required.`);if(!e.transaction||typeof e.transaction!=`object`)throw new J(`validation`,`transaction payload is required.`);if(!e.transaction.txnId||typeof e.transaction.txnId!=`string`)throw new J(`validation`,`transaction.txnId is required.`);if(!e.transaction.details||typeof e.transaction.details!=`object`)throw new J(`validation`,`transaction.details is required.`);let t=(e.baseUrl??`https://verification.didit.me`).replace(/\/+$/,``);G.log(`Submitting transaction:`,e.transaction.txnId);let n=await At({baseUrl:t,transactionToken:e.transactionToken,transaction:e.transaction});return G.log(`Transaction submitted:`,n),(e.autoLaunchAction??!0)&&n.actionRequired?.type===`wallet_ownership`&&n.actionRequired.url&&this.runTransactionAction(t,e.transactionToken,n,e.onActionCompleted),n}submitEvent(e){return G.log(`Submitting event:`,e?.event?.category,e?.event?.actionType),qe(e)}close(){G.log(`Closing verification programmatically`),this._actionModalSettle?.(`aborted`),this.handleModalCloseConfirmed()}destroy(){G.log(`Destroying SDK instance`),this._actionGeneration++,this._actionModalSettle?.(`aborted`),this._modal?.destroy(),this._modal=null,this.reset(),this.setState(`idle`)}async runTransactionAction(e,t,n,r){let i=this._actionGeneration,a=!1,o=(e,t)=>{if(!(a||i!==this._actionGeneration)){a=!0;try{r?.(e,t)}catch(e){G.error(`onActionCompleted callback threw:`,e)}}};try{if(await this.presentTransactionActionModal(n.actionRequired.url)===`aborted`||i!==this._actionGeneration)return;if(!n.transactionId){o(n);return}let r=null,a;try{r=await Pt({baseUrl:e,transactionToken:t,transactionId:n.transactionId,initialStatus:n.status,isAborted:()=>i!==this._actionGeneration})}catch(e){if(e instanceof J)a=e;else throw e}if(a){o(n,{type:a.type,message:a.message});return}o(r??n)}catch(e){G.error(`Transaction action follow-up failed:`,e),o(n)}}presentTransactionActionModal(e){return this._actionModalSettle?.(`aborted`),new Promise(t=>{let n=!1,r=e=>{if(n)return;n=!0;let r=this._actionModal;this._actionModal=null,this._actionModalSettle=null,r?.destroy(),t(e)},i;try{i=new q(void 0,{onClose:()=>{},onCloseConfirmed:()=>r(`finished`),onMessage:e=>{this.onEvent?.(e),(e.type===`didit:completed`||e.type===`didit:cancelled`)&&r(`finished`)},onIframeLoad:()=>{}}),G.log(`Launching required transaction action:`,e),i.open(e)}catch(e){throw this._actionModal=null,this._actionModalSettle=null,e}this._actionModal=i,this._actionModalSettle=r})}handleModalClose(){G.log(`Modal close requested`)}handleModalCloseConfirmed(){G.log(`Modal close confirmed`);let e=this.buildSessionData();this._modal?.close(),this.reset(),this.setState(`idle`);let t={type:`cancelled`,session:e};this.onComplete?.(t)}handleIframeLoad(){G.log(`Iframe loaded`)}emitInternalEvent(e,t){let n={type:e,data:t,timestamp:Date.now()};G.log(`Emitting internal event:`,n),this.onEvent?.(n)}handleVerificationEvent(e){switch(G.log(`Verification event:`,e),e.data?.sessionId&&(this._sessionId=e.data.sessionId),this.onEvent?.(e),e.type){case`didit:ready`:G.log(`Verification iframe ready`);break;case`didit:started`:G.log(`User started verification`);break;case`didit:step_started`:G.log(`Step started:`,e.data?.step);break;case`didit:step_completed`:G.log(`Step completed:`,e.data?.step,`-> next:`,e.data?.nextStep);break;case`didit:media_started`:G.log(`Media started:`,e.data?.mediaType,`for step:`,e.data?.step);break;case`didit:media_captured`:G.log(`Media captured for step:`,e.data?.step,`isAuto:`,e.data?.isAuto);break;case`didit:document_selected`:G.log(`Document selected:`,e.data?.documentType,`country:`,e.data?.country);break;case`didit:verification_submitted`:G.log(`Verification submitted for step:`,e.data?.step);break;case`didit:code_sent`:G.log(`Code sent via:`,e.data?.channel,`codeSize:`,e.data?.codeSize);break;case`didit:code_verified`:G.log(`Code verified via:`,e.data?.channel);break;case`didit:status_updated`:G.log(`Status updated:`,e.data?.status,`step:`,e.data?.step);break;case`didit:completed`:this.handleVerificationCompleted(e);break;case`didit:cancelled`:this.handleVerificationCancelled(e);break;case`didit:error`:this.handleVerificationError(e);break;case`didit:step_changed`:G.log(`Step changed:`,e.data?.step);break}}handleVerificationCompleted(e){G.log(`Verification completed:`,e.data);let t=this.buildSessionData(e.data);this._configuration?.closeModalOnComplete&&(this._modal?.close(),this.reset(),this.setState(`idle`));let n={type:`completed`,session:t};this.onComplete?.(n)}handleVerificationCancelled(e){G.log(`Verification cancelled:`,e.data);let t=this.buildSessionData(e.data);this._modal?.close(),this.reset(),this.setState(`idle`);let n={type:`cancelled`,session:t};this.onComplete?.(n)}handleVerificationError(e){G.log(`Verification error:`,e.data)}handleError(e){G.error(`SDK error:`,e);let t;t=e instanceof Error?rt(`unknown`,e.message):rt(`unknown`,`An unknown error occurred`),this._modal?.close(),this._modal=null,this.reset(),this._errorMessage=t.message,this.setState(`error`);let n={type:`failed`,error:t};this.onComplete?.(n)}setState(e){let t=this._state;this._state=e,t!==e&&(G.log(`State changed:`,t,`->`,e),this.onStateChange?.(e,this._errorMessage))}reset(){this._sessionId=void 0,this._url=void 0,this._errorMessage=void 0,this._configuration=void 0}buildSessionData(e){let t=e?.sessionId||this._sessionId;if(t)return{sessionId:t,status:e?.status||`Pending`}}};$._instance=null;export{$ as DiditSdk,$ as default};