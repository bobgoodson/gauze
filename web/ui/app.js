/* Gauze dashboard: a small single-page app. Vanilla JS, no build step, no external requests.
   The JSON contract it speaks is web/API.md. */
"use strict";

/* ---------------------------------------------------------------- DOM helpers */

const SVGNS = "http://www.w3.org/2000/svg";

/* Everything the server sends (device names, website names, list names) can be made up by
   anyone on the network, so the UI only ever builds DOM nodes: text goes in through
   textContent / createTextNode and attributes through setAttribute. Never innerHTML. */
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  setProps(el, props);
  append(el, kids);
  return el;
}

function s(tag, attrs, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  if (attrs) for (const k in attrs) if (attrs[k] != null) el.setAttribute(k, attrs[k]);
  append(el, kids);
  return el;
}

function setProps(el, props) {
  if (!props) return;
  for (const k in props) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on")) { if (typeof v === "function") el.addEventListener(k.slice(2), v); }
    else if (k === "value") el.value = v;
    else if (k === "checked") el.checked = !!v;
    else if (k === "disabled") el.disabled = !!v;
    else if (k === "hidden") el.hidden = !!v;
    else el.setAttribute(k, v === true ? "" : v);
  }
}

function append(el, kids) {
  for (const kid of kids) {
    if (kid == null || kid === false) continue;
    if (Array.isArray(kid)) append(el, kid);
    else if (kid instanceof Node) el.appendChild(kid);
    else el.appendChild(document.createTextNode(String(kid)));
  }
}

function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
function $(sel, root) { return (root || document).querySelector(sel); }

/* ---------------------------------------------------------------- Icons (24px, stroke) */

const ICONS = {
  home: ["M3.5 10.5L12 3.5l8.5 7", "M5.5 9v11h13V9", "M10 20v-5.5h4V20"],
  family: ["c9 8 3.5", "M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5", "c17.2 9 2.6", "M16.8 14.5c2.5.2 4.1 1.9 4.7 5"],
  devices: ["r2.5 4.5 13 9.5 2", "M1 17.5h17", "r17.5 8 5 12 1.5"],
  activity: ["M3 12h4l3-8 4 16 3-8h4"],
  house: ["M12 19.5h.01", "M8.6 16a4.8 4.8 0 0 1 6.8 0", "M5.4 12.8a9.3 9.3 0 0 1 13.2 0", "M2.2 9.6a13.8 13.8 0 0 1 19.6 0"],
  report: ["r3.5 3.5 17 17 3.5", "M8.5 16v-3.5", "M12 16V8", "M15.5 16v-5.5"],
  settings: ["M4 6.5h9", "M18 6.5h2", "c15.5 6.5 2.2", "M4 12h3", "M11.5 12H20", "c9 12 2.2", "M4 17.5h11", "M19.5 17.5h.5", "c17.2 17.5 2.2"],
  shield: ["M12 3l8 3v6c0 5-3.4 8.2-8 9-4.6-.8-8-4-8-9V6z"],
  shieldcheck: ["M12 3l8 3v6c0 5-3.4 8.2-8 9-4.6-.8-8-4-8-9V6z", "M8.5 12l2.5 2.5 4.5-5"],
  pause: ["M9 5.5v13", "M15 5.5v13"],
  play: ["M7.5 5.5l11 6.5-11 6.5z"],
  clock: ["c12 12 8.5", "M12 7.5V12l3 2"],
  moon: ["M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"],
  check: ["M5 12.5l4.5 4.5L19 7.5"],
  x: ["M6.5 6.5l11 11", "M17.5 6.5l-11 11"],
  plus: ["M12 5v14", "M5 12h14"],
  chev: ["M9.5 6l6 6-6 6"],
  back: ["M14.5 6l-6 6 6 6"],
  more: ["c5.5 12 1.1", "c12 12 1.1", "c18.5 12 1.1"],
  info: ["c12 12 8.5", "M12 11v5", "M12 7.6v.01"],
  alert: ["M12 3.5l9 16h-18z", "M12 10v4", "M12 16.9v.01"],
  lock: ["r5 10.5 14 10 2.5", "M8 10.5V7.5a4 4 0 0 1 8 0v3"],
  globe: ["c12 12 8.5", "M3.5 12h17", "M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5s1.2-6.1 3.6-8.5z"],
  refresh: ["M19.5 10.5A7.7 7.7 0 0 0 5.6 7.4L4.5 9", "M4.5 4.5V9H9", "M4.5 13.5a7.7 7.7 0 0 0 13.9 3.1l1.1-1.6", "M19.5 19.5V15H15"],
  trash: ["M4.5 7h15", "M9.5 7V4.5h5V7", "M6.5 7l1 12.5h9l1-12.5"],
  phone: ["r7 2.5 10 19 2.5", "M11 18.5h2"],
  tablet: ["r4.5 3 15 18 2.5", "M11 18h2"],
  laptop: ["r4.5 5 15 10.5 1.5", "M2 18.5h20"],
  tv: ["r2.5 4.5 19 12.5 2", "M8 20.5h8", "M12 17v3.5"],
  console: ["M7 8h10a4 4 0 0 1 4 3.8l.6 4.4a2.5 2.5 0 0 1-4.5 1.8L15 15.5H9L6.9 18a2.5 2.5 0 0 1-4.5-1.8L3 11.8A4 4 0 0 1 7 8z", "M7.5 10.5v3", "M6 12h3", "c15.5 11 .7", "c17.5 13 .7"],
  speaker: ["r6 2.5 12 19 3", "c12 14 3.3", "c12 7 1"],
  camera: ["M3.5 8h3l2-3h7l2 3h3v11h-17z", "c12 13 3.5"],
  watch: ["r6.5 6 11 12 3", "M9 6l.7-3h4.6l.7 3", "M9 18l.7 3h4.6l.7-3"],
  router: ["r3 13 18 7 2", "M7 16.5h.01", "M10.5 16.5h.01", "M16 13V7", "M13 6.5a4 4 0 0 1 6 0"],
  other: ["c12 12 8.5", "M9.6 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .9-1 1.6v.4", "M12 16.8v.01"],
  search: ["c11 11 6.5", "M20 20l-4.2-4.2"],
  user: ["c12 8 4", "M4.5 20.5c1-4.2 4.1-6.3 7.5-6.3s6.5 2.1 7.5 6.3"],
  key: ["c8 15 4.2", "M11 12l8.5-8.5", "M16 7l2.5 2.5", "M13.5 9.5l2 2"],
  eye: ["M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z", "c12 12 2.8"],
  eyeoff: ["M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z", "c12 12 2.8", "M4 4l16 16"],
  calendar: ["r3.5 5 17 15.5 2.5", "M3.5 10h17", "M8 3v4", "M16 3v4"],
  list: ["M8.5 6.5h11.5", "M8.5 12h11.5", "M8.5 17.5h11.5", "M4 6.5h.01", "M4 12h.01", "M4 17.5h.01"],
  copy: ["r8.5 8.5 11.5 11.5 2", "M15.5 8.5V5.5a1.5 1.5 0 0 0-1.5-1.5H5.5A1.5 1.5 0 0 0 4 5.5V14a1.5 1.5 0 0 0 1.5 1.5h3"],
  logout: ["M14.5 4.5h4v15h-4", "M9.5 8l-4 4 4 4", "M5.5 12H16"],
  bandage: ["M7.2 20.3l-3.5-3.5a2.5 2.5 0 0 1 0-3.5L13.3 3.7a2.5 2.5 0 0 1 3.5 0l3.5 3.5a2.5 2.5 0 0 1 0 3.5l-9.6 9.6a2.5 2.5 0 0 1-3.5 0z", "M10 10.5h.01", "M12 12.5h.01", "M13.5 9h.01", "M10.5 14h.01"],
  sparkle: ["M12 3.5l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5-5.5-2 5.5-2z"],
  wifi: ["M12 19.5h.01", "M8.6 16a4.8 4.8 0 0 1 6.8 0", "M5.4 12.8a9.3 9.3 0 0 1 13.2 0", "M2.2 9.6a13.8 13.8 0 0 1 19.6 0"],
  move: ["M5 12h14", "M15 8l4 4-4 4"],
  sun: ["c12 12 4", "M12 2.5v2", "M12 19.5v2", "M2.5 12h2", "M19.5 12h2", "M5.3 5.3l1.4 1.4", "M17.3 17.3l1.4 1.4", "M5.3 18.7l1.4-1.4", "M17.3 6.7l1.4-1.4"],
  // categories
  ads: ["M4 10v4h3l7.5 4.5v-13L7 10z", "M17.5 9a4.2 4.2 0 0 1 0 6"],
  trackers: ["c12 12 7.5", "c12 12 2.5", "M12 2v3", "M12 19v3", "M2 12h3", "M19 12h3"],
  malware: ["r8 7 8 12.5 4", "M12 9.5v9.5", "M8 11.5H4.5", "M8 15.5H4.5", "M16 11.5h3.5", "M16 15.5h3.5", "M9.5 7.2L8 4.5", "M14.5 7.2L16 4.5"],
  scam: ["M15.5 4v9.5a5.5 5.5 0 0 1-11 0V11l3 3", "c15.5 4 1.5"],
  adult: ["M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z", "c12 12 2.8", "M4 4l16 16"],
  gambling: ["r4 4 16 16 3.5", "c9 9 .9", "c15 15 .9", "c15 9 .9", "c9 15 .9", "c12 12 .9"],
  social: ["M4 5h16v11H9.5L4 20z", "M8.5 9.5h7", "M8.5 12.5h4.5"],
  gaming: ["M7 8h10a4 4 0 0 1 4 3.8l.6 4.4a2.5 2.5 0 0 1-4.5 1.8L15 15.5H9L6.9 18a2.5 2.5 0 0 1-4.5-1.8L3 11.8A4 4 0 0 1 7 8z", "M7.5 10.5v3", "M6 12h3", "c15.5 11 .7", "c17.5 13 .7"],
  dating: ["M12 19.5s-7.5-4.4-7.5-9.8a4.1 4.1 0 0 1 7.5-2.4 4.1 4.1 0 0 1 7.5 2.4c0 5.4-7.5 9.8-7.5 9.8z"],
  violence: ["M14.5 3.5H20.5V9.5L9.5 20.5 3.5 14.5z", "M7 12l5 5"],
  drugs: ["M10.6 20a4.9 4.9 0 0 1-6.9-6.9l6.4-6.4a4.9 4.9 0 0 1 6.9 6.9z", "M7 10l7 7"],
  piracy: ["M5.5 21V4", "M5.5 4.5h12l-2.5 4 2.5 4h-12"],
  video: ["r2.5 5 19 14 3", "M10 9l5 3-5 3z"],
  bypass: ["M4.5 20V11a6 6 0 0 1 12 0v4.5", "M13 12l3.5 3.5L20 12"],
};

function icon(name, cls) {
  const def = ICONS[name] || ICONS.other;
  const el = s("svg", { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", focusable: "false", class: cls || null });
  for (const d of def) {
    if (d[0] === "c") {
      const [x, y, r] = d.slice(1).split(" ");
      el.appendChild(s("circle", { cx: x, cy: y, r: r }));
    } else if (d[0] === "r") {
      const [x, y, w, hh, rx] = d.slice(1).split(" ");
      el.appendChild(s("rect", { x: x, y: y, width: w, height: hh, rx: rx }));
    } else el.appendChild(s("path", { d: d }));
  }
  return el;
}

/* The Gauze mark: a square of woven gauze, over and under (brand: docs/brand/). This is the
   small-size cut, three strands each way on whole pixels at 32 px; it takes its colour from CSS.
   The mark never shows blood; Blood is credited in the nav footer. */
const WEAVE = [[0, 0, 10, 8], [22, 0, 10, 8], [10, 12, 12, 8], [0, 24, 10, 8], [22, 24, 10, 8], [0, 10, 8, 12], [12, 0, 8, 10], [12, 22, 8, 10], [24, 10, 8, 12]];
function mark(cls) {
  return s("svg", { viewBox: "0 0 32 32", class: cls || "mark", fill: "currentColor", "aria-hidden": "true" },
    ...WEAVE.map(([x, y, w, h]) => s("rect", { x, y, width: w, height: h, rx: 2.2 })));
}

/* The wordmark: "Gauze" in Inter, as outlines (no font download). */
function wordmark() {
  return s("svg", { viewBox: "0 -76 278 78", class: "word", "aria-hidden": "true" },
    s("path", { fill: "currentColor", d: "M38 1 Q27 1 20-4 Q12-8 8-17 Q3-25 3-36 Q3-48 8-56 Q12-65 20-69 Q28-74 38-74 Q44-74 49-72 Q54-70 59-67 Q63-64 66-59 Q68-54 69-49H55 Q55-52 53-54 Q52-56 49-58 Q47-60 44-61 Q41-62 38-62 Q32-62 27-59 Q22-55 20-50 Q17-44 17-36 Q17-29 20-23 Q22-17 27-14 Q32-11 38-11 Q43-11 47-13 Q51-15 54-19 Q56-23 56-28 L60-28H40V-38H70V-29 Q70-20 66-13 Q61-7 54-3 Q47 1 38 1 ZM91 1 Q86 1 82-1 Q78-3 76-6 Q73-9 73-15 Q73-19 75-22 Q77-25 79-26 Q82-28 86-29 Q89-30 93-30 Q98-31 101-31 Q104-32 105-33 Q106-33 106-35V-36 Q106-38 105-39 Q104-41 102-42 Q100-43 97-43 Q94-43 92-42 Q90-41 89-39 Q88-38 87-35H75 Q75-41 78-44 Q81-48 86-50 Q91-53 98-53 Q103-53 107-51 Q111-50 114-48 Q116-46 118-42 Q119-39 119-35V0H106V-7H106 Q105-5 103-3 Q101-1 98 0 Q95 1 91 1 ZM94-9 Q98-9 101-10 Q104-11 105-14 Q106-16 106-19V-24 Q106-24 105-24 Q104-23 102-23 Q101-23 99-23 Q97-22 95-22 Q93-22 91-21 Q89-20 87-18 Q86-17 86-15 Q86-13 87-12 Q88-10 90-9 Q92-9 94-9 ZM145 1 Q139 1 135-1 Q131-4 129-8 Q126-13 126-19V-52H140V-22 Q140-16 142-13 Q145-10 150-10 Q153-10 155-12 Q158-13 159-16 Q160-18 160-23V-52H174V0H161V-13H163 Q161-6 156-3 Q152 1 145 1 ZM180 0V-9 L206-41V-41H180V-52H222V-42 L196-11V-11H222V0 ZM250 1 Q242 1 236-2 Q230-6 227-12 Q224-18 224-26 Q224-34 227-40 Q230-46 236-49 Q242-53 249-53 Q255-53 259-51 Q264-49 267-45 Q270-42 272-37 Q274-32 274-26V-22H229V-31H268 L262-29 Q262-33 260-36 Q259-39 256-41 Q253-42 249-42 Q246-42 243-41 Q240-39 238-36 Q237-33 237-29V-23 Q237-19 238-16 Q240-13 243-11 Q246-9 250-9 Q253-9 255-10 Q257-11 259-12 Q261-14 261-16H273 Q272-11 269-7 Q266-3 261-1 Q256 1 250 1 Z" }));
}

function brand(href) {
  return h("a", { class: "brand", href: href || "#/home", "aria-label": "Gauze home" }, mark(), wordmark());
}

/* ---------------------------------------------------------------- Formatting */

const nf = new Intl.NumberFormat("en-GB");
function num(n) { return nf.format(Math.round(n || 0)); }
function compact(n) {
  n = n || 0;
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, "") + "m";
  if (n >= 1e4) return Math.round(n / 1e3) + "k";
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "k";
  return String(Math.round(n));
}
function pct(x) {
  if (!x) return "0%";
  const p = x * 100;
  return (p < 1 ? p.toFixed(1) : Math.round(p)) + "%";
}
function plural(n, one, many) { return num(n) + " " + (n === 1 ? one : (many || one + "s")); }

/* Server clock: the UI counts with the server's `now` and the house's UTC offset. */
const clock = { skew: 0, offset: 0 };
function nowSecs() { return Date.now() / 1000 + clock.skew; }
function localParts(t) {
  const d = new Date((t + clock.offset * 60) * 1000);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), m: d.getUTCMinutes(), s: d.getUTCSeconds(), wd: d.getUTCDay() };
}
function hm(mins) {
  mins = ((mins % 1440) + 1440) % 1440;
  const hh = Math.floor(mins / 60), mm = mins % 60;
  const ap = hh < 12 ? "am" : "pm";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return h12 + (mm ? ":" + String(mm).padStart(2, "0") : "") + ap;
}
function clockTime(t) { const p = localParts(t); return String(p.h).padStart(2, "0") + ":" + String(p.m).padStart(2, "0"); }
function clockTimeSecs(t) { const p = localParts(t); return clockTime(t) + ":" + String(p.s).padStart(2, "0"); }
function hourLabel(hh) { return hh === 0 ? "12am" : hh < 12 ? hh + "am" : hh === 12 ? "12pm" : (hh - 12) + "pm"; }
function ago(t) {
  if (!t) return "never";
  const d = nowSecs() - t;
  if (d < 90) return "just now";
  if (d < 3600) return Math.round(d / 60) + " min ago";
  if (d < 86400) return plural(Math.round(d / 3600), "hour") + " ago";
  if (d < 86400 * 14) return plural(Math.round(d / 86400), "day") + " ago";
  return Math.round(d / (86400 * 7)) + " weeks ago";
}
function left(until) {
  const d = Math.max(0, Math.round(until - nowSecs()));
  if (d >= 3600) return Math.floor(d / 3600) + " h " + Math.floor((d % 3600) / 60) + " min";
  if (d >= 60) return Math.ceil(d / 60) + " min";
  return d + " s";
}
function countdown(until) {
  const d = Math.max(0, Math.round(until - nowSecs()));
  const hh = Math.floor(d / 3600), mm = Math.floor((d % 3600) / 60), ss = d % 60;
  return (hh ? hh + ":" + String(mm).padStart(2, "0") : String(mm)) + ":" + String(ss).padStart(2, "0");
}
function every(secs) {
  if (!secs) return "";
  if (secs < 90) return "every " + plural(Math.round(secs), "second");
  if (secs < 5400) return "every " + plural(Math.round(secs / 60), "minute");
  return "every " + plural(Math.round(secs / 3600), "hour");
}
const DAYS = [["Mon", 1], ["Tue", 2], ["Wed", 4], ["Thu", 8], ["Fri", 16], ["Sat", 32], ["Sun", 64]];
function daysText(mask) {
  if (mask === 127) return "every day";
  if (mask === 31) return "weekdays";
  if (mask === 96) return "weekends";
  if (mask === 79) return "school nights";
  return DAYS.filter(([, b]) => mask & b).map(([n]) => n).join(", ") || "no days";
}
function dateLabel(iso) {
  const d = new Date(iso + "T12:00:00Z");
  return d.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
}
function longDate(iso) {
  const d = new Date(iso + "T12:00:00Z");
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
}

/* ---------------------------------------------------------------- Domain words */

const CAT_INFO = {
  ads: ["Adverts", "Pop-ups and banner ads"],
  trackers: ["Trackers", "Companies following you around"],
  malware: ["Viruses and malware", "Harmful downloads"],
  scam: ["Scams and phishing", "Fake shops and stolen logins"],
  adult: ["Adult content", "Porn and explicit sites"],
  gambling: ["Gambling", "Betting and casinos"],
  social: ["Social media", "Feeds, likes and followers"],
  gaming: ["Games", "Online games and stores"],
  dating: ["Dating", "Dating apps and sites"],
  violence: ["Violence", "Gore and shock sites"],
  drugs: ["Drugs", "Buying and selling drugs"],
  piracy: ["Piracy", "Illegal downloads and streams"],
  video: ["Video streaming", "Streaming sites and apps"],
  bypass: ["Filter workarounds", "VPNs and proxies"],
};
const CAT_ORDER = ["adult", "gambling", "social", "gaming", "dating", "violence", "drugs", "piracy", "video", "ads", "trackers", "scam", "malware"];
const CAT_COLORS = { ads: "#e3a857", trackers: "#8a6aa8", malware: "#cf5c47", scam: "#d9845e", adult: "#c75b88", gambling: "#5b8fb9", social: "#1f6f66", gaming: "#6f9a4e", dating: "#e07f96", violence: "#9c5545", drugs: "#7c7fc4", piracy: "#6b7686", video: "#4aa3a3", bypass: "#b58b2d" };
function catName(id, fallback) { return (CAT_INFO[id] && CAT_INFO[id][0]) || fallback || id; }

const KIND_ICON = { kids: "sparkle", teen: "user", adults: "family", devices: "tv", custom: "user" };
const DEVICE_ICONS = ["phone", "tablet", "laptop", "tv", "console", "speaker", "camera", "watch", "router", "other"];
const DEVICE_ICON_NAMES = { phone: "Phone", tablet: "Tablet", laptop: "Computer", tv: "TV", console: "Games console", speaker: "Smart speaker", camera: "Camera", watch: "Watch", router: "Network box", other: "Something else" };
function devIcon(d) { return DEVICE_ICONS.includes(d && d.icon) ? d.icon : guessIcon(d && d.name); }
function guessIcon(name) {
  const n = (name || "").toLowerCase();
  if (/ipad|tablet|kindle|fire hd/.test(n)) return "tablet";
  if (/iphone|phone|pixel|galaxy|android/.test(n)) return "phone";
  if (/mac|laptop|pc|computer|desktop|chromebook/.test(n)) return "laptop";
  if (/tv|roku|chromecast|fire ?stick|apple tv|telly/.test(n)) return "tv";
  if (/playstation|ps[45]|xbox|switch|console/.test(n)) return "console";
  if (/speaker|echo|alexa|homepod|sonos|nest/.test(n)) return "speaker";
  if (/camera|doorbell|ring/.test(n)) return "camera";
  if (/watch/.test(n)) return "watch";
  return "other";
}

function avatar(profile, cls) {
  const kind = (profile && profile.kind) || "custom";
  return h("span", { class: "avatar " + kind + (cls ? " " + cls : "") }, icon(KIND_ICON[kind] || "user"));
}

const SVC_COLORS = ["#1f6f66", "#5b8fb9", "#8a6aa8", "#c75b88", "#d9845e", "#6f9a4e", "#4aa3a3", "#b58b2d", "#7c7fc4", "#cf5c47", "#3d6d93", "#94456f"];
function svcColor(id) { let x = 0; for (const c of id) x = (x * 31 + c.charCodeAt(0)) >>> 0; return SVC_COLORS[x % SVC_COLORS.length]; }

/* ---------------------------------------------------------------- API */

class ApiError extends Error {
  constructor(status, message, body) { super(message); this.status = status; this.body = body || {}; }
}

/* 409 "settings were changing at the same moment" is retried once silently (the server checks
   the edit outside its lock). 421 means the page was opened under a name that isn't this box.
   401 with a big body: the sign-in ran out and the server refused before reading the change. */
async function api(method, path, body, retried) {
  const opts = { method, headers: { Accept: "application/json" }, credentials: "same-origin", cache: "no-store" };
  if (method !== "GET") {
    opts.headers["X-Gauze"] = "1";
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body || {});
  }
  let res;
  try {
    res = await fetch(path, opts);
  } catch (e) {
    app.offline(true);
    throw new ApiError(0, "Can't reach Gauze. Is it running?");
  }
  app.offline(false);
  let data = {};
  const text = await res.text();
  if (text) { try { data = JSON.parse(text); } catch (e) { data = {}; } }
  if (res.status === 421) {
    app.showError(new Error(data.error || "Please open the dashboard by its address or by gauze.home."), "Open Gauze by its own address");
    throw new ApiError(421, data.error || "Wrong address.", data);
  }
  if (res.status === 409 && method !== "GET" && /same moment/i.test(data.error || "")) {
    if (!retried) return api(method, path, body, true);
    toast("Someone else changed this at the same moment, so the page has been refreshed. Please check and try again.", { error: true, ms: 6000 });
    setTimeout(() => app.render(), 0);
    throw new ApiError(409, "", data);
  }
  if (res.status === 401 && !path.startsWith("/api/login") && !path.startsWith("/api/setup")) {
    if (opts.body && opts.body.length > 4096) toast("Your sign-in ran out, so that change wasn't saved. Sign in and try again.", { error: true, ms: 6000 });
    app.signedOut();
    throw new ApiError(401, "", data);
  }
  if (!res.ok) throw new ApiError(res.status, data.error || "Something went wrong (" + res.status + ").", data);
  return data;
}
const GET = (p) => api("GET", p);
const POST = (p, b) => api("POST", p, b);
const PUT = (p, b) => api("PUT", p, b);
const DEL = (p) => api("DELETE", p);
const enc = encodeURIComponent;

/* ---------------------------------------------------------------- Toasts and dialogs */

function toast(msg, opts) {
  opts = opts || {};
  const box = $("#toasts");
  const t = h("div", { class: "toast" + (opts.error ? " err" : "") }, icon(opts.error ? "alert" : "check"), h("span", { text: msg }));
  if (opts.action) t.appendChild(h("button", { text: opts.action, onclick: () => { opts.onaction(); t.remove(); } }));
  box.appendChild(t);
  setTimeout(() => t.remove(), opts.ms || (opts.action ? 6000 : 2600));
}
function fail(e) { if (e && e.status !== 401 && e.status !== 421 && !(e.status === 409 && !e.message)) toast(e.message || String(e), { error: true }); }

function dialog(build, opts) {
  opts = opts || {};
  const prev = document.activeElement;
  const scrim = h("div", { class: "scrim" + (opts.sheet ? " sheet" : "") });
  const box = h("div", { class: "dialog", role: "dialog", "aria-modal": "true" });
  scrim.appendChild(box);
  const close = (v) => {
    scrim.remove();
    document.removeEventListener("keydown", onkey);
    if (prev && prev.focus) prev.focus();
    if (opts.onclose) opts.onclose(v);
  };
  const onkey = (e) => {
    if (e.key === "Escape") close();
    if (e.key === "Tab") {
      const f = box.querySelectorAll("button, input, select, textarea, a[href]");
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
      else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
    }
  };
  scrim.addEventListener("click", (e) => { if (e.target === scrim) close(); });
  document.addEventListener("keydown", onkey);
  append(box, [build(close)]);
  const title = box.querySelector("h2");
  if (title) { title.id = "dlg-title"; box.setAttribute("aria-labelledby", "dlg-title"); }
  document.body.appendChild(scrim);
  const focus = box.querySelector("[autofocus]") || box.querySelector(".opt, input, button");
  if (focus) focus.focus();
  return close;
}

function confirmDialog(title, text, okText, danger) {
  return new Promise((resolve) => {
    dialog((close) => [
      h("h2", { text: title }),
      h("p", { class: "muted", text: text }),
      h("div", { class: "foot" },
        h("button", { class: "btn ghost", text: "Cancel", onclick: () => close(false) }),
        h("button", { class: "btn " + (danger ? "danger" : "primary"), text: okText, onclick: () => close(true) })),
    ], { onclose: (v) => resolve(!!v) });
  });
}

/* ---------------------------------------------------------------- Charts (inline SVG) */

let tipEl = null;
function tip(e, content) {
  if (!tipEl) { tipEl = h("div", { class: "chart-tip", role: "presentation" }); document.body.appendChild(tipEl); }
  clear(tipEl); append(tipEl, [content]);
  const x = Math.min(window.innerWidth - tipEl.offsetWidth - 10, e.clientX + 14);
  tipEl.style.left = Math.max(10, x) + "px";
  tipEl.style.top = Math.max(10, e.clientY - 46) + "px";
  tipEl.hidden = false;
}
function untip() { if (tipEl) tipEl.hidden = true; }

/* 24-hour area chart: total questions vs blocked. */
function areaChart(buckets, opts) {
  opts = opts || {};
  const narrow = window.innerWidth < 760;
  const W = narrow ? 360 : 720, H = opts.height || (narrow ? 200 : 220), padL = narrow ? 34 : 40, padR = 8, padT = 14, padB = 26;
  const svg = s("svg", { class: "chart", viewBox: "0 0 " + W + " " + H, preserveAspectRatio: "none", role: "img", "aria-label": opts.label || "Questions over the last 24 hours" });
  if (!buckets || !buckets.length) return svg;
  const n = buckets.length;
  const stepV = niceStep(Math.max(1, ...buckets.map((b) => b.total)) / 4);
  const max = stepV * Math.ceil(Math.max(1, ...buckets.map((b) => b.total)) / stepV);
  const ticks = Math.round(max / stepV);
  const iw = W - padL - padR, ih = H - padT - padB;
  const x = (i) => padL + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v) => padT + ih - (v / max) * ih;
  const defs = s("defs", null,
    s("linearGradient", { id: "gTot", x1: 0, y1: 0, x2: 0, y2: 1 }, s("stop", { offset: "0", "stop-color": "#9fd3c7", "stop-opacity": "0.75" }), s("stop", { offset: "1", "stop-color": "#cfe9e2", "stop-opacity": "0.25" })),
    s("linearGradient", { id: "gBlk", x1: 0, y1: 0, x2: 0, y2: 1 }, s("stop", { offset: "0", "stop-color": "#1f6f66", "stop-opacity": "0.95" }), s("stop", { offset: "1", "stop-color": "#1f6f66", "stop-opacity": "0.55" })));
  svg.appendChild(defs);
  for (let i = 0; i <= ticks; i++) {
    const v = stepV * i, yy = y(v);
    svg.appendChild(s("line", { class: "grid-line", x1: padL, x2: W - padR, y1: yy, y2: yy }));
    svg.appendChild(s("text", { x: padL - 8, y: yy + 4, "text-anchor": "end" }, compact(v)));
  }
  const smooth = smoothSeries(buckets.map((b) => b.total));
  const smoothB = smoothSeries(buckets.map((b) => b.blocked));
  const pathFor = (vals) => {
    let d = "M" + x(0) + "," + y(vals[0]);
    for (let i = 1; i < n; i++) {
      const x0 = x(i - 1), x1 = x(i), cx = (x0 + x1) / 2;
      d += " C" + cx + "," + y(vals[i - 1]) + " " + cx + "," + y(vals[i]) + " " + x1 + "," + y(vals[i]);
    }
    return d;
  };
  const base = " L" + x(n - 1) + "," + y(0) + " L" + x(0) + "," + y(0) + " Z";
  svg.appendChild(s("path", { d: pathFor(smooth) + base, fill: "url(#gTot)" }));
  svg.appendChild(s("path", { d: pathFor(smooth), fill: "none", stroke: "#7cc2b5", "stroke-width": "2", "vector-effect": "non-scaling-stroke" }));
  svg.appendChild(s("path", { d: pathFor(smoothB) + base, fill: "url(#gBlk)" }));
  // hour labels every 6 hours
  const t0 = buckets[0].t, t1 = buckets[n - 1].t;
  for (let i = 0; i < n; i++) {
    const p = localParts(buckets[i].t);
    if (p.m < (opts.bucketMins || 10) && p.h % 6 === 0 && x(i) < W - padR - 40) {
      svg.appendChild(s("text", { x: x(i), y: H - 6, "text-anchor": i === 0 ? "start" : "middle" }, hourLabel(p.h)));
    }
  }
  svg.appendChild(s("text", { x: W - padR, y: H - 6, "text-anchor": "end" }, "now"));
  // hover
  const guide = s("line", { x1: 0, x2: 0, y1: padT, y2: padT + ih, stroke: "#2a2926", "stroke-opacity": "0.25", "stroke-dasharray": "3 3", visibility: "hidden" });
  svg.appendChild(guide);
  const hit = s("rect", { x: padL, y: padT, width: iw, height: ih, fill: "transparent" });
  hit.addEventListener("pointermove", (e) => {
    const r = svg.getBoundingClientRect();
    const fx = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(n - 1, Math.round(((fx - padL) / iw) * (n - 1))));
    const b = buckets[i];
    guide.setAttribute("x1", x(i)); guide.setAttribute("x2", x(i)); guide.setAttribute("visibility", "visible");
    tip(e, [h("div", { class: "faint tiny", text: clockTime(b.t) }), h("div", null, h("b", { text: num(b.total) }), " questions"), h("div", null, h("b", { text: num(b.blocked) }), " blocked")]);
  });
  hit.addEventListener("pointerleave", () => { guide.setAttribute("visibility", "hidden"); untip(); });
  svg.appendChild(hit);
  void t0; void t1;
  return svg;
}
function smoothSeries(v) {
  if (v.length < 5) return v;
  return v.map((_, i) => {
    let sum = 0, c = 0;
    for (let k = -1; k <= 1; k++) { const j = i + k; if (j >= 0 && j < v.length) { sum += v[j] * (k === 0 ? 2 : 1); c += k === 0 ? 2 : 1; } }
    return sum / c;
  });
}
function niceStep(v) {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, v))));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
function niceMax(v) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.5, 2, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

function sparkline(values, opts) {
  opts = opts || {};
  const W = opts.w || 120, H = opts.h || 34;
  const svg = s("svg", { class: opts.cls || "spark", viewBox: "0 0 " + W + " " + H, preserveAspectRatio: "none", "aria-hidden": "true" });
  if (!values || !values.length) return svg;
  // fold to at most 48 points
  const step = Math.max(1, Math.ceil(values.length / 48));
  const v = [];
  for (let i = 0; i < values.length; i += step) { let sum = 0; for (let k = i; k < i + step && k < values.length; k++) sum += values[k]; v.push(sum); }
  const max = Math.max(1, ...v);
  const x = (i) => (v.length === 1 ? W / 2 : (i / (v.length - 1)) * W);
  const y = (val) => H - 2 - (val / max) * (H - 4);
  let d = "M" + x(0) + "," + y(v[0]);
  for (let i = 1; i < v.length; i++) d += " L" + x(i) + "," + y(v[i]);
  svg.appendChild(s("path", { d: d + " L" + W + "," + H + " L0," + H + " Z", fill: opts.fill || "#e4efeb" }));
  svg.appendChild(s("path", { d: d, fill: "none", stroke: opts.stroke || "#1f6f66", "stroke-width": "1.6", "stroke-linejoin": "round", "vector-effect": "non-scaling-stroke" }));
  return svg;
}

function donut(parts, centerTop, centerBottom) {
  const R = 70, r = 48, C = 90;
  const svg = s("svg", { class: "donut", viewBox: "0 0 180 180", role: "img", "aria-label": "Blocked, by kind" });
  const total = parts.reduce((a, p) => a + p.value, 0);
  if (!total) {
    svg.appendChild(s("circle", { cx: C, cy: C, r: (R + r) / 2, fill: "none", stroke: "#efeae1", "stroke-width": R - r }));
  } else {
    let a0 = -Math.PI / 2;
    for (const p of parts) {
      if (!p.value) continue;
      const a1 = a0 + (p.value / total) * Math.PI * 2 - (parts.length > 1 ? 0.025 : 0);
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const pt = (rad, a) => (C + rad * Math.cos(a)).toFixed(2) + "," + (C + rad * Math.sin(a)).toFixed(2);
      const d = p.value === total
        ? "M" + (C - R) + "," + C + " a" + R + "," + R + " 0 1,0 " + 2 * R + ",0 a" + R + "," + R + " 0 1,0 " + -2 * R + ",0 M" + (C - r) + "," + C + " a" + r + "," + r + " 0 1,1 " + 2 * r + ",0 a" + r + "," + r + " 0 1,1 " + -2 * r + ",0"
        : "M" + pt(R, a0) + " A" + R + "," + R + " 0 " + large + ",1 " + pt(R, a1) + " L" + pt(r, a1) + " A" + r + "," + r + " 0 " + large + ",0 " + pt(r, a0) + " Z";
      svg.appendChild(s("path", { d: d, fill: p.color, "fill-rule": "evenodd" }));
      a0 = a0 + (p.value / total) * Math.PI * 2;
    }
  }
  svg.appendChild(s("text", { x: C, y: C + 2, "text-anchor": "middle", "font-size": "24", "font-weight": "700", fill: "#2a2926" }, centerTop));
  svg.appendChild(s("text", { x: C, y: C + 22, "text-anchor": "middle", "font-size": "11.5", fill: "#8a847a" }, centerBottom));
  return svg;
}

/* A 24-hour strip of hours (activity per hour), with the night hours marked. */
function hourStrip(values24, night) {
  const W = 480, H = 44;
  const svg = s("svg", { class: "clock24", viewBox: "0 0 " + W + " " + H, preserveAspectRatio: "none", "aria-hidden": "true" });
  const max = Math.max(1, ...values24);
  const bw = W / 24;
  if (night) {
    const a = Math.floor(night.start_min / 60), b = Math.ceil(night.end_min / 60);
    svg.appendChild(s("rect", { x: a * bw, y: 0, width: (b - a) * bw, height: H - 12, fill: "#fdf3dc", rx: 4 }));
  }
  values24.forEach((v, i) => {
    const hh = Math.max(v > 0 ? 2 : 0, (v / max) * (H - 16));
    const isNight = night && i * 60 >= night.start_min && i * 60 < night.end_min;
    svg.appendChild(s("rect", { x: i * bw + 1.5, y: H - 12 - hh, width: bw - 3, height: hh, rx: 2, fill: isNight ? "#e2a73a" : "#7cc2b5" }));
  });
  for (const hh of [0, 6, 12, 18]) svg.appendChild(s("text", { x: hh * bw + 1, y: H - 1, "font-size": "9.5", fill: "#8a847a" }, hourLabel(hh)));
  return svg;
}

/* activity (144 x 10 min, oldest first, ending now) -> 24 values by local hour of day */
function byHour(activity, now) {
  const out = new Array(24).fill(0);
  if (!activity || !activity.length) return out;
  const n = activity.length;
  for (let i = 0; i < n; i++) {
    const t = now - (n - i) * 600;
    out[localParts(t).h] += activity[i] || 0;
  }
  return out;
}

/* ---------------------------------------------------------------- Small components */

function switchEl(checked, label, onchange, cls) {
  const input = h("input", { type: "checkbox", role: "switch", "aria-label": label, checked: checked });
  input.addEventListener("change", () => onchange(input.checked, input));
  return h("span", { class: "switch" + (cls ? " " + cls : "") }, input, h("span", { class: "track" }), h("span", { class: "knob" }));
}

function settingRow(ic, title, sub, control, on) {
  return h("div", { class: "setting" + (on ? " on" : "") }, h("span", { class: "ico" }, icon(ic)), h("div", { class: "txt" }, h("b", { text: title }), sub ? h("span", { text: sub }) : null), control);
}

function card(title, sub, body, opts) {
  opts = opts || {};
  return h("section", { class: "card" + (opts.cls ? " " + opts.cls : ""), "aria-label": typeof title === "string" ? title : null },
    title ? h("div", { class: "card-head" }, h(opts.h3 ? "h3" : "h2", null, opts.icon ? icon(opts.icon) : null, title), opts.right || (sub ? h("span", { class: "sub", text: sub }) : null)) : null,
    body);
}

function empty(ic, text, action) {
  return h("div", { class: "empty" }, icon(ic), h("p", { text: text }), action ? h("div", { class: "mt-s" }, action) : null);
}

function stateText(p) {
  if (p.state === "paused") return "Paused · " + left(p.paused_until) + " left";
  if (p.state === "schedule") return (p.schedule || "A schedule") + " is on";
  if (p.state === "unfiltered") return "Filtering off";
  return "Open";
}
function statePill(p) {
  if (p.state === "paused") return h("span", { class: "pill amber" }, icon("pause"), "Paused");
  if (p.state === "schedule") return h("span", { class: "pill amber" }, icon("moon"), p.schedule || "Schedule");
  if (p.state === "unfiltered") return h("span", { class: "pill coral" }, "Filtering off");
  return h("span", { class: "pill teal" }, icon("check"), "Protected");
}

function rankList(rows, opts) {
  opts = opts || {};
  const max = Math.max(1, ...rows.map((r) => r.value));
  return h("div", { class: "rank-list" }, rows.map((r) => {
    const fill = h("i");
    requestAnimationFrame(() => { fill.style.width = Math.max(2, (r.value / max) * 100) + "%"; });
    return h("div", { class: "rank" },
      r.icon || null,
      h("div", { class: "bar-wrap" },
        h("div", { class: "label" }, h("b", { text: r.label, title: r.label }), h("span", { text: r.right != null ? r.right : num(r.value) })),
        h("div", { class: "bar" + (opts.coral ? " coral" : "") }, fill)));
  }));
}

function setBarWidth(el, frac) { requestAnimationFrame(() => { el.style.width = Math.max(1.5, Math.min(1, frac) * 100) + "%"; }); }

/* ---------------------------------------------------------------- App shell and routing */

const NAV = [
  ["home", "Home", "home"],
  ["family", "Family", "family"],
  ["devices", "Devices", "devices"],
  ["activity", "Activity", "activity"],
  ["house", "My house", "house"],
  ["report", "Weekly report", "report"],
  ["settings", "Settings", "settings"],
];
const TABS = [["home", "Home", "home"], ["family", "Family", "family"], ["activity", "Activity", "activity"], ["house", "House", "house"]];

const app = {
  status: null,
  route: "",
  timers: [],
  cleanup: [],
  isOffline: false,

  async boot() {
    window.addEventListener("hashchange", () => app.render());
    try {
      const st = await GET("/api/status");
      app.setStatus(st);
      if (st.password_reset) return app.go("#/setup/reset");
      if (!st.setup_done) return location.hash.startsWith("#/setup") ? app.render() : app.go("#/setup");
      if (st.signed_in === false) return app.showLogin();
      if (!location.hash || location.hash === "#/" || location.hash.startsWith("#/setup")) location.hash = "#/home";
      app.render();
    } catch (e) {
      app.showError(e);
    }
    setInterval(() => app.refreshStatus(), 15000);
  },

  setStatus(st) {
    app.status = st;
    if (st.now) clock.skew = st.now - Date.now() / 1000;
    if (st.utc_offset_min != null) clock.offset = st.utc_offset_min;
    app.updateFoot();
  },

  async refreshStatus() {
    if (!app.status || !app.status.setup_done || app.status.signed_in === false || document.hidden) return;
    try { app.setStatus(await GET("/api/status")); } catch (e) { /* banner shows */ }
  },

  go(hash) { if (location.hash === hash) app.render(); else location.hash = hash; },

  stopTimers() {
    for (const t of app.timers) clearInterval(t);
    app.timers = [];
    for (const f of app.cleanup) { try { f(); } catch (e) { /* ignore */ } }
    app.cleanup = [];
    untip();
  },

  every(ms, f) { app.timers.push(setInterval(f, ms)); },

  offline(on) {
    if (on === app.isOffline) return;
    app.isOffline = on;
    const b = $("#offline");
    if (b) b.hidden = !on;
  },

  signedOut() {
    if (app.status) app.status.signed_in = false;
    app.showLogin();
    // After `gauze reset-password` every session ends: offer the new-password page instead.
    GET("/api/status").then((st) => { app.setStatus(st); if (st.password_reset) app.go("#/setup/reset"); }).catch(() => {});
  },

  showError(e, title) {
    app.stopTimers();
    const root = clear($("#root"));
    root.appendChild(h("div", { class: "login" }, h("div", { class: "card" }, brand("#/home"),
      h("h2", { text: title || "Gauze isn't answering" }),
      h("p", { class: "muted mt-s", text: (e && e.message) || "The dashboard couldn't reach Gauze." }),
      title ? null : h("p", { class: "muted mt-s small", text: "Your house's internet is unaffected if Gauze is running. Check the computer it runs on, then try again." }),
      h("button", { class: "btn primary mt", text: "Try again", onclick: () => location.reload() }))));
  },

  updateFoot() {
    const f = $("#nav-foot");
    if (!f || !app.status) return;
    const st = app.status;
    f.className = "foot" + (st.protection === "paused" ? " paused" : st.protection === "off" ? " off" : "");
    clear(f);
    append(f, [h("span", { class: "dot" }), st.protection === "paused" ? "Paused" : st.protection === "off" ? "Protection off" : "Protecting your house", h("div", { class: "tiny mt-s faint", text: "Gauze " + (st.version || "") }),
      h("a", { class: "blood", href: "https://blood-lang.org", target: "_blank", rel: "noopener", title: "Gauze is written in Blood" },
        h("img", { src: "written-in-blood.svg", alt: "Written in Blood", width: "108", height: "22" }))]);
  },

  shell(active) {
    const root = clear($("#root"));
    const nav = h("nav", { class: "nav", "aria-label": "Main" }, brand("#/home"),
      NAV.map(([id, label, ic]) => h("a", { class: "item", href: "#/" + id, "aria-current": active === id ? "page" : null }, icon(ic), label)),
      h("div", { class: "spacer" }),
      h("div", { id: "nav-foot", class: "foot" }));
    const main = h("main", { id: "main", tabindex: "-1" });
    const top = h("div", { class: "mobile-top" }, brand("#/home"), h("span", { id: "top-status" }));
    const tabbar = h("nav", { class: "tabbar", "aria-label": "Sections" },
      TABS.map(([id, label, ic]) => h("a", { href: "#/" + id, "aria-current": active === id ? "page" : null }, icon(ic), label)),
      h("button", { type: "button", "aria-label": "More sections", "aria-current": ["devices", "report", "settings"].includes(active) ? "page" : null, onclick: () => moreSheet() }, icon("more"), "More"));
    const banner = h("div", { id: "offline", class: "banner coral", hidden: !app.isOffline, role: "alert" }, icon("alert"), "Can't reach Gauze right now. Retrying…");
    root.appendChild(h("div", { class: "app" }, nav, main, tabbar));
    main.appendChild(top);
    main.appendChild(banner);
    app.updateFoot();
    const content = h("div", { id: "content" });
    main.appendChild(content);
    return content;
  },

  render() {
    app.stopTimers();
    const hash = location.hash || "#/home";
    const parts = hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
    const page = parts[0] || "home";
    if (page === "setup") return pages.setup(parts[1]);
    if (app.status && app.status.signed_in === false) return app.showLogin();
    const fn = pages[page];
    if (!fn) { location.hash = "#/home"; return; }
    const content = app.shell(page);
    const loading = h("div", { class: "stack" }, h("div", { class: "skel h1" }), h("div", { class: "grid g4" }, [1, 2, 3, 4].map(() => h("div", { class: "skel h2" }))), h("div", { class: "skel h3" }));
    content.appendChild(loading);
    app.route = hash;
    const token = {};
    app.token = token;
    Promise.resolve(fn(content, parts.slice(1), token)).then(() => {
      loading.remove();
      document.title = (NAV.find((n) => n[0] === page) || [0, "Gauze"])[1] + " · Gauze";
    }).catch((e) => {
      loading.remove();
      if (e && (e.status === 401 || e.status === 421 || (e.status === 409 && !e.message))) return;
      content.appendChild(h("div", { class: "banner coral" }, icon("alert"), (e && e.message) || "Something went wrong."));
    });
  },

  showLogin() {
    app.stopTimers();
    const root = clear($("#root"));
    const pw = h("input", { class: "text", type: "password", id: "pw", autocomplete: "current-password", required: true, autofocus: true });
    const err = h("div", { class: "err", role: "alert" });
    const btn = h("button", { class: "btn primary block", type: "submit", text: "Sign in" });
    const form = h("form", { onsubmit: async (e) => {
      e.preventDefault();
      btn.disabled = true; err.textContent = "";
      try {
        await POST("/api/login", { password: pw.value });
        app.setStatus(await GET("/api/status"));
        if (!location.hash || location.hash.startsWith("#/setup")) location.hash = "#/home";
        app.render();
      } catch (ex) { err.textContent = ex.message; btn.disabled = false; pw.select(); }
    } }, h("div", { class: "field" }, h("label", { for: "pw", text: "Dashboard password" }), pw), err, btn);
    root.appendChild(h("div", { class: "login" }, h("div", { class: "card" }, brand("#/home"),
      h("h2", { text: "Welcome back" }),
      h("p", { class: "muted mt-s", text: "Sign in to look after your house's internet." }),
      form,
      h("p", { class: "tiny faint mt", text: "Forgotten it? Run “gauze reset-password” on the computer Gauze runs on." }))));
    setTimeout(() => pw.focus(), 30);
  },
};

function moreSheet() {
  dialog((close) => [
    h("h2", { text: "More" }),
    h("div", { class: "sheet-nav mt-s" }, NAV.filter(([id]) => !TABS.some((t) => t[0] === id)).map(([id, label, ic]) =>
      h("a", { href: "#/" + id, onclick: () => close() }, icon(ic), label))),
  ], { sheet: true });
}

/* ---------------------------------------------------------------- Shared actions */

async function loadProfiles() { return GET("/api/profiles"); }
/* Devices Gauze hasn't named yet come back with an empty name: show their address instead. */
async function getDevices() {
  const r = await GET("/api/devices");
  for (const d of r.devices || []) if (!d.name) d.name = (d.ips && d.ips[0]) || String(d.id || "").replace(/^ip:/, "") || "A device";
  return r;
}

function pauseDialog(profile, after) {
  const opts = [[15, "15 minutes"], [30, "30 minutes", "Dinner's ready"], [60, "1 hour"], [120, "2 hours"]];
  dialog((close) => [
    h("h2", { text: profile ? "Pause " + poss(profile.name) + " internet" : "Pause protection for everyone" }),
    h("p", { class: "muted", text: profile
      ? "Their devices can't reach the internet until the time's up. You can always resume early. Gauze's own page still works."
      : "Filtering stops for the whole house, then switches itself back on." }),
    h("div", { class: "opts" }, opts.map(([m, label, sub]) => h("button", { class: "opt", onclick: async () => {
      close();
      try {
        if (profile) await POST("/api/profiles/" + enc(profile.id) + "/pause", { minutes: m });
        else await POST("/api/protection", { on: false, pause_minutes: m });
        toast(profile ? profile.name + " paused for " + label : "Protection paused for " + label);
        await app.refreshStatus();
        if (after) after();
      } catch (e) { fail(e); }
    } }, h("span", { class: "ico" }, icon("clock")), h("div", null, h("b", { text: label }), sub ? h("span", { text: sub }) : null)))),
    profile ? null : h("button", { class: "btn danger block mt", text: "Turn protection off until I turn it on", onclick: async () => {
      close();
      try { await POST("/api/protection", { on: false }); toast("Protection is off"); await app.refreshStatus(); if (after) after(); } catch (e) { fail(e); }
    } }),
    h("div", { class: "foot" }, h("button", { class: "btn ghost", text: "Cancel", onclick: () => close() })),
  ]);
}

async function resumeProfile(p, after) {
  try { await POST("/api/profiles/" + enc(p.id) + "/resume", {}); toast(poss(p.name) + " internet is back on"); await app.refreshStatus(); if (after) after(); } catch (e) { fail(e); }
}

async function protectionOn(after) {
  try { await POST("/api/protection", { on: true }); toast("Protection is back on"); await app.refreshStatus(); if (after) after(); } catch (e) { fail(e); }
}

function allowDialog(name, profileId, profiles, after) {
  const prof = profiles && profiles.find((p) => p.id === profileId);
  dialog((close) => [
    h("h2", { text: "Allow " + name + "?" }),
    h("p", { class: "muted", text: "If something stopped working, allowing its website usually fixes it. Gauze will let it through from now on, including everything under it." }),
    h("div", { class: "opts" },
      prof ? h("button", { class: "opt", onclick: () => go(prof.id) }, avatar(prof), h("div", null, h("b", { text: "Just for " + prof.name }), h("span", { text: "Other profiles keep their rules" }))) : null,
      h("button", { class: "opt", onclick: () => go("") }, h("span", { class: "avatar adults" }, icon("family")), h("div", null, h("b", { text: "For everyone" }), h("span", { text: "Every device in the house" })))),
    h("div", { class: "foot" }, h("button", { class: "btn ghost", text: "Cancel", onclick: () => close() })),
  ]);
  async function go(pid) {
    try {
      const r = await POST("/api/allow", { name: name, profile: pid });
      toast("Allowed " + r.name + (pid ? " for " + prof.name : " for everyone"), { action: "Undo", onaction: () => POST("/api/unallow", { name: r.name, profile: pid }).then(() => toast("Undone")).catch(fail) });
      if (after) after();
    } catch (e) { fail(e); }
    $(".scrim") && $(".scrim").remove();
  }
}

function blockDialog(name, profileId, profiles, after) {
  const prof = profiles && profiles.find((p) => p.id === profileId);
  dialog((close) => [
    h("h2", { text: "Block " + name + "?" }),
    h("p", { class: "muted", text: "Gauze will stop it and everything under it." }),
    h("div", { class: "opts" },
      prof ? h("button", { class: "opt", onclick: () => go(prof.id, close) }, avatar(prof), h("div", null, h("b", { text: "Just for " + prof.name }))) : null,
      h("button", { class: "opt", onclick: () => go("", close) }, h("span", { class: "avatar adults" }, icon("family")), h("div", null, h("b", { text: "For everyone" })))),
    h("div", { class: "foot" }, h("button", { class: "btn ghost", text: "Cancel", onclick: () => close() })),
  ]);
  async function go(pid, close) {
    close();
    try {
      const r = await POST("/api/block", { name: name, profile: pid });
      toast("Blocked " + r.name, { action: "Undo", onaction: () => POST("/api/unblock", { name: r.name, profile: pid }).then(() => toast("Undone")).catch(fail) });
      if (after) after();
    } catch (e) { fail(e); }
  }
}

function moveDialog(device, profiles, after) {
  dialog((close) => [
    h("h2", { text: "Who uses " + device.name + "?" }),
    h("p", { class: "muted", text: "Pick the profile whose rules this device should follow." }),
    h("div", { class: "opts" }, profiles.map((p) => h("button", { class: "opt", "aria-current": p.id === device.profile && device.assigned !== false ? "true" : null, onclick: async () => {
      close();
      await assignDevice(device, p, after);
    } }, avatar(p), h("div", null, h("b", { text: p.name }), h("span", { text: profileSummary(p) }))))),
    h("div", { class: "foot" }, h("button", { class: "btn ghost", text: "Cancel", onclick: () => close() })),
  ]);
}

async function assignDevice(device, profile, after) {
  try {
    await PUT("/api/devices/" + enc(device.id), { profile: profile.id });
    toast(device.name + " now follows " + poss(profile.name) + " rules");
    if (after) after();
  } catch (e) { fail(e); }
}

function poss(name) { return name + (/s$/i.test(name) ? "'" : "'s"); }

function profileSummary(p) {
  const blocked = (p.categories || []).filter((c) => !["ads", "trackers", "malware", "scam", "bypass"].includes(c));
  const bits = [];
  if (blocked.length) bits.push("Blocks " + blocked.slice(0, 3).map((c) => catName(c).toLowerCase()).join(", ") + (blocked.length > 3 ? " +" + (blocked.length - 3) : ""));
  else bits.push("Ads, trackers and scams blocked");
  const sch = (p.schedules || []).filter((x) => x.enabled);
  if (sch.length) bits.push(sch[0].name + " " + hm(sch[0].start_min));
  if ((p.services || []).length) bits.push(plural(p.services.length, "app") + " off");
  return bits.join(" · ");
}

/* ---------------------------------------------------------------- Pages */

const pages = {};

/* ---------- Home */
pages.home = async function (root, _args, token) {
  const [st, stats, prof, devs] = await Promise.all([GET("/api/status"), GET("/api/stats?hours=24"), loadProfiles(), getDevices()]);
  if (app.token !== token) return;
  app.setStatus(st);
  const view = h("div", { class: "stack" });
  root.appendChild(view);

  const draw = () => {
    clear(view);
    const st = app.status;
    view.appendChild(hero(st));
    (st.warnings || []).forEach((w) => view.appendChild(h("div", { class: "note amber" }, icon("alert"), h("span", { text: w }))));
    if (st.unassigned_devices > 0) {
      view.appendChild(h("a", { class: "banner", href: "#/family" }, icon("sparkle"),
        h("span", { class: "grow" }, h("b", { text: plural(st.unassigned_devices, "new device") + " " }), st.unassigned_devices === 1 ? "hasn't been given a profile yet. Who does it belong to?" : "haven't been given a profile yet. Who do they belong to?"),
        icon("chev")));
    }
    const today = st.today || {};
    const activeNow = (devs.devices || []).filter((d) => nowSecs() - (d.last_seen || 0) < 600).length;
    view.appendChild(h("div", { class: "grid g4" },
      statCard("Questions answered", num(today.queries), "today, from every device", "#c3dbd4"),
      statCard("Blocked", num(today.blocked), "adverts, trackers and worse", "#1f6f66"),
      statCard("Share blocked", pct(today.blocked_share), "of everything asked today"),
      statCard("Devices online", num(activeNow), "of " + plural(st.devices || (devs.devices || []).length, "device") + " seen")));

    view.appendChild(h("div", { class: "grid g3" },
      h("div", { class: "span2" }, card("The last 24 hours", null, [
        (stats.buckets || []).some((b) => b.total > 0)
          ? areaChart(stats.buckets, { bucketMins: Math.round((stats.bucket_secs || 600) / 60) })
          : empty("activity", "Nothing yet. As soon as a device asks Gauze something, it shows up here."),
        h("div", { class: "legend mt-s" }, h("span", null, h("i", { class: "lg-total" }), "Questions"), h("span", null, h("i", { class: "lg-blocked" }), "Blocked")),
      ], { right: h("a", { class: "btn ghost small", href: "#/activity" }, "See activity", icon("chev")) })),
      pausesCard(prof.profiles || [], draw)));

    view.appendChild(h("div", { class: "grid g2" },
      card("Most blocked today", null, (stats.top_blocked || []).length
        ? rankList(stats.top_blocked.slice(0, 7).map((b) => ({ label: b.name, value: b.count, right: num(b.count) + (b.category ? " · " + catName(b.category) : "") })), { coral: false })
        : empty("shieldcheck", st.log_mode === "off" ? "Gauze is set to keep counts only, so it doesn't list websites." : "Nothing blocked yet today.")),
      card("Busiest devices", null, (stats.top_devices || []).length
        ? h("div", { class: "list" }, stats.top_devices.slice(0, 6).map((d) => {
            const full = (devs.devices || []).find((x) => x.id === d.id) || d;
            const online = nowSecs() - (full.last_seen || 0) < 600;
            return h("div", { class: "li" }, h("span", { class: "dev-ico" }, icon(devIcon(full))),
              h("div", { class: "main" }, h("b", { text: d.name || full.name || String(d.id).replace(/^ip:/, "") }), h("span", null, online ? "Online now" : "Seen " + ago(full.last_seen))),
              full.activity ? sparkline(full.activity, { w: 90, h: 28 }) : null,
              h("div", { class: "right" }, h("div", { text: num(d.queries) }), h("div", { class: "faint tiny", text: num(d.blocked) + " blocked" })));
          }))
        : empty("devices", "No devices have asked anything yet.")),
    ));
  };
  draw();
  app.every(1000, () => {
    const st = app.status;
    const el = $("#hero-count");
    if (el && st && st.paused_until) {
      if (st.paused_until <= nowSecs()) { app.refreshStatus().then(draw); return; }
      el.textContent = countdown(st.paused_until);
    }
    document.querySelectorAll("[data-left]").forEach((e) => {
      const u = +e.getAttribute("data-left");
      if (u <= nowSecs()) { e.textContent = "Resuming…"; } else e.textContent = "Paused · " + left(u) + " left";
    });
  });
  app.every(20000, async () => {
    try {
      const [st2, prof2] = await Promise.all([GET("/api/status"), loadProfiles()]);
      app.setStatus(st2); prof.profiles = prof2.profiles; draw();
    } catch (e) { /* offline banner */ }
  });

  function hero(st) {
    const reload = async () => { const p = await loadProfiles(); prof.profiles = p.profiles; draw(); };
    const lists = st.lists || {};
    const ups = st.upstreams || [];
    const healthy = ups.filter((u) => u.healthy);
    const encrypted = ups.some((u) => u.kind === "tls" || u.kind === "https");
    const meta = h("div", { class: "meta" },
      h("span", null, icon("lock"), encrypted ? "Encrypted to " + (healthy.length ? healthy : ups).map((u) => u.name).join(" and ") : "Answered by " + ups.map((u) => u.name).join(", ")),
      h("span", null, icon("list"), lists.entries ? compact(lists.entries) + " harmful websites known" : lists.updating ? "Downloading protection lists…" : "Protection lists not downloaded yet"),
      h("span", null, icon("clock"), "Running for " + uptime(st.uptime_secs)));
    if (st.protection === "paused") {
      return h("section", { class: "hero paused", "aria-label": "Protection status" }, shieldArt("paused"),
        h("div", null, h("h1", { text: "Protection is paused" }), h("p", { class: "lead", text: "Everything in the house is unfiltered for now. Gauze switches itself back on when the time's up." }), meta),
        h("div", { class: "side" }, h("div", { class: "countdown", id: "hero-count", "aria-live": "off", text: countdown(st.paused_until) }),
          h("button", { class: "btn amber", onclick: () => protectionOn(draw) }, icon("play"), "Turn back on now")));
    }
    if (st.protection === "off") {
      return h("section", { class: "hero off", "aria-label": "Protection status" }, shieldArt("off"),
        h("div", null, h("h1", { text: "Protection is off" }), h("p", { class: "lead", text: "Gauze is answering questions but not filtering anything until you turn it back on." }), meta),
        h("div", { class: "side" }, h("button", { class: "btn primary", onclick: () => protectionOn(draw) }, icon("shieldcheck"), "Turn protection on")));
    }
    const today = st.today || {};
    return h("section", { class: "hero", "aria-label": "Protection status" }, shieldArt("on"),
      h("div", null, h("h1", { text: "Your house is protected" }),
        h("p", { class: "lead", text: today.blocked
          ? "Gauze has answered " + num(today.queries) + " questions today and quietly stopped " + num(today.blocked) + " things you didn't want in your home."
          : "Gauze is answering every device's questions and keeping out what you don't want." }), meta),
      h("div", { class: "side" },
        h("button", { class: "btn soft-amber", onclick: () => pauseDialog(null, draw) }, icon("pause"), "Pause for everyone"),
        h("a", { class: "btn", href: "#/house" }, icon("house"), "What's my house sending?")));
    void reload;
  }

  function statCard(label, value, hint, dot) {
    return h("div", { class: "card stat" }, h("div", { class: "label" }, dot ? h("span", { class: "chip-dot " + (dot === "#1f6f66" ? "cd-blocked" : "cd-total") }) : null, label), h("div", { class: "value", text: value }), h("div", { class: "hint", text: hint }));
  }

  function pausesCard(profiles, redraw) {
    const after = async () => { const p = await loadProfiles(); prof.profiles = p.profiles; redraw(); };
    const rows = profiles.filter((p) => p.kind !== "devices" || p.state !== "open").concat(profiles.filter((p) => p.kind === "devices" && p.state === "open"));
    return card("Dinner's ready?", null, [
      h("p", { class: "muted small", text: "Pause someone's internet for a while. It comes back by itself." }),
      h("div", { class: "list mt-s" }, rows.map((p) => {
        const right = p.state === "paused"
          ? h("button", { class: "btn small soft", onclick: () => resumeProfile(p, after) }, icon("play"), "Resume")
          : h("button", { class: "btn small", "aria-label": "Pause " + p.name, onclick: () => pauseDialog(p, after) }, icon("pause"), "Pause");
        const st = h("span", { text: stateText(p) });
        if (p.state === "paused") st.setAttribute("data-left", p.paused_until);
        return h("div", { class: "li" }, avatar(p), h("div", { class: "main" }, h("b", { text: p.name }), st), right);
      })),
    ]);
  }
};

function uptime(secs) {
  secs = secs || 0;
  if (secs < 3600) return plural(Math.max(1, Math.round(secs / 60)), "minute");
  if (secs < 172800) return plural(Math.round(secs / 3600), "hour");
  return plural(Math.round(secs / 86400), "day");
}

function shieldArt(state) {
  const color = state === "paused" ? "#b9781a" : state === "off" ? "#cf5c47" : "#1f6f66";
  const soft = state === "paused" ? "#f1d9a6" : state === "off" ? "#f2c3b8" : "#c3dbd4";
  const svg = s("svg", { class: "shield", viewBox: "0 0 96 96", "aria-hidden": "true" },
    s("circle", { class: "ring", cx: 48, cy: 48, r: 46, fill: soft, opacity: "0.6" }),
    s("circle", { cx: 48, cy: 48, r: 36, fill: "#fffefb" }),
    s("path", { d: "M48 25l17 6.4v12.8c0 10.6-7.2 17.4-17 19.2-9.8-1.8-17-8.6-17-19.2V31.4z", fill: color }));
  if (state === "on") svg.appendChild(s("path", { d: "M40.5 45.5l5.5 5.5 10-11", fill: "none", stroke: "#fff", "stroke-width": "3.4", "stroke-linecap": "round", "stroke-linejoin": "round" }));
  else if (state === "paused") { svg.appendChild(s("rect", { x: 42, y: 37, width: 4, height: 15, rx: 2, fill: "#fff" })); svg.appendChild(s("rect", { x: 50, y: 37, width: 4, height: 15, rx: 2, fill: "#fff" })); }
  else svg.appendChild(s("path", { d: "M48 36v10M48 52v.5", stroke: "#fff", "stroke-width": "3.6", "stroke-linecap": "round" }));
  return svg;
}

/* ---------- Family */
pages.family = async function (root, args, token) {
  if (args[0]) return pages.profile(root, args[0], token);
  const [prof, devs] = await Promise.all([loadProfiles(), getDevices()]);
  if (app.token !== token) return;
  const view = h("div", { class: "stack" });
  root.appendChild(view);
  const reload = async () => {
    const [p, d] = await Promise.all([loadProfiles(), getDevices()]);
    prof.profiles = p.profiles; devs.devices = d.devices; draw();
  };

  function chip(d) {
    const el = h("div", { class: "device-chip", draggable: "true", "data-id": d.id },
      icon(devIcon(d), "dev"), h("span", { class: "n", text: d.name, title: d.name }),
      h("button", { class: "icon-btn", "aria-label": "Move " + d.name + " to another profile", onclick: () => moveDialog(d, prof.profiles, reload) }, icon("move")));
    el.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/plain", d.id); e.dataTransfer.effectAllowed = "move"; el.classList.add("dragging"); });
    el.addEventListener("dragend", () => el.classList.remove("dragging"));
    return el;
  }

  function dropzone(cardEl, profile) {
    let depth = 0;
    cardEl.addEventListener("dragenter", (e) => { e.preventDefault(); depth++; cardEl.classList.add("drop"); });
    cardEl.addEventListener("dragover", (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; });
    cardEl.addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; cardEl.classList.remove("drop"); } });
    cardEl.addEventListener("drop", (e) => {
      e.preventDefault(); depth = 0; cardEl.classList.remove("drop");
      const id = e.dataTransfer.getData("text/plain");
      const d = devs.devices.find((x) => x.id === id);
      if (d && (d.profile !== profile.id || d.assigned === false)) assignDevice(d, profile, reload);
    });
  }

  function draw() {
    clear(view);
    view.appendChild(h("div", { class: "page-head" },
      h("div", null, h("h1", { text: "Your family" }), h("p", { text: "Put each device in the right group and Gauze follows that group's rules. Drag a device onto a profile, or tap the arrow to move it." })),
      h("div", { class: "actions" }, h("button", { class: "btn", onclick: addProfile }, icon("plus"), "Add a profile"))));
    const unassigned = devs.devices.filter((d) => d.assigned === false);
    if (unassigned.length) {
      view.appendChild(h("section", { class: "card unassigned" },
        h("div", { class: "card-head" }, h("h2", null, icon("sparkle"), "New devices"), h("span", { class: "sub", text: "Following " + poss((prof.profiles.find((p) => p.id === prof.default_profile) || { name: "the default profile" }).name) + " rules for now" })),
        h("p", { class: "muted small", text: "Gauze spotted these. Drag each one to the person who uses it so the right rules apply." }),
        h("div", { class: "device-chips flow mt-s" }, unassigned.map(chip))));
    }
    view.appendChild(h("div", { class: "profiles" }, prof.profiles.map((p) => {
      const mine = devs.devices.filter((d) => d.profile === p.id && d.assigned !== false);
      const c = h("section", { class: "card profile-card", "aria-label": p.name },
        h("div", { class: "top" }, avatar(p), h("div", { class: "grow" }, h("h2", { text: p.name }), h("div", { class: "row wrap small faint mt-xs" }, h("span", { class: "nowrap", text: plural(mine.length, "device") }), statePill(p)))),
        h("p", { class: "summary", text: profileSummary(p) }),
        h("div", { class: "device-chips" }, mine.length ? mine.map(chip) : h("div", { class: "none", text: "Drop a device here" })),
        h("div", { class: "row between" },
          h("a", { class: "btn small", href: "#/family/" + enc(p.id) }, "Rules", icon("chev")),
          p.state === "paused"
            ? h("button", { class: "btn small soft", onclick: () => resumeProfile(p, reload) }, icon("play"), "Resume")
            : h("button", { class: "btn small ghost", onclick: () => pauseDialog(p, reload) }, icon("pause"), "Pause")));
      dropzone(c, p);
      return c;
    })));
  }
  draw();

  function addProfile() {
    const name = h("input", { class: "text", id: "np-name", placeholder: "e.g. Grandparents, Lodger, Guests", maxlength: "32", autofocus: true });
    let copy = "adults";
    const close = dialog((close) => [
      h("h2", { text: "Add a profile" }),
      h("p", { class: "muted", text: "A profile is a set of rules. Start from one you have and change it after." }),
      h("div", { class: "field mt" }, h("label", { for: "np-name", text: "Name" }), name),
      h("div", { class: "field mt" }, h("label", { text: "Start from" }),
        h("div", { class: "seg-ctl", role: "group" }, prof.profiles.filter((p) => p.kind !== "custom").map((p) => {
          const b = h("button", { type: "button", "aria-pressed": p.id === copy ? "true" : "false", text: p.name, onclick: () => { copy = p.id; b.parentNode.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false")); } });
          return b;
        }))),
      h("div", { class: "foot" }, h("button", { class: "btn ghost", text: "Cancel", onclick: () => close() }),
        h("button", { class: "btn primary", text: "Add profile", onclick: async () => {
          if (!name.value.trim()) { name.focus(); return; }
          try { const p = await POST("/api/profiles", { name: name.value.trim(), copy_from: copy }); close(); toast(p.name + " added"); location.hash = "#/family/" + enc(p.id); } catch (e) { fail(e); }
        } })),
    ]);
    void close;
  }
};

/* ---------- Profile detail */
pages.profile = async function (root, id, token) {
  const [prof, svcs, devs] = await Promise.all([loadProfiles(), GET("/api/services"), getDevices()]);
  if (app.token !== token) return;
  let p = prof.profiles.find((x) => x.id === id);
  if (!p) { root.appendChild(empty("family", "That profile doesn't exist any more.", h("a", { class: "btn", href: "#/family", text: "Back to family" }))); return; }
  const view = h("div", { class: "stack" });
  root.appendChild(view);
  let saving = Promise.resolve();

  async function save(patch, msg) {
    saving = saving.then(async () => {
      try {
        p = await PUT("/api/profiles/" + enc(p.id), patch);
        const i = prof.profiles.findIndex((x) => x.id === p.id); if (i >= 0) prof.profiles[i] = p;
        toast(msg || "Saved");
      } catch (e) { fail(e); draw(); }
    });
    return saving;
  }

  function draw() {
    const scrollY = window.scrollY;
    clear(view);
    const mine = devs.devices.filter((d) => d.profile === p.id && d.assigned !== false);
    view.appendChild(h("div", { class: "row" }, h("a", { class: "btn ghost small", href: "#/family" }, icon("back"), "Family")));
    view.appendChild(h("div", { class: "tabs", role: "tablist", "aria-label": "Profiles" }, prof.profiles.map((x) =>
      h("button", { role: "tab", "aria-selected": x.id === p.id ? "true" : "false", onclick: () => { location.hash = "#/family/" + enc(x.id); } }, avatar(x), x.name))));

    // header
    view.appendChild(h("section", { class: "card" },
      h("div", { class: "row wrap" }, avatar(p, "big"),
        h("div", { class: "grow" }, h("h1", { text: p.name }), h("p", { class: "muted small mt-s", text: mine.length ? mine.map((d) => d.name).join(", ") : "No devices yet. Add them from the Family page." })),
        statePill(p),
        p.state === "paused"
          ? h("button", { class: "btn soft", onclick: () => resumeProfile(p, refresh) }, icon("play"), "Resume now")
          : h("button", { class: "btn soft-amber", onclick: () => pauseDialog(p, refresh) }, icon("pause"), "Pause internet"))));

    // categories
    const cats = CAT_ORDER.filter((c) => (prof.categories || []).some((x) => x.id === c) || CAT_INFO[c]);
    view.appendChild(card("What's blocked", "Tap to switch on or off", h("div", { class: "cats" }, cats.map((c) => {
      const on = (p.categories || []).includes(c);
      const b = h("button", { class: "cat", "aria-pressed": on ? "true" : "false", onclick: () => {
        const now = b.getAttribute("aria-pressed") !== "true";
        b.setAttribute("aria-pressed", now ? "true" : "false");
        const set = new Set(p.categories || []); if (now) set.add(c); else set.delete(c);
        save({ categories: [...set] }, (now ? "Blocking " : "No longer blocking ") + catName(c).toLowerCase());
      } }, h("span", { class: "ico" }, icon(c)), h("span", { class: "t" }, h("b", { text: catName(c, (prof.categories.find((x) => x.id === c) || {}).name) }), h("span", { text: (CAT_INFO[c] || [])[1] || "" })), h("span", { class: "check" }, icon("check")));
      return b;
    }))));

    // search + workarounds
    const yt = h("div", { class: "seg-ctl", role: "group", "aria-label": "YouTube" }, [["off", "Off"], ["moderate", "Moderate"], ["strict", "Strict"]].map(([v, l]) => {
      const b = h("button", { type: "button", "aria-pressed": p.youtube === v ? "true" : "false", text: l, onclick: () => { yt.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false")); save({ youtube: v }, "YouTube: " + l.toLowerCase()); } });
      return b;
    }));
    view.appendChild(h("div", { class: "grid g2" },
      card("Safer searching", null, h("div", { class: "rows" },
        settingRow("search", "Safe search", "Google, Bing and DuckDuckGo hide explicit results", switchEl(p.safe_search, "Safe search", (v) => save({ safe_search: v }, v ? "Safe search on" : "Safe search off")), p.safe_search),
        h("div", { class: "setting" + (p.youtube !== "off" ? " on" : "") }, h("span", { class: "ico" }, icon("video")), h("div", { class: "txt" }, h("b", { text: "YouTube restricted mode" }), h("span", { text: "Strict hides the most; moderate a little less" })), yt))),
      card("Stop workarounds", null, h("div", { class: "rows" },
        settingRow("key", "Stop workarounds", "Stops the usual tricks for getting round Gauze: private DNS in browsers, iCloud Private Relay and VPN-style apps", switchEl(p.block_bypass, "Stop workarounds", (v) => {
          const set = new Set(p.categories || []); if (v) set.add("bypass"); else set.delete("bypass");
          save({ block_bypass: v, categories: [...set] }, v ? "Workarounds blocked" : "Workarounds allowed");
        }), p.block_bypass),
        h("p", { class: "small faint mt-s", text: "iPhones and Macs will show “Private Relay is turned off for this network”. That's expected: it means Gauze can see what to block." })))));

    // schedules
    view.appendChild(card("Schedules", null, [
      h("p", { class: "muted small", text: "Switch the internet off at set times, like bedtime or homework. A parent's pause always wins." }),
      h("div", { class: "mt" }, (p.schedules || []).length ? p.schedules.map((sc, i) => scheduleEditor(sc, i)) : empty("moon", "No schedules yet.")),
      h("div", { class: "row mt" },
        h("button", { class: "btn", onclick: () => addSchedule("Bedtime", 1230, 420, 127) }, icon("moon"), "Add bedtime"),
        h("button", { class: "btn ghost", onclick: () => addSchedule("School nights", 1290, 420, 79) }, icon("calendar"), "School nights")),
    ]));

    // services
    const services = (svcs.services || []);
    view.appendChild(card("Apps and games", "Tap one to block it", services.length ? h("div", { class: "services" }, services.map((sv) => {
      const on = (p.services || []).includes(sv.id);
      const glyph = h("span", { class: "glyph", text: (sv.name || sv.id).slice(0, 1).toUpperCase() });
      glyph.style.background = svcColor(sv.id);
      const st = h("span", { class: "state", text: on ? "Blocked" : "Allowed" });
      const b = h("button", { class: "svc", "aria-pressed": on ? "true" : "false", "aria-label": (on ? "Unblock " : "Block ") + sv.name, onclick: () => {
        const now = b.getAttribute("aria-pressed") !== "true";
        b.setAttribute("aria-pressed", now ? "true" : "false"); st.textContent = now ? "Blocked" : "Allowed";
        b.setAttribute("aria-label", (now ? "Unblock " : "Block ") + sv.name);
        const set = new Set(p.services || []); if (now) set.add(sv.id); else set.delete(sv.id);
        save({ services: [...set] }, sv.name + (now ? " blocked for " : " allowed for ") + p.name);
      } }, glyph, h("span", { class: "name", text: sv.name }), st);
      return b;
    })) : empty("list", "No apps listed.")));

    // lists
    view.appendChild(h("div", { class: "grid g2" }, domainList("allow", "Always allowed", "School sites, homework tools, anything that keeps getting blocked."), domainList("block", "Always blocked", "Anything you want gone for " + p.name + ".")));

    if (p.kind === "custom" && p.id !== prof.default_profile) {
      view.appendChild(h("div", { class: "row" }, h("button", { class: "btn danger", onclick: async () => {
        if (!(await confirmDialog("Delete " + p.name + "?", "Its devices move to " + (prof.profiles.find((x) => x.id === prof.default_profile) || { name: "the default profile" }).name + ".", "Delete profile", true))) return;
        try { await DEL("/api/profiles/" + enc(p.id)); toast(p.name + " deleted"); location.hash = "#/family"; } catch (e) { fail(e); }
      } }, icon("trash"), "Delete this profile")));
    }
    window.scrollTo(0, scrollY);
  }

  async function refresh() { const x = await loadProfiles(); prof.profiles = x.profiles; p = prof.profiles.find((y) => y.id === p.id) || p; draw(); }

  function addSchedule(name, start, end, days) {
    const list = (p.schedules || []).map((x) => Object.assign({}, x));
    list.push({ name: name, enabled: true, days: days, start_min: start, end_min: end, action: "internet_off", categories: [] });
    save({ schedules: list }, name + " added").then(draw);
  }

  function scheduleEditor(sc, idx) {
    const update = (patch, msg) => {
      const list = (p.schedules || []).map((x) => Object.assign({}, x));
      Object.assign(list[idx], patch);
      return save({ schedules: list }, msg);
    };
    const el = h("div", { class: "sched" + (sc.enabled ? "" : " off") });
    const timeline = h("div", { class: "timeline", "aria-hidden": "true" });
    const drawTimeline = (a, b) => {
      clear(timeline);
      const seg = (from, to) => { const x = h("i", { class: "seg" }); x.style.left = (from / 1440) * 100 + "%"; x.style.width = ((to - from) / 1440) * 100 + "%"; timeline.appendChild(x); };
      if (b > a) seg(a, b); else { seg(a, 1440); seg(0, b); }
      for (const t of [360, 720, 1080]) { const k = h("i", { class: "tick" }); k.style.left = (t / 1440) * 100 + "%"; timeline.appendChild(k); }
    };
    drawTimeline(sc.start_min, sc.end_min);
    const toMin = (v) => { const [a, b] = v.split(":").map(Number); return (a * 60 + b) % 1440; };
    const fmt = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
    const start = h("input", { class: "time", type: "time", value: fmt(sc.start_min), "aria-label": "Starts at" });
    const end = h("input", { class: "time", type: "time", value: fmt(sc.end_min), "aria-label": "Ends at" });
    const onTime = () => { if (!start.value || !end.value) return; const a = toMin(start.value), b = toMin(end.value); drawTimeline(a, b); update({ start_min: a, end_min: b }, sc.name + ": " + hm(a) + " to " + hm(b)); };
    start.addEventListener("change", onTime); end.addEventListener("change", onTime);
    const title = h("input", { class: "title", value: sc.name, "aria-label": "Schedule name", maxlength: "40" });
    title.addEventListener("change", () => { if (title.value.trim()) update({ name: title.value.trim() }, "Renamed"); });
    let mask = sc.days;
    append(el, [
      h("div", { class: "head" }, h("span", { class: "ico" }, icon(sc.end_min < sc.start_min ? "moon" : "clock")), title,
        switchEl(sc.enabled, "Schedule on", (v) => { el.classList.toggle("off", !v); update({ enabled: v }, sc.name + (v ? " on" : " off")); }),
        h("button", { class: "icon-btn", "aria-label": "Delete " + sc.name, onclick: async () => {
          if (!(await confirmDialog("Delete " + sc.name + "?", "The internet won't switch off at these times any more.", "Delete", true))) return;
          const list = (p.schedules || []).filter((_, i) => i !== idx);
          save({ schedules: list }, sc.name + " deleted").then(draw);
        } }, icon("trash"))),
      h("div", { class: "days", role: "group", "aria-label": "Days" }, DAYS.map(([n, bit]) => {
        const b = h("button", { class: "day", type: "button", "aria-pressed": mask & bit ? "true" : "false", "aria-label": n, text: n.slice(0, 2), onclick: () => {
          mask ^= bit; b.setAttribute("aria-pressed", mask & bit ? "true" : "false"); update({ days: mask }, sc.name + ": " + daysText(mask));
        } });
        return b;
      })),
      h("div", { class: "times" }, h("label", { text: "Internet off from" }), start, h("label", { text: "until" }), end),
      h("div", null, timeline, h("div", { class: "timeline-labels" }, h("span", { text: "12am" }), h("span", { text: "6am" }), h("span", { text: "12pm" }), h("span", { text: "6pm" }), h("span", { text: "12am" }))),
    ]);
    return el;
  }

  function domainList(kind, title, help) {
    const listEl = h("div", { class: "chips" });
    const drawList = () => {
      clear(listEl);
      const names = p[kind] || [];
      if (!names.length) listEl.appendChild(h("span", { class: "small faint", text: "Nothing yet." }));
      for (const n of names) listEl.appendChild(h("span", { class: "chip " + kind }, n, h("button", { "aria-label": "Remove " + n, onclick: async () => {
        try { await POST(kind === "allow" ? "/api/unallow" : "/api/unblock", { name: n, profile: p.id }); p[kind] = names.filter((x) => x !== n); drawList(); toast("Removed " + n); } catch (e) { fail(e); }
      } }, icon("x"))));
    };
    drawList();
    const input = h("input", { class: "text", placeholder: "e.g. bbc.co.uk", "aria-label": "Website to add", autocapitalize: "off", autocorrect: "off", spellcheck: "false" });
    const add = async (e) => {
      e.preventDefault();
      const v = input.value.trim(); if (!v) return;
      try {
        const r = await POST(kind === "allow" ? "/api/allow" : "/api/block", { name: v, profile: p.id });
        p[kind] = (p[kind] || []).filter((x) => x !== r.name).concat([r.name]);
        const other = kind === "allow" ? "block" : "allow"; p[other] = (p[other] || []).filter((x) => x !== r.name);
        input.value = ""; drawList(); toast((kind === "allow" ? "Allowed " : "Blocked ") + r.name);
      } catch (ex) { fail(ex); }
    };
    return card(title, null, [h("p", { class: "muted small", text: help }), h("form", { class: "add-row mt", onsubmit: add }, input, h("button", { class: "btn", type: "submit" }, icon("plus"), "Add")), h("div", { class: "mt" }, listEl)], { icon: kind === "allow" ? "check" : "x" });
  }

  draw();
};

/* ---------- Devices */
pages.devices = async function (root, _args, token) {
  const [devs, prof] = await Promise.all([getDevices(), loadProfiles()]);
  if (app.token !== token) return;
  const view = h("div", { class: "stack" });
  root.appendChild(view);
  const reload = async () => { const d = await getDevices(); devs.devices = d.devices; draw(); };
  let showAll = true;

  function draw() {
    clear(view);
    const list = devs.devices.slice().sort((a, b) => (a.assigned === false) - (b.assigned === false) || (b.last_seen || 0) - (a.last_seen || 0));
    const unassigned = list.filter((d) => d.assigned === false).length;
    const online = list.filter((d) => nowSecs() - (d.last_seen || 0) < 600).length;
    view.appendChild(h("div", { class: "page-head" },
      h("div", null, h("h1", { text: "Devices" }), h("p", { text: plural(list.length, "device") + " seen, " + online + " online now" + (unassigned ? ". " + plural(unassigned, "new one") + " to sort out." : ".") })),
      h("div", { class: "actions" }, h("div", { class: "seg-ctl", role: "group", "aria-label": "Show" },
        h("button", { "aria-pressed": showAll ? "true" : "false", text: "All", onclick: () => { showAll = true; draw(); } }),
        h("button", { "aria-pressed": showAll ? "false" : "true", text: "Online now", onclick: () => { showAll = false; draw(); } })))));
    const rows = list.filter((d) => showAll || nowSecs() - (d.last_seen || 0) < 600);
    view.appendChild(h("section", { class: "card" }, rows.length ? h("div", { class: "devices-table" },
      h("div", { class: "dev-row head", "aria-hidden": "true" }, h("span"), h("span", { text: "Name" }), h("span", { class: "c-profile", text: "Follows rules for" }), h("span", { class: "c-spark", text: "Last 24 h" }), h("span", { class: "c-seen", text: "Last seen" }), h("span")),
      rows.map(row)) : empty("devices", list.length ? "No devices online right now." : "No devices yet. They appear here as soon as they ask Gauze anything.")));
  }

  function row(d) {
    const name = h("input", { class: "name-input", value: d.name, "aria-label": "Name for " + d.name, maxlength: "64" });
    name.addEventListener("keydown", (e) => { if (e.key === "Enter") name.blur(); if (e.key === "Escape") { name.value = d.name; name.blur(); } });
    name.addEventListener("change", async () => {
      const v = name.value.trim(); if (!v || v === d.name) { name.value = d.name; return; }
      try { const r = await PUT("/api/devices/" + enc(d.id), { name: v }); d.name = r.name; toast("Renamed to " + r.name); } catch (e) { fail(e); name.value = d.name; }
    });
    const sel = h("select", { class: "select", "aria-label": "Profile for " + d.name },
      d.assigned === false ? h("option", { value: "", text: "Choose who…", selected: true }) : null,
      prof.profiles.map((p) => h("option", { value: p.id, text: p.name, selected: d.assigned !== false && p.id === d.profile })));
    sel.addEventListener("change", () => { const p = prof.profiles.find((x) => x.id === sel.value); if (p) assignDevice(d, p, reload); });
    const online = nowSecs() - (d.last_seen || 0) < 600;
    const icoBtn = h("button", { class: "dev-ico icon-btn", "aria-label": "Change icon for " + d.name, onclick: () => iconPicker(d) }, icon(devIcon(d)));
    return h("div", { class: "dev-row" },
      icoBtn,
      h("div", { class: "grow c-name" }, name, h("div", { class: "meta" }, d.assigned === false ? h("span", { class: "pill amber", text: "New" }) : null, " ", (d.ips || []).join(", ") || d.id, " · ", num(d.queries) + " today")),
      h("div", { class: "c-profile" }, sel),
      h("div", { class: "c-spark" }, sparkline(d.activity)),
      h("div", { class: "c-seen small" }, h("span", { class: "row" }, h("span", { class: "dot " + (online ? "on" : "idle") }), online ? "Online now" : ago(d.last_seen))),
      h("button", { class: "icon-btn c-more", "aria-label": "More for " + d.name, onclick: () => deviceMenu(d) }, icon("more")));
  }

  function iconPicker(d) {
    dialog((close) => [
      h("h2", { text: "What is " + d.name + "?" }),
      h("div", { class: "services mt" }, DEVICE_ICONS.map((ic) => h("button", { class: "svc", "aria-pressed": "false", onclick: async () => {
        close();
        try { await PUT("/api/devices/" + enc(d.id), { icon: ic }); d.icon = ic; draw(); } catch (e) { fail(e); }
      } }, h("span", { class: "dev-ico" }, icon(ic)), h("span", { class: "name", text: DEVICE_ICON_NAMES[ic] })))),
      h("div", { class: "foot" }, h("button", { class: "btn ghost", text: "Cancel", onclick: () => close() })),
    ]);
  }

  function deviceMenu(d) {
    dialog((close) => [
      h("h2", { text: d.name }),
      h("p", { class: "muted small", text: (d.mac ? "Hardware address " + d.mac + ". " : "") + "First seen " + ago(d.first_seen) + "." }),
      h("div", { class: "opts" },
        h("a", { class: "opt", href: "#/activity?device=" + enc(d.id), onclick: () => close() }, h("span", { class: "ico" }, icon("activity")), h("div", null, h("b", { text: "See what it's been doing" }))),
        h("button", { class: "opt", onclick: () => { close(); moveDialog(d, prof.profiles, reload); } }, h("span", { class: "ico" }, icon("family")), h("div", null, h("b", { text: "Move to another profile" }))),
        h("button", { class: "opt", onclick: async () => {
          close();
          if (!(await confirmDialog("Forget " + d.name + "?", "Gauze forgets its name and profile. If it's still in the house it will show up again as a new device.", "Forget", true))) return;
          try { await DEL("/api/devices/" + enc(d.id)); toast("Forgot " + d.name); reload(); } catch (e) { fail(e); }
        } }, h("span", { class: "ico" }, icon("trash")), h("div", null, h("b", { text: "Forget this device" })))),
      h("div", { class: "foot" }, h("button", { class: "btn ghost", text: "Close", onclick: () => close() })),
    ]);
  }

  draw();
  app.every(30000, () => { if (!document.querySelector(".name-input:focus")) reload().catch(() => {}); });
};

/* ---------- Activity */
pages.activity = async function (root, _args, token) {
  const q = new URLSearchParams((location.hash.split("?")[1]) || "");
  const [devs, prof, first] = await Promise.all([getDevices(), loadProfiles(), GET("/api/queries?limit=150" + (q.get("device") ? "&device=" + enc(q.get("device")) : ""))]);
  if (app.token !== token) return;
  let device = q.get("device") || "";
  let blockedOnly = false;
  let live = true;
  let rows = first.queries || [];
  let newest = first.newest_ms || (rows[0] && rows[0].t_ms) || 0;
  const logMode = first.log_mode;

  const listEl = h("div", { class: "list" });
  const liveEl = h("button", { class: "live btn ghost small", type: "button", "aria-pressed": "true" });
  const drawLive = () => { clear(liveEl); liveEl.className = "live btn ghost small" + (live ? "" : " paused"); append(liveEl, [h("span", { class: "pulse" }), live ? "Live" : "Paused"]); liveEl.setAttribute("aria-label", live ? "Pause live updates" : "Resume live updates"); };
  drawLive();
  liveEl.addEventListener("click", () => { live = !live; drawLive(); });
  const devSel = h("select", { class: "select", "aria-label": "Device" }, h("option", { value: "", text: "Every device" }), devs.devices.map((d) => h("option", { value: d.id, text: d.name, selected: d.id === device })));
  devSel.addEventListener("change", () => { device = devSel.value; refetch(); });
  const seg = h("div", { class: "seg-ctl", role: "group", "aria-label": "Show" },
    h("button", { "aria-pressed": "true", text: "Everything", onclick: (e) => setBlocked(false, e.target) }),
    h("button", { "aria-pressed": "false", text: "Blocked only", onclick: (e) => setBlocked(true, e.target) }));
  function setBlocked(v, btn) { blockedOnly = v; seg.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === btn ? "true" : "false")); refetch(); }

  root.appendChild(h("div", { class: "stack" },
    h("div", { class: "page-head" }, h("div", null, h("h1", { text: "Activity" }), h("p", { text: "Every question your devices ask, as it happens. If something stopped working, find it here and allow it." }))),
    h("section", { class: "card" }, h("div", { class: "filters" }, seg, devSel, h("span", { class: "grow" }), liveEl), h("div", { class: "divider" }), listEl)));

  if (logMode === "off") {
    listEl.appendChild(empty("eyeoff", "Gauze is set to keep counts only, so there's no list of websites to show. You can change this in Settings › Privacy.", h("a", { class: "btn", href: "#/settings", text: "Privacy settings" })));
    return;
  }
  const devName = (r) => r.device_name || (devs.devices.find((d) => d.id === r.device_id) || {}).name || r.client || "A device";

  function rowEl(r, fresh) {
    const blocked = r.blocked || r.outcome === "blocked";
    const rewritten = r.outcome === "rewritten";
    const p = prof.profiles.find((x) => x.id === r.profile);
    const actions = blocked
      ? h("button", { class: "btn small soft", "aria-label": "This broke? Allow " + r.name, onclick: () => allowDialog(r.name, r.profile, prof.profiles, () => {}) }, h("span", { class: "long", text: "This broke? " }), "Allow it")
      : h("button", { class: "btn small ghost", "aria-label": "Block " + r.name, onclick: () => blockDialog(r.name, r.profile, prof.profiles, () => {}) }, "Block");
    return h("div", { class: "q" + (blocked ? " blocked" : "") + (fresh ? " new" : "") },
      h("time", { text: clockTimeSecs(r.t_ms / 1000) }),
      h("div", { class: "what" }, h("b", { text: r.name, title: r.name }),
        h("span", null, h("span", { text: devName(r) + (p ? " · " + p.name : "") }), blocked ? h("span", { class: "pill " + (["paused", "schedule", "protection_off"].includes(r.reason_code) ? "amber" : "coral") }, plainReason(r)) : rewritten ? h("span", { class: "pill teal" }, plainReason(r)) : r.outcome === "cached" ? h("span", { class: "faint", text: "answered from memory" }) : r.outcome === "failed" ? h("span", { class: "pill amber", text: "No answer" }) : null)),
      actions);
  }

  function filtered(list) { return list.filter((r) => (!blockedOnly || r.blocked || r.outcome === "rewritten") && (!device || r.device_id === device)); }

  function drawAll() {
    clear(listEl);
    const list = filtered(rows).slice(0, 120);
    if (!list.length) { listEl.appendChild(empty("activity", blockedOnly ? "Nothing blocked recently." : "Nothing yet. Questions appear here as devices ask them.")); return; }
    const frag = document.createDocumentFragment();
    for (const r of list) frag.appendChild(rowEl(r, false));
    listEl.appendChild(frag);
  }

  async function refetch() {
    try {
      const r = await GET("/api/queries?limit=200" + (device ? "&device=" + enc(device) : "") + (blockedOnly ? "&blocked=1" : ""));
      rows = r.queries || []; newest = r.newest_ms || newest; drawAll();
    } catch (e) { fail(e); }
  }

  function addNew(list) {
    if (!list.length) return;
    rows = list.concat(rows).slice(0, 400);
    if (!live) return;
    const show = filtered(list);
    if (!show.length) return;
    const emptyEl = listEl.querySelector(".empty"); if (emptyEl) emptyEl.remove();
    for (let i = show.length - 1; i >= 0; i--) listEl.insertBefore(rowEl(show[i], true), listEl.firstChild);
    while (listEl.children.length > 120) listEl.removeChild(listEl.lastChild);
  }

  drawAll();

  // Live: poll every 2 s for anything newer than what we have (API.md: no SSE).
  app.every(2000, async () => {
    if (!live || document.hidden) return;
    try {
      const r = await GET("/api/queries?limit=200&after=" + newest);
      if (r.newest_ms) newest = Math.max(newest, r.newest_ms);
      addNew(r.queries || []);
    } catch (e) { /* the offline banner shows */ }
  });
};

function plainReason(r) {
  const c = r.reason_code || "";
  if (c.startsWith("tag:")) return catName(c.slice(4));
  if (c.startsWith("service:")) return "App blocked";
  if (c === "schedule") return (r.reason && r.reason.length <= 28) ? r.reason : "Schedule";
  if (c === "paused") return "Paused";
  if (c === "protection_off") return "Protection off";
  if (c === "bypass") return "Workaround";
  if (c === "user_block") return "Your block list";
  if (c === "safe_search") return "Safe search";
  return (r.reason || "Blocked").replace(/^Blocked:\s*/i, "");
}

/* ---------- House: what is my house sending? */
pages.house = async function (root, _args, token) {
  const [house, devs] = await Promise.all([GET("/api/house?hours=24"), getDevices()]);
  if (app.token !== token) return;
  const list = house.devices || [];
  for (const d of list) if (!d.name) d.name = (devs.devices.find((x) => x.id === d.id) || {}).name || String(d.id).replace(/^ip:/, "");
  const night = house.night || { start_min: 60, end_min: 360 };
  const total = list.reduce((a, d) => a + (d.queries || 0), 0);
  const nightTotal = list.reduce((a, d) => a + (d.night_queries || 0), 0);
  const destinations = new Set(); list.forEach((d) => (d.destinations || []).forEach((x) => destinations.add(x.domain)));
  // chattiest steady check-in: smallest cadence among top destinations with plenty of queries
  // The "smart TV moment": the steadiest check-in, preferring things nobody holds (TVs, speakers, cameras).
  let chatty = null;
  const smart = (d) => d.profile === "devices" || ["tv", "speaker", "camera", "router"].includes(devIcon(Object.assign({ name: d.name }, devs.devices.find((x) => x.id === d.id) || {})));
  for (const d of list) for (const x of d.destinations || []) {
    if (!(x.cadence_secs >= 30 && x.queries >= 20)) continue;
    const score = (smart(d) ? 1e9 : 0) + x.queries;
    if (!chatty || score > chatty.score) chatty = { d, x, score };
  }
  const nightDev = list.slice().sort((a, b) => (b.night_queries || 0) - (a.night_queries || 0))[0];
  const view = h("div", { class: "stack" });
  root.appendChild(view);

  view.appendChild(h("section", { class: "house-hero", "aria-label": "Summary" },
    h("div", { class: "watermark" }, mark(), "Gauze"),
    h("h1", { text: "What is my house sending?" }),
    h("p", { class: "mt-s", text: "Every device in your home quietly talks to the internet. Here's who each one talked to in the last " + plural(house.hours || 24, "hour") + "." }),
    h("div", { class: "kpis" },
      h("div", { class: "kpi" }, h("b", { text: num(total) }), h("span", { text: "questions from " + plural(list.length, "device") })),
      h("div", { class: "kpi" }, h("b", { text: num(destinations.size) }), h("span", { text: "different companies and services" })),
      h("div", { class: "kpi" }, h("b", { text: num(nightTotal) }), h("span", { text: "while everyone was asleep (" + hm(night.start_min) + "–" + hm(night.end_min) + ")" }))),
    bubbles(list),
    chatty ? h("div", { class: "night" }, icon("clock"), h("div", null,
      h("b", { text: chatty.d.name + " checks in with " + chatty.x.domain + " " + every(chatty.x.cadence_secs) + "." }),
      h("div", { class: "small", text: "That's about " + num(Math.round(86400 / chatty.x.cadence_secs)) + " times a day, whether anyone's watching or not." }))) : null,
    nightDev && nightDev.night_queries > 0 ? h("div", { class: "night" }, icon("moon"), h("div", null,
      h("b", { text: "While you slept, " + nightDev.name + " asked " + num(nightDev.night_queries) + " questions." }),
      h("div", { class: "small", text: nightDev.night_top && nightDev.night_top.length ? "Mostly to " + nightDev.night_top.slice(0, 2).map((x) => x.domain).join(" and ") + "." : "" }))) : null));

  if (!list.length) {
    view.appendChild(card(null, null, empty("wifi", app.status && app.status.log_mode === "off" ? "Gauze is keeping counts only, so it can't show where devices are talking to. Change it in Settings › Privacy." : "Nothing to show yet. Give your devices a few minutes.")));
    return;
  }

  view.appendChild(h("div", { class: "grid g2" }, list.map((d) => {
    const full = devs.devices.find((x) => x.id === d.id) || {};
    const dests = (d.destinations || []).slice(0, 7);
    const max = Math.max(1, ...dests.map((x) => x.queries));
    const top = dests.find((x) => x.cadence_secs >= 30 && x.queries >= 12);
    const steady = top && top.cadence_secs <= 1800;
    return h("section", { class: "card dev-house", "aria-label": d.name },
      h("div", { class: "top" }, h("span", { class: "dev-ico" }, icon(devIcon(Object.assign({ name: d.name }, full)))),
        h("div", { class: "grow" }, h("h2", { text: d.name }), h("div", { class: "small faint", text: num(d.queries) + " questions · about " + num(d.per_hour) + " an hour" + (d.blocked_share ? " · " + pct(d.blocked_share) + " blocked" : "") }))),
      top ? h("div", { class: "cadence" + (steady ? "" : " calm") }, icon("clock"), "Checks in with " + top.domain + " " + every(top.cadence_secs)) : null,
      h("div", null, dests.map((x) => {
        const fill = h("i"); setBarWidth(fill, x.queries / max);
        return h("div", { class: "dest" + (x.blocked >= x.queries * 0.5 && x.blocked > 0 ? " blocked" : ""), title: (x.names || []).join(", ") },
          h("span", { class: "d", text: x.domain }), h("div", { class: "bar" }, fill), h("span", { class: "c", text: num(x.queries) }));
      })),
      full.activity ? h("div", null, h("div", { class: "row between tiny faint" }, h("span", { text: "When it talked (by hour)" }), h("span", { class: "row" }, h("i", { class: "night-key" }), "night")), hourStrip(byHour(full.activity, nowSecs()), night)) : null,
      d.night_queries > 0 ? h("p", { class: "small muted" }, icon("moon", "inline-ico"), " " + num(d.night_queries) + " questions while everyone was asleep" + (d.night_top && d.night_top[0] ? ", mostly " + d.night_top[0].domain : "") + ".") : null);
  })));
  view.appendChild(h("p", { class: "tiny faint", text: "Based on the questions Gauze still remembers" + (house.coverage_from ? " (since " + clockTime(house.coverage_from) + ")" : "") + ". Websites are grouped by company, so api.bbc.co.uk counts as bbc.co.uk." }));
};

/* Who the whole house talks to most: bubbles sized by questions, laid out in rows. */
function bubbles(list) {
  const agg = new Map();
  for (const d of list) for (const x of d.destinations || []) {
    const a = agg.get(x.domain) || { domain: x.domain, q: 0, b: 0, devices: new Set() };
    a.q += x.queries; a.b += x.blocked || 0; a.devices.add(d.name); agg.set(x.domain, a);
  }
  const top = [...agg.values()].sort((a, b) => b.q - a.q).slice(0, 14);
  if (top.length < 3) return null;
  const narrow = window.innerWidth < 760;
  const W = narrow ? 340 : 900, maxR = narrow ? 44 : 62, minR = narrow ? 16 : 20, gap = narrow ? 5 : 8;
  const qmax = top[0].q;
  const items = top.map((t) => Object.assign(t, { r: Math.max(minR, Math.sqrt(t.q / qmax) * maxR) }));
  // greedy rows, then centre each row
  const rows = []; let row = [], wsum = 0;
  for (const it of items) {
    if (wsum + it.r * 2 + gap > W && row.length) { rows.push(row); row = []; wsum = 0; }
    row.push(it); wsum += it.r * 2 + gap;
  }
  if (row.length) rows.push(row);
  let y = 0;
  const svg = s("svg", { class: "bubbles", viewBox: "0 0 " + W + " 10", role: "img", "aria-label": "Who your house talks to most" });
  for (const r of rows) {
    const rh = Math.max(...r.map((i) => i.r)) * 2;
    const total = r.reduce((a, i) => a + i.r * 2 + gap, -gap);
    let x = (W - total) / 2;
    for (const it of r) {
      const cx = x + it.r, cy = y + rh / 2;
      const blocked = it.b > it.q * 0.5;
      const g = s("g", null,
        s("circle", { cx, cy, r: it.r, fill: blocked ? "rgba(231,128,106,0.85)" : "rgba(124,194,181," + (0.35 + 0.55 * (it.r / maxR)) + ")" }),
        it.r >= 20 ? s("text", { x: cx, y: cy + (it.r > 28 ? 1 : 4), "text-anchor": "middle", "font-size": Math.max(9, Math.min(14, it.r / 4)), fill: "#fff", "font-weight": "650" }, shortDomain(it.domain, it.r)) : null,
        it.r > 28 ? s("text", { x: cx, y: cy + 16, "text-anchor": "middle", "font-size": "10.5", fill: "rgba(255,255,255,0.8)" }, compact(it.q)) : null);
      g.addEventListener("pointermove", (e) => tip(e, [h("b", { text: it.domain }), h("div", { text: num(it.q) + " questions" + (it.b ? ", " + num(it.b) + " blocked" : "") }), h("div", { class: "faint tiny", text: [...it.devices].slice(0, 3).join(", ") })]));
      g.addEventListener("pointerleave", untip);
      svg.appendChild(g);
      x += it.r * 2 + gap;
    }
    y += rh + gap;
  }
  svg.setAttribute("viewBox", "0 0 " + W + " " + (y - gap));
  return h("div", { class: "bubble-wrap" }, svg, h("div", { class: "legend dark" }, h("span", null, h("i", { class: "lg-bub" }), "Talked to"), h("span", null, h("i", { class: "lg-bub-b" }), "Mostly blocked by Gauze")));
}
function shortDomain(d, r) {
  const base = d.split(".").slice(0, -1).join(".") || d;
  const max = Math.max(4, Math.floor(r / 4.2));
  return base.length > max ? base.slice(0, max - 1) + "…" : base;
}

/* ---------- Weekly report */
pages.report = async function (root, _args, token) {
  const [rep, devs] = await Promise.all([GET("/api/report/week"), getDevices()]);
  if (app.token !== token) return;
  const view = h("div", { class: "stack" });
  root.appendChild(view);
  const t = rep.totals || {};
  view.appendChild(h("div", { class: "page-head" },
    h("div", null, h("h1", { text: "This week at home" }), h("p", { text: !rep.from ? "The last seven days" : rep.from === rep.to ? longDate(rep.from) + " (Gauze has only been running since then)" : longDate(rep.from) + " to " + longDate(rep.to) })),
    h("div", { class: "actions" }, h("button", { class: "btn", onclick: () => window.print() }, icon("copy"), "Print or save"))));

  if (rep.highlights && rep.highlights.length) {
    view.appendChild(h("section", { class: "card" }, h("div", { class: "card-head" }, h("h2", null, icon("sparkle"), "The week in a nutshell")),
      h("div", { class: "stack" }, rep.highlights.map((x) => h("div", { class: "note" + (/round the filter|workaround/i.test(x) ? " amber" : "") }, icon(/round the filter|workaround/i.test(x) ? "key" : "check"), h("span", { text: x }))))));
  }

  view.appendChild(h("div", { class: "grid g4" },
    h("div", { class: "card stat" }, h("div", { class: "label", text: "Questions" }), h("div", { class: "value", text: compact(t.queries) }), h("div", { class: "hint", text: "from every device" })),
    h("div", { class: "card stat" }, h("div", { class: "label", text: "Blocked" }), h("div", { class: "value", text: compact(t.blocked) }), h("div", { class: "hint", text: pct(t.blocked_share) + " of the total" })),
    h("div", { class: "card stat" }, h("div", { class: "label", text: "Workaround attempts" }), h("div", { class: "value", text: num(t.bypass_attempts) }), h("div", { class: "hint", text: t.bypass_attempts ? "tries to get round Gauze" : "nobody tried to get round Gauze" })),
    h("div", { class: "card stat" }, h("div", { class: "label", text: "Late nights" }), h("div", { class: "value", text: num((rep.devices || []).reduce((a, d) => a + (d.late_nights || 0), 0)) }), h("div", { class: "hint", text: "device-nights online 11pm–5am" }))));

  // days
  const days = rep.days || [];
  const dmax = Math.max(1, ...days.map((d) => d.queries));
  const bars = h("div", { class: "week-bars", role: "img", "aria-label": "Questions and blocks per day" }, days.map((d) => {
    const col = h("div", { class: "col", title: num(d.queries) + " questions, " + num(d.blocked) + " blocked" });
    col.style.height = Math.max(3, (d.queries / dmax) * 100) + "%";
    const inner = h("i"); inner.style.height = (d.queries ? (d.blocked / d.queries) * 100 : 0) + "%"; col.appendChild(inner);
    return h("div", { class: "wb" }, col, h("span", { class: "d", text: dateLabel(d.date) }));
  }));
  const cats = (rep.categories || []).filter((c) => c.blocked > 0).sort((a, b) => b.blocked - a.blocked);
  const catTotal = cats.reduce((a, c) => a + c.blocked, 0);
  view.appendChild(h("div", { class: "grid g2" },
    card("Day by day", null, [bars, h("div", { class: "legend mt" }, h("span", null, h("i", { class: "lg-total" }), "Questions"), h("span", null, h("i", { class: "lg-blocked" }), "Blocked"))]),
    card("What was blocked", null, cats.length ? h("div", { class: "row wrap" },
      donut(cats.map((c) => ({ value: c.blocked, color: CAT_COLORS[c.id] || "#bbb" })), compact(catTotal), "blocked"),
      h("div", { class: "cat-list" }, cats.slice(0, 8).map((c) => { const i = h("i"); i.style.background = CAT_COLORS[c.id] || "#bbb"; return h("div", { class: "ci" }, i, h("b", { text: catName(c.id, c.name) }), h("span", { text: num(c.blocked) })); })))
      : empty("shieldcheck", "Nothing blocked this week."))));

  // device table + heat
  const devList = rep.devices || [];
  for (const d of devList) if (!d.name) d.name = (devs.devices.find((x) => x.id === d.id) || {}).name || String(d.id).replace(/^ip:/, "");
  view.appendChild(card("Each device", null, devList.length ? h("div", { class: "list" }, devList.map((d) => {
    const full = devs.devices.find((x) => x.id === d.id) || {};
    const notes = [];
    if (d.bypass_attempts) notes.push(h("span", { class: "pill amber" }, icon("key"), plural(d.bypass_attempts, "workaround try", "workaround tries")));
    if (d.late_nights) notes.push(h("span", { class: "pill" }, icon("moon"), plural(d.late_nights, "late night")));
    return h("div", { class: "li" }, h("span", { class: "dev-ico" }, icon(devIcon(Object.assign({ name: d.name }, full)))),
      h("div", { class: "main" }, h("b", { text: d.name }), h("span", { text: "Online about " + (Math.round((d.active_hours || 0) * 10) / 10) + " hours · " + num(d.queries) + " questions · " + num(d.blocked) + " blocked" })),
      h("div", { class: "row wrap" }, notes));
  })) : empty("devices", "No devices yet.")));

  const weekly = devList.filter((d) => Array.isArray(d.hours_of_week) && d.hours_of_week.length === 168);
  if (weekly.length) view.appendChild(weekHeat(weekly));
  const withAct = weekly.length ? [] : devs.devices.filter((d) => d.activity && d.activity.some((x) => x > 0)).slice(0, 10);
  if (withAct.length) {
    const heat = h("div", { class: "heat", role: "img", "aria-label": "When each device was used in the last 24 hours" });
    heat.appendChild(h("span"));
    for (let i = 0; i < 24; i++) heat.appendChild(h("span", { class: "hr", text: i % 6 === 0 ? hourLabel(i) : "" }));
    const now = nowSecs();
    const all = withAct.map((d) => byHour(d.activity, now));
    const gmax = Math.max(1, ...all.flat());
    withAct.forEach((d, k) => {
      heat.appendChild(h("span", { class: "lbl", text: d.name, title: d.name }));
      all[k].forEach((v, hr) => {
        const lvl = v === 0 ? 0 : v < gmax * 0.08 ? 1 : v < gmax * 0.25 ? 2 : v < gmax * 0.55 ? 3 : 4;
        heat.appendChild(h("span", { class: "h" + (lvl ? " l" + lvl : "") + ((hr >= 23 || hr < 5) && lvl ? " night" : ""), title: d.name + ", " + hourLabel(hr) + ": " + num(v) + " questions" }));
      });
    });
    view.appendChild(card("When devices were used", "last 24 hours, by hour", [heat, h("div", { class: "legend mt" }, h("span", null, h("i", { class: "lg-l1" }), "A little"), h("span", null, h("i", { class: "lg-l4" }), "A lot"), h("span", null, h("i", { class: "lg-night" }), "Late at night (11pm–5am)"))]));
  }
  if ((rep.top_blocked || []).length) {
    view.appendChild(card("Most blocked websites", null, h("div", { class: "chips" }, rep.top_blocked.slice(0, 16).map((n) => h("span", { class: "chip", text: n })))));
  }
};

/* ---------- Settings */
pages.settings = async function (root, _args, token) {
  const [set, lists, st] = await Promise.all([GET("/api/settings"), GET("/api/lists"), GET("/api/status")]);
  if (app.token !== token) return;
  app.setStatus(st);
  const view = h("div", { class: "stack" });
  root.appendChild(view);
  view.appendChild(h("div", { class: "page-head" }, h("div", null, h("h1", { text: "Settings" }), h("p", { text: "How Gauze protects your house, and what it remembers." }))));

  /* Protection lists */
  const listsBox = h("div");
  const drawLists = () => {
    clear(listsBox);
    const subscribed = new Set(lists.lists.map((l) => l.id));
    const catalogOnly = (lists.catalog || []).filter((c) => !subscribed.has(c.id));
    const rowsEl = h("div", { class: "rows" }, lists.lists.map((l) => settingRow(l.custom ? "list" : (l.categories && l.categories[0]) || "shield", l.name,
      (l.description || (l.categories || []).map((c) => catName(c)).join(", ")).replace(/\.$/, "") + " · " + (l.last_error ? "Problem: " + l.last_error : l.entries ? compact(l.entries) + " websites, updated " + ago(l.updated) : "Not downloaded yet"),
      h("div", { class: "row" }, l.custom ? h("button", { class: "icon-btn", "aria-label": "Remove " + l.name, onclick: () => saveLists(lists.lists.filter((x) => x !== l), "Removed " + l.name) }, icon("trash")) : null,
        switchEl(l.enabled, l.name, (v) => { l.enabled = v; saveLists(lists.lists, (v ? "Turned on " : "Turned off ") + l.name); })), l.enabled)),
      catalogOnly.map((c) => settingRow((c.categories && c.categories[0]) || "shield", c.name, c.description || "", switchEl(false, c.name, () => saveLists(lists.lists.concat([{ id: c.id, enabled: true }]), "Added " + c.name)), false)));
    append(listsBox, [rowsEl]);
  };
  async function saveLists(arr, msg) {
    try {
      const r = await PUT("/api/lists", { lists: arr.map((l) => (l.custom || !l.id || !(lists.catalog || []).some((c) => c.id === l.id)) ? { id: l.id, name: l.name, url: l.url, categories: l.categories, enabled: l.enabled !== false } : { id: l.id, enabled: l.enabled !== false }) });
      Object.assign(lists, r); drawLists(); toast(msg || "Saved");
    } catch (e) { fail(e); drawLists(); }
  }
  drawLists();
  const lname = h("input", { class: "text", placeholder: "Name, e.g. School's list", "aria-label": "List name", maxlength: "64" });
  const lurl = h("input", { class: "text", placeholder: "https://…", "aria-label": "List web address", type: "url", autocapitalize: "off", spellcheck: "false" });
  view.appendChild(card("Protection lists", null, [
    h("p", { class: "muted small", text: "Gauze knows " + compact(lists.entries) + " websites to keep out, from lists that experts keep up to date. It checks for new versions every day." }),
    h("div", { class: "mt" }, listsBox),
    h("details", { class: "more mt" }, h("summary", null, icon("chev"), "Add your own list"),
      h("form", { class: "body", onsubmit: (e) => { e.preventDefault(); if (!lname.value.trim() || !lurl.value.trim()) return; saveLists(lists.lists.concat([{ name: lname.value.trim(), url: lurl.value.trim(), categories: ["ads"], enabled: true, custom: true }]), "Added " + lname.value.trim()); lname.value = ""; lurl.value = ""; } },
        h("p", { text: "Any list in the usual hosts or Adblock format. It blocks for everyone whose profile blocks adverts." }), lname, lurl, h("div", null, h("button", { class: "btn", type: "submit" }, icon("plus"), "Add list")))),
  ], { right: h("button", { class: "btn small", onclick: async (e) => { e.currentTarget.disabled = true; try { await POST("/api/lists/refresh", {}); toast("Checking for updates…"); } catch (ex) { fail(ex); } } }, icon("refresh"), "Update now") }));

  /* Check a website */
  const checkIn = h("input", { class: "text", placeholder: "e.g. tiktok.com", "aria-label": "Website to check", autocapitalize: "off", spellcheck: "false" });
  const checkOut = h("div", { class: "mt" });
  view.appendChild(card("Check a website", null, [
    h("p", { class: "muted small", text: "See what Gauze would do with a website for each profile, and why." }),
    h("form", { class: "add-row mt", onsubmit: async (e) => {
      e.preventDefault(); if (!checkIn.value.trim()) return;
      try {
        const r = await GET("/api/check?name=" + enc(checkIn.value.trim()));
        clear(checkOut);
        append(checkOut, [h("div", { class: "list" }, (r.results || []).map((x) => h("div", { class: "li" },
          h("span", { class: "dev-ico" }, icon(x.action === "block" ? "x" : x.action === "rewrite" ? "search" : "check")),
          h("div", { class: "main" }, h("b", { text: x.profile_name }), h("span", { text: x.action === "rewrite" ? "Sent to the safe version (" + x.target + ")" : x.reason })),
          h("span", { class: "pill " + (x.action === "block" ? "coral" : "teal"), text: x.action === "block" ? "Blocked" : x.action === "rewrite" ? "Made safe" : "Allowed" }))))]);
      } catch (ex) { fail(ex); }
    } }, checkIn, h("button", { class: "btn", type: "submit" }, icon("search"), "Check")), checkOut]));

  /* Privacy */
  const modes = [
    ["off", "Counts only", "Gauze keeps totals (how many questions, how many blocked) and nothing about which websites. The Activity and House pages stay empty."],
    ["memory", "Recent activity, never saved", "The last few thousand questions are kept in memory so you can see and fix things. Restarting Gauze forgets them. Nothing is written to disk."],
    ["anonymous", "Recent activity, without devices", "Like the above, but Gauze doesn't note which device asked."],
    ["full", "Keep a history", "Questions are saved on this computer for " + set.log_days + " days so you can look back. Nobody else sees them."],
  ];
  const modeBox = h("div", { class: "radio-cards", role: "radiogroup", "aria-label": "What Gauze remembers" });
  const drawModes = () => { clear(modeBox); append(modeBox, [modes.map(([v, t, d]) => h("button", { class: "radio-card", role: "radio", "aria-checked": set.log_mode === v ? "true" : "false", onclick: async () => {
    try { const r = await PUT("/api/settings", { log_mode: v }); Object.assign(set, r); drawModes(); toast("Gauze now keeps: " + t.toLowerCase()); } catch (e) { fail(e); }
  } }, h("span", { class: "r" }), h("span", null, h("b", { text: t }), h("span", { text: d }))))]); };
  drawModes();
  view.appendChild(card("Privacy", null, [
    h("p", { class: "muted small", text: "Gauze sees every website your family visits. It never sends that anywhere. You choose how much it remembers." }),
    h("div", { class: "mt" }, modeBox),
    h("div", { class: "row mt wrap" }, h("button", { class: "btn danger", onclick: async () => {
      if (!(await confirmDialog("Forget history?", "Gauze will forget every website it remembers, in memory and on disk. Totals stay.", "Forget everything", true))) return;
      try { await POST("/api/forget", {}); toast("History forgotten"); } catch (e) { fail(e); }
    } }, icon("trash"), "Forget history"), h("span", { class: "small faint", text: "Weekly reports keep only totals." })),
  ]));

  /* Upstream */
  const presets = [
    ["cfq9", "Cloudflare and Quad9", "Recommended. Encrypted, fast, with a backup if one is down.", [up("Cloudflare", "1.1.1.1:853", "cloudflare-dns.com"), up("Quad9", "9.9.9.9:853", "dns.quad9.net")]],
    ["q9", "Quad9 only", "A Swiss non-profit that also blocks known malware.", [up("Quad9", "9.9.9.9:853", "dns.quad9.net"), up("Quad9 backup", "149.112.112.112:853", "dns.quad9.net")]],
    ["cf", "Cloudflare only", "The fastest in most places.", [up("Cloudflare", "1.1.1.1:853", "cloudflare-dns.com"), up("Cloudflare backup", "1.0.0.1:853", "cloudflare-dns.com")]],
  ];
  function up(name, addr, host) { return { name: name, kind: "tls", addr: addr, host: host, path: "/dns-query" }; }
  const currentPreset = () => { const sig = (set.upstreams || []).map((u) => u.addr).join(","); const p = presets.find((x) => x[3].map((u) => u.addr).join(",") === sig); return p ? p[0] : "custom"; };
  const upBox = h("div", { class: "radio-cards", role: "radiogroup", "aria-label": "Where Gauze asks" });
  const drawUp = () => { clear(upBox); const cur = currentPreset(); append(upBox, [presets.map(([id, t, d, ups]) => h("button", { class: "radio-card", role: "radio", "aria-checked": cur === id ? "true" : "false", onclick: async () => {
    try { const r = await PUT("/api/settings", { upstreams: ups }); Object.assign(set, r); drawUp(); toast("Now asking " + t); } catch (e) { fail(e); }
  } }, h("span", { class: "r" }), h("span", null, h("b", { text: t }), h("span", { text: d })))), cur === "custom" ? h("div", { class: "radio-card", role: "radio", "aria-checked": "true" }, h("span", { class: "r" }), h("span", null, h("b", { text: "Your own" }), h("span", { text: (set.upstreams || []).map((u) => u.name + " (" + u.addr + ")").join(", ") }))) : null]); };
  drawUp();
  const health = (st.upstreams || []).map((u) => h("span", { class: "pill " + (u.healthy ? "teal" : "amber") }, u.healthy ? icon("check") : icon("alert"), u.name + (u.healthy ? "" : ": " + (u.error || "not answering"))));
  view.appendChild(card("Where Gauze asks", null, [
    h("p", { class: "muted small", text: "When a website isn't blocked, Gauze asks a trusted service where to find it. The question is encrypted, so your internet provider can't read it." }),
    h("div", { class: "row wrap mt-s" }, health),
    h("div", { class: "mt" }, upBox),
  ], { icon: "lock" }));

  /* Takeover mode (Gauze as the DHCP server) */
  view.appendChild(takeoverCard(set, st));

  /* Password */
  const cur = h("input", { class: "text", type: "password", autocomplete: "current-password", id: "pw-cur" });
  const nw = h("input", { class: "text", type: "password", autocomplete: "new-password", id: "pw-new", minlength: "8" });
  view.appendChild(card("Dashboard password", null, h("form", { class: "stack", onsubmit: async (e) => {
    e.preventDefault();
    if (nw.value.length < 8) { toast("Use at least 8 characters", { error: true }); return; }
    try { await POST("/api/password", { current: cur.value, new: nw.value }); cur.value = ""; nw.value = ""; toast("Password changed. Other devices will need to sign in again."); } catch (ex) { fail(ex); }
  } }, h("div", { class: "grid g2" }, h("div", { class: "field" }, h("label", { for: "pw-cur", text: "Current password" }), cur), h("div", { class: "field" }, h("label", { for: "pw-new", text: "New password" }), nw, h("span", { class: "help", text: "At least 8 characters. A short sentence is easy to remember." }))),
    h("div", null, h("button", { class: "btn", type: "submit", text: "Change password" })))));

  /* About */
  view.appendChild(card("About Gauze", null, [
    h("div", { class: "rows" },
      settingRow("bandage", "Gauze " + (st.version || ""), "Running for " + uptime(st.uptime_secs) + " · using about " + Math.max(1, Math.round((st.memory_bytes || 0) / 1048576)) + " MB of memory · " + (st.cache_hit_rate != null ? pct(st.cache_hit_rate) + " answered from memory" : ""), null, true),
      settingRow("globe", "Dashboard address", "http://" + (set.local_name || "gauze.home") + "/ works on any device in the house", null, false)),
    h("div", { class: "note mt" }, icon("shieldcheck"), h("span", { text: "The part of Gauze that sees every website your family visits is checked by the Blood compiler: it can't write to disk." })),
    h("details", { class: "more mt-s" }, h("summary", null, icon("chev"), "How do we know?"), h("div", { class: "body" },
      h("p", { text: "Gauze is written in Blood, a programming language where every piece of code has to say up front what it's allowed to touch: the network, the clock, the disk." }),
      h("p", null, "The part that answers your devices' questions, ", h("code", { text: "gauze_core" }), ", is only allowed the network, the clock and random numbers. If anyone, including us, added code there that writes to a file, Blood would refuse to build Gauze at all. The same goes for this dashboard."),
      h("p", { text: "So the record of what your family looks at can only leave that part through memory, and it's only saved to disk if you choose “Keep a history” above. That's checked every time Gauze is built, not just promised." }))),
    h("div", { class: "row mt" }, h("button", { class: "btn ghost", onclick: async () => { try { await POST("/api/logout", {}); } catch (e) { /* ignore */ } app.signedOut(); } }, icon("logout"), "Sign out")),
  ]));
};

/* Settings › Takeover mode: Gauze hands out addresses itself (for routers that can't change
   DNS). Off by default; reservations are applied straight away. */
function takeoverCard(set, st) {
  const d = Object.assign({ enabled: false, interface: "", range_start: "", range_end: "", router: "", lease_secs: 3600, statics: [] }, set.dhcp || {});
  const box = h("div", { class: "stack" });
  const input = (id, label, value, ph, help) => {
    const el = h("input", { class: "text", id: id, value: value || "", placeholder: ph || "", autocapitalize: "off", spellcheck: "false" });
    return [el, h("div", { class: "field" }, h("label", { for: id, text: label }), el, help ? h("span", { class: "help", text: help }) : null)];
  };
  const [iface, ifaceF] = input("dh-if", "Network connection", d.interface, "e.g. en0 or eth0", "Leave empty if this computer has only one network connection.");
  const [start, startF] = input("dh-start", "First address to hand out", d.range_start, "e.g. 192.168.1.100");
  const [end, endF] = input("dh-end", "Last address to hand out", d.range_end, "e.g. 192.168.1.199");
  const [router, routerF] = input("dh-router", "Your router's address", d.router, "e.g. 192.168.1.254", "Devices reach the internet through it.");
  const [lease, leaseF] = input("dh-lease", "Lease length (minutes)", String(Math.round((d.lease_secs || 3600) / 60)), "60", "Short leases make switching takeover off quick. An hour is a good choice.");
  const fields = () => {
    const f = { interface: iface.value.trim(), lease_secs: Math.round(Number(lease.value || "60") * 60) };
    [["range_start", start], ["range_end", end], ["router", router]].forEach(([k, el]) => { if (el.value.trim()) f[k] = el.value.trim(); });
    return f;
  };
  async function save(patch, msg) {
    try {
      const r = await PUT("/api/settings", { dhcp: Object.assign(fields(), patch || {}) });
      Object.assign(set, r); Object.assign(d, r.dhcp || {}); draw(); toast(msg || "Saved");
    } catch (e) { fail(e); draw(); }
  }
  const warn = (st.warnings || []).filter((w) => w.indexOf("Takeover mode: ") === 0);
  const sw = switchEl(!!d.enabled, "Takeover mode", async (v, el) => {
    if (v && !(await confirmDialog("Switch on takeover mode?", "Gauze will hand out every device's network address and tell it to use Gauze. Your router's DHCP server must be off. If this computer is off or Gauze stops, websites stop working on every device until it's back.", "Switch on"))) { el.checked = false; return; }
    save({ enabled: v }, v ? "Takeover mode is on. Gauze checks the network first." : "Takeover mode is off. Remember to turn your router's DHCP back on first.");
  });
  const mac = h("input", { class: "text", placeholder: "aa:bb:cc:dd:ee:ff", "aria-label": "Device hardware (MAC) address", autocapitalize: "off", spellcheck: "false" });
  const rip = h("input", { class: "text", placeholder: "192.168.1.60", "aria-label": "Address to reserve", autocapitalize: "off", spellcheck: "false" });
  const rname = h("input", { class: "text", placeholder: "Name, e.g. Printer", "aria-label": "Reservation name", maxlength: "64" });
  const resBox = h("div");
  const drawRes = () => {
    clear(resBox);
    const rows = d.statics || [];
    append(resBox, [rows.length ? h("div", { class: "rows" }, rows.map((r) => settingRow("router", r.name || r.mac, r.ip + " · " + r.mac,
      h("button", { class: "icon-btn", "aria-label": "Remove reservation for " + (r.name || r.mac), onclick: async () => {
        try { const x = await DEL("/api/dhcp/static/" + enc(r.mac)); d.statics = x.statics; drawRes(); toast("Reservation removed"); } catch (e) { fail(e); }
      } }, icon("trash")), true))) : h("p", { class: "small faint", text: "No reservations yet." })]);
  };
  function draw() {
    clear(box);
    append(box, [
      h("div", { class: "note amber" }, icon("alert"), h("span", { text: "Experimental, and only for routers that won't let you change their DNS server. In takeover mode Gauze gives every device its network address and tells it to use Gauze. If this computer is off or Gauze stops, websites stop working on every device until it's back, and after about a lease length devices lose their connection." })),
      warn.map((w) => h("div", { class: "note amber" }, icon("alert"), h("span", { text: w }))),
      settingRow("wifi", "Hand out addresses", d.enabled ? (warn.length ? "On, but not handing out addresses right now (see above)" : "On: Gauze gives devices their addresses") : "Off: your router does it", sw, !!d.enabled),
      h("details", { class: "more" }, h("summary", null, icon("chev"), "In this order"), h("div", { class: "body" },
        h("ol", { class: "how" },
          h("li", null, h("span", { text: "Give this computer a fixed address (an address reservation in your router)." })),
          h("li", null, h("span", { text: "Turn your router's DHCP server off." })),
          h("li", null, h("span", { text: "Fill in the addresses below and switch takeover on. Gauze won't hand out addresses while another DHCP server answers; it looks again every 30 seconds, and every 10 minutes after that." })),
          h("li", null, h("span", { text: "Restart your devices' Wi-Fi." }))),
        h("p", { class: "small muted", text: "To undo it: turn your router's DHCP back on first, then switch takeover off here." }))),
      h("form", { class: "stack", onsubmit: (e) => { e.preventDefault(); save({}, "Saved. Gauze uses the new addresses straight away."); } },
        h("div", { class: "grid g2" }, startF, endF, routerF, leaseF, ifaceF),
        h("div", null, h("button", { class: "btn", type: "submit", text: "Save addresses" }))),
      h("h3", { text: "Reserved addresses" }),
      h("p", { class: "muted small", text: "A device listed here always gets the same address. Changes apply straight away." }),
      resBox,
      h("form", { class: "add-row", onsubmit: async (e) => {
        e.preventDefault(); if (!mac.value.trim() || !rip.value.trim()) return;
        try { const x = await POST("/api/dhcp/static", { mac: mac.value.trim(), ip: rip.value.trim(), name: rname.value.trim() }); d.statics = x.statics; mac.value = ""; rip.value = ""; rname.value = ""; drawRes(); toast("Address reserved"); } catch (ex) { fail(ex); }
      } }, mac, rip, rname, h("button", { class: "btn", type: "submit" }, icon("plus"), "Reserve")),
    ]);
    drawRes();
  }
  draw();
  return card("Takeover mode", null, box, { icon: "wifi" });
}

/* Hour-by-day grid from the weekly report's `hours_of_week` (168 numbers, Monday 00:00 first;
   each is how many of that hour's six 10-minute slots were busy). One device at a time, or
   the whole house (how many devices were busy). */
function weekHeat(devices) {
  const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const active = devices.filter((d) => d.hours_of_week.some((x) => x > 0));
  // Cameras and speakers are online round the clock and would paint the whole house solid.
  const alwaysOn = (d) => d.hours_of_week.filter((v) => v > 0).length >= 160;
  const people = active.filter((d) => !alwaysOn(d));
  const house = new Array(168).fill(0);
  for (const d of (people.length ? people : active)) d.hours_of_week.forEach((v, i) => { if (v > 0) house[i]++; });
  let pick = "";
  const grid = h("div", { class: "heat wk", role: "img" });
  const sel = h("select", { class: "select small-select", "aria-label": "Whose week" }, h("option", { value: "", text: "Whole house" }),
    active.map((d) => h("option", { value: d.id, text: d.name })));
  const draw = () => {
    clear(grid);
    const d = active.find((x) => x.id === pick);
    const vals = d ? d.hours_of_week : house;
    const max = d ? 6 : Math.max(1, ...house);
    note.textContent = !d && people.length && skipped ? "Not counting " + plural(skipped, "device") + " that never sleep, like cameras and speakers." : "";
    grid.setAttribute("aria-label", "When " + (d ? d.name : "the house") + " was online this week, by day and hour");
    grid.appendChild(h("span"));
    for (let i = 0; i < 24; i++) grid.appendChild(h("span", { class: "hr", text: i % 6 === 0 ? hourLabel(i) : "" }));
    DAYS.forEach((day, di) => {
      grid.appendChild(h("span", { class: "lbl", text: day }));
      for (let hr = 0; hr < 24; hr++) {
        const v = vals[di * 24 + hr] || 0;
        const f = v / max;
        const lvl = v === 0 ? 0 : f <= 0.2 ? 1 : f <= 0.45 ? 2 : f <= 0.75 ? 3 : 4;
        const what = d ? (v ? "online about " + v * 10 + " minutes" : "quiet") : (v ? plural(v, "device") + " online" : "quiet");
        grid.appendChild(h("span", { class: "h" + (lvl ? " l" + lvl : "") + ((hr >= 23 || hr < 5) && lvl ? " night" : ""), title: day + " " + hourLabel(hr) + ": " + what }));
      }
    });
  };
  const skipped = active.length - people.length;
  const note = h("span", { class: "small faint" });
  sel.addEventListener("change", () => { pick = sel.value; draw(); });
  draw();
  return card("When devices were used", "this week, by day and hour", [
    active.length > 1 ? h("div", { class: "row wrap mb-s" }, sel, note) : null,
    grid,
    h("div", { class: "legend mt" }, h("span", null, h("i", { class: "lg-l1" }), "A little"), h("span", null, h("i", { class: "lg-l4" }), "A lot"), h("span", null, h("i", { class: "lg-night" }), "Late at night (11pm–5am)")),
  ], active.length === 1 ? { right: h("span", { class: "small muted", text: active[0].name }) } : undefined);
}

/* ---------------------------------------------------------------- New password after `gauze reset-password` */

pages.reset = function (root) {
  document.title = "Choose a new password · Gauze";
  const wrap = h("div", { class: "wizard" }, brand("#/setup/reset"));
  const panel = h("div", { class: "panel" });
  wrap.appendChild(panel);
  root.appendChild(wrap);
  const needCode = () => !(setup.detect && setup.detect.setup_code_required === false);
  const code = h("input", { class: "text code-input", id: "r-code", inputmode: "numeric", autocomplete: "one-time-code", maxlength: "6", value: "", placeholder: "6 digits" });
  const codeField = h("div", { class: "field" }, h("label", { for: "r-code", text: "Setup code" }), code,
    h("span", { class: "help" }, "You'll find it in the window where Gauze started, or run ", h("code", { text: "gauze status" }), " on that computer."));
  const pw = h("input", { class: "text", type: "password", id: "r-pw", autocomplete: "new-password" });
  const pw2 = h("input", { class: "text", type: "password", id: "r-pw2", autocomplete: "new-password" });
  const msg = h("span", { class: "help", text: "At least 8 characters." });
  const err = h("div", { class: "err", role: "alert" });
  const btn = h("button", { class: "btn primary", type: "submit" }, "Save and sign in", icon("chev"));
  const upd = () => {
    code.value = code.value.replace(/\D/g, "").slice(0, 6);
    codeField.hidden = !needCode();
    btn.disabled = pw.value.length < 8 || pw2.value !== pw.value || (needCode() && code.value.length !== 6);
    msg.textContent = pw.value && pw.value.length < 8 ? "A little longer, please: at least 8 characters." : pw2.value && pw2.value !== pw.value ? "The two passwords don't match yet." : "At least 8 characters.";
  };
  for (const i of [code, pw, pw2]) i.addEventListener("input", () => { err.textContent = ""; upd(); });
  const form = h("form", { class: "card stack", onsubmit: async (e) => {
    e.preventDefault();
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      await POST("/api/setup/finish", { password: pw.value, setup_code: code.value });
      app.setStatus(await GET("/api/status"));
      toast("New password saved");
      location.hash = "#/home";
    } catch (ex) {
      err.textContent = ex.message;
      if (ex.body && ex.body.field === "setup_code") { code.value = ""; code.focus(); }
      upd();
    }
  } }, codeField,
    h("div", { class: "field" }, h("label", { for: "r-pw", text: "New password" }), pw, msg),
    h("div", { class: "field" }, h("label", { for: "r-pw2", text: "Type it again" }), pw2),
    err,
    h("div", { class: "nav-row" }, h("span"), btn));
  append(panel, [
    h("h1", { text: "Choose a new password" }),
    h("p", { class: "lead", text: "Gauze's password was reset on the computer it runs on. Everyone has been signed out. Your rules, devices and history are just as they were." }),
    form,
  ]);
  upd();
  GET("/api/setup/detect").then((d) => { setup.detect = d; upd(); }).catch(() => {});
  setTimeout(() => (needCode() ? code : pw).focus(), 30);
};

/* ---------------------------------------------------------------- Setup wizard */

const setup = { step: 0, password: "", code: "", codeError: "", mode: "router", detect: null, profiles: { kids: true, teen: true }, devices: {}, bedtime: { enabled: true, start_min: 1230, end_min: 420 } };
const STEPS = ["welcome", "password", "connect", "check", "family", "done"];

pages.setup = function (stepName) {
  app.stopTimers();
  const root = clear($("#root"));
  const reset = !!(app.status && app.status.password_reset);
  if (reset && stepName !== "reset") { location.hash = "#/setup/reset"; return; }
  if (!reset && stepName === "reset") { location.hash = app.status && app.status.setup_done ? "#/home" : "#/setup"; return; }
  let step = reset ? 1 : Math.max(0, STEPS.indexOf(stepName || "welcome"));
  if (app.status && app.status.setup_done && STEPS[step] !== "done") { location.hash = "#/home"; return; }
  if (step > 1 && step < 5 && !setup.password) step = 1;
  if (reset) { pages.reset(root); return; }
  const wrap = h("div", { class: "wizard" }, brand("#/setup"));
  root.appendChild(wrap);
  wrap.appendChild(h("div", { class: "steps", "aria-label": "Step " + (step + 1) + " of " + STEPS.length }, STEPS.map((_, i) => h("i", { class: i < step ? "done" : i === step ? "now" : "" }))));
  const panel = h("div", { class: "panel" });
  wrap.appendChild(panel);
  const nav = (back, nextLabel, next, nextDisabled) => h("div", { class: "nav-row" },
    back ? h("button", { class: "btn ghost", onclick: () => go(step - 1) }, icon("back"), "Back") : h("span"),
    next ? h("button", { class: "btn primary", disabled: nextDisabled, onclick: next }, nextLabel, icon("chev")) : null);
  const go = (i) => { location.hash = "#/setup/" + STEPS[i]; };
  document.title = "Set up Gauze";

  if (STEPS[step] === "welcome") {
    append(panel, [
      h("h1", { text: "Let's look after your home's internet" }),
      h("p", { class: "lead", text: "Gauze sits quietly on your network and keeps out what you don't want: adverts, trackers, scams, and anything that's not right for your children. It takes about five minutes to set up." }),
      h("div", { class: "card" }, h("div", { class: "rows" },
        settingRow("shieldcheck", "Protects every device at once", "Phones, tablets, TVs and consoles. Nothing to install on each one.", null, true),
        settingRow("family", "Different rules for different people", "Kids, teens and grown-ups each get their own.", null, true),
        settingRow("lock", "Private by design", "Everything stays in your house. Gauze never sends what your family looks at anywhere.", null, true))),
      h("div", { class: "nav-row" }, h("span"), h("button", { class: "btn primary", onclick: () => go(1) }, "Let's start", icon("chev"))),
    ]);
  }

  if (STEPS[step] === "password") {
    const pw = h("input", { class: "text", type: "password", id: "s-pw", autocomplete: "new-password", value: setup.password, autofocus: true });
    const pw2 = h("input", { class: "text", type: "password", id: "s-pw2", autocomplete: "new-password", value: setup.password });
    // One-time setup code printed by `gauze` (API: `setup_code_required` in /api/setup/detect;
    // loopback clients may skip it). Shown unless the server says it isn't needed.
    const needCode = () => !(setup.detect && setup.detect.setup_code_required === false);
    const code = h("input", { class: "text code-input", id: "s-code", inputmode: "numeric", autocomplete: "one-time-code", maxlength: "6", pattern: "[0-9]{6}", value: setup.code, placeholder: "6 digits" });
    const codeMsg = h("span", { class: "help" }, "You'll find it in the window where Gauze started, or run ", h("code", { text: "gauze status" }), " on that computer.");
    const codeErr = h("span", { class: "help err-text", role: "alert", text: setup.codeError || "" });
    const codeField = h("div", { class: "field" }, h("label", { for: "s-code", text: "Setup code" }), code, codeMsg, codeErr);
    code.addEventListener("input", () => { code.value = code.value.replace(/\D/g, "").slice(0, 6); setup.codeError = ""; codeErr.textContent = ""; upd(); });
    const bar = h("i");
    const msg = h("span", { class: "help", text: "At least 8 characters. A short sentence is easy to remember and hard to guess." });
    const next = h("button", { class: "btn primary", type: "submit" }, "Continue", icon("chev"));
    const upd = () => {
      const v = pw.value; let sc = 0;
      if (v.length >= 8) sc++; if (v.length >= 12) sc++; if (/[A-Z]/.test(v) && /[a-z]/.test(v)) sc++; if (/[^A-Za-z]/.test(v)) sc++; if (v.length >= 18) sc++;
      bar.style.width = Math.min(100, (sc / 5) * 100) + "%";
      bar.style.background = sc <= 1 ? "#cf5c47" : sc <= 2 ? "#b9781a" : "#1f6f66";
      codeField.hidden = !needCode();
      next.disabled = v.length < 8 || pw2.value !== v || (needCode() && code.value.length !== 6);
      msg.textContent = v.length && v.length < 8 ? "A little longer, please: at least 8 characters." : pw2.value && pw2.value !== v ? "The two passwords don't match yet." : "At least 8 characters. A short sentence is easy to remember and hard to guess.";
    };
    pw.addEventListener("input", upd); pw2.addEventListener("input", upd);
    append(panel, [
      h("h1", { text: "Choose a password" }),
      h("p", { class: "lead", text: "This keeps the dashboard for grown-ups only. You'll use it on your phone or computer to change the rules." }),
      h("form", { class: "card stack", onsubmit: (e) => { e.preventDefault(); if (next.disabled) return; setup.password = pw.value; setup.code = code.value; go(2); } },
        codeField,
        h("div", { class: "field" }, h("label", { for: "s-pw", text: "Password" }), pw, h("div", { class: "strength", "aria-hidden": "true" }, bar), msg),
        h("div", { class: "field" }, h("label", { for: "s-pw2", text: "Type it again" }), pw2),
        h("div", { class: "nav-row" }, h("button", { class: "btn ghost", type: "button", onclick: () => go(0) }, icon("back"), "Back"), next)),
    ]);
    upd();
    if (!setup.detect) GET("/api/setup/detect").then((d) => { setup.detect = d; upd(); }).catch(() => {});
    setTimeout(() => (needCode() && !code.value ? code : pw).focus(), 30);
  }

  if (STEPS[step] === "connect") {
    panel.classList.add("wide");
    const det = h("div");
    const choices = [
      ["router", "router", "Change your router's DNS", "The best way. Every device in the house is covered, including new ones.", "Recommended"],
      ["takeover", "wifi", "My router won't let me", "Gauze can hand out network addresses itself instead. For routers that are locked down.", "Experimental"],
      ["devices", "phone", "Just one device", "Set it up on a single phone, tablet or computer. Good for trying Gauze out.", null],
    ];
    const cards = h("div", { class: "choice-cards", role: "radiogroup", "aria-label": "How to connect" });
    const drawCards = () => { clear(cards); append(cards, choices.map(([id, ic, t, d, tag]) => h("button", { class: "choice", role: "radio", "aria-pressed": setup.mode === id ? "true" : "false", "aria-checked": setup.mode === id ? "true" : "false", onclick: () => { setup.mode = id; drawCards(); drawDetail(); } },
      h("span", { class: "ico" }, icon(ic)), h("b", { text: t }), h("span", { text: d }), tag ? h("span", { class: "pill tag " + (tag === "Recommended" ? "teal" : "amber"), text: tag }) : null))); };
    const drawDetail = () => {
      clear(det);
      const d = setup.detect || {};
      const ip = d.primary || "this computer's address";
      const addr = h("div", { class: "addr" }, h("div", null, h("div", { class: "small muted", text: "Gauze's address" }), h("code", { text: d.primary || "…" })),
        d.primary ? h("button", { class: "btn small", onclick: () => { if (navigator.clipboard) navigator.clipboard.writeText(d.primary).then(() => toast("Copied")); } }, icon("copy"), "Copy") : null);
      if (setup.mode === "router") {
        append(det, [h("div", { class: "card mt stack" },
          h("h2", { text: "Point your router at Gauze" }),
          h("div", { class: "explain" }, h("b", { text: "What's DNS? " }), "Before any device visits a website, it asks “where is this?”. That question is called DNS. Your router tells every device who to ask. We'll tell it to ask Gauze, so Gauze can say “not here” to the things you don't want."),
          addr,
          h("ol", { class: "how" },
            h("li", null, h("span", null, "Open your router's settings. It's usually ", h("b", { text: (d.gateway_guess ? "http://" + d.gateway_guess : "the address on the sticker on your router") }), ", or your provider's app.")),
            h("li", null, h("span", null, "Find ", h("b", { text: "DNS" }), " (often under LAN, DHCP or Network settings).")),
            h("li", null, h("span", null, "Set the first (primary) DNS server to ", h("b", { text: ip }), ". Leave the second one empty if you can.")),
            h("li", null, h("span", { text: "Save. Devices pick up the change when they reconnect, or within an hour." }))),
          h("details", { class: "more" }, h("summary", null, icon("chev"), "Why not keep the old DNS as a backup?"), h("div", { class: "body" },
            h("p", { text: "Many routers let devices use either server, whichever they like, so a backup lets some questions skip Gauze, and the filtering with it. If you want everything protected, use Gauze alone. Gauze restarts itself within a second if anything goes wrong." }))),
          h("details", { class: "more" }, h("summary", null, icon("chev"), "Give this computer a fixed address"), h("div", { class: "body" },
            h("p", { text: "So Gauze's address never changes, ask your router to always give this computer " + ip + ". It's usually called “address reservation” or “static lease”, next to the DNS setting." }))))]);
      } else if (setup.mode === "takeover") {
        append(det, [h("div", { class: "card mt stack" },
          h("h2", { text: "Let Gauze run the network's addresses" }),
          h("div", { class: "note amber" }, icon("alert"), h("span", { text: "Experimental. Gauze takes over the job of giving each device its network address (DHCP), and tells them to use Gauze. You'll need to switch that job off on your router, or the two will argue." })),
          h("ol", { class: "how" },
            h("li", null, h("span", { text: "Give this computer a fixed address first (an “address reservation” in your router), so its address never changes." })),
            h("li", null, h("span", { text: "In your router's settings, turn off its DHCP server." })),
            h("li", null, h("span", { text: "Finish this setup, then switch on takeover mode in Settings. Gauze checks first and won't hand out addresses while another DHCP server still answers; it looks again every 30 seconds." })),
            h("li", null, h("span", { text: "Restart your devices' Wi-Fi so they get their new settings from Gauze." }))),
          h("div", { class: "note amber" }, icon("alert"), h("span", { text: "While takeover mode is on, every device depends on this computer: if it's off or Gauze stops, websites stop working until it's back." })),
          h("p", { class: "small muted", text: "Changed your mind? Turn DHCP back on in your router first, then switch takeover off in Gauze. Everything goes back to how it was." }))]);
      } else {
        append(det, [h("div", { class: "card mt stack" },
          h("h2", { text: "Set up one device" }),
          addr,
          h("div", { class: "grid g2" },
            h("div", null, h("h3", { text: "iPhone or iPad" }), h("p", { class: "small muted mt-s", text: "Settings › Wi-Fi › tap ⓘ next to your network › Configure DNS › Manual › remove the others and add " + ip + "." })),
            h("div", null, h("h3", { text: "Android" }), h("p", { class: "small muted mt-s", text: "Settings › Wi-Fi › your network › Edit › Advanced › IP settings: Static › DNS 1: " + ip + ". Turn off Private DNS under Settings › Network." })),
            h("div", null, h("h3", { text: "Mac" }), h("p", { class: "small muted mt-s", text: "System Settings › Wi-Fi › Details › DNS › replace the servers with " + ip + "." })),
            h("div", null, h("h3", { text: "Windows" }), h("p", { class: "small muted mt-s", text: "Settings › Network › Wi-Fi › Hardware properties › DNS server assignment › Edit › Manual › IPv4: " + ip + "." }))),
          h("p", { class: "small muted", text: "Only this device is protected. When you're happy, change your router instead to cover the whole house." }))]);
      }
    };
    append(panel, [h("h1", { text: "Connect your house" }), h("p", { class: "lead", text: "Your devices need to know to ask Gauze. Pick whichever suits your home." }), cards, det, nav(true, "I've done this", () => go(3))]);
    drawCards(); drawDetail();
    if (!setup.detect) GET("/api/setup/detect").then((d) => { setup.detect = d; drawDetail(); }).catch(() => {});
  }

  if (STEPS[step] === "check") {
    const big = h("div", { class: "big", text: "0" });
    const line = h("p", { class: "muted", text: "Waiting for your first device to ask Gauze something…" });
    const detail = h("p", { class: "small faint" });
    const radar = s("svg", { class: "radar", viewBox: "0 0 120 120", "aria-hidden": "true" },
      s("circle", { cx: 60, cy: 60, r: 56, fill: "#e4efeb" }), s("circle", { cx: 60, cy: 60, r: 38, fill: "none", stroke: "#c3dbd4" }), s("circle", { cx: 60, cy: 60, r: 20, fill: "none", stroke: "#c3dbd4" }),
      s("path", { class: "sweep", d: "M60 60 L60 4 A56 56 0 0 1 108.5 32 Z", fill: "#1f6f66", opacity: "0.25" }), s("circle", { cx: 60, cy: 60, r: 5, fill: "#1f6f66" }));
    const nextBtn = h("button", { class: "btn primary", onclick: () => go(4) }, "Next: who's who", icon("chev"));
    append(panel, [h("h1", { text: "Check it works" }), h("p", { class: "lead", text: "Open a website on a phone or tablet in the house. Gauze will spot it here." }),
      h("div", { class: "card" }, h("div", { class: "check-live" }, radar, big, line, detail)),
      h("div", { class: "nav-row" }, h("button", { class: "btn ghost", onclick: () => go(2) }, icon("back"), "Back"), nextBtn)]);
    const poll = async () => {
      try {
        const d = await GET("/api/setup/detect");
        setup.detect = Object.assign(setup.detect || {}, d);
        const n = (d.devices || []).length;
        big.textContent = num(n);
        line.textContent = n ? "We've seen " + plural(n, "device") + " so far." + (n < 3 ? " Try another, or carry on." : " Looking good.") : "Waiting for your first device to ask Gauze something…";
        detail.textContent = d.dns_detail || "";
      } catch (e) { detail.textContent = e.message; }
    };
    poll();
    app.every(3000, poll);
  }

  if (STEPS[step] === "family") {
    panel.classList.add("wide");
    const devices = (setup.detect && setup.detect.devices) || [];
    if (!setup.detect || !setup.detect.devices) GET("/api/setup/detect").then((d) => { setup.detect = d; if (d.devices && d.devices.length) pages.setup("family"); }).catch(() => {});
    const profs = [["kids", "Kids", "Children up to about 12. Adult sites, gambling and workarounds blocked. Safe search on."], ["teen", "Teen", "Older children. A little more freedom, the risky stuff still blocked."], ["adults", "Adults", "Grown-ups. Only adverts, trackers and scams blocked."], ["devices", "Smart devices", "TVs, speakers and the like. Adverts and tracking blocked."]];
    const profBox = h("div", { class: "cats" }, profs.map(([id, name, d]) => {
      const fixed = id === "adults" || id === "devices";
      const on = fixed || setup.profiles[id] !== false;
      const b = h("button", { class: "cat", "aria-pressed": on ? "true" : "false", disabled: fixed, onclick: () => { setup.profiles[id] = b.getAttribute("aria-pressed") !== "true"; b.setAttribute("aria-pressed", setup.profiles[id] ? "true" : "false"); drawDevices(); } },
        avatar({ kind: id }), h("span", { class: "t" }, h("b", { text: name }), h("span", { text: d })), h("span", { class: "check" }, icon("check")));
      return b;
    }));
    const devBox = h("div", { class: "list" });
    const drawDevices = () => {
      clear(devBox);
      if (!devices.length) { devBox.appendChild(empty("devices", "No devices yet. That's fine: they'll appear on the Family page as they connect, ready to sort.")); return; }
      for (const d of devices) {
        const addr = (d.ips && d.ips[0]) || String(d.id).replace(/^ip:/, "");
        const cur = setup.devices[d.id] || { name: d.name || "", profile: "" };
        setup.devices[d.id] = cur;
        const name = h("input", { class: "text", value: cur.name, placeholder: "Name this device (" + addr + ")", "aria-label": "Name for " + (d.name || addr), maxlength: "64" });
        name.addEventListener("input", () => { cur.name = name.value; });
        const sel = h("select", { class: "select", "aria-label": "Profile" }, h("option", { value: "", text: "Decide later" }),
          profs.filter(([id]) => id === "adults" || id === "devices" || setup.profiles[id] !== false).map(([id, n]) => h("option", { value: id, text: n, selected: cur.profile === id })));
        sel.addEventListener("change", () => { cur.profile = sel.value; });
        devBox.appendChild(h("div", { class: "setup-dev" }, h("span", { class: "dev-ico" }, icon(guessIcon(d.name))), h("div", { class: "main" }, name, h("span", { class: "tiny faint", text: (d.ips || []).join(", ") })), sel));
      }
    };
    drawDevices();
    const bedOn = switchEl(setup.bedtime.enabled, "Bedtime for Kids", (v) => { setup.bedtime.enabled = v; });
    append(panel, [h("h1", { text: "Who's who" }), h("p", { class: "lead", text: "Gauze starts with a few groups. Keep the ones that fit your family, then tell Gauze whose devices are whose." }),
      h("div", { class: "card" }, h("h2", { text: "Groups" }), h("div", { class: "mt" }, profBox),
        h("div", { class: "divider" }),
        settingRow("moon", "Bedtime for Kids", "Internet off from 8:30pm to 7am every night. Change the times later.", bedOn, true)),
      h("div", { class: "card mt" }, h("h2", { text: "Devices Gauze has seen" }), h("p", { class: "small muted mt-s", text: "Give them names you'll recognise, like “Sam's iPad” or “Living room TV”." }), h("div", { class: "mt" }, devBox)),
      nav(true, "Finish", finish)]);
  }

  if (STEPS[step] === "done") {
    const done = s("svg", { class: "done-mark", viewBox: "0 0 110 110", "aria-hidden": "true" }, s("circle", { cx: 55, cy: 55, r: 52, fill: "#e4efeb" }), s("circle", { cx: 55, cy: 55, r: 38, fill: "#1f6f66" }), s("path", { d: "M38 56l11 11 23-24", fill: "none", stroke: "#fff", "stroke-width": "6", "stroke-linecap": "round", "stroke-linejoin": "round" }));
    append(panel, [h("div", { class: "card", }, done, h("h1", { text: "Your house is protected" }),
      h("p", { class: "lead", text: "That's it. Gauze is looking after every device that asks it. You can come back any time at " + ((setup.detect && setup.detect.dashboard_url) || "http://gauze.home/") + "." }),
      h("div", { class: "row wrap", }, h("a", { class: "btn primary", href: "#/home" }, "Go to the dashboard", icon("chev")), h("a", { class: "btn", href: "#/family" }, icon("family"), "Fine-tune the rules")))]);
    panel.querySelector(".card").classList.add("center-card");
  }

  async function finish(e) {
    const btn = e.currentTarget; btn.disabled = true;
    const body = {
      password: setup.password,
      setup_code: setup.code,
      mode: setup.mode,
      profiles: { kids: { enabled: setup.profiles.kids !== false }, teen: { enabled: setup.profiles.teen !== false } },
      devices: Object.entries(setup.devices).filter(([, v]) => v.profile || v.name).map(([id, v]) => Object.assign({ id: id }, v.name ? { name: v.name } : {}, v.profile ? { profile: v.profile } : {})),
      bedtime: setup.profiles.kids !== false ? setup.bedtime : { enabled: false, start_min: 1230, end_min: 420 },
    };
    try {
      await POST("/api/setup/finish", body);
      setup.password = "";
      app.setStatus(await GET("/api/status"));
      go(5);
    } catch (ex) {
      btn.disabled = false;
      if ((ex.body && ex.body.field === "setup_code") || ex.status === 429) { setup.codeError = ex.message; setup.code = ""; go(1); return; }
      fail(ex);
    }
  }
};

/* ---------------------------------------------------------------- Start */

document.addEventListener("DOMContentLoaded", () => app.boot());
