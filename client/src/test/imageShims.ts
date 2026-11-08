// Opt-in jsdom shims for the handful of tests that exercise BUG-002's image
// pipeline (crop modal, canvas compression, react-easy-crop's own layout
// math). jsdom decodes no image formats, so <img>.onload never fires,
// naturalWidth/Height stay 0, canvas.getContext returns null, and every
// element lays out at 0×0 — real-world code (and the tests that drive it)
// would otherwise hang or stay permanently disabled. install() patches just
// enough of that to make the pipeline run for real; uninstall() restores the
// original descriptors so other tests keep jsdom's real (missing) behaviour.
//
//   beforeEach(() => installImageShims());
//   afterEach(() => uninstallImageShims());

let installed = false;
let realSrcDescriptor: PropertyDescriptor | undefined;
let realGetBoundingClientRect: typeof Element.prototype.getBoundingClientRect;
let realGetContext: typeof HTMLCanvasElement.prototype.getContext;
let realToBlob: typeof HTMLCanvasElement.prototype.toBlob;

export function installImageShims(): void {
  if (installed) return;
  installed = true;

  realSrcDescriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
  Object.defineProperty(HTMLImageElement.prototype, "src", {
    configurable: true,
    get() {
      return realSrcDescriptor?.get?.call(this) ?? "";
    },
    set(value: string) {
      realSrcDescriptor?.set?.call(this, value);
      for (const prop of ["width", "height", "naturalWidth", "naturalHeight", "offsetWidth", "offsetHeight"]) {
        Object.defineProperty(this, prop, { value: 100, configurable: true });
      }
      Object.defineProperty(this, "complete", { value: true, configurable: true });
      // React's onLoad listens via addEventListener, not the onload property.
      queueMicrotask(() => this.dispatchEvent(new Event("load")));
    },
  });

  realGetBoundingClientRect = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
    return { x: 0, y: 0, width: 100, height: 100, top: 0, left: 0, right: 100, bottom: 100, toJSON() {} };
  };

  realGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function getContext() {
    return { drawImage() {} } as unknown as CanvasRenderingContext2D;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;

  realToBlob = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function toBlob(callback: BlobCallback, type?: string) {
    callback(new Blob([new Uint8Array(100)], { type: type ?? "image/png" }));
  };
}

export function uninstallImageShims(): void {
  if (!installed) return;
  installed = false;

  if (realSrcDescriptor) Object.defineProperty(HTMLImageElement.prototype, "src", realSrcDescriptor);
  Element.prototype.getBoundingClientRect = realGetBoundingClientRect;
  HTMLCanvasElement.prototype.getContext = realGetContext;
  HTMLCanvasElement.prototype.toBlob = realToBlob;
}
