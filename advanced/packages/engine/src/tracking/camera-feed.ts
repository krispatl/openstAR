/** getUserMedia camera feed in a cover-fitted <video>, mounted in the tracker background layer. */
export class CameraFeed {
  video: HTMLVideoElement;
  stream: MediaStream | null = null;

  constructor(
    private parent: HTMLElement,
    private facingMode: 'environment' | 'user' = 'environment',
  ) {
    const v = document.createElement('video');
    v.setAttribute('autoplay', '');
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.muted = true;
    v.playsInline = true;
    v.className = 'tether-camera';
    Object.assign(v.style, { position: 'absolute', top: '0', left: '0', objectFit: 'cover' });
    if (facingMode === 'user') v.style.transform = 'scaleX(-1)';
    this.video = v;
  }

  async start(): Promise<HTMLVideoElement> {
    if (!window.isSecureContext) throw new Error('Camera needs HTTPS (or localhost).');
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser has no camera access (getUserMedia).');
    this.parent.appendChild(this.video);
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: this.facingMode },
    });
    const v = this.video;
    v.srcObject = this.stream;
    await new Promise<void>((res, rej) => {
      const done = () => {
        v.removeEventListener('loadedmetadata', done);
        res();
      };
      if (v.readyState >= 1) res();
      else v.addEventListener('loadedmetadata', done);
      setTimeout(() => rej(new Error('Camera did not start (timeout).')), 15000);
    });
    await v.play().catch(() => {});
    v.width = v.videoWidth;
    v.height = v.videoHeight;
    return v;
  }

  /** cover-fit the video in a box; returns displayed video size in css px */
  fit(width: number, height: number): { vw: number; vh: number } {
    const v = this.video;
    if (!v.videoWidth) return { vw: width, vh: height };
    const videoRatio = v.videoWidth / v.videoHeight;
    const boxRatio = width / height;
    let vw: number, vh: number;
    if (videoRatio > boxRatio) {
      vh = height;
      vw = vh * videoRatio;
    } else {
      vw = width;
      vh = vw / videoRatio;
    }
    Object.assign(v.style, {
      width: `${vw}px`,
      height: `${vh}px`,
      top: `${-(vh - height) / 2}px`,
      left: `${-(vw - width) / 2}px`,
    });
    return { vw, vh };
  }

  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.video.remove();
  }
}
