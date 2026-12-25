export type YTPlayer = {
  cueVideoById(id: string): void;
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  destroy(): void;
  getCurrentTime(): number;
  getDuration(): number;
  setVolume(volume: number): void;
};
type YTEvent = { target: YTPlayer; data: number };
type YTNamespace = {
  Player: new (
    target: HTMLElement,
    options: {
      width?: string;
      height?: string;
      playerVars?: Record<string, string | number>;
      events: {
        onReady: (e: YTEvent) => void;
        onStateChange: (e: YTEvent) => void;
        onError: (e: YTEvent) => void;
        onAutoplayBlocked: () => void;
      };
    },
  ) => YTPlayer;
};
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}
let pending: Promise<YTNamespace> | null = null;
export function loadYouTube(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (pending) return pending;
  pending = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const previous = window.onYouTubeIframeAPIReady;
    let timer: number;
    const fail = () => {
      window.clearTimeout(timer);
      script.remove();
      window.onYouTubeIframeAPIReady = previous;
      pending = null;
      reject(new Error("Não foi possível conectar ao player."));
    };
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timer);
      window.onYouTubeIframeAPIReady = previous;
      if (window.YT?.Player) resolve(window.YT);
      else fail();
    };
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = fail;
    timer = window.setTimeout(fail, 15000);
    document.head.appendChild(script);
  });
  return pending;
}
