/** Страница с YouTube IFrame API. Общается с приложением через postMessage. */
export function youtubeHtml(videoId: string): string {
  const id = videoId.replace(/[^\w-]/g, '');
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#p{position:absolute;inset:0;width:100%;height:100%}</style></head>
<body><div id="p"></div><script>
var player;
function send(o){ (window.ReactNativeWebView||window.parent).postMessage(JSON.stringify(o),'*'); }
var s=document.createElement('script'); s.src='https://www.youtube.com/iframe_api'; document.head.appendChild(s);
function onYouTubeIframeAPIReady(){
  player=new YT.Player('p',{videoId:'${id}',playerVars:{controls:0,playsinline:1,rel:0,modestbranding:1,disablekb:1,fs:0,iv_load_policy:3},
    events:{onReady:function(){send({type:'ready'});},onStateChange:function(){tick();}}});
  setInterval(tick,500);
}
function tick(){ if(!player||!player.getCurrentTime) return;
  send({type:'progress',time:player.getCurrentTime(),duration:player.getDuration()||null,playing:player.getPlayerState()===1}); }
window.cmd=function(c,a){ if(!player) return; if(c==='play')player.playVideo(); if(c==='pause')player.pauseVideo(); if(c==='seek')player.seekTo(a,true); };
window.addEventListener('message',function(e){ try{var m=JSON.parse(e.data); if(m&&m.cmd) window.cmd(m.cmd,m.arg);}catch(_){} });
</script></body></html>`;
}
