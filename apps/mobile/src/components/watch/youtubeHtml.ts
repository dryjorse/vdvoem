/**
 * Страница с YouTube IFrame API для WebView. Общается с приложением через postMessage:
 * сообщает позицию и состояние раз в 0,5 с и сразу при каждой смене состояния.
 *
 * Что здесь учтено (проверено на настоящем YouTube в мобильном режиме, 2026-12-20):
 * - Касания до плеера YouTube не доходят: iframe с pointer-events:none, поверх прозрачный щит.
 *   Иначе по касанию YouTube ставил паузу только у себя и показывал свои кнопки,
 *   и получалось два пульта: наш и ютубовский.
 * - Заголовок, «Поделиться» и «Смотреть на YouTube» YouTube рисует у краёв iframe. Если кадр упирается
 *   в ширину, iframe делаем выше окна на 2 × YT_CROP_PX: эти полосы уходят за край, кадр остаётся целым.
 * - cueVideoById + сразу playVideo: YouTube теряет playVideo и остаётся «готов к старту».
 *   Поэтому старт с нужной секунды делаем через loadVideoById, и пока он грузится,
 *   повторные play не перезапускают загрузку.
 * - seekTo у ещё не запущенного плеера запускает видео: до первого старта только запоминаем позицию.
 * - Скорость: YouTube принимает любую от 0.25 до 2 (не только шаги 0.25), поэтому
 *   небольшое расхождение правим скоростью, без перемоток и подгрузок.
 *
 * apiSrc можно подменить в тестах (своя реализация YT поверх <video>).
 */
export const YT_CROP_PX = 64;

export function youtubeHtml(videoId: string, apiSrc = 'https://www.youtube.com/iframe_api'): string {
  const id = videoId.replace(/[^\w-]/g, '');
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
html,body{margin:0;height:100%;background:#000;overflow:hidden;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
#wrap{position:absolute;left:0;right:0;top:0;bottom:0}
#p,#wrap iframe{position:absolute;inset:0;width:100%;height:100%;border:0;pointer-events:none}
#shield{position:absolute;inset:0;z-index:2;background:transparent}
</style></head>
<body><div id="wrap"><div id="p"></div></div><div id="shield"></div><script>
var VID=${JSON.stringify(id)};
var player=null, ready=false;
// started: видео хоть раз играло. До этого позицию только запоминаем (pendingAt).
var started=false, pendingAt=null, wantPlay=false, loadingUntil=0, rate=1;
// priming: пока идёт шторка, без звука загружаем видео и ставим на паузу в нужной секунде,
// чтобы после шторки оно пошло у обоих сразу, а не после подгрузки.
var priming=false, loadAt=0;
// Поля с заголовком обрезаем, только если кадр упирается в ширину (портрет). В широком окне кадр упирается
// в высоту, и выросший iframe увеличил бы и обрезал само видео.
function layout(){ var w=window.innerWidth,h=window.innerHeight,c=(w*9/16<=h+1)?${YT_CROP_PX}:0, el=document.getElementById('wrap');
  el.style.top=(-c)+'px'; el.style.bottom=(-c)+'px'; }
layout(); window.addEventListener('resize',layout);
function send(o){ try{ (window.ReactNativeWebView||window.parent).postMessage(JSON.stringify(o),'*'); }catch(_){} }
function stop(e){ e.preventDefault(); e.stopPropagation(); }
['click','touchstart','touchend','mousedown','dblclick','contextmenu'].forEach(function(n){ document.getElementById('shield').addEventListener(n,stop,{passive:false}); });
var s=document.createElement('script'); s.src=${JSON.stringify(apiSrc)}; s.onerror=function(){ send({type:'error',code:'api'}); }; document.head.appendChild(s);
// Состояния YouTube: -1 не начато, 0 конец, 1 играет, 2 пауза, 3 подгрузка, 5 готово к старту.
var STATES={'-1':'idle','0':'ended','1':'playing','2':'paused','3':'buffering','5':'idle'};
function onYouTubeIframeAPIReady(){
  player=new YT.Player('p',{videoId:VID,playerVars:{controls:0,playsinline:1,rel:0,modestbranding:1,disablekb:1,fs:0,iv_load_policy:3,cc_load_policy:0,autoplay:0},
    events:{onReady:function(){ ready=true; try{ player.setVolume(100); }catch(_){} if(!wantPlay) prime(); tick(); },
      onStateChange:function(e){
        if(priming&&e.data===1) primed();
        else if(e.data===1||e.data===2||e.data===0){ started=true; loadingUntil=0; }
        if(e.data===1) applyRate(); tick(); },
      onError:function(e){ send({type:'error',code:e&&e.data}); }}});
  setInterval(tick,500);
}
function loading(){ return loadingUntil>Date.now(); }
function prime(){ priming=true; try{ player.mute(); }catch(_){} startAt(pendingAt!==null?pendingAt:0); }
function primed(){
  priming=false; started=true; loadingUntil=0;
  if(!wantPlay){ player.pauseVideo(); player.seekTo(pendingAt!==null?pendingAt:0,true); }
  try{ player.unMute(); }catch(_){}
}
function tick(){ if(!ready||!player||!player.getCurrentTime) return;
  var st=player.getPlayerState();
  var state=STATES[String(st)]||'idle';
  // Пока грузится старт с нужной секунды, YouTube то «не начато», то «готово»: для синхронизатора это подгрузка.
  if(loading()&&state!=='playing'&&state!=='paused') state='buffering';
  // Предзагрузка (priming) для синхронизатора — ещё не запущенный плеер, иначе он попросит паузу.
  if(priming&&!wantPlay) state='idle';
  var time=(!started&&pendingAt!==null)?pendingAt:(!started&&priming)?0:(player.getCurrentTime()||0);
  send({type:'sample',time:time,duration:player.getDuration()||null,state:state}); }
// Скорость применяем в любом состоянии и проверяем при каждом старте: после паузы или загрузки YouTube мог её сбросить,
// а синхронизатор считает, что она такая, какую он попросил.
function applyRate(){ try{ if(player.getPlaybackRate()!==rate) player.setPlaybackRate(rate); }catch(_){} }
function startAt(t){
  // Один запуск за раз: повторный play во время загрузки не начинает её заново.
  if(loading()) return;
  // На медленной сети загрузка дольше 10 с: пока YouTube грузит то же место (состояние 3), не перезапускаем,
  // иначе видео перезагружалось бы каждые 10 с и не начиналось никогда.
  if(player.getPlayerState()===3&&Math.abs(t-loadAt)<=2){ loadingUntil=Date.now()+10000; return; }
  loadingUntil=Date.now()+10000; loadAt=t;
  player.loadVideoById({videoId:VID,startSeconds:t});
}
window.cmd=function(c,a){ if(!ready) return;
  var st=player.getPlayerState();
  if(c==='play'){ wantPlay=true;
    if(started) player.playVideo(); else startAt(pendingAt!==null?pendingAt:0); }
  else if(c==='pause'){ wantPlay=false;
    if(started) player.pauseVideo(); else if(priming){ /* предзагрузка сама встанет на паузу */ } else if(loading()){ loadingUntil=0; pendingAt=player.getCurrentTime()||pendingAt; player.cueVideoById({videoId:VID,startSeconds:pendingAt||0}); } }
  else if(c==='seek'){
    if(started){ player.seekTo(a,true);
      // Из состояния «конец» seekTo запускает видео — на общей паузе возвращаем паузу.
      if(!wantPlay&&st===0) player.pauseVideo(); }
    else {
      // Уже грузим (или предзагружаем) почти с этой секунды — не начинаем загрузку заново.
      pendingAt=a;
      if(loading()?Math.abs(a-loadAt)>2:wantPlay){ loadingUntil=0; startAt(a); }
    }
  }
  else if(c==='rate'){ rate=a; applyRate(); }
  setTimeout(tick,0); };
window.addEventListener('message',function(e){ try{var m=typeof e.data==='string'?JSON.parse(e.data):e.data; if(m&&m.cmd) window.cmd(m.cmd,m.arg);}catch(_){} });
</script></body></html>`;
}
