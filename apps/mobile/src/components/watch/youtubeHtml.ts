/**
 * Страница с YouTube IFrame API. Общается с приложением через postMessage:
 * сообщает позицию и состояние раз в 0,5 с и сразу при каждой смене состояния.
 * apiSrc можно подменить в тестах (своя реализация YT поверх <video>).
 */
export function youtubeHtml(videoId: string, apiSrc = 'https://www.youtube.com/iframe_api'): string {
  const id = videoId.replace(/[^\w-]/g, '');
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#p{position:absolute;inset:0;width:100%;height:100%}</style></head>
<body><div id="p"></div><script>
var player, ready=false, cued=null;
function send(o){ (window.ReactNativeWebView||window.parent).postMessage(JSON.stringify(o),'*'); }
var s=document.createElement('script'); s.src=${JSON.stringify(apiSrc)}; document.head.appendChild(s);
// Состояния YouTube: -1 не начато, 0 конец, 1 играет, 2 пауза, 3 подгрузка, 5 готово к старту.
var STATES={'-1':'idle','0':'ended','1':'playing','2':'paused','3':'buffering','5':'idle'};
function onYouTubeIframeAPIReady(){
  player=new YT.Player('p',{videoId:'${id}',playerVars:{controls:0,playsinline:1,rel:0,modestbranding:1,disablekb:1,fs:0,iv_load_policy:3},
    events:{onReady:function(){ready=true;tick();},onStateChange:function(){tick();},onError:function(e){send({type:'error',code:e&&e.data});}}});
  setInterval(tick,500);
}
function tick(){ if(!ready||!player||!player.getCurrentTime) return;
  var st=player.getPlayerState(); if(st!==-1&&st!==5) cued=null;
  send({type:'sample',time:cued!==null?cued:(player.getCurrentTime()||0),duration:player.getDuration()||null,state:STATES[String(st)]||'idle'}); }
window.cmd=function(c,a){ if(!ready) return;
  if(c==='play')player.playVideo(); if(c==='pause')player.pauseVideo(); if(c==='seek'){
    // Ещё не запущенный плеер seekTo сам запускает — вместо этого готовим старт с нужной секунды.
    var st=player.getPlayerState();
    if(st===-1||st===5){ cued=a; player.cueVideoById({videoId:'${id}',startSeconds:a}); } else player.seekTo(a,true);
  }
  setTimeout(tick,0); };
window.addEventListener('message',function(e){ try{var m=typeof e.data==='string'?JSON.parse(e.data):e.data; if(m&&m.cmd) window.cmd(m.cmd,m.arg);}catch(_){} });
</script></body></html>`;
}
