'use strict';
const $ = (q, root = document) => root.querySelector(q);
const $$ = (q, root = document) => [...root.querySelectorAll(q)];
// وضع معاينة مؤقت: يفتح الرحلة فورًا. عطّله قبل النشر الحقيقي.
const previewMode = false; // النسخة المنشورة تبقى على الصفحة الأولى حتى الموعد
// منتصف الليل في القاهرة، 2 يناير 2027 (UTC+2).
const birthdayAt = new Date('2027-01-01T22:00:00Z');
const hourglassStartsAt = new Date('2026-12-01T22:00:00Z');
let started = false;
let selectedOrb = null;
let remainingOrbs = 6;
let angle = 0;
let candleOut = false;
let toastTimer;
let micStream = null, micContext = null, micFrame = 0;
let journeyMotionPromise = null, travelerDragInitialized = false;
const journeyMotionFiles = [
  'https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/gsap.min.js',
  'https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/Draggable.min.js',
  'https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/MotionPathPlugin.min.js'
];
function prepareJourneyMotion() {
  if (window.gsap && window.Draggable && window.MotionPathPlugin) return Promise.resolve(true);
  if (!journeyMotionPromise) {
    journeyMotionPromise = (async () => {
      for (const src of journeyMotionFiles) {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = src; script.async = false;
          script.onload = resolve; script.onerror = () => reject(new Error(`Could not load ${src}`));
          document.head.append(script);
        });
      }
      window.gsap?.registerPlugin(window.Draggable, window.MotionPathPlugin);
      return true;
    })().catch(error => {
      journeyMotionPromise = null;
      console.warn('Journey animations could not be prepared.', error);
      return false;
    });
  }
  return journeyMotionPromise;
}
function seedStars() {
  const field = $("#stars");
  const starCount = matchMedia('(max-width: 620px)').matches ? 14 : matchMedia('(max-width: 1024px)').matches ? 22 : 48;
  for (let i = 0; i < starCount; i += 1) {
    const star = document.createElement("i"); star.className = "star";
    star.style.left = Math.random() * 100 + "%"; star.style.top = Math.random() * 100 + "%";
    star.style.opacity = String(.13 + Math.random() * .42); star.style.animationDelay = Math.random() * 4 + "s";
    star.style.setProperty("--drift-x", (Math.random() * 20 - 10).toFixed(1) + "px"); star.style.setProperty("--drift-y", (Math.random() * 22 - 11).toFixed(1) + "px"); star.style.animationDuration = 14 + Math.random() * 22 + "s"; field.append(star);
  }
}
seedStars();
function deferOffscreenImages() {
  const images = [...document.querySelectorAll('img[data-src]')];
  const loadImage = image => {
    image.src = image.dataset.src;
    image.removeAttribute('data-src');
  };
  if (!('IntersectionObserver' in window)) { images.forEach(loadImage); return; }
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      loadImage(entry.target); observer.unobserve(entry.target);
    });
  }, { rootMargin: '450px 0px' });
  images.forEach(image => observer.observe(image));
}
deferOffscreenImages();
// Tubes Cursor background by Kevin Levron; visual adaptation for this personal, non-commercial page.
async function initTubesBackground() {
  const canvas = $("#tubeBackground");
  if (!canvas || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  try {
    const module = await import('https://cdn.jsdelivr.net/npm/threejs-components@0.0.19/build/cursors/tubes1.min.js');
    const TubesCursor = module.default;
    window.birthdayTubeBackground = TubesCursor(canvas, {
      tubes: {
        colors: ["#f967fb", "#53bc28", "#6958d5"],
        lights: { intensity: 200, colors: ["#83f36e", "#fe8a2e", "#ff008a", "#60aed5"] }
      }
    });
    let lastUserMove = performance.now(), cursor = { x: window.innerWidth / 2, y: window.innerHeight / 2 }, cursorPointerType = "mouse", lastTouchAt = -Infinity, touchStart = null, touchDragged = false, touchCanRandomize = false;
    let idleTarget = null, idleFrom = null, idleStarted = 0, idleDuration = 0, idleFrameTimer = 0, idleStartTimer = 0;
    const dispatchCursor = (x, y) => {
      canvas.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, pointerId: 1, pointerType: cursorPointerType, bubbles: false }));
      canvas.dispatchEvent(new MouseEvent("mousemove", { clientX: x, clientY: y, bubbles: false }));
    };
    const isControl = (target) => target instanceof Element && !!target.closest("button,a,input,textarea,select,[role='button'],[role='switch']");
    const randomizeTubes = () => {
      const tubes = window.birthdayTubeBackground?.tubes;
      if (!tubes?.setColors || !tubes?.setLightsColors) return;
      tubes.setColors(randomColors(3)); tubes.setLightsColors(randomColors(4));
    };
    const stopIdleMotion = () => {
      clearTimeout(idleFrameTimer); clearTimeout(idleStartTimer);
      idleFrameTimer = idleStartTimer = 0; idleTarget = null;
    };
    const moveIdleTubes = () => {
      if (document.hidden || !idleTarget) { idleFrameTimer = 0; return; }
      const time = performance.now(), t = Math.min(1, (time - idleStarted) / idleDuration), eased = t * t * (3 - 2 * t);
      cursor = { x: idleFrom.x + (idleTarget.x - idleFrom.x) * eased, y: idleFrom.y + (idleTarget.y - idleFrom.y) * eased };
      dispatchCursor(cursor.x, cursor.y);
      if (t >= 1) {
        idleFrameTimer = 0; idleTarget = null;
        scheduleIdleMotion(900 + Math.random() * 1400);
        return;
      }
      idleFrameTimer = setTimeout(moveIdleTubes, 34);
    };
    const scheduleIdleMotion = (delay = 2400) => {
      clearTimeout(idleStartTimer); idleStartTimer = 0;
      if (document.hidden) return;
      idleStartTimer = setTimeout(() => {
        idleStartTimer = 0; idleFrom = cursor;
        idleTarget = { x: Math.random() * window.innerWidth, y: Math.random() * window.innerHeight };
        idleStarted = performance.now(); idleDuration = 2600 + Math.random() * 1800;
        moveIdleTubes();
      }, delay);
    };
    window.addEventListener("pointerdown", (event) => {
      if (event.pointerType !== "touch") return;
      stopIdleMotion();
      touchStart = { x: event.clientX, y: event.clientY };
      touchDragged = false;
      touchCanRandomize = !isControl(event.target);
      lastTouchAt = performance.now();
      cursorPointerType = "touch";
      cursor = { x: event.clientX, y: event.clientY };
      idleTarget = null;
      dispatchCursor(cursor.x, cursor.y);
    }, { passive: true });
    window.addEventListener("pointerup", (event) => {
      if (event.pointerType !== "touch") return;
      const moved = touchStart ? Math.hypot(event.clientX - touchStart.x, event.clientY - touchStart.y) : Infinity;
      lastTouchAt = performance.now();
      if (touchCanRandomize && !touchDragged && moved <= 8 && !isControl(event.target)) randomizeTubes();
      touchStart = null; touchDragged = false; touchCanRandomize = false;
      scheduleIdleMotion();
    }, { passive: true });
    window.addEventListener("pointercancel", (event) => {
      if (event.pointerType !== "touch") return;
      touchStart = null; touchDragged = false; touchCanRandomize = false;
      scheduleIdleMotion();
    }, { passive: true });
    window.addEventListener("pointermove", (event) => {
      lastUserMove = performance.now(); cursorPointerType = event.pointerType || "mouse"; if (cursorPointerType === "touch") { lastTouchAt = lastUserMove; if (touchStart && Math.hypot(event.clientX - touchStart.x, event.clientY - touchStart.y) > 8) touchDragged = true; } cursor = { x: event.clientX, y: event.clientY };
      stopIdleMotion(); scheduleIdleMotion(); dispatchCursor(cursor.x, cursor.y);
    }, { passive: true });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) stopIdleMotion(); else scheduleIdleMotion(900);
    });
    scheduleIdleMotion();
    const randomColors = (count) => Array.from({ length: count }, () => "#" + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0"));
    window.addEventListener("click", (event) => {
      if (event.pointerType === "touch" || performance.now() - lastTouchAt < 700 || isControl(event.target)) return;
      randomizeTubes();
    });
  } catch (error) {
    canvas.hidden = true;
    console.warn('Interactive background could not be loaded.', error);
  }
}
function scheduleTubesBackground() {
  if (navigator.connection?.saveData) return;
  const startWhenIdle = () => {
    const run = () => { if (!document.hidden) initTubesBackground(); };
    if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 7000 });
    else window.setTimeout(run, 1800);
  };
  if (document.readyState === 'complete') startWhenIdle();
  else window.addEventListener('load', startWhenIdle, { once: true });
}
scheduleTubesBackground();
document.addEventListener("dblclick", async (event) => {
  const target = event.target.nodeType === 1 ? event.target : event.target.parentElement;
  if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
  const selected = window.getSelection()?.toString().trim();
  const textNode = target?.closest("h1,h2,h3,p,span,small,b,strong,em,button,article,footer,li,div");
  const text = selected || textNode?.innerText?.trim();
  if (!text) return;
  event.preventDefault();
  try {
    if (navigator.clipboard?.writeText) {
      try { await navigator.clipboard.writeText(text); }
      catch (_) {
        const field = document.createElement("textarea"); field.value = text; field.style.position = "fixed"; field.style.opacity = "0";
        document.body.append(field); field.select(); document.execCommand("copy"); field.remove();
      }
    } else {
      const field = document.createElement("textarea"); field.value = text; field.style.position = "fixed"; field.style.opacity = "0";
      document.body.append(field); field.select(); document.execCommand("copy"); field.remove();
    }

  } catch (_) { toast("مش قادر أنسخ النص دلوقتي"); }
});
function ensureFullStyles() {
  if (window.__stylesReady) return Promise.resolve();
  const link = document.getElementById('mainStylesheet');
  if (!link) return Promise.resolve();
  return new Promise(resolve => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      link.media = 'all';
      window.__stylesReady = true;
      resolve();
    };
    link.addEventListener('load', finish, { once: true });
    if (link.media === 'all' || link.dataset.loaded === '1') finish();
    window.setTimeout(finish, 3000);
  });
}
function toast(message) {
  const box = $("#toast"); box.textContent = message; box.classList.add("show"); clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove("show"), 2600);
}
function celebrate(count) {
  const layer = $("#celebration");
  for (let burst = 0; burst < 3; burst += 1) {
    const x = 16 + Math.random() * 68, y = 15 + Math.random() * 43;
    for (let i = 0; i < count / 3; i += 1) {
      const a = Math.PI * 2 * i / (count / 3), r = 45 + Math.random() * 90;
      const spark = document.createElement("i"); spark.className = Math.random() > .5 ? "spark soft" : "spark";
      spark.style.left = x + "%"; spark.style.top = y + "%";
      spark.style.setProperty("--x", Math.cos(a) * r + "px"); spark.style.setProperty("--y", Math.sin(a) * r + "px");
      layer.append(spark); setTimeout(() => spark.remove(), 1500);
    }
  }
}
async function begin() {
  if (started || (!previewMode && (!birthdayAt || Date.now() < birthdayAt.getTime()))) return;
  $("#startBtn").classList.remove("is-inviting");
  setHourglassHeat(0);
  await prepareJourneyMotion();
  if (started || (!previewMode && (!birthdayAt || Date.now() < birthdayAt.getTime()))) return;
  await ensureFullStyles();
  if (started || (!previewMode && (!birthdayAt || Date.now() < birthdayAt.getTime()))) return;
  if (!travelerDragInitialized) { setupTravelerDrag(); travelerDragInitialized = true; }
  started = true; document.body.classList.add("journey-open"); $("#countHint").textContent = "الليلة بدأت… خدي وقتك مع كل تفصيلة";
  $("#experience").classList.add("is-open", "birthday-active");
  $("#birthdayWelcome").classList.add("is-active");
  window.scrollTo({ top: 0, behavior: "smooth" });
  launchFireworks();
}
let startResponseShown = false, startResponseAt = 0;
$("#startBtn").addEventListener("click", () => {
  if (birthdayAt && Date.now() >= birthdayAt.getTime()) { begin(); return; }
  if (!startResponseShown) {
    startResponseShown = true; startResponseAt = Date.now(); $("#startResponse").hidden = false; $(".premiere-room").classList.add("has-response");
    void prepareJourneyMotion();
    return;
  }
  if (Date.now() - startResponseAt < 650) return;
  if (previewMode) begin(); else toast("سنعود في اليوم الموعود.. انتظرونا");
});
// Pull Cord Lamp interaction adapted from UI Moments (MIT license), fitted to the site palette.
const lampToggle = $('#lampToggle'); let lampPointer = null, skipLampClick = false;
function setLamp(on) {
  document.body.classList.toggle('is-lights-out', !on);
  lampToggle.setAttribute('aria-checked', String(on));
  lampToggle.setAttribute('aria-label', on ? 'إطفاء النور' : 'تشغيل النور');
  $('#lampHint').textContent = on ? 'نامي يا مريومه' : 'نامي بقى';
  lampToggle.classList.toggle('is-pulling', false);
}
lampToggle.addEventListener('pointerdown', e => { lampPointer = { y:e.clientY, pulled:false }; lampToggle.setPointerCapture(e.pointerId); });
lampToggle.addEventListener('pointermove', e => { if(!lampPointer)return; const dy=Math.max(0,e.clientY-lampPointer.y); lampToggle.style.setProperty('--cord-pull',Math.min(34,dy)+'px'); if(dy>24&&!lampPointer.pulled){lampPointer.pulled=true;lampToggle.classList.add('is-pulling');setLamp(lampToggle.getAttribute('aria-checked')!=='true');} });
lampToggle.addEventListener('pointerup',()=>{ if(lampPointer?.pulled){skipLampClick=true;setTimeout(()=>skipLampClick=false,0);} lampPointer=null;lampToggle.style.setProperty('--cord-pull','0px');lampToggle.classList.remove('is-pulling'); });
lampToggle.addEventListener('pointercancel',()=>{lampPointer=null;lampToggle.style.setProperty('--cord-pull','0px');lampToggle.classList.remove('is-pulling');});
lampToggle.addEventListener('click',e=>{if(skipLampClick){e.preventDefault();return;}setLamp(lampToggle.getAttribute('aria-checked')!=='true');});
$("#backHome").addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
function chapterReady(id) {
  return ({ letter: $("#envelope").classList.contains("open"), flight: $("#flightProgress").style.width === "100%", game: remainingOrbs < 6, flowers: true, cake: candleOut, wish: true })[id] || false;
}
function chapterPrompt(id) {
  return ({ letter: "اسحبي الختم عشان تقري الرسالة الأول ✧", flight: "قرّبيها من الشخص اللي مستنيها فوق ✧", game: "اختاري كرة مفاجأة الأول ✧", cake: "اتمني أمنية واطفي الشمعة الأول ✧" })[id] || "كمّلي اللحظة دي الأول ✧";
}
function openChapter(id) {
  if (!started) return;
  const current = $(".chapter.current")?.id, order = ["letter", "flight", "game", "flowers", "cake", "wish"];
  if (order.indexOf(id) > order.indexOf(current) && !chapterReady(current)) { toast(chapterPrompt(current)); return; }
  $$(".chapter").forEach((chapter) => chapter.classList.toggle("current", chapter.id === id));
  $$(".rail button").forEach((button) => button.classList.toggle("active", button.dataset.rail === id));
  window.scrollTo({ top: $("#experience").offsetTop, behavior: "smooth" });
}
$$(".next").forEach((button) => button.addEventListener("click", () => openChapter(button.dataset.next)));
$$(".rail button").forEach((button) => button.addEventListener("click", () => openChapter(button.dataset.rail)));
function setCountdownDigits(element, value) {
  const digits = [...value].map(Number);
  let strips = [...element.querySelectorAll('.count-roll-strip')];
  if (!element.dataset.rollReady) {
    element.replaceChildren();
    digits.forEach((digit) => {
      const window = document.createElement('span'); window.className = 'count-digit-window';
      const strip = document.createElement('span'); strip.className = 'count-roll-strip';
      for (let i = 0; i < 21; i += 1) { const item = document.createElement('i'); item.textContent = String(i % 10); strip.append(item); }
      strip.style.setProperty('--digit-index', String(10 + digit)); window.append(strip); element.append(window);
    });
    element.dataset.previousValue = value; element.dataset.rollReady = 'true'; element.setAttribute('aria-label', value); return;
  }
  const previous = [...element.dataset.previousValue].map(Number);
  strips.forEach((strip, index) => {
    let step = digits[index] - previous[index];
    if (step > 5) step -= 10;
    if (step < -5) step += 10;
    if (!step) return;
    let current = Number(strip.style.getPropertyValue('--digit-index'));
    if (current + step < 2 || current + step > 18) {
      strip.style.transition = 'none';
      current = 10 + previous[index];
      strip.style.setProperty('--digit-index', String(current));
      void strip.offsetHeight;
      strip.style.removeProperty('transition');
    }
    strip.style.setProperty('--digit-index', String(current + step));
  });
  element.dataset.previousValue = value; element.setAttribute('aria-label', value);
}function countdownColor(progress) {
  const stops = [[157, 188, 190], [209, 190, 143], [210, 151, 133]];
  const amount = Math.max(0, Math.min(1, (1 - progress) * 1.45));
  const first = amount < .5 ? stops[0] : stops[1], second = amount < .5 ? stops[1] : stops[2];
  const mix = amount < .5 ? amount * 2 : (amount - .5) * 2;
  return `rgb(${first.map((channel, index) => Math.round(channel + (second[index] - channel) * mix)).join(' ')})`;
}
function updateHourglass(remaining) {
  const total = birthdayAt.getTime() - hourglassStartsAt.getTime();
  const fraction = Math.max(0, Math.min(1, remaining / total));
  const visibleFraction = remaining > 0 ? Math.max(fraction, 0.30) : 0;
  const depthForAreaFraction = (amount, height, wideWidth, narrowWidth) => {
    if (amount <= 0) return 0;
    if (amount >= 1) return height;
    const taper = (wideWidth - narrowWidth) / height;
    const fullArea = ((wideWidth + narrowWidth) * height) / 2;
    const discriminant = Math.max(0, wideWidth ** 2 - 2 * taper * fullArea * amount);
    return (wideWidth - Math.sqrt(discriminant)) / taper;
  };
  const topDepth = depthForAreaFraction(visibleFraction, 41, 44, 4);
  const topY = 16 + topDepth;
  const inset = topDepth * (20 / 41);
  const leftX = 28 + inset, rightX = 72 - inset;
  const drained = 1 - visibleFraction;
  const bottomDepth = depthForAreaFraction(drained, 39, 44, 6);
  const bottomY = 104 - bottomDepth;
  const bottomInset = bottomDepth * (19 / 39);
  const bottomHalf = 22 - bottomInset;
  const bottomLeft = 50 - bottomHalf, bottomRight = 50 + bottomHalf;
  const topPath = "M28 16H72L" + rightX.toFixed(2) + " " + topY.toFixed(2) + "L" + leftX.toFixed(2) + " " + topY.toFixed(2) + "Z";
  const bottomPath = "M28 104H72L" + bottomRight.toFixed(2) + " " + bottomY.toFixed(2) + "L" + bottomLeft.toFixed(2) + " " + bottomY.toFixed(2) + "Z";
  const topSand = $("#hourglassTopSand"), bottomSand = $("#hourglassBottomSand");
  if (topSand.getAttribute("d") !== topPath) topSand.setAttribute("d", topPath);
  if (bottomSand.getAttribute("d") !== bottomPath) bottomSand.setAttribute("d", bottomPath);
  const stream = $("#hourglassStream"), streamPath = "M50 58V" + bottomY.toFixed(2);
  if (stream && stream.getAttribute("d") !== streamPath) stream.setAttribute("d", streamPath);
  const isRunning = Date.now() >= hourglassStartsAt.getTime() && remaining > 0;
  $("#hourglass").classList.toggle("is-running", isRunning);
  const hourglassLabel = fraction <= 0 ? "الساعة الرملية فرغت، وصل يوم الميلاد" : "الرمل المتبقي حتى عيد الميلاد";
  if ($("#hourglass").getAttribute("aria-label") !== hourglassLabel) $("#hourglass").setAttribute("aria-label", hourglassLabel);
}
let lastFinalTickSecond = -1, hourglassHeat = -1;
function setHourglassHeat(heat) {
  const value = Math.round(Math.max(0, Math.min(1, heat)) * 1000) / 1000;
  if (value === hourglassHeat) return;
  hourglassHeat = value;
  $("#hourglass")?.style.setProperty("--hg-heat", String(value));
}
function pulseFinalSecond(secondValue) {
  if (secondValue === lastFinalTickSecond) return;
  lastFinalTickSecond = secondValue;
  const cell = $("#ss")?.closest(".count-cell");
  if (!cell) return;
  cell.classList.remove("is-final-tick");
  void cell.offsetWidth;
  cell.classList.add("is-final-tick");
}
function tick() {
  if (!birthdayAt) { $("#countHint").textContent = "حدّدي موعد عيد الميلاد قبل الإطلاق"; return; }
  if (!started) $("#countHint").textContent = previewMode ? "وضع المعاينة مفتوح — زر البداية يفتح الرحلة" : "الرسالة هتفتح مع أول دقيقة من يومها";
  const remaining = birthdayAt.getTime() - Date.now();
  updateHourglass(Math.max(0, remaining));
  const countdown = $(".countdown");
  if (remaining > 0 && remaining <= 60000) {
    countdown.classList.add("is-final-minute");
    pulseFinalSecond(Math.ceil(remaining / 1000));
  } else {
    countdown.classList.remove("is-final-minute");
  }
  if (remaining <= 0) {
    setHourglassHeat(1);
    $("#startBtn").classList.add("is-inviting");
    const countdown = $(".countdown");
    if (!countdown.classList.contains("is-birthday")) {
      countdown.classList.add("is-birthday");
      countdown.replaceChildren();
      countdown.textContent = "النهارده يومك… كل سنة وإنتِ أجمل حاجة ✧";
    }
    $("#countHint").textContent = "الإشارة وصلت… حكايتك بدأت يا مريومه";
    $("#heroIntro").textContent = "Expect the unexpected 😉";
    $("#premiereTicket").classList.add("premiere-live");
    $(".premiere-room").classList.add("premiere-live");
    $(".premiere-title").innerHTML = "الليلة أخيرًا<br><em>بقت ليكي ✦</em>";
    $("#startBtn").textContent = "GO";
    if (!previewMode) begin();
    return;
  }
  // Round up to a whole second so the display never shows 00:00:00:00 before the target instant.
  const totalSeconds = Math.max(0, Math.ceil(remaining / 1000));
  const values = [Math.floor(totalSeconds / 86400), Math.floor(totalSeconds / 3600) % 24, Math.floor(totalSeconds / 60) % 60, totalSeconds % 60];
  const ids = ["dd", "hh", "mm", "ss"], palette = ["#f1e7d1", "#e4b94e", "#f1e7d1", "#e4b94e"];
  ids.forEach((id, i) => { const node = $("#" + id); node.closest(".count-cell").style.setProperty("--count-color", palette[i]); setCountdownDigits(node, String(values[i]).padStart(2, "0")); });
}
function scheduleTick() { tick(); setTimeout(scheduleTick, 1000 - (Date.now() % 1000)); }
scheduleTick();
const envelope = $('#envelope'); let pullAt = null;
function revealLetter() {
  if (envelope.classList.contains('open')) return;
  envelope.classList.add('open'); $('#envelopeHint').textContent = 'رسالتك وصلت…';
  setTimeout(() => $('#letterFull').classList.add('visible'), 430); celebrate(18);
}
$('#ribbon').addEventListener('pointerdown', (event) => { pullAt = event.clientY; $('#ribbon').setPointerCapture(event.pointerId); });
$('#ribbon').addEventListener('pointermove', (event) => { if (pullAt !== null && event.clientY - pullAt > 29) revealLetter(); });
$('#ribbon').addEventListener('pointerup', (event) => { if (pullAt !== null && event.clientY - pullAt > 12) revealLetter(); pullAt = null; });
$('#ribbon').addEventListener('click', revealLetter);
const flight = $('#characterScene'), girl = $('#girl'); let draggingGirl = false, offset = { x: 0, y: 0 };
girl.addEventListener('pointerdown', (event) => {
  draggingGirl = true; girl.setPointerCapture(event.pointerId);
  const r = girl.getBoundingClientRect(); offset = { x: event.clientX - r.left, y: event.clientY - r.top };
});
girl.addEventListener('pointermove', (event) => {
  if (!draggingGirl) return;
  const scene = flight.getBoundingClientRect();
  const x = Math.max(0, Math.min(scene.width - 86, event.clientX - scene.left - offset.x));
  const y = Math.max(0, Math.min(scene.height - 160, event.clientY - scene.top - offset.y));
  girl.style.left = x + 'px'; girl.style.top = y + 'px'; girl.style.bottom = 'auto';
  const target = $('.waiting').getBoundingClientRect(), own = girl.getBoundingClientRect();
  const d = Math.hypot(target.left + target.width / 2 - own.left - own.width / 2, target.top + target.height / 2 - own.top - own.height / 2);
  $('#flightProgress').style.width = Math.max(0, Math.min(100, 100 - d / 1.2)) + '%';
  if (d < 120) { $('#flightMessage').textContent = 'وصلتلك… والليلة لسه فيها حكايات.'; girl.querySelector('span').textContent = '✧'; $('#flightProgress').style.width = '100%'; }
});
girl.addEventListener('pointerup', () => { draggingGirl = false; });
girl.addEventListener('pointercancel', () => { draggingGirl = false; });
girl.addEventListener('keydown', (event) => {
  const delta = { ArrowUp: [0, -20], ArrowDown: [0, 20], ArrowLeft: [-20, 0], ArrowRight: [20, 0] }[event.key];
  if (!delta) return; event.preventDefault();
  girl.style.left = ((parseFloat(girl.style.left) || flight.clientWidth * .1) + delta[0]) + 'px';
  girl.style.top = ((parseFloat(girl.style.top) || flight.clientHeight - 188) + delta[1]) + 'px';
});
/* Midnight reveal and the new spring-flight sequence. */
const birthdayWelcome = $('#birthdayWelcome'), fireworksCanvas = $('#fireworksCanvas');
const letterRibbon = $('#letterRibbon'), letterReveal = $('#letterReveal'), newEnvelope = $('#birthdayEnvelope');
const slingshotScene = $('#slingshotScene'), traveler = $('#travelerCharacter'), waitingCharacter = $('#waitingCharacter');
const springCoil = $('#springCoil'), cakeDock = $('#cakeDock'), arrivalPicture = $('#arrivalPicture');
const flightScreen = $('#flightScreen');
let fireworksLoop = 0, flightState = 'waiting', launchFrame = 0, dragData = null, travelerDrag = null;
function launchFireworks() {
  if (!fireworksCanvas || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ctx=fireworksCanvas.getContext('2d');if(!ctx)return;
  const rockets=[],particles=[],confetti=[];let lastLaunch=0,portraitAt=0,confettiEnd=0;
  const resize=()=>{const dpr=Math.min(devicePixelRatio||1,1.5);fireworksCanvas.width=innerWidth*dpr;fireworksCanvas.height=innerHeight*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);};
  resize();addEventListener('resize',resize,{passive:true});
  const portraitObserver=new IntersectionObserver(entries=>{if(entries[0].isIntersecting&&!portraitAt){portraitAt=performance.now();birthdayWelcome.classList.add('is-portrait-moment');}}, {threshold:.4});
  portraitObserver.observe($('.portrait-burst-target'));
  const explode=(x,y,boost)=>{const colors=['#80eaff','#f27aa9','#f5d28e','#ffffff','#8ccaff'];for(let i=0,n=boost?72:42;i<n;i++){const a=i/n*Math.PI*2,s=1.2+Math.random()*(boost?4.5:3.2);particles.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,life:1,hue:colors[i%colors.length],size:1.3+Math.random()*2.2,gravity:.035});if(i%5===0)confetti.push({x,y,vx:Math.cos(a)*s*.7+(Math.random()-.5),vy:Math.sin(a)*s*.65,rot:Math.random()*6,spin:(Math.random()-.5)*.18,life:1,color:colors[(i+2)%colors.length],w:3+Math.random()*4,h:7+Math.random()*9});}};
  const frame=now=>{
    if(!birthdayWelcome.classList.contains('is-active')){ctx.clearRect(0,0,innerWidth,innerHeight);portraitObserver.disconnect();return;}
    const w=innerWidth,h=innerHeight,portrait=portraitAt>0,age=portrait?now-portraitAt:0,boost=portrait&&age<2700,stream=portrait&&age>2450&&age<7100;
    ctx.clearRect(0,0,w,h);
    const interval=boost?350:720;
    if(now-lastLaunch>interval){lastLaunch=now;rockets.push({x:w*(.09+Math.random()*.82),y:h+10,vx:(Math.random()-.5)*1.25,vy:-5.6-Math.random()*2.4,target:h*(.12+Math.random()*.28),hue:['#7be5ff','#f17da8','#f3d18a','#a7f0df'][Math.floor(Math.random()*4)]});}
    for(let i=rockets.length-1;i>=0;i--){const r=rockets[i];r.x+=r.vx;r.y+=r.vy;r.vy+=.024;ctx.globalAlpha=.4;ctx.strokeStyle=r.hue;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(r.x,r.y);ctx.lineTo(r.x-r.vx*2,r.y-r.vy*3);ctx.stroke();ctx.globalAlpha=1;if(r.y<=r.target||r.vy>=0){explode(r.x,r.y,boost);rockets.splice(i,1);}}
    for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.x+=p.vx;p.y+=p.vy;p.vy+=p.gravity;p.vx*=.992;p.life-=.012;ctx.globalAlpha=Math.max(0,p.life);ctx.fillStyle=p.hue;ctx.beginPath();ctx.arc(p.x,p.y,p.size,0,Math.PI*2);ctx.fill();if(p.life<=0)particles.splice(i,1);}
    if(stream&&now>confettiEnd){confettiEnd=now+72;confetti.push({x:Math.random()*w,y:-16,vx:(Math.random()-.5)*1.4,vy:1.3+Math.random()*2.2,rot:Math.random()*6,spin:(Math.random()-.5)*.12,life:1,color:['#7be5ff','#f17da8','#f3d18a','#fff'][Math.floor(Math.random()*4)],w:4+Math.random()*5,h:9+Math.random()*11});}
    for(let i=confetti.length-1;i>=0;i--){const p=confetti[i];p.x+=p.vx+Math.sin(now/600+p.rot)*.45;p.y+=p.vy;p.rot+=p.spin;p.life-=p.y>h+24?.04:.001;ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.rot);ctx.globalAlpha=Math.max(0,p.life);ctx.fillStyle=p.color;ctx.fillRect(-p.w/2,-p.h/2,p.w,p.h);ctx.restore();if(p.life<=0)confetti.splice(i,1);}
    ctx.globalAlpha=1;fireworksLoop=requestAnimationFrame(frame);
  };
  cancelAnimationFrame(fireworksLoop);fireworksLoop=requestAnimationFrame(frame);
}
function revealBirthdayLetter() {
  if(newEnvelope.classList.contains('is-open')) return;
  newEnvelope.classList.add('is-open'); letterReveal.hidden=false;
  $('#toFlight').disabled=false; celebrate(22);
}
let ribbonStart=null, ribbonMoved=0;
letterRibbon.addEventListener('pointerdown',e=>{ribbonStart=e.clientX;ribbonMoved=0;letterRibbon.setPointerCapture(e.pointerId);});
letterRibbon.addEventListener('pointermove',e=>{if(ribbonStart===null)return;const dx=e.clientX-ribbonStart;ribbonMoved=Math.max(ribbonMoved,Math.abs(dx));letterRibbon.style.setProperty('--pull-x',`${Math.max(-160,Math.min(160,dx))}px`);if(ribbonMoved>78)revealBirthdayLetter();});
letterRibbon.addEventListener('pointerup',()=>{if(ribbonMoved>34)revealBirthdayLetter();ribbonStart=null;letterRibbon.style.setProperty('--pull-x','0px');});
letterRibbon.addEventListener('pointercancel',()=>{ribbonStart=null;letterRibbon.style.setProperty('--pull-x','0px');});
letterRibbon.addEventListener('click',revealBirthdayLetter);
$('#toFlight').addEventListener('click',()=>{
  if($('#toFlight').disabled)return;
  birthdayWelcome.classList.add('is-leaving');setTimeout(()=>{birthdayWelcome.classList.remove('is-active','is-leaving');$('#flightScreen').classList.add('is-active');flightState='waiting';const video=$('.boy-gesture-video'),source=video?.querySelector('source[data-src]');if(source){source.src=source.dataset.src;source.removeAttribute('data-src');video.load();}video?.play().catch(()=>{});$('#flightScreen').scrollIntoView({behavior:'smooth',block:'start'});},420);
});
function setCoil(x1,y1,x2,y2,pull=0){
  const dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy)||1,lift=Math.min(50,14+pull*.13),bend=Math.min(26,len*.07);
  const c1x=x1+dx*.28+bend,c1y=y1+dy*.24-lift;
  const c2x=x1+dx*.72-bend,c2y=y1+dy*.76+lift*.12;
  springCoil.setAttribute('d',`M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`);
  springCoil.style.strokeWidth=String(2.2+Math.min(1.8,pull/130));
}
function clearCoil(){springCoil.setAttribute('d','');springCoil.style.strokeWidth='';springCoil.style.opacity='';}
function centerInScene(el){const r=el.getBoundingClientRect(),s=slingshotScene.getBoundingClientRect();return{x:r.left-s.left+r.width/2,y:r.top-s.top+r.height/2};}
function pullReady(dx,dy){
  const small=slingshotScene.clientWidth<900,pull=Math.hypot(dx,dy),minimum=small?84:104,minX=small?32:52,minY=small?40:45;
  if(pull<minimum||dx>-minX||dy<minY)return false;
  const center=centerInScene(traveler),target=centerInScene(waitingCharacter),needed={x:target.x-center.x,y:target.y-center.y};
  const dot=((-dx)*needed.x+(-dy)*needed.y)/(pull*(Math.hypot(needed.x,needed.y)||1));
  return dot>=.42;
}
function updateTether(dx,dy,pull){
  if(!dragData)return;
  const endX=dragData.anchor.x+dx,endY=dragData.anchor.y+dy;
  setCoil(dragData.anchor.x,dragData.anchor.y,endX,endY,pull);
}
/* Balloon / string / girl are three layers of the same photo, so the balloon can lift first. */
const STRING_TOP_RATIO = 440 / 1520, STRING_BOTTOM_RATIO = 672 / 1520;
function travelerLayers(){return {balloon:$('#travelerBalloon'),string:$('#travelerString'),body:$('#travelerBody')};}
function resetTravelerLayers(){
  const l=travelerLayers(),all=[l.body,l.string,l.balloon].filter(Boolean);
  if(!all.length)return;
  if(window.gsap)gsap.set(all,{y:0,rotation:0,scaleY:1});
  else all.forEach(el=>{el.style.transform='';});
  if(l.string)l.string.style.transformOrigin='';
  $$('.traveler-shadow').forEach(node=>node.remove());
}
function resetTraveler(message='الشد كان خفيف… رجعت مكانها، جربي شدة أقوى'){
  flightState='waiting';traveler.classList.remove('is-dragging','is-ready','is-launching');dragData=null;clearCoil();
  if(window.gsap)gsap.to(traveler,{x:0,y:0,rotation:0,scale:1,duration:.9,ease:'elastic.out(1,.55)',onComplete:()=>travelerDrag?.update(true)});
  else{traveler.style.transform='';traveler.style.left='';traveler.style.top='';traveler.style.bottom='';}
  resetTravelerLayers();
  $('#flightStatus').textContent=message;
  setTimeout(()=>{if(flightState==='waiting')$('#flightStatus').textContent='هي تحت عالشمال… وهو مستني فوق عاليمين';},1900);
}
function showArrivalSequence(){
  if(flightState==='met')return;
  flightState='met';clearCoil();travelerDrag?.disable();traveler.classList.remove('is-launching','is-dragging','is-ready');
  $('#flightStatus').textContent='وصلتوا لبعض… ✨';
  const finish=()=>{
    slingshotScene.classList.add('is-arrived');arrivalPicture.setAttribute('aria-hidden','false');
    $('#flightStatus').textContent='لحظة حلوة… وبعدها مفاجأة مستنياكي';
    if(window.gsap){gsap.fromTo(arrivalPicture,{autoAlpha:0,y:24,scale:.92},{autoAlpha:1,y:0,scale:1,duration:1.05,ease:'power2.out'});}
    setTimeout(()=>{
      slingshotScene.classList.add('cake-ready');cakeDock.classList.add('cake-ready');cakeDock.setAttribute('aria-hidden','false');flightScreen.classList.add('cake-view');requestAnimationFrame(()=>flightScreen.scrollIntoView({behavior:'smooth',block:'start'}));
      if(window.gsap)gsap.to(arrivalPicture,{scale:.78,y:-16,duration:.85,ease:'power2.inOut'});
    },1150);
    setTimeout(()=>{cakeDock.classList.add('prompt-ready');$('#flightStatus').textContent='التورتة مستنياكي… لفيها وبعدين اضغطي الزر';},2650);
  };
  if(window.gsap){
    gsap.timeline().to([traveler,waitingCharacter],{y:'-=4',duration:.42,ease:'sine.out',stagger:.06})
      .to('#coupleGroup',{autoAlpha:0,scale:.92,duration:.52,ease:'power1.inOut'},'+=.18')
      .add(finish);
  }else{setTimeout(finish,480);}
}
function flyTowardBoy(startX=0,startY=0){
  if(flightState==='launching'||flightState==='met')return;
  flightState='launching';traveler.classList.remove('is-dragging','is-ready');traveler.classList.add('is-launching');
  $('#flightStatus').textContent='استعدي… البلونة هتشيلك ✦';travelerDrag?.disable();
  const sceneRect=slingshotScene.getBoundingClientRect(),girlRect=traveler.getBoundingClientRect(),boyRect=waitingCharacter.getBoundingClientRect();
  const current={x:girlRect.left-sceneRect.left+girlRect.width/2,y:girlRect.top-sceneRect.top+girlRect.height/2};
  const flyScale=.78;
  const safeCenterY=girlRect.height*flyScale*.79+12;
  const targetCenterY=boyRect.top-sceneRect.top+boyRect.height*.62+Math.max(52,girlRect.height*.22);
  const destination={x:boyRect.left-sceneRect.left-girlRect.width*flyScale*.48-18,y:Math.min(sceneRect.height-girlRect.height*flyScale/2-12,Math.max(targetCenterY,safeCenterY))};
  const dx=destination.x-current.x,dy=destination.y-current.y,endX=startX+dx,endY=startY+dy;
  const curve=[{x:startX,y:startY},{x:startX+dx*.22-24,y:startY+dy*.18-34},{x:startX+dx*.67+16,y:startY+dy*.62-26},{x:endX,y:endY}];
  const done=()=>{clearCoil();showArrivalSequence();};
  const {balloon,string,body}=travelerLayers();
  if(!window.gsap||!balloon||!string||!body){
    if(window.gsap&&window.MotionPathPlugin){
      gsap.registerPlugin(MotionPathPlugin);
      gsap.to(traveler,{duration:2.25,ease:'power2.inOut',rotation:0,motionPath:{path:curve,curviness:.72},onComplete:done});
    }else{
      traveler.style.transition='transform 2.2s cubic-bezier(.2,.72,.2,1)';traveler.style.transform=`translate(${endX}px,${endY}px)`;setTimeout(done,2250);
    }
    return;
  }
  // 1) the balloon tugs the string taut · 2) her feet leave the ground · 3) it carries her up to him
  const box=traveler.getBoundingClientRect();
  const naturalRatio=string.naturalWidth?string.naturalWidth/string.naturalHeight:715/1520;
  const contentH=Math.min(box.height,box.width/naturalRatio)||box.height;
  const handY=((box.height-contentH)+contentH*STRING_BOTTOM_RATIO)/box.height*100;
  string.style.transformOrigin='50% '+(isFinite(handY)?handY.toFixed(2):'44.2')+'%';
  const stringLen=Math.max(1,contentH*(STRING_BOTTOM_RATIO-STRING_TOP_RATIO));
  const rise=Math.max(26,contentH*.13),lift=Math.max(30,contentH*.16);
  const shadow=document.createElement('i');
  shadow.className='traveler-shadow';
  shadow.style.left=(girlRect.left-sceneRect.left+girlRect.width*.16)+'px';
  shadow.style.top=(girlRect.top-sceneRect.top+girlRect.height*.94)+'px';
  shadow.style.width=(girlRect.width*.66)+'px';
  slingshotScene.append(shadow);
  if(window.MotionPathPlugin)gsap.registerPlugin(MotionPathPlugin);
  const flyProps=window.MotionPathPlugin?{motionPath:{path:curve,curviness:.72}}:{x:endX,y:endY};
  // one shared state keeps balloon, string and hand glued together whatever the easing does
  const rig={rise:0,lift:0};
  const paint=()=>{
    gsap.set(balloon,{y:-(rig.rise+rig.lift)});
    gsap.set(string,{y:-rig.lift,scaleY:1+rig.rise/stringLen});
    gsap.set(body,{y:-rig.lift});
  };
  paint();
  const tl=gsap.timeline();
  tl.to(rig,{rise,duration:.68,ease:'power2.out',onUpdate:paint},0)
    .to(balloon,{rotation:-4,duration:.68,ease:'sine.out'},0)
    .to(traveler,{rotation:-1.6,duration:.68,ease:'sine.out'},0)
    .add(()=>{$('#flightStatus').textContent='البلونة طلعت… رجليها هتسيب الأرض ✦';},.62)
    .to(rig,{lift:lift*.2,duration:.3,ease:'power2.out',onUpdate:paint},.66)
    .to(rig,{lift,duration:.55,ease:'power2.in',onUpdate:paint},.96)
    .to(traveler,{rotation:1.8,duration:.55,ease:'sine.inOut'},.96)
    .to(shadow,{scale:.3,opacity:0,duration:1.25,ease:'power2.in'},.66)
    .add(()=>{$('#flightStatus').textContent='طايرة… ناحية اللي مستنيها ✦';celebrate(10);},1.55)
    .to(traveler,Object.assign({duration:2.1,ease:'power1.inOut',rotation:0,scale:flyScale,onComplete:done},flyProps),1.62)
    .to(body,{rotation:3.2,duration:.5,yoyo:true,repeat:2,ease:'sine.inOut'},1.62);
  setTimeout(()=>shadow.remove(),5800);
  window.__launchTl=tl;
}
function assessTravelerRelease(instance){
  if(flightState!=='dragging'||!dragData)return;
  const dx=instance.x-dragData.startX,dy=instance.y-dragData.startY;
  traveler.classList.remove('is-dragging');clearCoil();
  if(!pullReady(dx,dy)){resetTraveler();return;}
  dragData=null;flyTowardBoy(instance.x,instance.y);
}function setupTravelerDrag(){
  if(window.gsap&&window.Draggable){
    gsap.registerPlugin(Draggable,window.MotionPathPlugin);
    travelerDrag=Draggable.create(traveler,{type:'x,y',bounds:slingshotScene,dragResistance:.22,allowContextMenu:false,onPress:function(){
      if(flightState!=='waiting'){this.endDrag();return;}
      resetTravelerLayers();
      dragData={startX:this.x,startY:this.y,anchor:centerInScene(traveler),ready:false};
      flightState='dragging';traveler.classList.add('is-dragging');traveler.style.setProperty('--pull-depth','0');
      $('#flightStatus').textContent='اسحبيها لتحت وشمال بهدوء';
    },onDrag:function(){
      if(flightState!=='dragging'||!dragData)return;
      const dx=this.x-dragData.startX,dy=this.y-dragData.startY,pull=Math.hypot(dx,dy),ready=dx<-58&&dy>50&&pull>122;
      updateTether(dx,dy,pull);traveler.style.setProperty('--pull-depth',String(Math.min(1,pull/190)));
      if(ready){
        traveler.classList.add('is-ready');
        if(!dragData.ready){dragData.ready=true;gsap.to(springCoil,{opacity:0,duration:.2,ease:'power1.out'});}
        $('#flightStatus').textContent='تمام… سيبيها تطير لمكانه';
      }else{
        traveler.classList.remove('is-ready');
        if(dragData.ready){dragData.ready=false;gsap.to(springCoil,{opacity:1,duration:.16});}
        $('#flightStatus').textContent=dx<0&&dy>0?'كمّلي الشد لتحت وشمال شوية':'اسحبيها لتحت وشمال عشان البالونة تشيلها';
      }
    },onRelease:function(){assessTravelerRelease(this);}})[0];
  }else{
    let pointer=null;
    traveler.addEventListener('pointerdown',e=>{
      if(flightState!=='waiting'||e.button!==0)return;
      const b=traveler.getBoundingClientRect(),s=slingshotScene.getBoundingClientRect();
      pointer={id:e.pointerId,x:e.clientX,y:e.clientY,baseLeft:b.left-s.left,baseTop:b.top-s.top,width:b.width,height:b.height,dx:0,dy:0,startX:b.left-s.left+b.width/2,startY:b.top-s.top+b.height/2};
      dragData={startX:0,startY:0,anchor:{x:pointer.startX,y:pointer.startY},ready:false};flightState='dragging';traveler.setPointerCapture(e.pointerId);traveler.classList.add('is-dragging');e.preventDefault();
    });
    traveler.addEventListener('pointermove',e=>{
      if(!pointer||e.pointerId!==pointer.id)return;
      const wantedX=e.clientX-pointer.x,wantedY=e.clientY-pointer.y,sceneRect=slingshotScene.getBoundingClientRect();
      const dx=Math.max(-pointer.baseLeft,Math.min(sceneRect.width-pointer.baseLeft-pointer.width,wantedX));
      const dy=Math.max(-pointer.baseTop,Math.min(sceneRect.height-pointer.baseTop-pointer.height,wantedY));
      const pull=Math.hypot(dx,dy),ready=pullReady(dx,dy);pointer.dx=dx;pointer.dy=dy;
      traveler.style.transform=`translate(${dx}px,${dy}px)`;updateTether(dx,dy,pull);
      if(ready){traveler.classList.add('is-ready');springCoil.style.opacity='0';}
      else{traveler.classList.remove('is-ready');springCoil.style.opacity='1';}
    });
    traveler.addEventListener('pointerup',e=>{if(!pointer||e.pointerId!==pointer.id)return;const{dx,dy}=pointer;pointer=null;clearCoil();if(pullReady(dx,dy))flyTowardBoy(dx,dy);else resetTraveler();});
    traveler.addEventListener('pointercancel',()=>{pointer=null;resetTraveler();});
  }
}
function launchWithAssist(){if(flightState!=='waiting')return;$('#flightStatus').textContent='إطلاق مساعد…';flyTowardBoy(0,0);}
traveler.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();launchWithAssist();}});
$('#launchShortcut').addEventListener('click',launchWithAssist);
if($('#cakeDock')&&$('#cake .cake-room'))cakeDock.append($('#cake .cake-room'));
const surprises = ['ضحكتك أحنّ صوت في الدنيا. دي أول مفاجأة ليكي.', 'اختاري أغنية بتحبيها… والليلة ليكي.', 'حاجة بتحبيها مستنياكي قريب.', 'خروجة لطيفة على مزاجك، إنتِ تختاري المكان.', 'رسالة تانية مخصوص ليكي وقت ما تحبي.', 'أمنيتي ليكي: سنة هادية وقلب مطمّن.'];
const orbColors = ['#c86e58', '#d0ad73', '#688d83', '#c4a76e', '#9a7553', '#b88568'], orbGlyphs = ['✧', '✿', '✦', '♡', '❋', '✧'];
surprises.forEach((_, i) => {
  const orb = document.createElement('button'); orb.type = 'button'; orb.className = 'orb'; orb.textContent = orbGlyphs[i]; orb.dataset.prize = String(i);
  orb.setAttribute('aria-label', 'كرة مفاجأة ' + (i + 1));
  orb.style.background = 'radial-gradient(circle at 32% 27%, #fff9, ' + orbColors[i] + ' 43%, #183238 130%)';
  orb.addEventListener('click', () => chooseOrb(orb)); $('#orbRack').append(orb);
});
function chooseOrb(orb) {
  selectedOrb?.classList.remove('selected'); selectedOrb = orb; orb.classList.add('selected');
  const r = orb.getBoundingClientRect(), glass = $('#machineGlass').getBoundingClientRect();
  $('#claw').style.left = ((r.left + r.width / 2 - glass.left) / glass.width * 100) + '%';
}
$('#leftClaw').addEventListener('click', () => { $('#claw').style.left = Math.max(5, (parseFloat($('#claw').style.left) || 50) - 8) + '%'; });
$('#rightClaw').addEventListener('click', () => { $('#claw').style.left = Math.min(95, (parseFloat($('#claw').style.left) || 50) + 8) + '%'; });
$('#machineGlass').addEventListener('pointerdown', (event) => {
  if (event.target.closest('.orb')) return;
  const r = $('#machineGlass').getBoundingClientRect(); $('#claw').style.left = Math.max(3, Math.min(97, (event.clientX - r.left) / r.width * 100)) + '%';
});
$('#grabBtn').addEventListener('click', () => {
  if (!selectedOrb) {
    const candidates = $$('.orb:not(.gone)'); if (!candidates.length) { toast('كل المفاجآت اتاخدت… الليلة كلها ليكي'); return; }
    const x = parseFloat($('#claw').style.left) || 50;
    selectedOrb = candidates.reduce((best, orb) => Math.abs((orb.offsetLeft + orb.offsetWidth / 2) / $('#orbRack').clientWidth * 100 - x) < Math.abs((best.offsetLeft + best.offsetWidth / 2) / $('#orbRack').clientWidth * 100 - x) ? orb : best);
  }
  const orb = selectedOrb, surprise = surprises[Number(orb.dataset.prize)]; $('#claw').style.height = '180px';
  setTimeout(() => { orb.classList.add('gone'); setTimeout(() => {
    orb.remove(); selectedOrb = null; remainingOrbs -= 1; $('#claw').style.height = '88px';
    $('#orbCount').textContent = String(remainingOrbs).padStart(2, '0') + ' / 06'; $('#prizeResult').textContent = surprise; celebrate(12);
  }, 330); }, 300);
});
function turntable(controlId, modelId, multiplier) {
  const control = $('#' + controlId), model = $('#' + modelId); let lastX = null;
  control.addEventListener('pointerdown', (event) => { lastX = event.clientX; control.setPointerCapture(event.pointerId); });
  control.addEventListener('pointermove', (event) => {
    if (lastX === null) return; angle += (event.clientX - lastX) * multiplier; lastX = event.clientX;
    model.style.transform = 'rotateY(' + angle + 'deg) rotateX(' + Math.sin(angle / 65) * 4 + 'deg)';
  });
  ['pointerup', 'pointercancel'].forEach((name) => control.addEventListener(name, () => { lastX = null; }));
}

function extinguish() {
  if (candleOut) return; candleOut = true;
  if (micFrame) cancelAnimationFrame(micFrame); micFrame = 0;
  micStream?.getTracks().forEach((track) => track.stop()); micStream = null;
  micContext?.close().catch(() => {}); micContext = null;
  $('#blowBtn')?.classList.remove('is-listening'); $('#blowBtn').textContent = 'اتمنّي أمنية ✨';
  $('#cakeHint').textContent = 'طفت الشمعة… خلي أمنيتك قريبة من قلبك.';
  $('#flame')?.classList.add('out'); window.birthday3D?.cake?.extinguish();
  slingshotScene.classList.add('wish-made'); arrivalPicture.classList.add('balloon-release'); $('#flightStatus').textContent='أمنيتك طلعت للسما… ✨'; toast("اتمنّيتي؟ خلي الأمنية بينك وبين النجوم ✧"); celebrate(45);
}
async function startBlowDetection() {
  if(candleOut)return;
  if(micFrame){extinguish();return;}
  if (!navigator.mediaDevices?.getUserMedia) { $('#cakeHint').textContent = 'المتصفح ده مش بيدعم المايك. جرّبي فتح الموقع في Chrome أو Edge.'; return; }
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false } });
    const Audio = window.AudioContext || window.webkitAudioContext; micContext = new Audio();
    const source = micContext.createMediaStreamSource(micStream), analyser = micContext.createAnalyser(); analyser.fftSize = 1024; source.connect(analyser);
    const samples = new Uint8Array(analyser.fftSize); let aboveSince = 0;
    $('#blowBtn').classList.add('is-listening'); $('#blowBtn').textContent = 'انفخي… أو اضغطي للإطفاء';
    $('#cakeHint').textContent = 'بنسمع النفخة لحظيًا عشان نطفي الشمعة؛ الصوت مش بيتسجل.';
    const listen = (now) => {
      if (candleOut || !micContext) return; analyser.getByteTimeDomainData(samples);
      let energy = 0; for (let i = 0; i < samples.length; i += 1) { const d = (samples[i] - 128) / 128; energy += d * d; }
      const rms = Math.sqrt(energy / samples.length);
      if (rms > .105) { if (!aboveSince) aboveSince = now; if (now - aboveSince > 260) { extinguish(); return; } } else aboveSince = 0;
      micFrame = requestAnimationFrame(listen);
    };
    micFrame = requestAnimationFrame(listen);
  } catch (_) {
    micStream?.getTracks().forEach((track) => track.stop()); micStream = null;
    $('#cakeHint').textContent = 'اسمحي للمتصفح باستخدام المايك، وبعدها اضغطي الزر تاني.';
    $('#blowBtn').classList.remove('is-listening'); $('#blowBtn').textContent = 'حاولي تاني';
  }
}
$('#blowBtn').addEventListener('click', extinguish);
$('#wishForm').addEventListener('submit', (event) => {
  event.preventDefault(); const wish = $('#wishText').value.trim(); if (!wish) return;
  try { localStorage.setItem('mariamBirthdayWish', JSON.stringify({ wish, createdAt: new Date().toISOString() })); } catch (_) { /* may be disabled */ }
  $('#wishForm').hidden = true; $('#wishThanks').hidden = false; celebrate(30);
});
$('#musicBtn').addEventListener('click', () => {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext, context = new Audio();
    [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
      const oscillator = context.createOscillator(), volume = context.createGain(), start = context.currentTime + index * .13;
      oscillator.type = 'sine'; oscillator.frequency.value = frequency;
      volume.gain.setValueAtTime(.0001, start); volume.gain.exponentialRampToValueAtTime(.035, start + .04); volume.gain.exponentialRampToValueAtTime(.0001, start + .9);
      oscillator.connect(volume); volume.connect(context.destination); oscillator.start(start); oscillator.stop(start + 1);
    }); setTimeout(() => context.close(), 1800);
  } catch (_) { toast('الصوت غير متاح في المتصفح ده'); }
});




// Interactive 3D particle galaxy: four spiral arms, perspective depth, orbit drag, and zoom.
function initGalaxy() {
  const canvas = document.querySelector('#galaxyCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const particles = [];
  for (let i = 0; i < 2900; i += 1) {
    const arm = Math.floor(Math.random() * 4);
    const radius = Math.pow(Math.random(), .63) * 360;
    const spread = (Math.random() - .5) * (.1 + radius * .00125);
    const theta = arm * Math.PI / 2 + radius * .011 + spread;
    particles.push({ x: Math.cos(theta) * radius, y: Math.sin(theta) * radius, z: (Math.random() - .5) * (18 + radius * .2), radius, size: Math.random() * 1.65 + .25, phase: Math.random() * Math.PI * 2 });
  }
  let width = 0, height = 0, dpr = 1, rotY = -.26, rotX = .34, zoom = 1, dragging = false, lastX = 0, lastY = 0, visible = true, raf = 0;
  function draw(time) {
    ctx.clearRect(0, 0, width, height);
    if (!width || !height) return;
    const cx = width * .51, cy = height * .49, scale = Math.min(width / 760, height / 530) * zoom;
    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(width, height) * .34);
    core.addColorStop(0, '#d8a86a24'); core.addColorStop(.3, '#5f8d7920'); core.addColorStop(1, '#10171900');
    ctx.fillStyle = core; ctx.fillRect(0, 0, width, height);
    const spin = reducedMotion.matches ? rotY : rotY + time * .000035;
    const cs = Math.cos(spin), sn = Math.sin(spin), cxr = Math.cos(rotX), sxr = Math.sin(rotX), focal = 760;
    const projected = [];
    for (const p of particles) {
      const x1 = p.x * cs - p.y * sn, y1 = p.x * sn + p.y * cs;
      const y2 = y1 * cxr - p.z * sxr, z2 = y1 * sxr + p.z * cxr;
      const perspective = focal / (focal + z2 + 350);
      projected.push({ x: cx + x1 * scale * perspective, y: cy + y2 * scale * perspective, r: Math.max(.35, p.size * perspective), depth: z2, radius: p.radius, phase: p.phase });
    }
    projected.sort((a, b) => a.depth - b.depth);
    for (const p of projected) {
      if (p.x < -5 || p.x > width + 5 || p.y < -5 || p.y > height + 5) continue;
      const twinkle = reducedMotion.matches ? .7 : .56 + Math.sin(time * .0011 + p.phase) * .22;
      const color = p.radius < 66 ? `rgba(244,207,139,${twinkle})` : p.radius < 210 ? `rgba(147,190,172,${twinkle * .85})` : `rgba(235,220,190,${twinkle * .75})`;
      ctx.beginPath(); ctx.fillStyle = color; ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 32 * scale);
    glow.addColorStop(0, '#fff0c8'); glow.addColorStop(.13, '#eac17e'); glow.addColorStop(.42, '#d77d58aa'); glow.addColorStop(1, '#d77d5800');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, 32 * scale, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff4d5'; ctx.beginPath(); ctx.arc(cx, cy, Math.max(1.5, 3.3 * scale), 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-.12); ctx.strokeStyle = '#c6a16c20'; ctx.lineWidth = 1;
    for (const rx of [.43, .69]) { ctx.beginPath(); ctx.ellipse(0, 0, width * rx * .38, height * rx * .22, 0, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
  }
  function resize() {
    const r = canvas.getBoundingClientRect(); dpr = Math.min(devicePixelRatio || 1, 1.5); width = r.width; height = r.height;
    canvas.width = Math.max(1, Math.round(width * dpr)); canvas.height = Math.max(1, Math.round(height * dpr)); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); draw(performance.now());
  }
  function frame(time) { raf = 0; if (!visible || document.hidden) return; draw(time); if (!reducedMotion.matches) raf = requestAnimationFrame(frame); }
  function resume() { if (visible && !document.hidden && !raf && !reducedMotion.matches) raf = requestAnimationFrame(frame); }
  canvas.addEventListener('pointerdown', (event) => { dragging = true; lastX = event.clientX; lastY = event.clientY; canvas.setPointerCapture(event.pointerId); });
  canvas.addEventListener('pointermove', (event) => { if (!dragging) return; rotY += (event.clientX - lastX) * .006; rotX = Math.max(-1.05, Math.min(1.05, rotX + (event.clientY - lastY) * .004)); lastX = event.clientX; lastY = event.clientY; if (reducedMotion.matches) draw(performance.now()); });
  ['pointerup', 'pointercancel'].forEach((name) => canvas.addEventListener(name, () => { dragging = false; }));
  canvas.addEventListener('wheel', (event) => { event.preventDefault(); zoom = Math.max(.68, Math.min(1.85, zoom * (event.deltaY > 0 ? .92 : 1.08))); draw(performance.now()); }, { passive: false });
  canvas.addEventListener('keydown', (event) => {
    const step = .08;
    if (event.key === 'ArrowLeft') rotY -= step; else if (event.key === 'ArrowRight') rotY += step;
    else if (event.key === 'ArrowUp') rotX = Math.min(1.05, rotX + step); else if (event.key === 'ArrowDown') rotX = Math.max(-1.05, rotX - step);
    else if (event.key === '+' || event.key === '=') zoom = Math.min(1.85, zoom * 1.08); else if (event.key === '-') zoom = Math.max(.68, zoom * .92); else return;
    event.preventDefault(); draw(performance.now());
  });
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver((entries) => { visible = entries[0].isIntersecting; if (visible) resume(); else if (raf) { cancelAnimationFrame(raf); raf = 0; } }).observe(document.querySelector('#home'));
  document.addEventListener('visibilitychange', () => { if (document.hidden && raf) { cancelAnimationFrame(raf); raf = 0; } else resume(); });
  reducedMotion.addEventListener?.('change', () => { if (reducedMotion.matches && raf) { cancelAnimationFrame(raf); raf = 0; draw(performance.now()); } else resume(); });
  resize(); resume();
}
initGalaxy();



async function initializeBirthday3D() {
  let THREE;
  try { THREE = await import('three'); } catch (_) {
    turntable('bouquetControl', 'bouquetModel', .72); turntable('cakeControl', 'cakeModel', .82); return;
  }
  function material(color, roughness = .48, extra = {}) { return new THREE.MeshStandardMaterial({ color, roughness, metalness: .04, ...extra }); }
  function tube(points, radius, mat, segments = 28) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    return new THREE.Mesh(new THREE.TubeGeometry(curve, segments, radius, 8, false), mat);
  }
  function flowerHead(parent, position, color, seed) {
    const flower = new THREE.Group(); flower.position.set(...position); flower.rotation.y = seed * .09 - .25; flower.rotation.x = -.12 + seed * .025;
    const petalGeo = new THREE.SphereGeometry(1, 14, 10);
    const petalMat = material(color, .34), innerMat = material(seed % 2 ? '#f1d4ac' : '#d78363', .4), centerMat = material('#b47743', .4, { metalness: .18 });
    for (let ring = 0; ring < 2; ring += 1) {
      const count = ring ? 7 : 10, radius = ring ? .17 : .27;
      for (let i = 0; i < count; i += 1) {
        const a = i / count * Math.PI * 2 + ring * .22, petal = new THREE.Mesh(petalGeo, ring ? innerMat : petalMat);
        petal.position.set(Math.cos(a) * radius, Math.sin(a) * radius, ring ? .1 : 0);
        petal.rotation.z = a - Math.PI / 2; petal.scale.set(ring ? .12 : .145, ring ? .21 : .28, .075); petal.castShadow = true; flower.add(petal);
      }
    }
    const center = new THREE.Mesh(new THREE.SphereGeometry(.145, 18, 14), centerMat); center.position.z = .16; center.scale.z = .72; flower.add(center);
    const seedGeo = new THREE.SphereGeometry(.018, 7, 5), seedMat = material('#f1d6a0', .45);
    for (let i = 0; i < 9; i += 1) { const a = i * 2.4, dot = new THREE.Mesh(seedGeo, seedMat); dot.position.set(Math.cos(a) * .09, Math.sin(a) * .09, .26); flower.add(dot); }
    parent.add(flower);
  }
  function bouquetModel() {
    const group = new THREE.Group();
    const stemMat = material('#526e59', .78), leafMat = material('#78906d', .48), paperMat = material('#cbb99d', .72), edgeMat = material('#ead8ba', .52), ribbonMat = material('#bd7557', .38), goldMat = material('#d1ad70', .31, { metalness: .35 });
    const flowerDefs = [
      { p: [-.93, 1.48, .05], c: '#c86e58' }, { p: [-.48, 1.94, -.13], c: '#e6d8be' },
      { p: [.12, 2.16, -.1], c: '#d38b6d' }, { p: [.77, 1.83, -.1], c: '#e8dfc8' },
      { p: [1.05, 1.37, .08], c: '#c86e58' }, { p: [.36, 1.48, .24], c: '#b97a5b' },
      { p: [-.42, 1.35, .28], c: '#e8d8b9' }
    ];
    const stemBase = [0, -1.53, -.08];
    flowerDefs.forEach(({ p }, i) => {
      const x = p[0], y = p[1], z = p[2];
      group.add(tube([stemBase, [x * .34, -.38, z * .35], [x * .78, .6, z], p], .027, stemMat, 34));
      for (let j = 0; j < 2; j += 1) {
        const t = .31 + j * .24, lx = x * t, ly = -.85 + j * .42, side = (i + j) % 2 ? 1 : -1;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 9), leafMat);
        leaf.position.set(lx + side * .26, ly, z + .12); leaf.rotation.z = side * .72; leaf.rotation.x = -.22;
        leaf.scale.set(.12, .34, .045); leaf.castShadow = true; group.add(leaf);
      }
      flowerHead(group, p, flowerDefs[i].c, i);
    });
    const wrap = new THREE.Mesh(new THREE.CylinderGeometry(1.19, .44, 1.88, 9, 1, true), new THREE.MeshStandardMaterial({ color: '#cbbb9e', roughness: .7, side: THREE.DoubleSide }));
    wrap.position.y = -.88; wrap.rotation.y = .16; wrap.castShadow = true; group.add(wrap);
    const innerWrap = new THREE.Mesh(new THREE.CylinderGeometry(1.04, .4, 1.78, 9, 1, true), material('#e1d1b6', .85, { side: THREE.DoubleSide }));
    innerWrap.position.set(0, -.86, -.045); innerWrap.rotation.y = .16; group.add(innerWrap);
    const seamMat = material('#aa9376', .68);
    for (let i = 0; i < 9; i += 1) {
      const a = i / 9 * Math.PI * 2 + .16;
      const seam = tube([[Math.cos(a) * 1.17, .05, Math.sin(a) * 1.17], [Math.cos(a) * .78, -.84, Math.sin(a) * .78], [Math.cos(a) * .45, -1.78, Math.sin(a) * .45]], .008, seamMat, 18); group.add(seam);
    }
    const tie = new THREE.Mesh(new THREE.TorusGeometry(.73, .035, 9, 48), ribbonMat); tie.rotation.x = Math.PI / 2; tie.position.set(0, -.55, .02); group.add(tie);
    const bow = new THREE.Group(); bow.position.set(0, -.57, .68);
    const loopGeo = new THREE.TorusGeometry(.2, .04, 9, 26, Math.PI * 1.75);
    const leftLoop = new THREE.Mesh(loopGeo, ribbonMat); leftLoop.rotation.z = .38; leftLoop.scale.set(1.15, .77, .65); bow.add(leftLoop);
    const rightLoop = leftLoop.clone(); rightLoop.rotation.z = Math.PI + .38; bow.add(rightLoop);
    const knot = new THREE.Mesh(new THREE.SphereGeometry(.09, 14, 10), goldMat); knot.scale.set(1,.8,.7); bow.add(knot);
    bow.add(tube([[0,-.04,0],[-.14,-.32,.02],[-.25,-.56,.02]], .045, ribbonMat, 16));
    bow.add(tube([[.02,-.04,0],[.18,-.3,.04],[.3,-.49,.03]], .045, ribbonMat, 16)); group.add(bow);
    const accent = new THREE.Mesh(new THREE.TorusGeometry(.52,.018,8,48), goldMat); accent.rotation.x = Math.PI/2; accent.position.y=-1.72; group.add(accent);
    group.rotation.y = -.18;
    return { group, camera: [0,.2,8.1], target: [0,.1,0], idle: .12 };
  }
  function cakeModel() {
    const group = new THREE.Group();
    const rich = (color, roughness, metalness = 0, clearcoat = 0) => new THREE.MeshPhysicalMaterial({ color, roughness, metalness, clearcoat, clearcoatRoughness: .18 });
    const milkCake = rich('#63301f', .54), lowerCake = rich('#743721', .5), ganache = rich('#35120b', .16, .02, .9), ganacheEdge = rich('#40170e', .22, .03, .72);
    const cream = rich('#f7dfbd', .3), creamLight = rich('#fff0d5', .28), gold = rich('#d49a39', .2, .72, .35), goldLight = rich('#f1c56b', .22, .58, .28);
    const berry = rich('#c82f3d', .25, .02, .45), leafMat = rich('#416c3d', .5), chocolateChip = rich('#2a0e09', .28), redRibbon = rich('#c51e2d', .19, .08, .65), candleMat = rich('#fff2d8', .25), wickMat = rich('#30180e', .7);
    const pearlGeo = new THREE.SphereGeometry(.043, 12, 9), smallSphere = new THREE.SphereGeometry(1, 14, 10);
    function add(mesh, x, y, z, scale) { mesh.position.set(x, y, z); if (scale) mesh.scale.set(...scale); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); return mesh; }
    function lathe(points, material, segments = 48) { return new THREE.Mesh(new THREE.LatheGeometry(points.map(point => new THREE.Vector2(point[0], point[1])), segments), material); }
    function sideTexture() {
      const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 256;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#71371f'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < 5400; i += 1) { const shade = Math.random() > .5 ? '#a65b31' : '#35150e'; ctx.globalAlpha = .025 + Math.random() * .075; ctx.fillStyle = shade; ctx.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 1 + Math.random() * 3, 1 + Math.random() * 2); }
      ctx.globalAlpha = 1; const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.wrapS = THREE.RepeatWrapping; texture.repeat.set(2.2, 1); return texture;
    }
    const spongeMaterial = new THREE.MeshPhysicalMaterial({ map: sideTexture(), color: '#fff1e4', roughness: .58, clearcoat: .08 });
    const board = new THREE.Mesh(new THREE.CylinderGeometry(1.88, 1.91, .11, 96), gold); add(board, 0, -1.48, 0);
    const boardRim = new THREE.Mesh(new THREE.TorusGeometry(1.84, .035, 10, 96), goldLight); boardRim.rotation.x = Math.PI / 2; add(boardRim, 0, -1.405, 0);
    const boardFoot = new THREE.Mesh(new THREE.CylinderGeometry(.24, .34, .22, 48), rich('#8d5724', .28, .45)); add(boardFoot, 0, -1.64, 0);
    const footBase = new THREE.Mesh(new THREE.CylinderGeometry(.62, .7, .08, 56), gold); add(footBase, 0, -1.79, 0);

    // The lower chocolate tier, with rounded frosting and generous ganache drips.
    const lowerBase = new THREE.Mesh(new THREE.CylinderGeometry(1.58, 1.62, .12, 96), lowerCake); add(lowerBase, 0, -1.34, 0);
    const lowerSide = new THREE.Mesh(new THREE.CylinderGeometry(1.52, 1.59, 1.08, 96, 1, true), spongeMaterial); add(lowerSide, 0, -.76, 0);
    const lowerGanacheTop = new THREE.Mesh(new THREE.CylinderGeometry(1.57, 1.57, .13, 96), ganache); add(lowerGanacheTop, 0, -.205, 0);
    const lowerCap = new THREE.Mesh(new THREE.TorusGeometry(1.51, .045, 12, 96), ganacheEdge); lowerCap.rotation.x = Math.PI / 2; add(lowerCap, 0, -.265, 0);
    const lowerDripCount = 32;
    for (let i = 0; i < lowerDripCount; i += 1) {
      const a = i / lowerDripCount * Math.PI * 2, depth = .16 + ((i * 7) % 11) / 100, radius = 1.515;
      const drop = new THREE.Mesh(smallSphere, ganacheEdge); drop.position.set(Math.cos(a) * radius, -.25 - depth / 2, Math.sin(a) * radius); drop.scale.set(.066 + (i % 3) * .008, depth * .72, .066 + (i % 3) * .008); drop.castShadow = true; group.add(drop);
      if (i % 2 === 0) { const bead = new THREE.Mesh(pearlGeo, goldLight); bead.position.set(Math.cos(a) * 1.57, -.9, Math.sin(a) * 1.57); bead.castShadow = true; group.add(bead); }
    }
    const lowerBaseTrim = new THREE.Mesh(new THREE.TorusGeometry(1.57, .065, 12, 96), ganache); lowerBaseTrim.rotation.x = Math.PI / 2; add(lowerBaseTrim, 0, -1.27, 0);

    // Smaller upper tier, finished with another glossy chocolate crown.
    const upperFoot = new THREE.Mesh(new THREE.CylinderGeometry(1.16, 1.2, .10, 88), ganacheEdge); add(upperFoot, 0, -.16, 0);
    const upperSide = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.15, 1.03, 88, 1, true), new THREE.MeshPhysicalMaterial({ map: spongeMaterial.map, color: '#f5d8c4', roughness: .54, clearcoat: .08 })); add(upperSide, 0, .39, 0);
    const upperGanacheTop = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.12, .12, 88), ganache); add(upperGanacheTop, 0, .965, 0);
    const upperRim = new THREE.Mesh(new THREE.TorusGeometry(1.08, .04, 12, 88), ganacheEdge); upperRim.rotation.x = Math.PI / 2; add(upperRim, 0, .91, 0);
    for (let i = 0; i < 24; i += 1) {
      const a = i / 24 * Math.PI * 2, depth = .09 + ((i * 5) % 9) / 100, radius = 1.085;
      const drip = new THREE.Mesh(smallSphere, ganacheEdge); drip.position.set(Math.cos(a) * radius, .91 - depth / 2, Math.sin(a) * radius); drip.scale.set(.052, depth * .72, .052); drip.castShadow = true; group.add(drip);
    }
    const upperPearlTrim = new THREE.Mesh(new THREE.TorusGeometry(1.05, .026, 9, 88), goldLight); upperPearlTrim.rotation.x = Math.PI / 2; add(upperPearlTrim, 0, .42, 0);

    function rosette(x, y, z, scale = 1, tint = ganacheEdge) {
      const blossom = new THREE.Group(); blossom.position.set(x, y, z);
      for (let petal = 0; petal < 7; petal += 1) {
        const a = petal / 7 * Math.PI * 2, curl = new THREE.Mesh(smallSphere, petal % 2 ? ganache : tint);
        curl.position.set(Math.cos(a) * .105 * scale, .025 * scale + Math.sin(a * 2) * .018 * scale, Math.sin(a) * .105 * scale);
        curl.scale.set(.072 * scale, .048 * scale, .105 * scale); curl.rotation.y = -a; curl.castShadow = true; blossom.add(curl);
      }
      const points = []; for (let p = 0; p <= 44; p += 1) { const t = p / 44, a = t * Math.PI * 4.2, r = (.092 * (1 - t) + .008) * scale; points.push([Math.cos(a) * r, .07 * scale + .025 * Math.sin(t * Math.PI * 2) * scale, Math.sin(a) * r]); }
      blossom.add(tube(points, .027 * scale, tint, 52));
      const center = new THREE.Mesh(new THREE.SphereGeometry(.035 * scale, 12, 9), goldLight); center.position.y = .09 * scale; blossom.add(center);
      group.add(blossom); return blossom;
    }
    // Piped chocolate roses and gold pearls decorate both tiers.
    for (let i = 0; i < 14; i += 1) { const a = i / 14 * Math.PI * 2; rosette(Math.cos(a) * 1.38, -.24, Math.sin(a) * 1.38, .82 + (i % 3) * .06, i % 2 ? ganache : ganacheEdge); }
    for (let i = 0; i < 9; i += 1) { const a = i / 9 * Math.PI * 2; rosette(Math.cos(a) * .91, 1.0, Math.sin(a) * .91, .72 + (i % 2) * .07, i % 2 ? ganacheEdge : ganache); }

    function strawberry(x, z, size = 1, tilt = 0) {
      const fruit = new THREE.Group(); fruit.position.set(x, 1.015, z); fruit.rotation.z = tilt; fruit.rotation.y = Math.atan2(x, z);
      const shape = [[0, 0], [.055, .015], [.105, .055], [.145, .13], [.15, .22], [.125, .31], [.075, .39], [0, .42]].map(p => new THREE.Vector2(p[0] * size, p[1] * size));
      const body = new THREE.Mesh(new THREE.LatheGeometry(shape, 28), berry); body.castShadow = true; fruit.add(body);
      for (let seed = 0; seed < 22; seed += 1) { const y = .06 + (seed % 6) * .045, a = seed * 2.399, r = (.12 - (y - .06) * .18) * size; const dot = new THREE.Mesh(new THREE.SphereGeometry(.012 * size, 7, 5), goldLight); dot.position.set(Math.cos(a) * r, y * size, Math.sin(a) * r); fruit.add(dot); }
      for (let leaf = 0; leaf < 5; leaf += 1) { const a = leaf / 5 * Math.PI * 2, blade = new THREE.Mesh(smallSphere, leafMat); blade.position.set(Math.cos(a) * .06 * size, .39 * size, Math.sin(a) * .06 * size); blade.scale.set(.035 * size, .018 * size, .105 * size); blade.rotation.y = a; fruit.add(blade); }
      group.add(fruit);
    }
    strawberry(-.62, -.49, .84, -.25); strawberry(.58, -.5, .78, .2); strawberry(-.63, .43, .7, .26);

    // Chocolate truffles, broken chocolate shards and tiny gold pearls.
    for (let i = 0; i < 7; i += 1) {
      const a = (i + .5) / 7 * Math.PI * 2, x = Math.cos(a) * .72, z = Math.sin(a) * .72, r = .105 + (i % 2) * .018;
      const truffle = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), i % 2 ? ganache : chocolateChip); truffle.position.set(x, 1.035, z); truffle.castShadow = true; group.add(truffle);
      for (let chip = 0; chip < 16; chip += 1) { const u = chip * 2.399, v = Math.acos(1 - 2 * (chip + .5) / 16), fleck = new THREE.Mesh(new THREE.TetrahedronGeometry(.018), chip % 4 === 0 ? goldLight : ganacheEdge); fleck.position.set(x + Math.sin(v) * Math.cos(u) * r, 1.035 + Math.cos(v) * r, z + Math.sin(v) * Math.sin(u) * r); group.add(fleck); }
    }
    for (let i = 0; i < 22; i += 1) { const a = i * 2.399, radius = .48 + (i % 4) * .12, ball = new THREE.Mesh(new THREE.SphereGeometry(.025 + (i % 3) * .008, 10, 8), i % 2 ? gold : goldLight); ball.position.set(Math.cos(a) * radius, 1.04, Math.sin(a) * radius); ball.castShadow = true; group.add(ball); }
    const shardShape = new THREE.Shape(); shardShape.moveTo(-.13, 0); shardShape.lineTo(.14, 0); shardShape.lineTo(.055, .36); shardShape.lineTo(-.06, .3); shardShape.closePath();
    const shardGeo = new THREE.ExtrudeGeometry(shardShape, { depth: .055, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: .025, bevelThickness: .025 });
    for (let i = 0; i < 4; i += 1) { const a = i / 4 * Math.PI * 2 + .35, shard = new THREE.Mesh(shardGeo, chocolateChip); shard.position.set(Math.cos(a) * .9, 1.025, Math.sin(a) * .9); shard.rotation.y = -a; shard.rotation.x = -.12; shard.castShadow = true; group.add(shard); }

    // A handwritten cream inscription lies on the top tier.
    const labelCanvas = document.createElement('canvas'); labelCanvas.width = 1024; labelCanvas.height = 270;
    const labelCtx = labelCanvas.getContext('2d'); labelCtx.clearRect(0, 0, labelCanvas.width, labelCanvas.height); labelCtx.textAlign = 'center'; labelCtx.textBaseline = 'middle';
    let inscriptionSize = 144; labelCtx.font = `italic 800 ${inscriptionSize}px "Segoe Script", "Brush Script MT", cursive`; while (labelCtx.measureText('Mariiooomma').width > 960 && inscriptionSize > 92) { inscriptionSize -= 4; labelCtx.font = `italic 800 ${inscriptionSize}px "Segoe Script", "Brush Script MT", cursive`; }
    labelCtx.lineJoin = 'round'; labelCtx.lineWidth = 18; labelCtx.strokeStyle = '#35150d'; labelCtx.shadowColor = '#f6d99a'; labelCtx.shadowBlur = 24; labelCtx.strokeText('Mariiooomma', 512, 116); labelCtx.shadowBlur = 0; labelCtx.fillStyle = '#fff1c6'; labelCtx.fillText('Mariiooomma', 512, 116); labelCtx.font = 'bold 54px cursive'; labelCtx.fillText('♡', 512, 220);
    const labelTexture = new THREE.CanvasTexture(labelCanvas); labelTexture.colorSpace = THREE.SRGBColorSpace; labelTexture.needsUpdate = true; labelTexture.minFilter = THREE.LinearFilter;
    const inscription = new THREE.Mesh(new THREE.PlaneGeometry(1.9, .5), new THREE.MeshBasicMaterial({ map: labelTexture, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, toneMapped: false })); inscription.rotation.x = -Math.PI / 2; inscription.renderOrder = 12; add(inscription, 0, 1.055, .14);
    // Three vanilla candles, with a red satin bow on the taller center candle.
    const flameGroups = [], flameLights = [], smokeClouds = [];
    const candlePositions = [{ x: 0, z: -.4, h: .78 }, { x: -.42, z: -.26, h: .57 }, { x: .43, z: -.22, h: .62 }];
    const flameProfile = [[0, 0], [.035, .035], [.074, .12], [.066, .2], [.042, .29], [.018, .36], [0, .4]].map(p => new THREE.Vector2(p[0], p[1]));
    const flameMat = new THREE.MeshStandardMaterial({ color: '#ffb44f', emissive: '#ff681c', emissiveIntensity: 2.8, roughness: .2 });
    const flameCore = new THREE.MeshBasicMaterial({ color: '#fff2bc' });
    candlePositions.forEach((pos, i) => {
      const baseY = 1.02, height = pos.h, candle = new THREE.Group(); candle.position.set(pos.x, baseY, pos.z);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(.064, .073, height, 24), candleMat); body.position.y = height / 2; candle.add(body);
      const stripes = []; for (let step = 0; step <= 96; step += 1) { const t = step / 96, a = t * Math.PI * 2 * 2.5; stripes.push([Math.cos(a) * .067, t * (height - .04) + .02, Math.sin(a) * .067]); }
      candle.add(tube(stripes, .014, goldLight, 100));
      const wick = new THREE.Mesh(new THREE.CylinderGeometry(.009, .01, .065, 8), wickMat); wick.position.y = height + .025; candle.add(wick); group.add(candle);
      const flame = new THREE.Group(); flame.position.set(pos.x, baseY + height + .05, pos.z); flame.add(lathe(flameProfile.map(p => [p.x, p.y]), flameMat, 20));
      const inner = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [.025, .025], [.04, .09], [.03, .17], [0, .23]].map(p => new THREE.Vector2(p[0], p[1])), 16), flameCore); inner.position.z = .008; flame.add(inner);
      const light = new THREE.PointLight('#ff9a46', 1.65, 3.7, 1.7); light.position.y = .14; flame.add(light); group.add(flame); flameGroups.push(flame); flameLights.push(light);
      for (let puffIndex = 0; puffIndex < 3; puffIndex += 1) { const puff = new THREE.Mesh(new THREE.SphereGeometry(.035 + puffIndex * .012, 9, 8), new THREE.MeshBasicMaterial({ color: '#d8cfc1', transparent: true, opacity: .28, depthWrite: false })); puff.position.set(pos.x + (puffIndex - 1) * .025, baseY + height + .12, pos.z); puff.visible = false; group.add(puff); smokeClouds.push({ mesh: puff, baseY: puff.position.y, offset: puffIndex * 90 }); }
      if (i === 0) {
        const bow = new THREE.Group(); bow.position.set(pos.x, baseY + height * .52, pos.z + .08);
        const loop = new THREE.Mesh(new THREE.TorusGeometry(.16, .048, 12, 32, Math.PI * 1.72), redRibbon); loop.scale.set(1.25, .76, .65); loop.rotation.z = .38; bow.add(loop);
        const otherLoop = loop.clone(); otherLoop.rotation.z = Math.PI + .38; bow.add(otherLoop);
        const knot = new THREE.Mesh(new THREE.SphereGeometry(.075, 16, 12), redRibbon); knot.scale.set(1, .78, .65); bow.add(knot);
        const tailShape = new THREE.Shape(); tailShape.moveTo(-.04, .02); tailShape.lineTo(.04, .02); tailShape.lineTo(.22, -.27); tailShape.lineTo(0, -.21); tailShape.lineTo(-.2, -.3); tailShape.closePath();
        const tailGeo = new THREE.ExtrudeGeometry(tailShape, { depth: .018, bevelEnabled: true, bevelSize: .008, bevelThickness: .008, bevelSegments: 2 });
        const leftTail = new THREE.Mesh(tailGeo, redRibbon); leftTail.position.set(-.04, -.05, .025); leftTail.rotation.z = .18; bow.add(leftTail);
        const rightTail = new THREE.Mesh(tailGeo, redRibbon); rightTail.position.set(.05, -.05, .02); rightTail.rotation.z = -.28; bow.add(rightTail); group.add(bow);
      }
    });
    let snuffed = false;
    function extinguishFlame() { if (snuffed) return; snuffed = true; flameGroups.forEach(flame => { flame.visible = false; }); const now = performance.now(); smokeClouds.forEach(cloud => { cloud.mesh.visible = true; cloud.mesh.userData.start = now + cloud.offset; cloud.mesh.userData.baseY = cloud.baseY; }); }
    function update(time) {
      if (!snuffed) { flameGroups.forEach((flame, i) => { const flicker = 1 + Math.sin(time * .018 + i * 1.9) * .09 + Math.sin(time * .047 + i) * .035; flame.scale.set(.92 + flicker * .08, flicker, .92 + flicker * .08); flame.rotation.z = Math.sin(time * .012 + i) * .055; flameLights[i].intensity = 1.45 + Math.sin(time * .025 + i) * .28; }); }
      else smokeClouds.forEach(cloud => { if (!cloud.mesh.visible) return; const age = (time - cloud.mesh.userData.start) / 900; if (age < 0) return; cloud.mesh.position.y = cloud.mesh.userData.baseY + age * .3; cloud.mesh.scale.setScalar(1 + age * 2); cloud.mesh.material.opacity = Math.max(0, .28 - age * .25); if (age > 1) cloud.mesh.visible = false; });
    }
    group.rotation.y = -.12;
    return { group, camera: [0, 2.65, 8.3], target: [0, .18, 0], idle: .045, flameGroups, update, extinguish: extinguishFlame };
  }
function mountThreeStage(THREE, canvas, model, flameClick) {
  try {
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    const scene = new THREE.Scene();
    const rect = canvas.getBoundingClientRect();
    const camera = new THREE.PerspectiveCamera(34, Math.max(1, rect.width) / Math.max(1, rect.height), .1, 80);
    camera.position.set(...model.camera);
    const target = new THREE.Vector3(...model.target); camera.lookAt(target);
    scene.add(new THREE.HemisphereLight('#fff0d8', '#253b35', 1.9));
    const key = new THREE.DirectionalLight('#fff1dc', 2.6); key.position.set(-3, 5, 6); scene.add(key);
    const rim = new THREE.DirectionalLight('#d99869', 1.4); rim.position.set(4, 2, -4); scene.add(rim);
    const fill = new THREE.PointLight('#91b3a0', .7, 9); fill.position.set(2, -1, 4); scene.add(fill);
    scene.add(model.group);
    const stage = canvas.parentElement;
    stage.classList.add('has-3d');
    let width = rect.width, height = rect.height, visible = false, looping = false, dragging = false, pointerStart = null, previous = null, lastTime = 0, zoom = 1;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    function draw(time = performance.now()) {
      if (width > 0 && height > 0) {
        if (!reduce.matches && model.update) model.update(time);
        renderer.render(scene, camera);
      }
    }
    function loop(time) {
      if (!visible || document.hidden || reduce.matches) { renderer.setAnimationLoop(null); looping = false; draw(time); return; }
      const dt = Math.min(40, lastTime ? time - lastTime : 16); lastTime = time;
      if (!dragging) model.group.rotation.y += model.idle * dt / 1000;
      if (model.update) model.update(time);
      renderer.render(scene, camera);
    }
    function resume() {
      if (!visible || document.hidden) return;
      if (reduce.matches) { draw(); return; }
      if (!looping) { looping = true; renderer.setAnimationLoop(loop); }
    }
    function pause() { if (looping) { renderer.setAnimationLoop(null); looping = false; } }
    function resize() {
      const r = canvas.getBoundingClientRect(); width = r.width; height = r.height;
      if (!width || !height) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); renderer.setSize(width, height, false);
      camera.aspect = width / height; camera.updateProjectionMatrix(); draw();
    }
    const resizeObserver = new ResizeObserver(resize); resizeObserver.observe(canvas);
    const visibilityObserver = new IntersectionObserver(entries => {
      visible = entries[0].isIntersecting;
      if (visible) resume(); else pause();
    }); visibilityObserver.observe(stage);
    document.addEventListener('visibilitychange', () => document.hidden ? pause() : resume());
    reduce.addEventListener?.('change', () => reduce.matches ? (pause(), draw()) : resume());
    let pressedPoint = null;
    canvas.addEventListener('pointerdown', event => { pressedPoint = { x: event.clientX, y: event.clientY }; }, { passive: true });
    canvas.addEventListener('pointerup', event => {
      if (!pressedPoint || Math.hypot(event.clientX - pressedPoint.x, event.clientY - pressedPoint.y) >= 7 || !model.flameGroups && !model.flameGroup || !flameClick) { pressedPoint = null; return; }
      const box = canvas.getBoundingClientRect(), raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(new THREE.Vector2(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1), camera);
      const targets = model.flameGroups || [model.flameGroup];
      if (targets.some(target => target && raycaster.intersectObject(target, true).length)) flameClick();
      pressedPoint = null;
    });
    if (window.gsap && window.Draggable) {
      const proxy = document.createElement('div'); proxy.className = 'three-drag-proxy'; stage.append(proxy);
      Draggable.create(proxy, { trigger: canvas, type: 'x,y', dragResistance: .02, allowContextMenu: false,
        onPress: function() { dragging = true; previous = { x: this.x, y: this.y }; },
        onDrag: function() {
          if (!previous) return;
          const dx = this.x - previous.x, dy = this.y - previous.y;
          model.group.rotation.y += dx * .012;
          model.group.rotation.x = Math.max(-.48, Math.min(.42, model.group.rotation.x + dy * .008));
          previous = { x: this.x, y: this.y }; draw();
        },
        onRelease: function() { dragging = false; previous = null; }
      });
    } else {
      canvas.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        dragging = true; previous = { x: event.clientX, y: event.clientY };
        canvas.setPointerCapture(event.pointerId);
      });
      canvas.addEventListener('pointermove', event => {
        if (!dragging || !previous) return;
        const dx = event.clientX - previous.x, dy = event.clientY - previous.y;
        model.group.rotation.y += dx * .012;
        model.group.rotation.x = Math.max(-.48, Math.min(.42, model.group.rotation.x + dy * .008));
        previous = { x: event.clientX, y: event.clientY }; draw();
      });
      canvas.addEventListener('pointerup', () => { dragging = false; previous = null; });
      canvas.addEventListener('pointercancel', () => { dragging = false; previous = null; });
    }    canvas.addEventListener('wheel', event => {
      event.preventDefault(); zoom = Math.max(.76, Math.min(1.32, zoom * (event.deltaY > 0 ? .94 : 1.06)));
      camera.position.z = model.camera[2] / zoom; camera.updateProjectionMatrix(); draw();
    }, { passive: false });
    canvas.addEventListener('keydown', event => {
      const step = .09;
      if (event.key === 'ArrowLeft') model.group.rotation.y -= step;
      else if (event.key === 'ArrowRight') model.group.rotation.y += step;
      else if (event.key === 'ArrowUp') model.group.rotation.x = Math.min(.42, model.group.rotation.x + step);
      else if (event.key === 'ArrowDown') model.group.rotation.x = Math.max(-.48, model.group.rotation.x - step);
      else if (event.key === '+' || event.key === '=') zoom = Math.min(1.32, zoom * 1.06);
      else if (event.key === '-') zoom = Math.max(.76, zoom * .94);
      else return;
      camera.position.z = model.camera[2] / zoom; event.preventDefault(); draw();
    });
    resize();
    return { renderer, scene, camera, model, cleanup: () => { pause(); resizeObserver.disconnect(); visibilityObserver.disconnect(); renderer.dispose(); } };
  } catch (_) { canvas.parentElement?.classList.remove('has-3d'); return null; }
}
async function bootBirthday3D() {
  let bouquet = null, cake = null;
  try { bouquet = mountThreeStage(THREE, $('#bouquet3d'), bouquetModel(), null); } catch (_) { $('#bouquetControl').classList.remove('has-3d'); }
  if (!bouquet) turntable('bouquetControl', 'bouquetModel', .72);
  try {
    const model = cakeModel();
    cake = mountThreeStage(THREE, $('#cake3d'), model, () => extinguish());
    if (cake && candleOut) model.extinguish();
    if (!cake) turntable('cakeControl', 'cakeModel', .82);
  } catch (_) { $('#cakeControl').classList.remove('has-3d'); turntable('cakeControl', 'cakeModel', .82); }
  window.birthday3D = { bouquet, cake: cake ? cake.model : null };
}
}
let birthday3DInit = null;
function requestBirthday3D() {
  if (!birthday3DInit) birthday3DInit = initializeBirthday3D();
  return birthday3DInit;
}
if ('IntersectionObserver' in window) {
  const birthday3DObserver = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    birthday3DObserver.disconnect();
    void requestBirthday3D();
  }, { rootMargin: '220px 0px' });
  [$('#bouquet3d'), $('#cake3d')].filter(Boolean).forEach(stage => birthday3DObserver.observe(stage));
} else {
  document.querySelectorAll('.next').forEach(button => button.addEventListener('click', () => {
    if (button.dataset.next === 'flowers' || button.dataset.next === 'cake') void requestBirthday3D();
  }));
}


