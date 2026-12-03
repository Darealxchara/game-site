/* ============ ГЛАВНЫЙ СКРИПТ САЙТА ============ */
(function () {
  "use strict";

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------- 1. Заголовок, версия, описание ---------- */
  document.title = GAME.title + " — играй в браузере";
  $$("[data-title]").forEach(function (e) { e.textContent = GAME.title; });
  $$("[data-tagline]").forEach(function (e) { e.textContent = GAME.tagline; });
  $$("[data-version]").forEach(function (e) { e.textContent = GAME.version; });
  $$("[data-buildpath]").forEach(function (e) { e.textContent = GAME.build; });
  $$("[data-copy]").forEach(function (e) {
    e.textContent = "© " + new Date().getFullYear() + " · " + GAME.title;
  });

  var meta = document.querySelector('meta[property="og:title"]');
  if (meta) meta.setAttribute("content", GAME.title);

  /* ---------- 2. Версия сборки: один запрос на всю страницу ----------
     Из version.json берём версию (для кэша частей) и дату обновления. */
  var ver = "";
  var verPromise = fetch("version.json", { cache: "no-cache" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (v) {
      if (!v) return null;
      if (v.version) {
        ver = String(v.version);
        GAME.version = v.version;
        $$("[data-version]").forEach(function (e) { e.textContent = v.version; });
      }
      if (v.updated) {
        var months = ["января", "февраля", "марта", "апреля", "мая", "июня",
                      "июля", "августа", "сентября", "октября", "ноября", "декабря"];
        var d = new Date(v.updated);
        var when = isNaN(d.getTime())
          ? String(v.updated)
          : d.getDate() + " " + months[d.getMonth()] + " " + d.getFullYear();
        var el = $("[data-updated]");
        if (el) {
          el.textContent = "Игра обновлена: " + when + (v.version ? " · версия " + v.version : "");
          el.hidden = false;
        }
      }
      return v;
    })
    .catch(function () { return null; });

  // Один и тот же URL при одной версии — браузер и CDN отдают из кэша.
  function withVer(url) {
    if (!ver) return url;
    return url + (url.indexOf("?") < 0 ? "?" : "&") + "v=" + encodeURIComponent(ver);
  }

  /* ---------- 3. Карточки «О игре» ---------- */
  var icons = ["🎄", "🎁", "❄️", "🔔", "⭐"];
  var wrap = $("[data-features]");
  GAME.features.forEach(function (f, i) {
    var el = document.createElement("div");
    el.className = "card";
    el.innerHTML =
      '<div class="ico">' + (icons[i % icons.length]) + '</div>' +
      '<h3></h3><p></p>';
    el.querySelector("h3").textContent = f[0];
    el.querySelector("p").textContent = f[1];
    wrap.appendChild(el);
  });

  /* ---------- 4. Скриншоты ---------- */
  var swrap = $("[data-shots]");
  GAME.shots.forEach(function (src, i) {
    var fig = document.createElement("figure");
    fig.className = "shot";
    fig.innerHTML =
      '<div class="ph">Скриншот ' + (i + 1) + '<br><small>' + src + '</small></div>';
    var img = new Image();
    img.alt = GAME.title + " — скриншот " + (i + 1);
    img.loading = "lazy";            // не грузим все скриншоты сразу
    img.decoding = "async";
    if ("fetchPriority" in img) img.fetchPriority = "low";
    img.onload = function () {
      var ph = fig.querySelector(".ph");
      if (ph) ph.remove();           // убираем подпись, чтобы не висела поверх
      fig.appendChild(img);
    };
    img.src = src;
    swrap.appendChild(fig);
  });

  /* ---------- 5. Где лежит сборка: динамический поиск частей ----------
     Игра лежит на сайте кусками: game.part1.html, game.part2.html, …
     Ищем пачками по 8 параллельно — это в разы быстрее, чем по одному. */
  var available = null;   // null = не проверяли
  var mode = null;        // 'parts' = собирать из частей, 'file' = один файл
  var partsPromise = null;

  function probe(url) {
    return fetch(withVer(url), { method: "HEAD" })
      .then(function (r) { return r.ok; })
      .catch(function () { return null; }); // null = нет сети или file://
  }

  function findParts() {
    var found = [], MAX = 80, BATCH = 8;

    function batch(start) {
      var names = [];
      for (var i = 0; i < BATCH && start + i <= MAX; i++) {
        names.push("game.part" + (start + i) + ".html");
      }
      return Promise.all(names.map(probe)).then(function (res) {
        for (var k = 0; k < res.length; k++) {
          if (res[k] === true) { found.push(names[k]); continue; }
          if (res[k] === null) {
            // нечем проверять (file://) — берём список из настроек
            return (GAME.parts && GAME.parts.length) ? GAME.parts.slice() : [];
          }
          return found; // 404 — конец списка
        }
        return batch(start + BATCH);
      });
    }
    return batch(1);
  }

  function discoverParts() {
    if (partsPromise) return partsPromise;
    partsPromise = verPromise
      .then(findParts)
      .then(function (list) { return list || []; });
    return partsPromise;
  }

  function checkBuild() {
    if (available !== null) return Promise.resolve(available);
    if (window.location.protocol === "file:") {
      mode = "file"; available = true;
      return Promise.resolve(true);
    }
    return discoverParts().then(function (list) {
      if (list && list.length) { mode = "parts"; available = true; return true; }
      return probe(GAME.build).then(function (ok) {
        if (ok === null || ok === true) { mode = "file"; available = true; return true; }
        available = false; // ни частей, ни файла — покажем подсказку
        return false;
      });
    });
  }

  /* ---------- 6. Фоновый прогрев частей ----------
     Пока посетитель читает страницу, куски тихо скачиваются в кэш браузера.
     При нажатии «Играть» они уже лежат в памяти — загрузка заметно быстрее. */
  var pre = { buf: {}, active: false, started: false };

  function canPrewarm() {
    if (window.location.protocol === "file:") return false;
    if (navigator.onLine === false) return false;
    var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (c && (c.saveData || c.effectiveType === "slow-2g" || c.effectiveType === "2g")) return false;
    if (navigator.deviceMemory && navigator.deviceMemory < 4) return false;
    return true;
  }

  function releasePreload() {
    pre.active = false;
    pre.buf = {};
  }

  function prewarmParts() {
    if (pre.started || !canPrewarm()) return;
    pre.started = true;
    discoverParts().then(function (list) {
      if (!list || !list.length) return;
      pre.active = true;
      var i = 0;
      function lane() {
        if (!pre.active || i >= list.length) return;
        var name = list[i++];
        fetch(withVer(name))
          .then(function (r) { return r.ok ? r.arrayBuffer() : null; })
          .then(function (ab) { if (ab && pre.active) pre.buf[name] = ab; })
          .catch(function () {})
          .then(lane);
      }
      lane(); lane(); lane(); // три «полосы» параллельно
    });
  }

  function schedulePrewarm() {
    if ("requestIdleCallback" in window) {
      requestIdleCallback(prewarmParts, { timeout: 4000 });
    } else {
      setTimeout(prewarmParts, 1500);
    }
  }

  if (document.readyState === "complete") schedulePrewarm();
  else window.addEventListener("load", schedulePrewarm);

  // Собираем части обратно в один файл и отдаём его как blob-адрес.
  // onProgress(percent, doneParts, totalParts) — проценты по ходу загрузки.
  function assemble(onProgress) {
    return discoverParts().then(function (list) {
      if (!list || !list.length) return null;
      var n = list.length;
      var sizes = [], exact = [], read = [], done = [];
      for (var i = 0; i < n; i++) { sizes.push(0); exact.push(0); read.push(0); done.push(false); }
      var finished = 0, lastPct = 0, ratio = 0; // ratio = распакованный / сжатый размер

      function report() {
        if (!onProgress) return;
        var known = 0, knownSum = 0;
        for (var i = 0; i < n; i++) if (sizes[i]) { known++; knownSum += sizes[i]; }
        var avg = known ? knownSum / known : 0;
        var k = ratio || 3;                 // типичное сжатие HTML
        var expect = 0, sum = 0;
        for (var i = 0; i < n; i++) {
          var exp = exact[i] ? exact[i] : (sizes[i] ? sizes[i] * k : avg * k);
          expect += exp;
          sum += done[i] ? exp : Math.min(read[i], exp);
        }
        var pct = expect > 0 ? Math.round((sum / expect) * 100) : Math.round((finished / n) * 100);
        if (pct > 99 && finished < n) pct = 99;   // 100% только когда всё готово
        if (pct < lastPct) pct = lastPct;          // проценты не уходят назад
        lastPct = pct;
        onProgress(pct, finished, n);
      }

      function loadOne(idx) {
        var name = list[idx];
        var cached = pre.buf[name];
        if (cached) {                              // уже скачано прогревом
          exact[idx] = cached.byteLength;
          read[idx] = cached.byteLength;
          done[idx] = true;
          finished++;
          report();
          return Promise.resolve(cached);
        }
        return fetch(withVer(name)).then(function (r) {
          if (!r.ok) throw new Error("HTTP " + r.status + " — " + name);
          var cl = Number(r.headers.get("content-length") || 0);
          if (cl) sizes[idx] = cl;

          function finish(len) {
            read[idx] = len;
            exact[idx] = len;
            if (cl && !ratio) ratio = len / cl;    // уточняем коэффициент
            done[idx] = true;
            finished++;
            report();
          }

          if (!r.body || !r.body.getReader) {
            // старый браузер — без прогресса по байтам
            return r.arrayBuffer().then(function (ab) { finish(ab.byteLength); return ab; });
          }

          var reader = r.body.getReader(), chunks = [], len = 0;
          function pump() {
            return reader.read().then(function (res) {
              if (res.done) {
                finish(len);
                var out = new Uint8Array(len), off = 0;
                for (var i = 0; i < chunks.length; i++) {
                  out.set(chunks[i], off); off += chunks[i].length;
                }
                return out;
              }
              chunks.push(res.value);
              len += res.value.length;
              read[idx] = len;
              report();
              return pump();
            });
          }
          return pump();
        });
      }

      var jobs = [];
      for (var j = 0; j < n; j++) jobs.push(loadOne(j));
      report();
      return Promise.all(jobs).then(function (bufs) {
        releasePreload();                          // освобождаем память
        if (onProgress) onProgress(100, n, n);
        return URL.createObjectURL(new Blob(bufs, { type: "text/html;charset=utf-8" }));
      });
    });
  }

  /* ---------- Кнопка скачивания ---------- */
  var dlBtns = $$("[data-download]");
  var zipOk = false, dlReady = false;

  function syncDownload() {
    dlBtns.forEach(function (b) {
      if (zipOk) {
        b.setAttribute("href", GAME.zip);
        b.setAttribute("download", "");
        b.removeAttribute("disabled");
      } else if (GAME.parts && GAME.parts.length) {
        // Архива нет — соберём файл на лету по нажатию
        b.setAttribute("href", "#");
        b.removeAttribute("download");
        b.removeAttribute("disabled");
      } else {
        b.setAttribute("disabled", "");
        b.removeAttribute("href");
        b.setAttribute("title", "Архив пока не загружен на сайт");
        b.textContent = "⬇ Архив не загружен";
      }
    });
    dlReady = true;
  }

  if (GAME.zip) {
    fetch(GAME.zip, { method: "HEAD" })
      .then(function (r) { zipOk = r.ok; syncDownload(); })
      .catch(function () { zipOk = false; syncDownload(); });
  } else {
    syncDownload();
  }

  dlBtns.forEach(function (b) {
    b.addEventListener("click", function (e) {
      if (zipOk) return;                       // обычный переход по ссылке
      if (!dlReady) { e.preventDefault(); return; }
      if (!GAME.parts || !GAME.parts.length) { e.preventDefault(); return; }
      e.preventDefault();
      if (b.dataset.busy) return;
      b.dataset.busy = "1";
      var old = b.textContent;
      b.textContent = "Собираем файл…";
      assemble(function (pct) {
        b.textContent = "Собираем файл… " + pct + "%";
      }).then(function (url) {
        if (!url) {
          b.textContent = old;
          delete b.dataset.busy;
          alert("Файл для скачивания пока не найден на сайте.");
          return;
        }
        var a = document.createElement("a");
        a.href = url;
        a.download = GAME.downloadName || "game.html";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
        b.textContent = old;
        delete b.dataset.busy;
      }).catch(function () {
        b.textContent = old;
        delete b.dataset.busy;
        alert("Не удалось собрать файл для скачивания.");
      });
    });
  });

  /* ---------- 7. Окно игры ---------- */
  var player  = $("#player"),
      frame   = $("#frame"),
      loader  = $("#loader"),
      errorBox= $("#errorBox");

  /* --- фразы разработчика поверх загрузчика --- */
  // w — вес фразы: 1 — обычный шанс, 0.2 — в 5 раз реже.
  var PHRASES = [
    { t: "Спасибо что играете!", w: 1 },
    { t: "надеюсь кто то сделает ролик про мою игру", w: 1 },
    { t: "эту игру я делал каждый день по вечерам!", w: 1 },
    { t: "дискорд разработчика - xxcharra", w: 1 },
    { t: "не закрывай игру пока не раскроешь её потенциал", w: 1 },
    { t: "Телеграм канал автора: @xchara_news", w: 1 },
    { t: "Ждём ролик от н-тайма по разбору моей игры?", w: 1 },
    { t: "я люблю оставлять пасхалки", w: 1 },
    { t: "в коде игры есть секреты которые рассказывают о сюжете", w: 1 },
    { t: "042", w: 1 },
    { t: "А я точно не делаю что то глупое?", w: 1 },
    { t: "Я не умею рисовать", w: 1 },
    { t: "Смысл игры не в комании подростков", w: 1 },
    { t: "Проходя мимо леса, кажется что я вспоминаю какую то забытую истори", w: 0.2 },
    { t: "Я стану популярным?", w: 1 },
    { t: "Верьте в себя", w: 1 },
    { t: "Я люблю тоби фокса", w: 1 },
    { t: "Я люблю хорроры", w: 1 },
    { t: "Что по теориям?", w: 1 },
    { t: "Иногда мне лень делать игру", w: 1 },
    { t: "Это еще не финал!", w: 1 },
    { t: "Люблю крабовые чипсы", w: 1 },
    { t: "А", w: 1 },
    { t: "Йо", w: 1 },
    { t: "Не суди игру по скринам", w: 1 },
    { t: "А ассетов не много ли?", w: 1 },
    { t: "Что происходит?", w: 1 },
    { t: "Чего?", w: 1 },
    { t: "Что?", w: 1 },
    { t: "У меня уже нет воображения делать фразы", w: 1 },
    { t: "Я хочу сделать 1000 случайных фраз", w: 1 },
    { t: "Вам нравится игра?", w: 1 },
    { t: "А мне дадут галочку в тик токе?", w: 1 },
    { t: "Игры делать вообще то сложно", w: 1 }
  ];
  var phraseTimer = null, phraseQueue = [];

  // перемешиваем (Фишер–Йетс): порядок случайный, без повторов до конца круга
  function shufflePhrases(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // Вес превращаем в количество «билетов» в мешке: обычная фраза — 10,
  // редкая (w = 0.2) — 2. После перемешивания получается случайный порядок,
  // а шанс редкой фразы ровно в 5 раз ниже, чем у обычной.
  function buildPhrasePool() {
    var pool = [];
    for (var i = 0; i < PHRASES.length; i++) {
      var copies = Math.max(1, Math.round(PHRASES[i].w * 10));
      for (var k = 0; k < copies; k++) pool.push(PHRASES[i].t);
    }
    return pool;
  }

  function nextPhrase() {
    if (!phraseQueue.length) phraseQueue = shufflePhrases(buildPhrasePool());
    return phraseQueue.pop();
  }

  function startPhrases() {
    var el = $("#ldPhrase");
    el.textContent = nextPhrase();
    el.style.opacity = "1";
    if (phraseTimer) clearInterval(phraseTimer);
    phraseTimer = setInterval(function () {
      el.style.opacity = "0";                 // плавная смена
      setTimeout(function () {
        el.textContent = nextPhrase();
        el.style.opacity = "1";
      }, 220);
    }, 3200);
  }

  function stopPhrases() {
    if (phraseTimer) { clearInterval(phraseTimer); phraseTimer = null; }
  }

  /* --- проценты загрузки --- */
  function setProgress(pct, sub) {
    var p = $("#ldPct"), f = $("#ldFill"), s = $("#ldSub");
    if (p) p.textContent = pct + "%";
    if (f) f.style.width = pct + "%";
    if (s && sub) s.textContent = sub;
  }

  // Собранную игру держим в памяти: повторное открытие — мгновенное.
  var builtUrl = null;

  function openPlayer() {
    player.hidden = false;
    document.body.style.overflow = "hidden";
    loader.hidden = false;
    errorBox.hidden = true;
    startPhrases();

    if (builtUrl) {
      setProgress(100, "Запуск игры…");
      frame.src = builtUrl;
      return;
    }

    setProgress(0, "Загрузка игры…");

    checkBuild().then(function (ok) {
      if (!ok) {
        loader.hidden = true;
        errorBox.hidden = false;
        stopPhrases();
        return;
      }
      if (mode === "parts") {
        // Собираем файл из частей прямо в браузере
        assemble(function (pct, doneParts, totalParts) {
          setProgress(pct, totalParts > 1
            ? "Загружено частей: " + doneParts + " из " + totalParts
            : "Загрузка игры…");
        }).then(function (url) {
          if (!url) throw new Error("части не найдены");
          if (builtUrl) URL.revokeObjectURL(builtUrl);
          builtUrl = url;
          setProgress(100, "Запуск игры…");
          frame.src = url;
        }).catch(function () {
          loader.hidden = true;
          errorBox.hidden = false;
          stopPhrases();
        });
      } else {
        setProgress(0, "Загрузка игры…");
        frame.src = GAME.build;
      }
    });
  }

  function closePlayer() {
    player.hidden = true;
    frame.src = "about:blank";   // останавливаем звук игры
    stopPhrases();
    document.body.style.overflow = "";
    // builtUrl не отзываем — следующее открытие будет мгновенным
  }

  frame.addEventListener("load", function () { loader.hidden = true; stopPhrases(); });
  $("#closeBtn").addEventListener("click", closePlayer);
  $("#retryBtn").addEventListener("click", function () {
    available = null;
    partsPromise = null;
    if (builtUrl) { URL.revokeObjectURL(builtUrl); builtUrl = null; }
    openPlayer();
  });

  $("#fsBtn").addEventListener("click", function () {
    var stage = $(".stage");
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else if (stage.requestFullscreen) {
      stage.requestFullscreen();
    }
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !player.hidden && !document.fullscreenElement) closePlayer();
  });

  $$("[data-play]").forEach(function (b) {
    b.addEventListener("click", openPlayer);
  });

  /* ---------- 8. Ссылки в подвале ---------- */
  var itch = $("[data-itch]"), gh = $("[data-github]");
  if (GAME.itch)  { itch.href = GAME.itch;  itch.hidden = false; }
  if (GAME.github){ gh.href  = GAME.github; gh.hidden  = false; }
})();
