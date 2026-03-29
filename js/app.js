(function () {
  'use strict';

  var MAX_FILE_SIZE = 100 * 1024 * 1024; // 100 MB

  var state = {
    file: null,
    fileName: '',
    unlockedBlob: null,
    pdfDoc: null,
    currentPage: 1,
    totalPages: 0,
    isProcessing: false,
    loadId: 0,
  };

  var $ = function (sel) {
    return document.querySelector(sel);
  };

  var uploadArea = $('#upload-area');
  var fileInput = $('#file-input');
  var fileInfo = $('#file-info');
  var fileNameEl = $('#file-name');
  var fileSizeEl = $('#file-size');
  var removeFileBtn = $('#remove-file');
  var passwordSection = $('#password-section');
  var passwordInput = $('#password-input');
  var unlockBtn = $('#unlock-btn');
  var errorMessage = $('#error-message');
  var infoMessage = $('#info-message');
  var successSection = $('#success-section');
  var downloadBtn = $('#download-btn');
  var filenameInput = $('#filename-input');
  var previewSection = $('#preview-section');
  var previewCanvas = $('#preview-canvas');
  var prevPageBtn = $('#prev-page');
  var nextPageBtn = $('#next-page');
  var pageInfo = $('#page-info');
  var resetBtn = $('#reset-btn');

  async function init() {
    await window.i18n.init();
    setupEvents();
  }

  function setupEvents() {
    document.querySelectorAll('.lang-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        window.i18n.setLang(btn.dataset.lang);
      });
    });

    uploadArea.addEventListener('dragover', function (e) {
      e.preventDefault();
      uploadArea.classList.add('drag-over');
    });
    uploadArea.addEventListener('dragleave', function () {
      uploadArea.classList.remove('drag-over');
    });
    uploadArea.addEventListener('drop', function (e) {
      e.preventDefault();
      uploadArea.classList.remove('drag-over');
      if (e.dataTransfer.files.length > 0) handleFile(e.dataTransfer.files[0]);
    });

    uploadArea.addEventListener('click', function () {
      fileInput.click();
    });
    fileInput.addEventListener('change', function (e) {
      if (e.target.files.length > 0) handleFile(e.target.files[0]);
    });

    removeFileBtn.addEventListener('click', resetAll);

    unlockBtn.addEventListener('click', handleUnlock);
    passwordInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') handleUnlock();
    });

    downloadBtn.addEventListener('click', handleDownload);
    prevPageBtn.addEventListener('click', function () {
      navigatePage(-1);
    });
    nextPageBtn.addEventListener('click', function () {
      navigatePage(1);
    });
    resetBtn.addEventListener('click', resetAll);
  }

  async function handleFile(file) {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      showError('error.invalidFile');
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      showError('error.fileTooLarge');
      return;
    }

    state.file = file;
    state.fileName = file.name;
    state.loadId++;
    var currentLoadId = state.loadId;
    fileNameEl.textContent = file.name;
    fileSizeEl.textContent = formatFileSize(file.size);
    fileInfo.classList.add('visible');
    uploadArea.classList.add('hidden');
    hideMessages();

    try {
      var arrayBuffer = await file.arrayBuffer();
      var loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
      var pdf = await loadingTask.promise;

      if (currentLoadId !== state.loadId) return;

      showInfo('error.notEncrypted');
      state.pdfDoc = pdf;
      state.totalPages = pdf.numPages;
      previewSection.classList.add('visible');
      resetBtn.classList.add('visible');
      renderPreviewPage(1);
    } catch (e) {
      if (currentLoadId !== state.loadId) return;
      if (e.name === 'PasswordException') {
        passwordSection.classList.add('visible');
        passwordInput.focus();
      } else {
        showError('error.invalidFile');
      }
    }
  }

  async function handleUnlock() {
    var password = passwordInput.value;
    if (!password || state.isProcessing) return;

    state.isProcessing = true;
    unlockBtn.disabled = true;
    unlockBtn.innerHTML =
      '<span class="spinner"></span>' + window.i18n.t('password.unlocking');
    hideMessages();

    try {
      var arrayBuffer = await state.file.arrayBuffer();
      var loadingTask = pdfjsLib.getDocument({
        data: arrayBuffer,
        password: password,
      });
      var pdf = await loadingTask.promise;

      state.pdfDoc = pdf;
      state.totalPages = pdf.numPages;
      state.unlockedBlob = await createUnlockedPdf(pdf);

      passwordSection.classList.remove('visible');
      showSuccess();
      renderPreviewPage(1);
    } catch (e) {
      if (e.name === 'PasswordException') {
        showError('error.wrongPassword');
      } else {
        console.error('Unlock error:', e);
        showError('error.processingFailed');
      }
    } finally {
      state.isProcessing = false;
      unlockBtn.disabled = false;
      unlockBtn.textContent = window.i18n.t('password.unlock');
    }
  }

  async function createUnlockedPdf(pdf) {
    var jsPDFLib = window.jspdf.jsPDF;
    var firstPage = await pdf.getPage(1);
    var vp1 = firstPage.getViewport({ scale: 1 });
    var scale = 3;

    var doc = new jsPDFLib({
      orientation: vp1.width > vp1.height ? 'landscape' : 'portrait',
      unit: 'pt',
      format: [vp1.width, vp1.height],
    });

    for (var i = 1; i <= pdf.numPages; i++) {
      var page = await pdf.getPage(i);
      var pageVp = page.getViewport({ scale: 1 });
      var renderVp = page.getViewport({ scale: scale });

      var canvas = document.createElement('canvas');
      canvas.width = renderVp.width;
      canvas.height = renderVp.height;
      var ctx = canvas.getContext('2d');
      await page.render({ canvasContext: ctx, viewport: renderVp }).promise;

      var imgData = canvas.toDataURL('image/jpeg', 0.95);

      if (i > 1) {
        doc.addPage(
          [pageVp.width, pageVp.height],
          pageVp.width > pageVp.height ? 'landscape' : 'portrait'
        );
      }
      doc.addImage(imgData, 'JPEG', 0, 0, pageVp.width, pageVp.height);

      canvas.width = 0;
      canvas.height = 0;
    }

    return doc.output('blob');
  }

  async function renderPreviewPage(pageNum) {
    if (!state.pdfDoc) return;

    state.currentPage = pageNum;
    var page = await state.pdfDoc.getPage(pageNum);
    var containerWidth = previewSection.offsetWidth - 2;
    var unscaledVp = page.getViewport({ scale: 1 });
    var dpr = window.devicePixelRatio || 1;
    var scale = (containerWidth / unscaledVp.width) * dpr;
    var viewport = page.getViewport({ scale: scale });

    previewCanvas.width = viewport.width;
    previewCanvas.height = viewport.height;
    previewCanvas.style.width = containerWidth + 'px';
    previewCanvas.style.height =
      (containerWidth * viewport.height) / viewport.width + 'px';

    var ctx = previewCanvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport: viewport }).promise;

    updatePageNav();
  }

  function updatePageNav() {
    var t = window.i18n;
    pageInfo.textContent =
      t.t('preview.page') +
      ' ' +
      state.currentPage +
      ' ' +
      t.t('preview.of') +
      ' ' +
      state.totalPages;
    prevPageBtn.disabled = state.currentPage <= 1;
    nextPageBtn.disabled = state.currentPage >= state.totalPages;
  }

  function navigatePage(delta) {
    var newPage = state.currentPage + delta;
    if (newPage >= 1 && newPage <= state.totalPages) {
      renderPreviewPage(newPage);
    }
  }

  function handleDownload() {
    if (!state.unlockedBlob) return;
    var name = filenameInput.value.trim();
    if (!name) name = state.fileName.replace(/\.pdf$/i, '');
    var downloadName = name + '.pdf';

    var url = URL.createObjectURL(state.unlockedBlob);
    var a = document.createElement('a');
    a.href = url;
    a.download = downloadName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function showSuccess() {
    var prefix = window.i18n.t('download.filename');
    var baseName = state.fileName.replace(/\.pdf$/i, '');
    filenameInput.value = baseName + '_' + prefix;
    successSection.classList.add('visible');
    previewSection.classList.add('visible');
    resetBtn.classList.add('visible');
  }

  function showError(key) {
    errorMessage.textContent = window.i18n.t(key);
    errorMessage.classList.add('visible');
    infoMessage.classList.remove('visible');
  }

  function showInfo(key) {
    infoMessage.textContent = window.i18n.t(key);
    infoMessage.classList.add('visible');
    errorMessage.classList.remove('visible');
  }

  function hideMessages() {
    errorMessage.classList.remove('visible');
    infoMessage.classList.remove('visible');
  }

  function resetAll() {
    if (state.pdfDoc) {
      state.pdfDoc.destroy();
    }
    var ctx = previewCanvas.getContext('2d');
    ctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
    previewCanvas.width = 0;
    previewCanvas.height = 0;

    state = {
      file: null,
      fileName: '',
      unlockedBlob: null,
      pdfDoc: null,
      currentPage: 1,
      totalPages: 0,
      isProcessing: false,
      loadId: state.loadId,
    };
    fileInput.value = '';
    uploadArea.classList.remove('hidden');
    fileInfo.classList.remove('visible');
    passwordSection.classList.remove('visible');
    successSection.classList.remove('visible');
    previewSection.classList.remove('visible');
    resetBtn.classList.remove('visible');
    passwordInput.value = '';
    hideMessages();
  }

  function formatFileSize(bytes) {
    if (bytes === 0) return '0 B';
    var k = 1024;
    var sizes = ['B', 'KB', 'MB', 'GB'];
    var i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }

  document.addEventListener('DOMContentLoaded', init);
})();
