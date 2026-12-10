"use strict";
const $ = (selector, root = document) => root.querySelector(selector);
const birthdayAt = new Date("2027-01-01T22:00:00Z");
const hourglassStartsAt = new Date("2026-12-01T22:00:00Z");

function seedStars() {
  const field = $("#stars");
  for (let i = 0; i < 108; i += 1) {
    const star = document.createElement("i");
    star.className = "star";
    star.style.left = Math.random() * 100 + "%";
    star.style.top = Math.random() * 100 + "%";
    star.style.opacity = String(.13 + Math.random() * .42);
    star.style.animationDelay = Math.random() * 4 + "s";
    star.style.setProperty("--drift-x", (Math.random() * 20 - 10).toFixed(1) + "px");
    star.style.setProperty("--drift-y", (Math.random() * 22 - 11).toFixed(1) + "px");
    star.style.animationDuration = 14 + Math.random() * 22 + "s";
    field.append(star);
  }
}
seedStars();

async function initTubesBackground() {
  const canvas = $("#tubeBackground");
  if (!canvas || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  try {
    const module = await import("https://cdn.jsdelivr.net/npm/threejs-components@0.0.19/build/cursors/tubes1.min.js");
    const TubesCursor = module.default;
    const scene = TubesCursor(canvas, {
      tubes: {
        colors: ["#f967fb", "#53bc28", "#6958d5"],
        lights: { intensity: 200, colors: ["#83f36e", "#fe8a2e", "#ff008a", "#60aed5"] }
      }
    });
    window.birthdayTubeBackground = scene;
    let lastMove = performance.now();
    let pointer = { x: innerWidth / 2, y: innerHeight / 2 };
    let pointerType = "mouse";
    let touchStart = null;
    let touchDragged = false;
    let lastTouchAt = 0;
    let idleTarget = null;
    let idleFrom = null;
    let idleStarted = 0;
    let idleDuration = 0;
    let nextIdleAt = lastMove + 2400;
    const dispatchCursor = (x, y) => {
      canvas.dispatchEvent(new PointerEvent("pointermove", {
        clientX: x, clientY: y, pointerId: 1, pointerType, bubbles: false
      }));
      canvas.dispatchEvent(new MouseEvent("mousemove", { clientX: x, clientY: y, bubbles: false }));
    };
    window.addEventListener("pointerdown", event => {
      if (event.pointerType === "touch") {
        touchStart = { x: event.clientX, y: event.clientY };
        touchDragged = false;
      }
    }, { passive: true });
    window.addEventListener("pointerup", event => {
      if (event.pointerType === "touch") setTimeout(() => { touchStart = null; }, 800);
    }, { passive: true });
    window.addEventListener("pointermove", event => {
      lastMove = performance.now();
      pointerType = event.pointerType || "mouse";
      if (pointerType === "touch") {
        lastTouchAt = lastMove;
        if (touchStart && Math.hypot(event.clientX - touchStart.x, event.clientY - touchStart.y) > 8) touchDragged = true;
      }
      pointer = { x: event.clientX, y: event.clientY };
      idleTarget = null;
      nextIdleAt = lastMove + 2400;
      dispatchCursor(pointer.x, pointer.y);
    }, { passive: true });
    const driftCursor = time => {
      if (document.hidden) {
        requestAnimationFrame(driftCursor);
        return;
      }
      if (time - lastMove > 2400) {
        if (!idleTarget && time >= nextIdleAt) {
          idleFrom = pointer;
          idleTarget = { x: Math.random() * innerWidth, y: Math.random() * innerHeight };
          idleStarted = time;
          idleDuration = 2400 + Math.random() * 2600;
        }
        if (idleTarget) {
          const t = Math.min(1, (time - idleStarted) / idleDuration);
          const eased = t * t * (3 - 2 * t);
          pointer = {
            x: idleFrom.x + (idleTarget.x - idleFrom.x) * eased,
            y: idleFrom.y + (idleTarget.y - idleFrom.y) * eased
          };
          dispatchCursor(pointer.x, pointer.y);
          if (t >= 1) {
            idleTarget = null;
            nextIdleAt = time + 700 + Math.random() * 1700;
          }
        }
      }
      requestAnimationFrame(driftCursor);
    };
    requestAnimationFrame(driftCursor);
    const randomColors = count => Array.from({ length: count },
      () => "#" + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0"));
    window.addEventListener("click", event => {
      if (touchDragged || (event.pointerType === "touch" && performance.now() - lastTouchAt < 700)) return;
      if (event.target.closest("h1,h2,h3,p,span,small,b,strong,em,button,img,.count-cell,.premiere-response,.ticket-stamp")) return;
      const tubes = scene.tubes;
      if (!tubes?.setColors || !tubes?.setLightsColors) return;
      tubes.setColors(randomColors(3));
      tubes.setLightsColors(randomColors(4));
    });
  } catch (error) {
    canvas.hidden = true;
    console.warn("Interactive background could not be loaded.", error);
  }
}
initTubesBackground();

function setCountdownDigits(element, value) {
  const digits = [...value].map(Number);
  if (!element.dataset.rollReady) {
    element.replaceChildren();
    digits.forEach(digit => {
      const viewport = document.createElement("span");
      viewport.className = "count-digit-window";
      const strip = document.createElement("span");
      strip.className = "count-roll-strip";
      for (let i = 0; i < 21; i += 1) {
        const item = document.createElement("i");
        item.textContent = String(i % 10);
        strip.append(item);
      }
      strip.style.setProperty("--digit-index", String(10 + digit));
      viewport.append(strip);
      element.append(viewport);
    });
    element.dataset.previousValue = value;
    element.dataset.rollReady = "true";
    element.setAttribute("aria-label", value);
    return;
  }
  const previous = [...element.dataset.previousValue].map(Number);
  const strips = [...element.querySelectorAll(".count-roll-strip")];
  strips.forEach((strip, index) => {
    let step = digits[index] - previous[index];
    if (step > 5) step -= 10;
    if (step < -5) step += 10;
    if (!step) return;
    let current = Number(strip.style.getPropertyValue("--digit-index"));
    if (current + step < 2 || current + step > 18) {
      strip.style.transition = "none";
      current = 10 + previous[index];
      strip.style.setProperty("--digit-index", String(current));
      void strip.offsetHeight;
      strip.style.removeProperty("transition");
    }
    strip.style.setProperty("--digit-index", String(current + step));
  });
  element.dataset.previousValue = value;
  element.setAttribute("aria-label", value);
}
function updateHourglass(remaining) {
  const total = birthdayAt.getTime() - hourglassStartsAt.getTime();
  const fraction = Math.max(0, Math.min(1, remaining / total));
  const topY = 16 + fraction * 41;
  const inset = (topY - 16) * (20 / 41);
  const drained = 1 - fraction;
  const bottomY = 104 - drained * 39;
  const bottomInset = drained * 22;
  $("#hourglassTopSand").setAttribute("d",
    "M28 16H72L" + (72 - inset).toFixed(2) + " " + topY.toFixed(2) +
    "L" + (28 + inset).toFixed(2) + " " + topY.toFixed(2) + "Z");
  $("#hourglassBottomSand").setAttribute("d",
    "M28 104H72L" + (50 + bottomInset).toFixed(2) + " " + bottomY.toFixed(2) +
    "L" + (50 - bottomInset).toFixed(2) + " " + bottomY.toFixed(2) + "Z");
  $("#hourglass").classList.toggle("is-running", Date.now() >= hourglassStartsAt.getTime() && remaining > 0);
  $("#hourglass").setAttribute("aria-label",
    fraction <= 0 ? "الساعة الرملية فرغت، وصل يوم الميلاد" : "الرمل المتبقي حتى عيد الميلاد");
}
let birthdayReached = false;
function tick() {
  const remaining = birthdayAt.getTime() - Date.now();
  updateHourglass(Math.max(0, remaining));
  if (remaining <= 0) {
    if (!birthdayReached) {
      birthdayReached = true;
      const countdown = $(".countdown");
      countdown.classList.add("is-birthday");
      countdown.replaceChildren();
      countdown.textContent = "النهارده يومك… كل سنة وإنتِ أجمل حاجة ✧";
      $("#countHint").textContent = "الليلة أخيرًا بقت ليكي ✦";
      $("#premiereTicket").classList.add("premiere-live");
      $(".premiere-room").classList.add("premiere-live");
      $(".premiere-title").innerHTML = "الليلة أخيرًا<br><em>بقت ليكي ✦</em>";
    }
    return;
  }
  const seconds = Math.max(0, Math.ceil(remaining / 1000));
  const values = [
    Math.floor(seconds / 86400),
    Math.floor(seconds / 3600) % 24,
    Math.floor(seconds / 60) % 60,
    seconds % 60
  ];
  const ids = ["dd", "hh", "mm", "ss"];
  const colors = ["#f1e7d1", "#e4b94e", "#f1e7d1", "#e4b94e"];
  ids.forEach((id, index) => {
    const node = $("#" + id);
    node.closest(".count-cell").style.setProperty("--count-color", colors[index]);
    setCountdownDigits(node, String(values[index]).padStart(2, "0"));
  });
}
function scheduleTick() {
  tick();
  setTimeout(scheduleTick, 1000 - (Date.now() % 1000));
}
scheduleTick();

let responseShown = false;
$("#startBtn").addEventListener("click", () => {
  if (!responseShown) {
    responseShown = true;
    $("#startResponse").hidden = false;
    $("#startBtn").setAttribute("aria-expanded", "true");
  } else {
    $("#countHint").textContent = "لسه شوية على يومك ✧";
  }
});

const lamp = $("#lampToggle");
let lampPointer = null;
let skipLampClick = false;
function setLamp(on) {
  document.body.classList.toggle("is-lights-out", !on);
  lamp.setAttribute("aria-checked", String(on));
  lamp.setAttribute("aria-label", on ? "إطفاء النور" : "تشغيل النور");
  $("#lampHint").textContent = on ? "نامي يا مريومه" : "نامي بقى";
  lamp.classList.remove("is-pulling");
}
lamp.addEventListener("pointerdown", event => {
  lampPointer = { y: event.clientY, pulled: false };
  lamp.setPointerCapture(event.pointerId);
});
lamp.addEventListener("pointermove", event => {
  if (!lampPointer) return;
  const distance = Math.max(0, event.clientY - lampPointer.y);
  lamp.style.setProperty("--cord-pull", Math.min(34, distance) + "px");
  if (distance > 24 && !lampPointer.pulled) {
    lampPointer.pulled = true;
    lamp.classList.add("is-pulling");
    setLamp(lamp.getAttribute("aria-checked") !== "true");
  }
});
lamp.addEventListener("pointerup", () => {
  if (lampPointer?.pulled) {
    skipLampClick = true;
    setTimeout(() => { skipLampClick = false; }, 0);
  }
  lampPointer = null;
  lamp.style.setProperty("--cord-pull", "0px");
  lamp.classList.remove("is-pulling");
});
lamp.addEventListener("pointercancel", () => {
  lampPointer = null;
  lamp.style.setProperty("--cord-pull", "0px");
  lamp.classList.remove("is-pulling");
});
lamp.addEventListener("click", event => {
  if (skipLampClick) {
    event.preventDefault();
    return;
  }
  setLamp(lamp.getAttribute("aria-checked") !== "true");
});