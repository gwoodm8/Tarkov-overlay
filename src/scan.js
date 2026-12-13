// Screen scan: takes an ordinary screenshot of one monitor (the same way OBS
// or Discord screen share does) and reads the text on it with Tesseract OCR,
// locally. It does not touch the game's process, memory or files.
const { desktopCapturer, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { createWorker } = require('tesseract.js');

let workerPromise = null;

// In the installed app, code is packed into app.asar, but the OCR worker
// thread loads its files straight from disk. Those packages are unpacked next
// to it (see "asarUnpack" in package.json); point at that copy.
function unpacked(p) {
  return p.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
}

// The language data ships with the app, so scanning needs no internet.
function langPath() {
  return unpacked(path.join(path.dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int'));
}

function workerPath() {
  return unpacked(path.join(path.dirname(require.resolve('tesseract.js/package.json')), 'src', 'worker-script', 'node', 'index.js'));
}

function getWorker() {
  if (!workerPromise) {
    workerPromise = createWorker('eng', 1, {
      langPath: langPath(),
      workerPath: workerPath(),
      gzip: true,
      cacheMethod: 'none',
    }).catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

async function captureDisplay(display) {
  const size = {
    width: Math.round(display.size.width * display.scaleFactor),
    height: Math.round(display.size.height * display.scaleFactor),
  };
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
  if (!sources.length) throw new Error('No screen available to capture');
  const source = sources.find((s) => String(s.display_id) === String(display.id)) || sources[0];
  const img = source.thumbnail;
  if (img.isEmpty()) throw new Error('The screenshot came back empty');
  return img;
}

// Tarkov draws light text on a dark background; OCR reads dark text on white
// best. Enlarge small text, then make it greyscale, inverted, with more contrast.
function prepareForOcr(img, forceScale) {
  let { width } = img.getSize();
  const scale = forceScale || (width <= 2560 ? 2 : 1);
  if (scale !== 1) img = img.resize({ width: width * scale, quality: 'best' });
  const size = img.getSize();
  const px = img.toBitmap(); // BGRA
  for (let i = 0; i < px.length; i += 4) {
    const grey = 0.114 * px[i] + 0.587 * px[i + 1] + 0.299 * px[i + 2];
    let v = 255 - grey;
    v = (v - 70) * 1.5 + 70; // stretch contrast around the background level
    v = v < 0 ? 0 : v > 255 ? 255 : v;
    px[i] = px[i + 1] = px[i + 2] = v;
    px[i + 3] = 255;
  }
  return nativeImage.createFromBitmap(px, size).toPNG();
}

async function scanScreen(display, opts = {}) {
  const started = Date.now();
  const shot = await captureDisplay(display);
  const png = prepareForOcr(shot);
  if (opts.saveDebugTo) {
    fs.writeFileSync(path.join(opts.saveDebugTo, 'last-scan-raw.png'), shot.toPNG());
    fs.writeFileSync(path.join(opts.saveDebugTo, 'last-scan-ocr.png'), png);
  }
  const worker = await getWorker();
  const { data } = await worker.recognize(png);
  return { text: data.text || '', ms: Date.now() - started };
}

// Price check: reads the item tooltip next to the mouse. Only a box around
// the cursor is read (the tooltip shows just beside it), which is faster and
// avoids picking up other text on the screen.
const TOOLTIP_BOX = { left: 260, right: 640, up: 140, down: 140 }; // in screen points

function tooltipRect(display, point) {
  const sf = display.scaleFactor;
  const x = (point.x - display.bounds.x) * sf;
  const y = (point.y - display.bounds.y) * sf;
  const W = Math.round(display.size.width * sf);
  const H = Math.round(display.size.height * sf);
  const left = Math.max(0, Math.round(x - TOOLTIP_BOX.left * sf));
  const top = Math.max(0, Math.round(y - TOOLTIP_BOX.up * sf));
  const right = Math.min(W, Math.round(x + TOOLTIP_BOX.right * sf));
  const bottom = Math.min(H, Math.round(y + TOOLTIP_BOX.down * sf));
  return { x: left, y: top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) };
}

// The same box in screen points, to check whether the overlay covers it.
function tooltipBoundsDip(point) {
  return { x: point.x - TOOLTIP_BOX.left, y: point.y - TOOLTIP_BOX.up, width: TOOLTIP_BOX.left + TOOLTIP_BOX.right, height: TOOLTIP_BOX.up + TOOLTIP_BOX.down };
}

async function scanAroundCursor(display, point, opts = {}) {
  const started = Date.now();
  const shot = await captureDisplay(display);
  const crop = shot.crop(tooltipRect(display, point));
  // Small text: enlarge more than for the full-screen scan.
  const big = crop.resize({ width: crop.getSize().width * 3, quality: 'best' });
  const png = prepareForOcr(big, 1);
  if (opts.saveDebugTo) {
    fs.writeFileSync(path.join(opts.saveDebugTo, 'last-price-raw.png'), crop.toPNG());
    fs.writeFileSync(path.join(opts.saveDebugTo, 'last-price-ocr.png'), png);
  }
  const worker = await getWorker();
  const { data } = await worker.recognize(png);
  return { text: data.text || '', ms: Date.now() - started };
}

function shutdownOcr() {
  if (workerPromise) workerPromise.then((w) => w.terminate()).catch(() => {});
  workerPromise = null;
}

// Exported for tests: OCR on an image file without capturing the screen.
async function ocrImageFile(file) {
  const png = prepareForOcr(nativeImage.createFromPath(file));
  const worker = await getWorker();
  const { data } = await worker.recognize(png);
  return data.text || '';
}

module.exports = { scanScreen, scanAroundCursor, tooltipBoundsDip, shutdownOcr, ocrImageFile };
