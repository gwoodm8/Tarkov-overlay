// Screen scan: takes an ordinary screenshot of one monitor (the same way OBS
// or Discord screen share does) and reads the text on it with Tesseract OCR,
// locally. It does not touch the game's process, memory or files.
const { desktopCapturer, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { createWorker } = require('tesseract.js');

let workerPromise = null;

// The language data ships with the app, so scanning needs no internet.
function langPath() {
  const dir = path.join(path.dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int');
  return dir.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
}

function getWorker() {
  if (!workerPromise) {
    workerPromise = createWorker('eng', 1, {
      langPath: langPath(),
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
function prepareForOcr(img) {
  let { width } = img.getSize();
  const scale = width <= 2560 ? 2 : 1;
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

module.exports = { scanScreen, shutdownOcr, ocrImageFile };
