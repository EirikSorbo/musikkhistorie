// ============================================================================
//  FALSK YOUTUBE FOR NETTLESERTESTENE (v7.61, før i lytteeksempler.spec.mjs)
// ----------------------------------------------------------------------------
//  En liten etterligning av iframe-API-et (YT.Player med onReady,
//  onStateChange, playVideo og resten spilleren bruker), og en tom side i
//  stedet for innbyggingen. Ingen trafikk går til YouTube.
// ============================================================================

// Etterligningen av YouTubes iframe-API. window.__yt logger spillerne som
// lages, startes og fjernes, og videoene som lastes i samme spiller.
const FALSK_YT = `(() => {
  window.__yt = { laget: [], spilt: [], fjernet: [], lastet: [], sperret: [], naa: null };
  const idFra = (el) => { try { return new URL(el.src).pathname.split("/").pop(); } catch (e) { return null; } };
  class Player {
    constructor(el, o) {
      this.el = typeof el === "string" ? document.getElementById(el) : el;
      this.ev = (o && o.events) || {};
      this.state = -1; this.t0 = null; this.vol = 100; this.muted = false; this.dead = false;
      this.id = idFra(this.el);
      try { this.tid = Number(new URL(this.el.src).searchParams.get("start")) || 0; } catch (e) { this.tid = 0; }
      window.__yt.laget.push(this.id);
      window.__yt.naa = this;
      setTimeout(() => { if (!this.dead && this.ev.onReady) this.ev.onReady({ target: this }); }, 40);
    }
    _sett(s) { this.state = s; setTimeout(() => { if (!this.dead && this.ev.onStateChange) this.ev.onStateChange({ data: s, target: this }); }, 0); }
    playVideo() {
      if (this.dead) return;
      window.__yt.spilt.push(this.id);
      this.t0 = performance.now();
      this._sett(3);
      setTimeout(() => { if (!this.dead && this.state === 3) this._sett(1); }, 60);
    }
    // Som YouTube: den gamle videoen kan melde «slutt» en gang til mens neste
    // lastes, og «videoen kan ikke bygges inn» (101) kommer i stedet for avspilling.
    loadVideoById({ videoId, startSeconds }) {
      const forrige = this.id;
      this._sett(0);
      this.id = videoId; this.tid = startSeconds || 0;
      window.__yt.lastet.push([videoId, this.tid, forrige]);
      if (window.__yt.sperret.includes(videoId)) { this.state = -1; setTimeout(() => this.ev.onError && this.ev.onError({ data: 101, target: this }), 40); return; }
      setTimeout(() => this.playVideo(), 40);
    }
    pauseVideo() { if (this.state === 1 || this.state === 3) { this.tid = this.getCurrentTime(); this.t0 = null; this._sett(2); } }
    getPlayerState() { return this.state; }
    getCurrentTime() { return this.tid + (this.state === 1 && this.t0 ? (performance.now() - this.t0) / 1000 : 0); }
    getDuration() { return 600; }
    seekTo(s) { this.tid = s; if (this.t0) this.t0 = performance.now(); }
    getVolume() { return this.vol; }
    setVolume(v) { this.vol = v; }
    mute() { this.muted = true; }
    unMute() { this.muted = false; }
    isMuted() { return this.muted; }
    getVideoData() { return { video_id: this.id }; }
    destroy() { this.dead = true; window.__yt.fjernet.push(this.id); }
  }
  // Videoen som spiller nå, er slutt.
  window.__yt.slutt = () => window.__yt.naa._sett(0);
  window.YT = { Player };
  setTimeout(() => { if (window.onYouTubeIframeAPIReady) window.onYouTubeIframeAPIReady(); }, 0);
})();`;

export async function falskYouTube(context) {
  await context.route("https://www.youtube.com/iframe_api", (r) => r.fulfill({ contentType: "text/javascript", body: FALSK_YT }));
  await context.route("https://www.youtube-nocookie.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><body style='background:#000'></body>" }));
}
