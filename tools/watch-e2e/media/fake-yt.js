// Подмена YouTube IFrame API поверх <video>: те же методы и коды состояний.
// Причуды повторяют настоящий YouTube (замерено в мобильном режиме 2026-12-20):
// - после seekTo во время воспроизведения «подгрузка» (состояние 3) на __seekBufferMs;
// - loadVideoById({startSeconds}) запускает с этой секунды через __loadMs подгрузки;
// - cueVideoById и сразу playVideo: playVideo теряется, плеер остаётся «готов к старту» (5);
// - seekTo у ещё не запущенного плеера запускает видео;
// - касание по самому плееру ставит/снимает паузу только у себя (если касание до него дошло);
// - скорость любая от 0.25 до 2 шагами 0.05.
(function(){
  window.__yt = { seeks: 0, plays: 0, pauses: 0, loads: 0, rates: 0, taps: 0 };
  function Player(id, opts){
    var el=document.getElementById(id), v=document.createElement('video');
    v.src=window.__clip||'/media/clip.mp4'; v.playsInline=true; v.muted=false; v.preload='auto';
    v.style.cssText='width:100%;height:100%'; el.appendChild(v); window.__video=v;
    // Слушаем только сам плеер, как у настоящего YouTube в iframe: щит поверх должен это перехватить.
    v.addEventListener('click',function(){ __yt.taps++; if(v.paused) v.play(); else v.pause(); });
    var self=this, started=false, buffering=false, cuedAt=0, loadTimer=null;
    this.state=-1;
    function set(s){ if(self.state!==s){ self.state=s; opts.events&&opts.events.onStateChange&&opts.events.onStateChange({data:s}); } }
    v.addEventListener('playing',function(){ started=true; if(!buffering) set(1); });
    v.addEventListener('pause',function(){ if(!buffering && started) set(v.ended?0:2); });
    v.addEventListener('waiting',function(){ if(started) set(3); });
    v.addEventListener('ended',function(){ set(0); });
    v.addEventListener('loadedmetadata',function(){ setTimeout(function(){ set(5); opts.events&&opts.events.onReady&&opts.events.onReady({target:self}); }, window.__readyMs||300); });
    function startFrom(t, ms){ buffering=true; set(-1); setTimeout(function(){ set(3); },30);
      clearTimeout(loadTimer); loadTimer=setTimeout(function(){ v.currentTime=t; buffering=false; v.play().catch(function(e){console.log('play failed',e.message)}); }, ms); }
    this.playVideo=function(){ __yt.plays++;
      if(self.state===5 && self.__cuedJustNow && Date.now()-self.__cuedJustNow<150) return; // теряется, как у YouTube
      if(buffering) return;
      if(!started){ startFrom(cuedAt, window.__loadMs||600); return; }
      v.play().catch(function(e){console.log('play failed',e.message)}); };
    this.pauseVideo=function(){ __yt.pauses++; if(!started){ clearTimeout(loadTimer); buffering=false; set(5); return; } v.pause(); };
    this.seekTo=function(t){ __yt.seeks++;
      if(!started){ startFrom(t, window.__loadMs||600); return; } // у не запущенного seekTo запускает видео
      var wasPlaying=!v.paused||buffering; v.currentTime=t;
      if(wasPlaying){ buffering=true; v.pause(); set(3); clearTimeout(loadTimer); loadTimer=setTimeout(function(){ buffering=false; v.play(); },window.__seekBufferMs||800); } };
    this.cueVideoById=function(o){ clearTimeout(loadTimer); buffering=false; started=false; v.pause(); cuedAt=o.startSeconds||0; v.currentTime=cuedAt; set(-1); set(5); self.__cuedJustNow=Date.now(); };
    this.loadVideoById=function(o){ __yt.loads++; started=false; startFrom(o.startSeconds||0, window.__loadMs||600); };
    this.setPlaybackRate=function(r){ __yt.rates++; v.playbackRate=Math.max(0.25,Math.min(2,Math.round(r*20)/20)); };
    this.getPlaybackRate=function(){ return v.playbackRate; };
    this.getCurrentTime=function(){ return v.currentTime; };
    this.getDuration=function(){ return v.duration||0; };
    this.getPlayerState=function(){ return self.state; };
    this.isMuted=function(){ return v.muted; }; this.mute=function(){ v.muted=true; }; this.unMute=function(){ v.muted=false; }; this.setVolume=function(){};
  }
  window.YT={Player:Player};
  setTimeout(function(){ window.onYouTubeIframeAPIReady&&window.onYouTubeIframeAPIReady(); },0);
})();
