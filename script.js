// --- DOM Element References ---
const fileInput = document.getElementById('fileInput');
const rendererSelect = document.getElementById('rendererSelect');
const lottieContainer = document.getElementById('lottie');
const zoomSlider = document.getElementById('zoom');
const resetBtn = document.getElementById('resetBtn');
const playBtn = document.getElementById('playBtn');
const pauseBtn = document.getElementById('pauseBtn');
const stopBtn = document.getElementById('stopBtn');
const seekBar = document.getElementById('seekBar');
const frameInfo = document.getElementById('frameInfo');
const infoBtn = document.getElementById('infoBtn');
const infoBox = document.getElementById('infoBox');
const bgColorPicker = document.getElementById('bgColorPicker');
const container = document.getElementById('container');
const exportBtn = document.getElementById('exportBtn');
const progressModal = document.getElementById('progressModal');
const progressBar = document.getElementById('progressBar');
const progressText = document.getElementById('progressText');
const cancelBtn = document.getElementById('cancelBtn');
const colorHexDisplay = document.getElementById('color-hex-display');
const quickColorsContainer = document.getElementById('quick-colors');
const themeToggle = document.getElementById('theme-toggle');

// --- Global State Variables ---
let scale = 1;
let offset = { x: 0, y: 0 };
let anim = null;
let animationData = null;
let fileSizeMB = 0;
let isDraggingSeek = false;
let isConversionCancelled = false;
let isDragging = false;
let start = { x: 0, y: 0 };

const quickColors = [
  '#FFFFFF', '#F0F0F0', '#1A1A1A', '#333333', 
  '#FF5B5B', '#4CAF50', '#2196F3', '#FFC107'
];

// --- FFmpeg Initialization ---
const { createFFmpeg, fetchFile } = FFmpeg;
const ffmpeg = createFFmpeg({
  log: true,
  corePath: 'https://unpkg.com/@ffmpeg/core@0.11.0/dist/ffmpeg-core.js',
});

// --- Core Functions ---
function updateBackgroundColor(color) {
  const upperCaseColor = color.toUpperCase();
  container.style.backgroundColor = upperCaseColor;
  bgColorPicker.value = upperCaseColor;
  colorHexDisplay.textContent = upperCaseColor;
}

function createQuickColorSwatches() {
  quickColors.forEach(color => {
    const swatch = document.createElement('div');
    swatch.classList.add('color-swatch');
    swatch.style.backgroundColor = color;
    swatch.dataset.color = color;
    quickColorsContainer.appendChild(swatch);
  });
}

function applyTheme(theme) {
  if (theme === 'dark') {
    document.documentElement.classList.add('dark-theme');
    themeToggle.checked = true;
  } else {
    document.documentElement.classList.remove('dark-theme');
    themeToggle.checked = false;
  }
}

function applyTransform() {
  lottieContainer.style.transform = `translate(-50%, -50%) scale(${scale}) translate(${offset.x}px, ${offset.y}px)`;
}

function updateFrameDisplay() {
  if (anim && !isDraggingSeek) {
    const total = Math.round(anim.totalFrames);
    const current = Math.round(anim.currentFrame);
    frameInfo.textContent = `Кадр: ${current} / ${total}`;
    seekBar.max = total;
    seekBar.value = current;
  }
}

function updateLoop() {
  updateFrameDisplay();
  requestAnimationFrame(updateLoop);
}

function loadAnimation() {
    if (!animationData) return;
    if (anim) anim.destroy();

    const selectedRenderer = rendererSelect.value;
    anim = lottie.loadAnimation({
        container: lottieContainer,
        renderer: selectedRenderer,
        loop: true,
        autoplay: true,
        animationData,
    });
    
    scale = 1;
    offset = { x: 0, y: 0 };
    zoomSlider.value = 1;
    applyTransform();
    updateBackgroundColor(bgColorPicker.value); 
}

function showProgress(ratio, text) {
    const percentage = (ratio * 100).toFixed(1);
    progressBar.style.width = `${percentage}%`;
    progressText.textContent = text || `${percentage}%`;
}

function handleCancelConversion() {
    isConversionCancelled = true;
    console.log("Запит на скасування конвертації...");
}

async function convertToMp4() {
  if (!animationData) {
    alert("Будь ласка, спочатку завантажте JSON-файл анімації.");
    return;
  }

  isConversionCancelled = false;
  progressModal.classList.remove('modal-hidden');
  progressBar.classList.add('progress-bar-animated');
  showProgress(0, "Підготовка...");

  const tempContainer = document.createElement('div');
  const { w, h, fr, op } = animationData;
  const totalFrames = op;
  
  tempContainer.style.width = `${w}px`;
  tempContainer.style.height = `${h}px`;
  tempContainer.style.position = 'absolute';
  tempContainer.style.left = '-9999px';
  tempContainer.style.top = '-9999px';
  document.body.appendChild(tempContainer);

  const exportAnim = lottie.loadAnimation({
    container: tempContainer,
    renderer: 'canvas',
    autoplay: false,
    loop: false,
    animationData,
  });

  await new Promise(resolve => exportAnim.addEventListener('DOMLoaded', resolve));
  
  if (!ffmpeg.isLoaded()) {
    await ffmpeg.load();
  }

  let i = 0;
  try {
    for (i = 0; i < totalFrames; i++) {
        if (isConversionCancelled) {
            console.log("Процес захоплення кадрів перервано.");
            break;
        }

        exportAnim.goToAndStop(i, true);
        const canvas = tempContainer.querySelector('canvas');

        if (!canvas || canvas.width === 0 || canvas.height === 0) {
            throw new Error(`Помилка: Canvas для кадру ${i} не має розмірів.`);
        }

        const frameCanvas = document.createElement('canvas');
        frameCanvas.width = w;
        frameCanvas.height = h;
        const frameCtx = frameCanvas.getContext('2d');
        frameCtx.fillStyle = bgColorPicker.value;
        frameCtx.fillRect(0, 0, w, h);
        frameCtx.drawImage(canvas, 0, 0);

        const frameName = `frame-${String(i).padStart(5, '0')}.png`;
        const dataUrl = frameCanvas.toDataURL('image/png');
        ffmpeg.FS('writeFile', frameName, await fetchFile(dataUrl));
        
        await new Promise(resolve => setTimeout(resolve, 0));
        showProgress(i / totalFrames, `Обробка кадрів: ${i + 1}/${totalFrames}`);
    }

    if (!isConversionCancelled) {
        showProgress(1, 'Кодування відео...');
        await ffmpeg.run(
            '-framerate', String(fr),
            '-i', 'frame-%05d.png',
            '-c:v', 'libx264',
            '-pix_fmt', 'yuv420p',
            '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
            'output.mp4'
        );

        const data = ffmpeg.FS('readFile', 'output.mp4');
        const blob = new Blob([data.buffer], { type: 'video/mp4' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'animation.mp4';
        a.click();
        URL.revokeObjectURL(url);
        ffmpeg.FS('unlink', 'output.mp4');
    }
  } catch (error) {
    console.error("Сталася помилка під час конвертації:", error);
    alert("Сталася помилка. Деталі в консолі розробника.");
  } finally {
    document.body.removeChild(tempContainer);
    console.log(`Очищення ${i} тимчасових файлів...`);
    for (let j = 0; j < i; j++) {
        try {
            ffmpeg.FS('unlink', `frame-${String(j).padStart(5, '0')}.png`);
        } catch (e) {}
    }
    progressModal.classList.add('modal-hidden');
    progressBar.classList.remove('progress-bar-animated');
    exportAnim.destroy();
  }
}

// --- Event Listeners ---
zoomSlider.addEventListener('input', () => {
  scale = parseFloat(zoomSlider.value);
  applyTransform();
});

resetBtn.addEventListener('click', () => {
  scale = 1;
  offset = { x: 0, y: 0 };
  zoomSlider.value = 1;
  applyTransform();
});

playBtn.addEventListener('click', () => anim?.play());
pauseBtn.addEventListener('click', () => anim?.pause());
stopBtn.addEventListener('click', () => {
  if (anim) {
    anim.stop();
    updateFrameDisplay();
  }
});

seekBar.addEventListener('input', () => {
  if (anim) {
    const frame = parseInt(seekBar.value);
    anim.goToAndStop(frame, true);
    const total = Math.round(anim.totalFrames);
    frameInfo.textContent = `Кадр: ${frame} / ${total}`;
  }
});

seekBar.addEventListener('mousedown', () => { isDraggingSeek = true; if (anim) anim.pause(); });
seekBar.addEventListener('mouseup', () => { isDraggingSeek = false; });

lottieContainer.addEventListener('mousedown', (e) => {
  isDragging = true;
  lottieContainer.style.cursor = 'grabbing';
  start.x = e.clientX;
  start.y = e.clientY;
});

document.addEventListener('mouseup', () => {
  isDragging = false;
  lottieContainer.style.cursor = 'grab';
});

document.addEventListener('mousemove', (e) => {
  if (isDragging) {
    const dx = (e.clientX - start.x) / scale;
    const dy = (e.clientY - start.y) / scale;
    offset.x += dx;
    offset.y += dy;
    start.x = e.clientX;
    start.y = e.clientY;
    applyTransform();
  }
});

fileInput.addEventListener('change', (event) => {
  const file = event.target.files[0];
  if (!file) return;
  fileSizeMB = (file.size / 1024 / 1024).toFixed(2);
  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      animationData = JSON.parse(e.target.result);
      loadAnimation();
    } catch (err) {
      alert("Помилка завантаження JSON: " + err.message);
    }
  };
  reader.readAsText(file);
});

rendererSelect.addEventListener('change', () => {
    if(animationData) {
        loadAnimation();
    }
});

infoBtn.addEventListener('click', (event) => {
  event.stopPropagation();
  if (!animationData) return;
  if (infoBox.style.display === 'block') {
    infoBox.style.display = 'none';
    return;
  }
  const { w, h, fr, op } = animationData;
  const duration = (op / fr).toFixed(2);
  infoBox.innerHTML = `
    <p><strong>Розмір файлу:</strong> ${fileSizeMB} MB</p>
    <p><strong>Розміри анімації:</strong> ${w || '?'} × ${h || '?'}px</p>
    <p><strong>Частота кадрів:</strong> ${fr || '?'} fps</p>
    <p><strong>Тривалість:</strong> ${duration || '?'} сек</p>
  `;
  infoBox.style.display = 'block';
});

document.addEventListener('click', (event) => {
  if (infoBox.style.display === 'block' && !infoBox.contains(event.target) && event.target !== infoBtn) {
    infoBox.style.display = 'none';
  }
});

quickColorsContainer.addEventListener('click', (e) => {
  if (e.target.classList.contains('color-swatch')) {
    updateBackgroundColor(e.target.dataset.color);
  }
});

bgColorPicker.addEventListener('input', (e) => {
  updateBackgroundColor(e.target.value);
});

themeToggle.addEventListener('change', (e) => {
  const newTheme = e.target.checked ? 'dark' : 'light';
  localStorage.setItem('theme', newTheme);
  applyTheme(newTheme);
});

cancelBtn.addEventListener('click', handleCancelConversion);
progressModal.addEventListener('click', (e) => {
    if (e.target === progressModal) {
        handleCancelConversion();
    }
});

exportBtn.addEventListener('click', convertToMp4);

document.addEventListener('DOMContentLoaded', () => {
  createQuickColorSwatches();
  updateBackgroundColor(bgColorPicker.value);
  const savedTheme = localStorage.getItem('theme') || 'light';
  applyTheme(savedTheme);
});

updateLoop();