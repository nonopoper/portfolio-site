(function () {
  "use strict";
  var data = window.GALLERY || [];
  var masonry = document.getElementById("masonry");
  var countEl = document.getElementById("count");
  if (countEl) countEl.textContent = String(data.length);

  /* ---------- nav ---------- */
  var nav = document.getElementById("nav");
  function onScroll() { nav.classList.toggle("is-solid", window.scrollY > 40); }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------- hero 幻燈片：交叉淡化＋Ken Burns（時間需與 style.css 的 --hold / --fade 一致） ---------- */
  (function heroSlideshow() {
    var HOLD = 6000, FADE = 1400;
    var wrap = document.getElementById("heroSlides");
    var dotsEl = document.getElementById("heroDots");
    if (!wrap) return;
    var slides = Array.prototype.slice.call(wrap.querySelectorAll(".hero__img"));
    var mq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    if (slides.length < 2 || (mq && mq.matches)) return; // 減少動態：只顯示第一張，其餘不載入

    var n = slides.length, cur = 0, timer = 0, stopped = false;
    var ready = slides.map(function (s, i) { return i === 0; });
    var waiting = slides.map(function () { return []; });
    var broken = slides.map(function () { return false; });

    /* 依序載入：第 1 張之後，等頁面 load 完才一張接一張下載 */
    function loadSlide(i, done) {
      var s = slides[i];
      if (ready[i]) { if (done) done(); return; }
      if (done) waiting[i].push(done);
      if (!s.getAttribute("data-src")) return; // 已在載入中
      var finish = function () {
        if (ready[i]) return;
        ready[i] = true;
        waiting[i].splice(0).forEach(function (f) { f(); });
      };
      s.decoding = "async";
      s.addEventListener("load", function () {
        if (s.decode) s.decode().then(finish, finish); else finish();
      }, { once: true });
      s.addEventListener("error", function () { broken[i] = true; finish(); }, { once: true });
      s.src = s.getAttribute("data-src");
      s.removeAttribute("data-src");
    }
    function loadInOrder(i) { if (i < n) loadSlide(i, function () { loadInOrder(i + 1); }); }
    if (document.readyState === "complete") loadInOrder(1);
    else window.addEventListener("load", function () { loadInOrder(1); }, { once: true });

    /* 指示器 */
    var dots = slides.map(function (s, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "hero__dot";
      b.setAttribute("aria-label", "第 " + (i + 1) + " 張，共 " + n + " 張");
      if (i === 0) b.setAttribute("aria-current", "true");
      b.addEventListener("click", function () {
        if (i === cur) return;
        clearTimeout(timer);
        loadSlide(i, function () { if (broken[i]) schedule(); else go(i); });
      });
      dotsEl.appendChild(b);
      return b;
    });
    dotsEl.hidden = false;

    function go(k) {
      if (stopped || k === cur) return;
      var prev = slides[cur], next = slides[k];
      next.classList.remove("is-zoom");
      void next.offsetWidth;            // 重新起算 Ken Burns
      next.classList.add("is-zoom", "is-active");
      next.removeAttribute("aria-hidden");
      prev.classList.remove("is-active");
      prev.setAttribute("aria-hidden", "true");
      dots[cur].removeAttribute("aria-current");
      dots[k].setAttribute("aria-current", "true");
      cur = k;
      setTimeout(function () { if (prev !== slides[cur]) prev.classList.remove("is-zoom"); }, FADE + 50);
      schedule();
    }
    function advance() {
      var k = (cur + 1) % n;
      while (broken[k] && k !== cur) k = (k + 1) % n; // 下載失敗的那張直接跳過
      if (k === cur) return schedule();
      if (ready[k]) go(k);
      else timer = setTimeout(advance, 400); // 下一張還沒下載完：目前這張多停一下
    }
    function schedule() { clearTimeout(timer); if (!stopped) timer = setTimeout(advance, HOLD); }
    schedule();

    /* 分頁切到背景時暫停，回來再接著播 */
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) clearTimeout(timer); else schedule();
    });
    /* 使用中途開啟「減少動態」：停在第一張 */
    if (mq) {
      var onMq = function () {
        if (!mq.matches) return;
        go(0); stopped = true; clearTimeout(timer); dotsEl.hidden = true;
      };
      if (mq.addEventListener) mq.addEventListener("change", onMq); else if (mq.addListener) mq.addListener(onMq);
    }
  })();

  /* ---------- masonry：依序放進目前最矮的欄，保持左到右的閱讀順序 ---------- */
  var figures = data.map(function (g, i) {
    var fig = document.createElement("figure");
    fig.className = "work";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "work__btn";
    btn.setAttribute("aria-label", "放大檢視：" + g.title + "，" + g.loc);
    var img = document.createElement("img");
    img.src = "assets/thumb/" + g.file;
    img.width = g.tw;
    img.height = g.th;
    img.alt = g.title + "，" + g.loc;
    img.loading = i < 3 ? "eager" : "lazy";
    img.decoding = "async";
    if (img.complete) img.classList.add("is-loaded");
    img.addEventListener("load", function () { img.classList.add("is-loaded"); });
    img.addEventListener("error", function () { img.classList.add("is-loaded"); });
    btn.appendChild(img);
    btn.addEventListener("click", function () { openLb(i, btn); });
    var cap = document.createElement("figcaption");
    cap.className = "work__cap";
    cap.innerHTML = '<span class="work__title"></span><span class="work__loc"></span>';
    cap.children[0].textContent = g.title;
    cap.children[1].textContent = g.loc;
    fig.appendChild(btn);
    fig.appendChild(cap);
    return { el: fig, ratio: g.th / g.tw };
  });

  function colCount() {
    var w = masonry.clientWidth || window.innerWidth;
    if (w < 520) return 1;
    if (w < 900) return 2;
    return 3;
  }
  var currentCols = 0;
  function layout() {
    var n = colCount();
    if (n === currentCols) return;
    currentCols = n;
    masonry.textContent = "";
    var cols = [], heights = [];
    for (var c = 0; c < n; c++) {
      var col = document.createElement("div");
      col.className = "masonry__col";
      masonry.appendChild(col);
      cols.push(col);
      heights.push(0);
    }
    figures.forEach(function (f) {
      var k = heights.indexOf(Math.min.apply(null, heights));
      cols[k].appendChild(f.el);
      heights[k] += f.ratio + 0.12; // 0.12 ≈ 圖說＋間距（以欄寬為單位）
    });
  }
  layout();
  var rt;
  window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(layout, 120); });

  /* ---------- lightbox ---------- */
  var lb = document.getElementById("lb");
  var lbImg = document.getElementById("lbImg");
  var lbStage = document.getElementById("lbStage");
  var lbTitle = document.getElementById("lbTitle");
  var lbLoc = document.getElementById("lbLoc");
  var lbIdx = document.getElementById("lbIdx");
  var lbIg = document.getElementById("lbIg");
  var btnClose = document.getElementById("lbClose");
  var btnPrev = document.getElementById("lbPrev");
  var btnNext = document.getElementById("lbNext");
  var cur = 0, opener = null, preloaded = {};

  function webSrc(i) { return "assets/web/" + data[i].file; }
  function preload(i) {
    i = (i + data.length) % data.length;
    if (preloaded[i]) return;
    var im = new Image();
    im.src = webSrc(i);
    preloaded[i] = im;
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }

  function show(i) {
    cur = (i + data.length) % data.length;
    var g = data[cur];
    lbImg.classList.add("is-swapping");
    var next = new Image();
    next.onload = next.onerror = function () {
      if (data[cur] !== g) return;
      lbImg.src = next.src;
      lbImg.width = g.w;
      lbImg.height = g.h;
      lbImg.alt = g.title + "，" + g.loc;
      lbImg.classList.remove("is-swapping");
    };
    next.src = webSrc(cur);
    lbTitle.textContent = g.title;
    lbLoc.textContent = g.loc;
    lbIdx.textContent = pad(cur + 1) + " / " + pad(data.length);
    lbIg.href = g.url;
    preload(cur + 1);
    preload(cur - 1);
  }

  function openLb(i, from) {
    opener = from || null;
    lb.hidden = false;
    document.body.classList.add("lb-open");
    show(i);
    requestAnimationFrame(function () { lb.classList.add("is-open"); });
    btnClose.focus({ preventScroll: true });
  }
  function closeLb() {
    lb.classList.remove("is-open");
    document.body.classList.remove("lb-open");
    setTimeout(function () { lb.hidden = true; lbImg.removeAttribute("src"); }, 250);
    if (opener) opener.focus({ preventScroll: true });
  }
  window.__lightbox = { open: openLb, close: closeLb, current: function () { return cur; } };

  btnClose.addEventListener("click", closeLb);
  btnPrev.addEventListener("click", function () { show(cur - 1); });
  btnNext.addEventListener("click", function () { show(cur + 1); });
  lbStage.addEventListener("click", function (e) { if (e.target === lbStage) closeLb(); });

  document.addEventListener("keydown", function (e) {
    if (lb.hidden) return;
    if (e.key === "Escape") { e.preventDefault(); closeLb(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); show(cur - 1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); show(cur + 1); }
    else if (e.key === "Tab") {
      // 焦點留在 lightbox 內
      var f = [btnClose, btnPrev, btnNext, lbIg];
      var k = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(k + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  });

  /* 手機滑動：水平滑動 ≥ 50px 切換；往下滑 ≥ 90px 關閉 */
  var sx = 0, sy = 0, tracking = false;
  lbStage.addEventListener("touchstart", function (e) {
    if (e.touches.length !== 1) { tracking = false; return; }
    tracking = true;
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
  }, { passive: true });
  lbStage.addEventListener("touchmove", function (e) {
    if (!tracking || e.touches.length !== 1) return;
    var dx = e.touches[0].clientX - sx;
    var dy = e.touches[0].clientY - sy;
    if (Math.abs(dx) > Math.abs(dy)) lbImg.style.transform = "translateX(" + dx * 0.5 + "px)";
  }, { passive: true });
  lbStage.addEventListener("touchend", function (e) {
    if (!tracking) return;
    tracking = false;
    lbImg.style.transform = "";
    var t = e.changedTouches[0];
    var dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.2) show(cur + (dx < 0 ? 1 : -1));
    else if (dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.5) closeLb();
  });

  /* ---------- 影片：海報卡片＋IG 嵌入播放器（與照片 lightbox 分開） ---------- */
  var videos = window.VIDEOS || [];
  var reels = document.getElementById("reels");
  var vcountEl = document.getElementById("vcount");
  if (vcountEl) vcountEl.textContent = String(videos.length);
  if (reels) reels.textContent = "";
  var vlb = document.getElementById("vlb");
  var vlbStage = document.getElementById("vlbStage");
  var vlbFrame = document.getElementById("vlbFrame");
  var vlbTitle = document.getElementById("vlbTitle");
  var vlbLoc = document.getElementById("vlbLoc");
  var vlbClose = document.getElementById("vlbClose");
  var vOpener = null, vHideTimer = 0;

  videos.forEach(function (v, i) {
    var fig = document.createElement("figure");
    fig.className = "reel";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "reel__btn";
    btn.setAttribute("aria-label", "播放影片：" + v.title + "，" + v.loc);
    var img = document.createElement("img");
    img.src = "assets/thumb/" + v.file;
    img.width = v.tw;
    img.height = v.th;
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    if (img.complete) img.classList.add("is-loaded");
    img.addEventListener("load", function () { img.classList.add("is-loaded"); });
    img.addEventListener("error", function () { img.classList.add("is-loaded"); });
    var play = document.createElement("span");
    play.className = "reel__play";
    play.setAttribute("aria-hidden", "true");
    play.innerHTML = '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>';
    btn.appendChild(img);
    btn.appendChild(play);
    btn.addEventListener("click", function () { openVlb(i, btn); });
    var cap = document.createElement("figcaption");
    cap.className = "work__cap";
    cap.innerHTML = '<span class="work__title"></span><span class="work__loc"></span>';
    cap.children[0].textContent = v.title;
    cap.children[1].textContent = v.loc;
    fig.appendChild(btn);
    fig.appendChild(cap);
    reels.appendChild(fig);
  });

  function openVlb(i, from) {
    var v = videos[i];
    if (!v) return;
    clearTimeout(vHideTimer);
    vOpener = from || null;
    vlbTitle.textContent = v.title;
    vlbLoc.textContent = v.loc;
    vlbFrame.src = "https://www.instagram.com/reel/" + encodeURIComponent(v.code) + "/embed";
    vlb.hidden = false;
    document.body.classList.add("lb-open");
    requestAnimationFrame(function () { vlb.classList.add("is-open"); });
    vlbClose.focus({ preventScroll: true });
  }
  function closeVlb() {
    if (vlb.hidden) return;
    vlb.classList.remove("is-open");
    document.body.classList.remove("lb-open");
    vlbFrame.removeAttribute("src"); // 清空 src → 停止播放
    vHideTimer = setTimeout(function () { vlb.hidden = true; }, 250);
    if (vOpener) vOpener.focus({ preventScroll: true });
  }
  window.__videoLightbox = { open: openVlb, close: closeVlb };

  vlbClose.addEventListener("click", closeVlb);
  vlbStage.addEventListener("click", function (e) {
    if (e.target === vlbStage) closeVlb();
  });
  document.addEventListener("keydown", function (e) {
    if (vlb.hidden || !vlbFrame.hasAttribute("src")) return; // 未開啟或正在關閉
    if (e.key === "Escape") { e.preventDefault(); closeVlb(); }
    else if (e.key === "Tab") {
      var f = [vlbClose, vlbFrame];
      var k = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(k + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  });
})();
