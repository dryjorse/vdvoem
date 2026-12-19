// Подмена YouTube IFrame API поверх <video>: те же методы и коды состояний.
// После seekTo во время воспроизведения 0,8 с «подгрузки» (состояние 3), как у настоящего YouTube.
(function(){
  window.__yt = { seeks: 0, plays: 0, pauses: 0 };
  function Player(id, opts){
    var el=document.getElementById(id), v=document.createElement('video');
    v.src=window.__clip||'/media/clip.mp4'; v.playsInline=true; v.muted=true; v.preload='auto';
    v.style.cssText='width:100%;height:100%'; el.appendChild(v); window.__video=v;
    // Как настоящий YouTube: касание по видео ставит/снимает паузу у себя.
    document.addEventListener('click',function(){ if(v.paused) v.play(); else v.pause(); });
    var self=this, started=false, buffering=false, cued=false;
    this.state=-1;
    function set(s){ if(self.state!==s){ self.state=s; opts.events&&opts.events.onStateChange&&opts.events.onStateChange({data:s}); } }
    v.addEventListener('playing',function(){ started=true; if(!buffering) set(1); });
    v.addEventListener('pause',function(){ if(!buffering) set(v.ended?0:2); });
    v.addEventListener('waiting',function(){ set(3); });
    v.addEventListener('ended',function(){ set(0); });
    v.addEventListener('loadedmetadata',function(){ opts.events&&opts.events.onReady&&opts.events.onReady({target:self}); });
    this.playVideo=function(){ __yt.plays++; cued=false; if(buffering) return; v.play().catch(function(e){console.log('play failed',e.message)}); };
    this.pauseVideo=function(){ __yt.pauses++; v.pause(); };
    this.seekTo=function(t){ __yt.seeks++; var wasPlaying=!v.paused; v.currentTime=t;
      if(wasPlaying){ buffering=true; v.pause(); set(3); setTimeout(function(){ buffering=false; v.play(); },window.__seekBufferMs||800); } };
    this.cueVideoById=function(o){ v.currentTime=o.startSeconds||0; cued=true; set(5); };
    this.getCurrentTime=function(){ return v.currentTime; };
    this.getDuration=function(){ return v.duration||0; };
    this.getPlayerState=function(){ return self.state; };
  }
  window.YT={Player:Player};
  setTimeout(function(){ window.onYouTubeIframeAPIReady&&window.onYouTubeIframeAPIReady(); },0);
})();
