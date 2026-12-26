// Your FastAPI endpoint
const API_URL =  "https://mental-health-prediction-model-score.onrender.com/predict";

const $ = (id) => document.getElementById(id);
const form = $("form");
const dial = $("dial");
const button = $("submit");
let hasResult = false;
let version = 0; // goes up every time an input changes

/* ---------- Build choice buttons ---------- */
document.querySelectorAll("[data-options]").forEach((group) => {
  const { name, options, value } = group.dataset;
  group.innerHTML = options.split("|").map((option) =>
    `<label><input type="radio" name="${name}" value="${option}" ${option === value ? "checked" : ""}>${option}</label>`
  ).join("");
  if (group.classList.contains("segmented")) {
    const pill = document.createElement("span");
    pill.className = "pill";
    group.prepend(pill);
  }
});

function movePills() {
  document.querySelectorAll(".segmented").forEach((group) => {
    const label = group.querySelector("input:checked").parentElement;
    const pill = group.querySelector(".pill");
    pill.style.width = label.offsetWidth + "px";
    pill.style.height = label.offsetHeight + "px";
    pill.style.transform = `translate(${label.offsetLeft}px, ${label.offsetTop}px)`;
  });
}

/* ---------- Clock ticks around the dial ---------- */
let ticks = "";
for (let h = 0; h < 24; h++) {
  const a = (h / 24) * 2 * Math.PI - Math.PI / 2;
  const point = (r) => [160 + r * Math.cos(a), 160 + r * Math.sin(a)];
  if (h % 6 === 0) {
    const [x, y] = point(147);
    ticks += `<text x="${x}" y="${y}">${h}h</text>`;
  } else {
    const [x1, y1] = point(137), [x2, y2] = point(142);
    ticks += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }
}
$("ticks").innerHTML = ticks;

/* ---------- Sliders and the live day ring ---------- */
function update() {
  form.querySelectorAll('input[type="range"]').forEach((input) => {
    const percent = ((input.value - input.min) / (input.max - input.min)) * 100;
    input.style.setProperty("--fill", percent + "%");
    const out = form.querySelector(`output[for="${input.id}"]`);
    out.textContent = input.value + (out.dataset.unit ? " " + out.dataset.unit : "");
  });

  const parts = {
    sleep: +$("Sleep_Hours_Per_Night").value,
    study: +$("Study_Hours").value,
    phone: +$("Avg_Daily_Usage_Hours").value,
    active: +$("Physical_Activity_Hours").value,
  };
  const total = Object.values(parts).reduce((a, b) => a + b, 0);
  const scale = total > 24 ? 24 / total : 1; // shrink to fit if hours overlap
  let start = 0;
  for (const [name, hours] of Object.entries(parts)) {
    const arc = document.querySelector(`.arc.${name}`);
    const length = hours * scale;
    arc.style.strokeDasharray = `${Math.max(length - 0.08, 0)} 24`;
    arc.style.strokeDashoffset = -start;
    start += length;
  }
  $("lgSleep").textContent = parts.sleep + " h";
  $("lgStudy").textContent = parts.study + " h";
  $("lgPhone").textContent = parts.phone + " h";
  $("lgActive").textContent = parts.active + " h";
  $("lgFree").textContent = total > 24 ? "0 h (some hours overlap)" : (24 - total) + " h";
}

form.addEventListener("input", () => {
  version++;
  update();
  movePills();
  $("error").hidden = true;
  if (hasResult) $("scoreCaption").textContent = "old result";
});

/* ---------- Result ---------- */
function countUp(target) {
  const out = $("score");
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    out.textContent = target.toFixed(1);
    return;
  }
  const begin = performance.now();
  (function frame(now) {
    const t = Math.min(Math.max((now - begin) / 1400, 0), 1);
    out.textContent = (target * (1 - Math.pow(1 - t, 3))).toFixed(1);
    if (t < 1) requestAnimationFrame(frame);
  })(begin);
}

function showResult(score) {
  // The score is treated as out of 10, higher meaning better
  const band =
    score >= 7 ? { color: "#5ee0b5", title: "Looking good", text: "The model places you in the higher range. Keep the habits that are working for you." } :
    score >= 5.5 ? { color: "#ffc56b", title: "Somewhere in the middle", text: "Try moving the sliders to see how sleep, phone use and stress change the estimate." } :
    { color: "#ff6fa5", title: "On the lower side", text: "This is only an estimate. If things feel heavy, talk to someone you trust or a counsellor. In India, Tele-MANAS is free on 14416." };

  hasResult = true;
  document.documentElement.style.setProperty("--mood", band.color);
  $("liquid").style.transform = `translateY(${100 - Math.min(score, 10) * 10}%)`;
  $("scoreCaption").textContent = "out of 10";
  $("verdictTitle").textContent = band.title;
  $("verdictText").textContent = band.text;
  countUp(score);

  [dial, $("verdict")].forEach((el) => {
    el.classList.remove("done", "show");
    void el.offsetWidth; // restart the animation
  });
  dial.classList.add("done");
  $("verdict").classList.add("show");
}

function showError(message) {
  $("error").textContent = message;
  $("error").hidden = false;
}

/* ---------- Send to FastAPI ---------- */
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  ["Age", "Avg_Daily_Usage_Hours", "Daily_Unlocks", "Study_Hours",
   "Physical_Activity_Hours", "Sleep_Hours_Per_Night"].forEach((key) => data[key] = Number(data[key]));

  const sentVersion = version;
  $("error").hidden = true;
  button.disabled = true;
  button.querySelector("span").textContent = "Predicting…";
  dial.classList.add("loading");
  // On small screens, bring the dial into view
  if (innerWidth <= 860) dial.scrollIntoView({ behavior: "smooth", block: "center" });

  try {
    const [response] = await Promise.all([
      fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(15000),
      }),
      new Promise((resolve) => setTimeout(resolve, 700)), // let the animation play
    ]);
    if (!response.ok) throw new Error(`The server returned error ${response.status}. Check the FastAPI terminal.`);
    const result = await response.json();
    showResult(result.predicted_mental_health_score);
    if (sentVersion !== version) $("scoreCaption").textContent = "old result";
  } catch (error) {
    showError(error.message.startsWith("The server")
      ? error.message
      : "Couldn't reach the API. Start it with: uvicorn main:app --reload");
  } finally {
    dial.classList.remove("loading");
    button.disabled = false;
    button.querySelector("span").textContent = "Predict my score";
  }
});

button.addEventListener("pointerdown", (event) => {
  const ripple = document.createElement("i");
  const box = button.getBoundingClientRect();
  ripple.className = "ripple";
  ripple.style.left = event.clientX - box.left + "px";
  ripple.style.top = event.clientY - box.top + "px";
  button.append(ripple);
  setTimeout(() => ripple.remove(), 700);
});

update();
movePills();
addEventListener("resize", movePills);
document.fonts.ready.then(movePills);
