/* Resilience Finance Repository, the public browsing frontend.
   ---------------------------------------------------------------------------
   THE ONLY PAGE. It replaced the 2026-09-15 list page on 2026-09-16 by curator
   instruction, and that page was archived to archive/site-list-page/ in the same
   pass rather than left beside this one. Two live copies of one search, access
   state and card rule is the drift failure url_norm.py exists as one shared copy
   to prevent, so if a second page is ever wanted, the shared half is extracted
   into a third file rather than copied.

   The curated sections this page shipped with, foundational reading, question-led
   views and a Lab and partner feed, were REMOVED on 2026-09-16 by curator
   instruction. They are not missing and are not to be restored on the assumption
   that they were lost. site/README.md records what the editorial file still holds.

   It reads TWO files:
     data/repository.json  written by scripts/export_repository_site.py, machine
                           owned, overwritten on every export
     data/editorial.json   curator owned, written by hand, read by nothing else
   Counts are never stored in either. Every number on the page is computed here,
   so the editorial layer cannot go stale against the corpus. */

(function () {
  "use strict";

  var DATA = null, ED = null, EMBED = null, THUMBS = null;

  /* BUNDLED MODE. scripts/build_single_file.py inlines the three payloads and this
     file into one .html that opens from the file system with no server. It is the
     same code, not a fork: the only differences are that the data is already here
     rather than fetched, and that viewer.html does not exist beside a single file,
     so the reader that frames a PDF is not offered. A `file://` page cannot fetch
     its siblings anyway, which is what a bundle is for. */
  var BUNDLE = (typeof window !== "undefined" && window.__RFR_BUNDLE) || null;
  var PAGE = 25;

  // Drawn on Browse all. The Overview opens these lists through its chart and maps instead.
  var FACETS = [
    { key: "themes",        param: "theme",  label: "By finance theme",  pill: "pill-theme",  multi: true },
    { key: "resource_type", param: "type",   label: "By resource type",  pill: "pill-type",   multi: false },
    { key: "geographies",   param: "geo",    label: "By geography",      pill: "pill-geo",    multi: true },
    { key: "year",          param: "year",   label: "By year",           pill: "pill-year",   multi: false,
      kind: "range" },
    { key: "access",        param: "access", label: "By access",         pill: "pill-access", multi: false,
      /* The stored value stays `source`, because it is what the exporter writes and what
         the URL carries; only the wording a reader sees changes. */
      labels: { source: "Free", paywall: "Paywall", mirror: "Lab copy", dead: "Link gone", none: "No link" } }
  ];

  function facetLabel(f, value) {
    return (f.labels && f.labels[value]) || value;
  }

  /* Which facets the reader has opened past the short list, by param. Lives here rather
     than in the URL: it is a display state, not a filter, so it should not travel in a
     shared link or survive a reload as though it were one. */
  var facetOpen = {};

  /* ── US subdivisions ─────────────────────────────────────────────────────
     Written out rather than derived from the data. Whether somewhere is part of the
     United States is a fact about the world, not about how this corpus happens to be
     tagged, and a rule inferred from co-occurrence would silently reclassify a region
     the first time someone mis-tagged one. All fifty states are listed even though
     only twenty-two are in use, so a newly tagged state nests on arrival instead of
     appearing beside Europe until somebody notices.

     A label not in this set and not `US` is treated as a top level region, which is
     the safe direction to be wrong in: it stays visible rather than disappearing
     inside a group nobody has opened. */
  var US_SUB = new Set([
    "Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut",
    "Delaware", "Florida", "Georgia", "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa",
    "Kansas", "Kentucky", "Louisiana", "Maine", "Maryland", "Massachusetts", "Michigan",
    "Minnesota", "Mississippi", "Missouri", "Montana", "Nebraska", "Nevada",
    "New Hampshire", "New Jersey", "New Mexico", "New York", "New York State",
    "North Carolina", "North Dakota", "Ohio", "Oklahoma", "Oregon", "Pennsylvania",
    "Rhode Island", "South Carolina", "South Dakota", "Tennessee", "Texas", "Utah",
    "Vermont", "Virginia", "Washington", "West Virginia", "Wisconsin", "Wyoming",
    "District of Columbia", "Washington DC", "Puerto Rico", "U.S. Virgin Islands",
    "US Virgin Islands", "Guam", "American Samoa", "Northern Mariana Islands"
  ]);

  function isUsPlace(g) { return g === "US" || US_SUB.has(g); }

  // The continent holds the country: a US record carries no `North America` tag of its own.
  function inNorthAmerica(g) { return g === "North America" || isUsPlace(g); }

  /* ── the year range ──────────────────────────────────────────────────────
     Held as two numbers rather than as a set of selected values, because a reader
     narrowing a fifteen-year span wants "2019 onward", not fifteen tick boxes. Null
     means unset, which is the whole span: an unset filter and a filter that happens
     to cover everything are the same result but different states, and only the first
     should put a chip on the page or a parameter in the URL. */
  var yearRange = { from: null, to: null };

  function yearBounds() {
    var c = (DATA && DATA.counts) || {};
    return [c.year_min || 0, c.year_max || 0];
  }

  function yearActive() {
    return yearRange.from !== null || yearRange.to !== null;
  }

  function yearSpan() {
    var b = yearBounds();
    return [yearRange.from === null ? b[0] : yearRange.from,
            yearRange.to === null ? b[1] : yearRange.to];
  }

  function setYear(from, to) {
    var b = yearBounds();
    from = Math.max(b[0], Math.min(b[1], from));
    to = Math.max(b[0], Math.min(b[1], to));
    if (from > to) { var t = from; from = to; to = t; }
    // Back to the full span is back to unset, so the chip and the URL clear themselves.
    if (from === b[0] && to === b[1]) { yearRange.from = yearRange.to = null; }
    else { yearRange.from = from; yearRange.to = to; }
    state.shown = PAGE;
  }

  var ACCESS = {
    source:  { action: "Open the source", note: null },
    paywall: { action: "Open the source", note: "A subscription or institutional login may be needed." },
    mirror:  { action: "Read the PDF",    note: null },
    dead:    { action: "Try the Internet Archive", note: "The publisher's link no longer resolves." },
    none:    { action: null, note: "No public link is recorded for this record." }
  };

  var state = {
    q: "",
    selected: {},
    sort: "newest",
    view: "start",
    shown: PAGE,
    open: null
  };
  FACETS.forEach(function (f) { state.selected[f.param] = new Set(); });

  /* ── helpers ─────────────────────────────────────────────────────────── */

  function $(id) { return document.getElementById(id); }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  function fmtDate(iso) {
    if (!iso) return null;
    var p = String(iso).split("-");
    var m = ["January","February","March","April","May","June",
             "July","August","September","October","November","December"];
    if (p.length >= 3) return m[+p[1] - 1] + " " + (+p[2]) + ", " + p[0];
    if (p.length === 2) return m[+p[1] - 1] + " " + p[0];
    return p[0];
  }

  function isPdfUrl(url) {
    if (!url) return false;
    return String(url).toLowerCase().split("?")[0].split("#")[0].slice(-4) === ".pdf";
  }

  /* THE BYLINE, IN ONE PLACE. Author, publisher, date, and the publisher dropped
     when it only repeats the author. Both the Browse all card and the Recently
     published tile call this, because the defect fixed earlier on 2026-10-05 was
     exactly two surfaces answering `who is this by` from two different fields. */
  function bylineBits(rec) {
    var bits = [];
    if (rec.authors) bits.push(rec.authors);
    var pub = rec.publisher || "", auth = rec.authors || "";
    if (pub && pub.trim().toLowerCase() !== auth.trim().toLowerCase()) bits.push(pub);
    var d = fmtDate(rec.date) || (rec.year ? String(rec.year) : null);
    if (d) bits.push(d);
    return bits;
  }

  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return null; }
  }

  /* Whether viewer.html can actually render this record's document in a frame.
     Measured per record by scripts/check_pdf_embedding.py, never guessed here: a
     publisher sending X-Frame-Options renders an EMPTY frame, and a button that
     leads to a blank page is the failure this site is built to avoid. An absent
     file, an absent record and an `embeddable` of null all mean no, because an
     unconfirmed check is a recorded outcome rather than a soft yes. */
  function canEmbed(rec) {
    if (!EMBED || !EMBED.records) return false;
    var e = EMBED.records[String(rec.nnn)];
    return !!(e && e.embeddable === true);
  }

  function esc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  /* Tokens match at a WORD START, so "insur" still finds "insurance" while
     "rating" no longer finds "operating". The bare-substring version of this is
     the same defect the vocabulary hit twice, with the alias `climate` on every
     document in the corpus and the canonical `Generate` matching the verb. */
  function tokenize(q) {
    var out = [], re = /"([^"]+)"|(\S+)/g, m;
    while ((m = re.exec(q))) {
      var t = (m[1] || m[2] || "").trim().toLowerCase();
      if (t) out.push(t);
    }
    return out;
  }

  function tokenRe(t) { return new RegExp("\\b" + esc(t), "i"); }

  function haystack(rec) {
    if (rec._hay) return rec._hay;
    rec._hay = {
      title: rec.title || "",
      who: [(rec.authors || ""), (rec.publisher || ""),
            (rec.institutions || []).join(" ")].join(" "),
      tags: [(rec.keywords || []).join(" "), (rec.themes || []).join(" "),
             (rec.geographies || []).join(" "), (rec.resource_type || "")].join(" "),
      body: [(rec.summary || ""), (rec.insights || []).join(" ")].join(" ")
    };
    return rec._hay;
  }

  /* title 8, author and organization 4, keywords and tags 3, summary and
     insights 1. Every token must appear somewhere or the record is out. */
  function score(rec, tokens) {
    if (!tokens.length) return 0;
    var h = haystack(rec), total = 0;
    for (var i = 0; i < tokens.length; i++) {
      var re = tokenRe(tokens[i]), s = 0;
      if (re.test(h.title)) s += 8;
      if (re.test(h.who))   s += 4;
      if (re.test(h.tags))  s += 3;
      if (re.test(h.body))  s += 1;
      if (!s) return -1;
      total += s;
    }
    return total;
  }

  /* Highlighting builds a DocumentFragment. Record text is publisher text and
     never goes in through innerHTML. */
  function highlight(text, tokens) {
    var frag = document.createDocumentFragment();
    if (!text) return frag;
    if (!tokens.length) { frag.appendChild(document.createTextNode(text)); return frag; }
    var re = new RegExp("\\b(" + tokens.map(esc).join("|") + ")", "ig");
    var last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      frag.appendChild(el("mark", null, m[0]));
      last = m.index + m[0].length;
      if (re.lastIndex === m.index) re.lastIndex++;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    return frag;
  }

  function valuesOf(rec, key) {
    var v = rec[key];
    if (v === null || v === undefined || v === "") return [];
    return Array.isArray(v) ? v.slice() : [String(v)];
  }

  /* ── filtering ───────────────────────────────────────────────────────── */

  function passesExcept(rec, skipParam) {
    if (skipParam !== "year" && yearActive()) {
      var sp = yearSpan();
      if (!rec.year || rec.year < sp[0] || rec.year > sp[1]) return false;
    }
    for (var i = 0; i < FACETS.length; i++) {
      var f = FACETS[i];
      if (f.param === skipParam) continue;
      var sel = state.selected[f.param];
      if (!sel.size) continue;
      var vals = valuesOf(rec, f.key);
      var hit = vals.some(function (v) { return sel.has(String(v)); });
      /* `US` selected matches the country tag OR any state, because a record tagged
         only `California` is still a record about the United States. Measured
         2026-09-21: every state co-occurs with `US` except one California record,
         so this is a small correction rather than a large reinterpretation. */
      if (!hit && f.param === "geo" && sel.has("US")) {
        hit = vals.some(function (v) { return isUsPlace(String(v)); });
      }
      if (!hit && f.param === "geo" && sel.has("North America")) {
        hit = vals.some(function (v) { return inNorthAmerica(String(v)); });
      }
      if (!hit) return false;
    }
    return true;
  }

  function current() {
    var tokens = tokenize(state.q);
    var out = [];
    for (var i = 0; i < DATA.records.length; i++) {
      var r = DATA.records[i];
      if (!passesExcept(r, null)) continue;
      var s = score(r, tokens);
      if (s < 0) continue;
      r._score = s;
      out.push(r);
    }
    var by = state.sort;
    if (by === "relevance" && !tokens.length) by = "newest";
    out.sort(function (a, b) {
      if (by === "relevance") return (b._score - a._score) || String(a.title).localeCompare(b.title);
      if (by === "title") return String(a.title).localeCompare(String(b.title));
      var ad = a.date || (a.year ? a.year + "-00-00" : ""), bd = b.date || (b.year ? b.year + "-00-00" : "");
      if (by === "oldest") return (ad || "9999").localeCompare(bd || "9999");
      return (bd || "").localeCompare(ad || "");
    });
    return out;
  }

  /* Counts respond to every OTHER active filter, so an option that would return
     nothing is not offered. */
  function facetCounts(f) {
    var tokens = tokenize(state.q), tally = new Map();
    for (var i = 0; i < DATA.records.length; i++) {
      var r = DATA.records[i];
      if (!passesExcept(r, f.param)) continue;
      if (score(r, tokens) < 0) continue;
      valuesOf(r, f.key).forEach(function (v) {
        v = String(v);
        tally.set(v, (tally.get(v) || 0) + 1);
      });
    }
    var rows = Array.from(tally, function (e) { return { name: e[0], count: e[1] }; });
    if (f.key === "year") rows.sort(function (a, b) { return b.name.localeCompare(a.name); });
    else rows.sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name); });
    return rows;
  }

  /* ── URL state ───────────────────────────────────────────────────────── */

  // Links made before 2026-12-31 carry two regions that gave way to the continents.
  var RENAMED = { "Latin America": "South America", "Caribbean": "North America" };

  function readUrl() {
    var sp = new URLSearchParams(location.search);
    if (location.hash.length > 1) {
      var h = new URLSearchParams(location.hash.slice(1));
      if (Array.from(h.keys()).length) sp = h;
    }
    if (sp.get("ui") === "dark") document.documentElement.setAttribute("data-ui", "dark");
    state.q = sp.get("q") || "";
    FACETS.forEach(function (f) {
      if (f.kind === "range") return;
      var raw = sp.get(f.param);
      state.selected[f.param] = new Set(raw ? raw.split(",").map(function (s) {
        s = s.trim();
        return f.param === "geo" && RENAMED[s] || s;
      }).filter(Boolean) : []);
    });
    yearRange.from = yearRange.to = null;
    var yr = sp.get("year");
    if (yr) {
      // `2014-2020` is a span; a bare `2020` is what older links carry and still works.
      var parts = yr.split("-").map(function (n) { return parseInt(n, 10); }).filter(function (n) { return !isNaN(n); });
      if (parts.length === 2) { yearRange.from = parts[0]; yearRange.to = parts[1]; }
      else if (parts.length === 1) { yearRange.from = yearRange.to = parts[0]; }
    }
    state.sort = sp.get("sort") || (state.q ? "relevance" : "newest");
    state.open = sp.get("open");
    /* AN EXPLICIT view WINS. The inference below is for a bare or hand-written link,
       where a query obviously means the reader wants results. But it used to run even
       when the URL said otherwise, so clicking Overview with a search still active
       wrote a URL that read back as Browse, and the back button landed on the wrong
       tab. Invisible until history started working, on 2026-10-06. */
    var v = sp.get("view");
    var anyFilter = state.q || FACETS.some(function (f) { return state.selected[f.param].size; });
    if (v === "browse" || v === "start" || v === "about") state.view = v;
    else state.view = (anyFilter || state.open) ? "browse" : "start";
  }

  /* WHY BACK AND FORWARD DID NOTHING UNTIL 2026-10-06.
     Every state change called history.replaceState, which rewrites the one entry the
     page already owns instead of adding another, so the back button had nothing to
     return to and left the site entirely. Opening a record was worse: `open` was read
     from the URL and never written back, and go() cleared it after scrolling, so an
     expanded record was not addressable at all and could not be shared or returned to.

     Now a state change that actually changes the URL PUSHES an entry, and popstate
     re-reads the URL and re-renders. Three guards make that safe:

       suppressHistory  set while rendering in response to popstate. The browser has
                        already moved the URL at that point, so writing again would
                        corrupt the stack.
       firstRender      the initial render REPLACES, so arriving at a deep link does
                        not leave a duplicate entry under it.
       target === here  a render that does not change the URL writes nothing. go()
                        runs on sort changes, height posts and tab re-selection, and
                        an entry per render would make back useless.

     THE QUERY STRING IS USED WHERE THE PAGE IS SERVED, the hash where it is not. A
     bundle opened from the file system cannot push a new path, so it keeps the hash
     and replaces in place; readUrl has always accepted both. */
  var CAN_PUSH = location.protocol === "http:" || location.protocol === "https:";
  var suppressHistory = false;
  var firstRender = true;

  function urlState() {
    var sp = new URLSearchParams();
    if (state.q) sp.set("q", state.q);
    FACETS.forEach(function (f) {
      if (f.kind === "range") return;
      var s = state.selected[f.param];
      if (s.size) sp.set(f.param, Array.from(s).join(","));
    });
    if (yearActive()) { var ys = yearSpan(); sp.set("year", ys[0] + "-" + ys[1]); }
    if (state.sort !== "newest") sp.set("sort", state.sort);
    /* `view` is written whenever leaving it out would read back as something else:
       always for browse, and for start when a live filter would otherwise infer
       browse. That keeps every URL a faithful round trip, which is what back and
       forward depend on. */
    if (state.view !== "start") sp.set("view", state.view);
    else if (state.q || FACETS.some(function (f) { return state.selected[f.param].size; })
             || state.open) sp.set("view", "start");
    if (state.open) sp.set("open", String(state.open));
    if (document.documentElement.getAttribute("data-ui") === "dark") sp.set("ui", "dark");
    return sp.toString();
  }

  function writeUrl() {
    if (suppressHistory) return;
    var s = urlState();
    var target = CAN_PUSH ? (location.pathname + (s ? "?" + s : ""))
                          : (s ? "#" + s : location.pathname);
    var here = CAN_PUSH ? (location.pathname + location.search)
                        : (location.pathname + location.hash);
    if (target === here) return;
    /* Wrapped because a `file://` document is not guaranteed to allow a history
       entry to be written, and an exception here would take the whole page down
       before a record was ever drawn. Losing the shareable address on a local copy
       costs nothing, since nobody shares a file:// address. */
    try {
      if (firstRender) history.replaceState(null, "", target);
      else history.pushState(null, "", target);
    } catch (e) { /* a file:// document that refuses is fine */ }
  }

  /* ── cards ───────────────────────────────────────────────────────────── */

  function relatedTo(rec) {
    var themes = new Set(rec.themes || []), keys = new Set(rec.keywords || []);
    var scored = [];
    DATA.records.forEach(function (o) {
      if (o.nnn === rec.nnn) return;
      var s = 0;
      (o.themes || []).forEach(function (t) { if (themes.has(t)) s += 3; });
      (o.keywords || []).forEach(function (k) { if (keys.has(k)) s += 2; });
      if (s > 0) scored.push({ rec: o, s: s });
    });
    scored.sort(function (a, b) { return b.s - a.s || String(a.rec.title).localeCompare(b.rec.title); });
    return scored.slice(0, 3).map(function (x) { return x.rec; });
  }

  function buildDetails(rec, box) {
    box.textContent = "";

    var why = ED && ED.why_this_matters && ED.why_this_matters.records
            ? ED.why_this_matters.records[String(rec.nnn)] : null;
    if (why) {
      var wb = el("div", "why-block");
      wb.appendChild(el("p", "why-label", "Why this matters"));
      wb.appendChild(el("p", "why-text", why));
      box.appendChild(wb);
    }

    if ((rec.insights || []).length) {
      box.appendChild(el("p", "field-label", "Key insights"));
      var ul = el("ul", "insights");
      rec.insights.forEach(function (t) { ul.appendChild(el("li", null, t)); });
      box.appendChild(ul);
    }

    var grid = el("div", "field-grid");
    function field(label, value) {
      if (!value) return;
      var d = el("div");
      d.appendChild(el("p", "field-label", label));
      d.appendChild(el("p", "field-value", value));
      grid.appendChild(d);
    }
    field("Record", "NNN " + rec.nnn);
    field("Resource type", rec.resource_type);
    field("Finance theme", (rec.themes || []).join(", "));
    field("Geography", (rec.geographies || []).join(", "));
    field("Organizations", (rec.institutions || []).join(", "));
    field("Permissions", rec.permissions);
    field("Published", fmtDate(rec.date) || (rec.year ? String(rec.year) : null));
    box.appendChild(grid);

    if (reportParts(rec)) {
      var cfg = (ED && ED.feedback) || {};
      var rwrap = el("div", "report-row");
      var rbtn = el("button", "report-link", cfg.record_label || "Report a problem with this record");
      rbtn.type = "button";
      rbtn.addEventListener("click", function () { openReport(rec); });
      rwrap.appendChild(rbtn);
      box.appendChild(rwrap);
    }

    var rel = relatedTo(rec);
    if (rel.length) {
      var wrap = el("div");
      wrap.style.marginTop = "14px";
      wrap.appendChild(el("p", "field-label", "Related records, computed from shared themes and keywords"));
      var list = el("div", "related");
      rel.forEach(function (o) {
        var b = el("button", null, o.title + "  ›");
        b.type = "button";
        b.addEventListener("click", function () {
          openRecord(o.nnn);
        });
        list.appendChild(b);
      });
      wrap.appendChild(list);
      box.appendChild(wrap);
    }
  }

  function card(rec, tokens) {
    var node = $("tpl-card").content.firstElementChild.cloneNode(true);
    node.dataset.nnn = rec.nnn;

    var access = ACCESS[rec.access] ? rec.access : "none";
    var spec = ACCESS[access];
    /* The document itself, as opposed to the URL a button routes through. On a mirror
       that is the Lab's copy; on a dead record the button goes to an archive wrapper
       while the document is still the original. Declared once so the viewer button and
       the PDF marker cannot disagree about which file they are describing. */
    var docUrl = access === "mirror" ? rec.mirror_url : rec.url;
    var target = access === "mirror" ? rec.mirror_url
               : access === "dead" ? "https://web.archive.org/web/" + rec.url
               : rec.url;

    /* The title is a link to the same place the button goes, so the obvious thing to
       click is clickable. A record with no destination keeps a plain heading rather
       than a dead link: `access: none` means no public URL exists, and 4 records are
       in that state. Highlighting still applies, inside the link. */
    var titleEl = node.querySelector(".title");
    if (target && spec.action) {
      var titleLink = el("a", "title-link");
      titleLink.href = target;
      titleLink.target = "_blank";
      titleLink.rel = "noopener noreferrer";
      var th = hostOf(target);
      if (th) titleLink.title = "Opens " + th + " in a new tab";
      titleLink.appendChild(highlight(rec.title, tokens));
      titleEl.appendChild(titleLink);
    } else {
      titleEl.appendChild(highlight(rec.title, tokens));
    }

    node.querySelector(".card-head").insertBefore(thumbFor(rec, true),
      node.querySelector(".card-title-col"));

    /* AUTHOR, PUBLISHER, DATE, which is the order a citation is read in and the
       order a reader scans: who wrote it, where it ran, when. Curator instruction
       2026-10-05, which also took the resource type OFF the byline; it is still in
       the expanded details under `Resource type`, where it is a fact to look up
       rather than one of three things competing in a subtitle.

       THE PUBLISHER IS DROPPED WHEN IT REPEATS THE AUTHOR, which is not a rare
       case: 55 of the 92 Epicenter records are bylined to the outlet itself, and
       `The Epicenter · The Epicenter · September 25, 2026` is worse than either
       half of it. The comparison is trimmed and case-insensitive because the two
       values come from different places, Notion prose and a hand-edited map.

       `publisher` may be null, which is a real answer rather than a gap to fill:
       a DOI whose registrant we cannot name says nothing instead of saying
       `doi.org`. The byline then reads author and date, as it did before. */
    var bits = bylineBits(rec);
    var byline = node.querySelector(".byline");
    bits.forEach(function (b, i) {
      if (i) byline.appendChild(el("span", "sep", "·"));
      byline.appendChild(highlight(b, tokens));
    });
    if (!bits.length) byline.hidden = true;

    var summary = node.querySelector(".summary");
    if (rec.summary) summary.appendChild(highlight(rec.summary, tokens));
    else summary.hidden = true;

    var chips = node.querySelector(".chips");
    (rec.themes || []).forEach(function (t) {
      var c = el("button", "pill pill-theme", t);
      c.type = "button";
      c.setAttribute("aria-pressed", state.selected.theme.has(t) ? "true" : "false");
      c.addEventListener("click", function () { toggle("theme", t); });
      chips.appendChild(c);
    });
    /* Geography on the card rather than only in the details, because where a record
       applies is part of deciding whether to open it. Filterable like a theme chip. */
    (rec.geographies || []).forEach(function (g) {
      var c = el("button", "pill pill-geo", g);
      c.type = "button";
      c.setAttribute("aria-pressed", state.selected.geo.has(g) ? "true" : "false");
      c.title = "Filter by " + g;
      c.addEventListener("click", function () { toggle("geo", g); });
      chips.appendChild(c);
    });

    var link = node.querySelector(".source-link");
    var actions = node.querySelector(".card-actions");

    if (target && spec.action) {
      link.href = target;
      link.textContent = spec.action;
      if (access === "dead") link.className = "btn-secondary source-link";
      var h = hostOf(target);
      if (h) link.title = "Opens " + h + " in a new tab";
    } else {
      link.remove();
    }

    if (access === "mirror" && rec.url) {
      var alt = el("a", "btn-secondary", "Publisher's page");
      alt.href = rec.url; alt.target = "_blank"; alt.rel = "noopener noreferrer";
      actions.insertBefore(alt, node.querySelector(".toggle-details"));
    }

    /* A direct PDF hands the reader a file rather than a page, and a browser set to
       save PDFs downloads it. This opens the same document in a reader on this site
       instead, where the browser renders it with its own download and print buttons.
       Offered ONLY where framing was measured as allowed, so it is never a blank
       frame, and only for a live source, since a paywall would frame a login wall. */
    if (!BUNDLE && (access === "source" || access === "mirror") && isPdfUrl(docUrl) && canEmbed(rec)) {
      var read = el("a", "btn-secondary", "Read in browser");
      read.href = "viewer.html?nnn=" + encodeURIComponent(rec.nnn)
                + (document.documentElement.getAttribute("data-ui") === "dark" ? "&ui=dark" : "");
      read.target = "_blank";
      read.rel = "noopener noreferrer";
      read.title = "Opens the PDF in a reader on this site, rather than downloading it";
      actions.insertBefore(read, node.querySelector(".toggle-details"));
    }

    /* Name the destination before the click. Whether a .pdf opens in the
       browser's viewer or downloads is the publisher's Content-Disposition
       header and then the reader's own browser setting, never this page.
       Measured 2026-09-16: no PDF source URL in this corpus sends `attachment`,
       so a reader on default settings gets the viewer. */
    if (target && spec.action) {
      var dest = el("span", "destination");
      var dh = hostOf(target);
      if (dh) dest.appendChild(el("span", "dest-host", dh));
      if (isPdfUrl(docUrl)) {
        var p = el("span", "dest-pdf", "PDF");
        p.title = "A PDF. It opens in your browser's PDF viewer, where you can download or "
                + "print it. A browser set to download PDFs will save it instead.";
        dest.appendChild(p);
      }
      if (dest.childNodes.length) actions.insertBefore(dest, node.querySelector(".toggle-details"));
    }

    var noLink = node.querySelector(".no-link");
    if (spec.note) { noLink.hidden = false; noLink.textContent = spec.note; } else { noLink.remove(); }

    var toggle = node.querySelector(".toggle-details");
    var box = node.querySelector(".details");
    var built = false;
    toggle.addEventListener("click", function () {
      var open = box.hidden;
      if (open && !built) { buildDetails(rec, box); built = true; }
      box.hidden = !open;
      node.classList.toggle("open", open);
      toggle.textContent = open ? "Hide details" : "Details";
    });
    if (state.open && String(state.open) === String(rec.nnn)) {
      buildDetails(rec, box); built = true;
      box.hidden = false; node.classList.add("open");
      toggle.textContent = "Hide details";
    }

    return node;
  }

  /* ── facets ──────────────────────────────────────────────────────────── */

  function toggle(param, value) {
    var sel = state.selected[param];
    var f = FACETS.filter(function (x) { return x.param === param; })[0];
    if (sel.has(value)) sel.delete(value);
    else { if (f && !f.multi) sel.clear(); sel.add(value); }
    state.shown = PAGE;
    go("browse");
  }

  /* The year control: two handles to drag, two boxes to type in, and a bar per year
     behind them. The bars are not decoration: over a fifteen-year span where 2025 holds
     166 records and 2014 holds one, a reader dragging blind cannot tell which end is
     worth moving. They are drawn from the same counts every other facet uses, so they
     respond to the other filters exactly as the pills do. */
  function renderYearRange(box, f) {
    var b = yearBounds();
    if (!b[0] || !b[1] || b[0] >= b[1]) return;
    var rows = facetCounts(f);
    var counts = {};
    rows.forEach(function (r) { counts[r.name] = r.count; });
    var peak = Math.max.apply(null, rows.map(function (r) { return r.count; }).concat([1]));
    var sp = yearSpan();

    var wrap = el("div", "year-range");

    var hist = el("div", "year-hist");
    for (var y = b[0]; y <= b[1]; y++) {
      var n = counts[String(y)] || 0;
      var bar = el("span", "year-bar" + (y >= sp[0] && y <= sp[1] ? " in" : ""));
      bar.style.height = Math.max(2, Math.round((n / peak) * 100)) + "%";
      bar.title = y + ": " + n + (n === 1 ? " record" : " records");
      hist.appendChild(bar);
    }
    wrap.appendChild(hist);

    var track = el("div", "year-track");
    var fill = el("span", "year-fill");
    track.appendChild(fill);
    function place() {
      var span = b[1] - b[0];
      var s2 = yearSpan();
      fill.style.left = ((s2[0] - b[0]) / span * 100) + "%";
      fill.style.right = ((b[1] - s2[1]) / span * 100) + "%";
    }

    function slider(which) {
      var i = document.createElement("input");
      i.type = "range";
      i.min = String(b[0]); i.max = String(b[1]); i.step = "1";
      i.value = String(which === "from" ? sp[0] : sp[1]);
      i.className = "yr yr-" + which;
      i.setAttribute("aria-label", which === "from" ? "Earliest year" : "Latest year");
      i.addEventListener("input", function () {
        var cur = yearSpan();
        var v = parseInt(i.value, 10);
        // The handles may meet but not cross, which is what keeps a drag from
        // silently inverting the span under the reader's finger.
        if (which === "from") setYear(Math.min(v, cur[1]), cur[1]);
        else setYear(cur[0], Math.max(v, cur[0]));
        redraw();
      });
      return i;
    }
    var from = slider("from"), to = slider("to");
    track.appendChild(from); track.appendChild(to);
    wrap.appendChild(track);

    var boxes = el("div", "year-boxes");
    function numbox(which) {
      var i = document.createElement("input");
      i.type = "number";
      i.min = String(b[0]); i.max = String(b[1]); i.step = "1";
      i.value = String(which === "from" ? yearSpan()[0] : yearSpan()[1]);
      i.className = "year-num";
      i.setAttribute("aria-label", which === "from" ? "Earliest year" : "Latest year");
      /* `change` rather than `input`: typing 2 on the way to 2019 would otherwise
         filter to the year 2 and empty the page mid-keystroke. */
      i.addEventListener("change", function () {
        var v = parseInt(i.value, 10);
        if (isNaN(v)) { redraw(); return; }
        var cur = yearSpan();
        if (which === "from") setYear(v, cur[1]); else setYear(cur[0], v);
        redraw();
      });
      return i;
    }
    boxes.appendChild(el("span", "year-cap", "From"));
    boxes.appendChild(numbox("from"));
    boxes.appendChild(el("span", "year-cap", "to"));
    boxes.appendChild(numbox("to"));
    var reset = el("button", "year-reset", "All years");
    reset.type = "button";
    reset.hidden = !yearActive();
    reset.addEventListener("click", function () {
      yearRange.from = yearRange.to = null;
      state.shown = PAGE;
      redraw();
    });
    boxes.appendChild(reset);
    wrap.appendChild(boxes);

    place();
    box.appendChild(wrap);

    function redraw() {
      writeUrl();
      renderResults();
      renderFacets($("facets-browse"));
    }
  }

  /* Geography is the one facet with a hierarchy: the United States opens into the
     states, everything else stays flat. The states are behind a toggle because 22 of
     the 30 values are states and a flat list buries Europe and Asia under Vermont. */
  function renderGeoFacet(box, f, host) {
    var rows = facetCounts(f);
    var subs = rows.filter(function (r) { return US_SUB.has(r.name); });
    var tops = rows.filter(function (r) { return !US_SUB.has(r.name) && r.name !== "US"; });

    /* The count beside `US` is the union of the country tag and every state, because
       that is what clicking it returns. Taking the raw `US` row instead would show a
       number one lower than the list it produces. */
    var tokens = tokenize(state.q), usCount = 0, naCount = 0;
    for (var i = 0; i < DATA.records.length; i++) {
      var rec = DATA.records[i];
      if (!passesExcept(rec, f.param)) continue;
      if (score(rec, tokens) < 0) continue;
      if ((rec.geographies || []).some(isUsPlace)) usCount++;
      if ((rec.geographies || []).some(inNorthAmerica)) naCount++;
    }
    tops = tops.filter(function (r) { return r.name !== "North America"; });
    if (naCount) tops.push({ name: "North America", count: naCount });
    tops.sort(function (a, b) { return b.count - a.count || (a.name < b.name ? -1 : 1); });

    var pills = el("div", "pills");

    if (usCount) {
      var wrap = el("span", "geo-us");
      var usBtn = el("button", "pill pill-geo");
      usBtn.type = "button";
      usBtn.appendChild(el("b", null, "US"));
      usBtn.appendChild(el("span", "n", usCount));
      usBtn.setAttribute("aria-pressed", state.selected.geo.has("US") ? "true" : "false");
      usBtn.addEventListener("click", function () { toggle("geo", "US"); });
      wrap.appendChild(usBtn);

      if (subs.length) {
        /* Opened by itself whenever a state is selected, however the reader got there:
           a shared link, the back button, a chip they have not cleared. A group that is
           quietly cutting the result count while collapsed is the same failure as a
           collapsed filter panel, and the selected pill has to be visible to be undone. */
        var stateSelected = Array.prototype.some.call(
          Array.from(state.selected.geo), function (v) { return US_SUB.has(v); });
        var open = !!facetOpen["geo:us"] || stateSelected;
        var exp = el("button", "geo-toggle", open ? "Hide states" : subs.length + " states");
        exp.type = "button";
        exp.setAttribute("aria-expanded", open ? "true" : "false");
        /* The toggle only reveals; it never filters. A reader opening a group to look
           inside has not yet said what they want. */
        exp.addEventListener("click", function () {
          facetOpen["geo:us"] = !open;
          renderFacets(host);
        });
        // Closing is refused while a state is selected, because the pill doing the
        // filtering would be the thing hidden.
        if (stateSelected) { exp.disabled = true; exp.title = "A state is selected"; }
        wrap.appendChild(exp);
      }
      pills.appendChild(wrap);
    }

    tops.forEach(function (r) {
      var b = el("button", "pill pill-geo");
      b.type = "button";
      b.appendChild(el("b", null, r.name));
      b.appendChild(el("span", "n", r.count));
      b.setAttribute("aria-pressed", state.selected.geo.has(r.name) ? "true" : "false");
      b.addEventListener("click", function () { toggle("geo", r.name); });
      pills.appendChild(b);
    });
    box.appendChild(pills);

    var anyStateSelected = Array.prototype.some.call(
      Array.from(state.selected.geo), function (v) { return US_SUB.has(v); });
    if (subs.length && (facetOpen["geo:us"] || anyStateSelected)) {
      var nest = el("div", "geo-states");
      nest.appendChild(el("p", "geo-states-label", "States and territories"));
      var sp = el("div", "pills");
      subs.forEach(function (r) {
        var b = el("button", "pill pill-geo");
        b.type = "button";
        b.appendChild(el("b", null, r.name));
        b.appendChild(el("span", "n", r.count));
        b.setAttribute("aria-pressed", state.selected.geo.has(r.name) ? "true" : "false");
        b.addEventListener("click", function () { toggle("geo", r.name); });
        sp.appendChild(b);
      });
      nest.appendChild(sp);
      box.appendChild(nest);
    }
  }

  function renderFacets(host) {
    host.textContent = "";
    FACETS.forEach(function (f) {
      var rows = facetCounts(f);
      if (!rows.length) return;
      var box = el("div", "facet");
      box.appendChild(el("p", "facet-label", f.label));
      if (f.kind === "range") {
        renderYearRange(box, f);
        host.appendChild(box);
        return;
      }
      if (f.param === "geo") {
        renderGeoFacet(box, f, host);
        host.appendChild(box);
        return;
      }
      var pills = el("div", "pills");
      rows.forEach(function (r) {
        var b = el("button", "pill " + f.pill);
        b.type = "button";
        b.appendChild(el("b", null, facetLabel(f, r.name)));
        b.appendChild(el("span", "n", r.count));
        b.setAttribute("aria-pressed", state.selected[f.param].has(r.name) ? "true" : "false");
        b.addEventListener("click", function () { toggle(f.param, r.name); });
        pills.appendChild(b);
      });
      box.appendChild(pills);
      host.appendChild(box);
    });
  }

  /* ── reporting a problem ────────────────────────────────────────────────
     A `mailto:` rather than a form. The site is static, has no backend and makes no
     third-party request on a page load; a hosted form would need an account, a secret
     in the deploy, and would route a reader's report through somebody else. This needs
     none of that, works in the offline bundle, and the reader can see exactly what they
     are sending before it goes.

     The context lines are the point. A report saying "the date is wrong" is unactionable
     without knowing which record and which snapshot, and a reader cannot be expected to
     know the payload date or that records carry a number. Everything needed to reproduce
     is filled in; the reader writes one sentence. It is kept short because mail clients
     truncate a long mailto body, and it is plain text the reader can edit or delete. */
  function reportParts(rec) {
    var cfg = (ED && ED.feedback) || null;
    if (!cfg || !cfg.email) return null;

    var when = DATA.generated_utc ? new Date(DATA.generated_utc) : null;
    var snapshot = (when && !isNaN(when))
      ? when.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })
      : (DATA.generated_utc || "unknown");

    var lines = [];
    lines.push("What is wrong:");
    lines.push("");
    lines.push("");
    lines.push("---- please keep the lines below ----");
    if (rec) {
      lines.push("Record: " + rec.nnn + ", " + rec.title);
      if (rec.url) lines.push("Source: " + rec.url);
    }
    lines.push("Snapshot: " + snapshot);
    lines.push("Page: " + location.href);
    if (navigator && navigator.userAgent) lines.push("Browser: " + navigator.userAgent);

    return {
      email: cfg.email,
      subject: rec ? "Repository record " + rec.nnn + ": " + String(rec.title).slice(0, 60)
                   : "Repository site: a problem to report",
      body: lines.join("\n"),
      intro: cfg.intro || ""
    };
  }

  /* The dialog rather than a bare mailto. A `mailto:` hands control to whatever the
     machine has registered, which may be an unexpected client, a webmail handler that
     mangles the body, or nothing at all. Showing the message as text first means the
     reader can always complete the report: read it, edit it, copy it, and mail it
     however they normally would. The mail button stays, as one route out of several. */
  function openReport(rec) {
    var parts = reportParts(rec);
    var dlg = $("report-dialog");
    if (!parts || !dlg) return;

    $("report-intro").textContent = parts.intro;
    $("report-to").value = parts.email;
    $("report-subject").value = parts.subject;
    $("report-body").value = parts.body;
    $("report-status").textContent = "";

    /* Built at click time from the textarea, so anything the reader typed travels with
       it. Building it once on open would silently send the empty template instead. */
    var mail = $("report-mail");
    mail.onclick = function () {
      mail.href = "mailto:" + parts.email
                + "?subject=" + encodeURIComponent($("report-subject").value)
                + "&body=" + encodeURIComponent($("report-body").value);
    };

    if (typeof dlg.showModal === "function") dlg.showModal();
    else dlg.setAttribute("open", "");

    /* Focus lands in the message, at the top, so typing starts where the reader is
       asked to write rather than inside the context block. */
    var ta = $("report-body");
    ta.focus();
    try { ta.setSelectionRange(15, 15); } catch (e) { /* older browsers */ }
  }

  function wireReportDialog() {
    var dlg = $("report-dialog");
    if (!dlg) return;

    $("report-close").addEventListener("click", function () {
      if (typeof dlg.close === "function") dlg.close(); else dlg.removeAttribute("open");
    });
    // Clicking the backdrop closes it, which is what the dark area outside a modal implies.
    dlg.addEventListener("click", function (e) {
      if (e.target === dlg) { if (dlg.close) dlg.close(); else dlg.removeAttribute("open"); }
    });

    $("report-copy").addEventListener("click", function () {
      var ta = $("report-body");
      var status = $("report-status");
      var text = $("report-to").value + "\n" + $("report-subject").value + "\n\n" + ta.value;
      function ok() { status.textContent = "Copied. Paste it into an email to " + $("report-to").value; }

      /* Three routes, narrowing. The Clipboard API is the good one but needs a secure
         context and permission, and is refused outright in some embedded browsers and
         from file://, which is exactly where the offline bundle runs. execCommand is
         deprecated and still works in most places a real click reaches it. Selecting
         the text is the one that cannot fail: the reader presses copy themselves. */
      function legacy() {
        var scratch = document.createElement("textarea");
        scratch.value = text;
        scratch.setAttribute("readonly", "");
        scratch.style.position = "fixed";
        scratch.style.top = "-1000px";
        document.body.appendChild(scratch);
        scratch.select();
        var done = false;
        try { done = document.execCommand("copy"); } catch (e) { done = false; }
        document.body.removeChild(scratch);
        if (done) { ok(); return true; }
        return false;
      }
      function manual() {
        if (legacy()) return;
        ta.focus(); ta.select();
        status.textContent = "Select all and copy. Send it to " + $("report-to").value;
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(ok, manual);
      } else { manual(); }
    });
  }

  /* ── thumbnails ──────────────────────────────────────────────────────────
     DRAWN, NOT FETCHED. A thumbnail of the document itself would be a picture of
     someone else's copyrighted page, and standing rule 4 keeps anything taken from
     a source document out of what this site publishes. A publisher's own og:image
     would store nothing, but measured 2026-09-17 only a third of the pages that
     answered declare one, 46 records are direct PDFs that cannot, and the images
     that do exist are mostly stock photography and site-wide branding rather than
     the document. It would also make one page load fetch from hundreds of third
     parties, which this site currently never does, and it would leave the offline
     bundle with broken images.

     So the tile is generated from what the record already carries: its kind, its
     year, and a colour for the kind. Nothing is fetched, nothing is stored, it
     works offline, it costs the bundle nothing, and it tells a reader something
     true rather than showing them a stock photograph. Every record has a type and
     a year, so a tile is never empty. */

  var TYPE_HUE = {
    "Report": "green", "Initiative / Finance Model": "green", "Tool / Resource Hub": "green",
    "Academic Paper": "blue", "Conference Paper": "blue", "Policy Brief": "blue",
    "News Article / Blog Post": "gold", "Podcast": "gold",
    "Case Study / Deal Profile": "red", "Regulatory / Legislative Document": "red", "Book": "red"
  };
  var TYPE_SHORT = {
    "Report": "Report", "News Article / Blog Post": "News", "Academic Paper": "Paper",
    "Case Study / Deal Profile": "Case", "Podcast": "Podcast",
    "Initiative / Finance Model": "Model", "Policy Brief": "Policy",
    "Regulatory / Legislative Document": "Regulation", "Book": "Book",
    "Conference Paper": "Conference", "Tool / Resource Hub": "Tool"
  };

  function drawTile(rec, t, small) {
    var type = rec.resource_type || "";
    t.appendChild(el("span", "t-type", small ? (TYPE_SHORT[type] || type) : (type || "Record")));
    t.appendChild(el("span", "t-year", rec.year ? String(rec.year) : ""));
  }

  function thumbFor(rec, small) {
    var type = rec.resource_type || "";
    var hue = TYPE_HUE[type] || "green";
    var t = el("span", "thumb hue-" + hue + (small ? " thumb-sm" : " thumb-lg"));
    t.setAttribute("aria-hidden", "true");

    var entry = THUMBS && THUMBS.records ? THUMBS.records[String(rec.nnn)] : null;
    if (entry && entry.file) {
      /* The image can be absent even when the manifest lists it, because the renders
         are gitignored and reach a host through the deploy rather than a commit. So
         a failed load is a normal state, not an error: the tile is drawn instead,
         and a site published without thumbs/ simply looks like it did before. */
      var img = document.createElement("img");
      img.src = entry.file;
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.addEventListener("error", function () {
        img.remove();
        t.classList.remove("thumb-img");
        drawTile(rec, t, small);
      });
      t.classList.add("thumb-img");
      t.appendChild(img);
      return t;
    }

    drawTile(rec, t, small);
    return t;
  }

  /* ── the intro, curator prose over computed numbers ──────────────────── */

  /* Numbers are never stored in editorial.json, they are written as {tokens} and
     filled here from the payload, so the copy cannot go stale against the corpus
     the way a sentence with a number typed into it would. An unknown token is left
     on the page exactly as written, so a typo is visible rather than silently
     swallowed. */
  function exportDate(month) {
    var when = DATA.generated_utc ? new Date(DATA.generated_utc) : null;
    if (!when || isNaN(when)) return "";
    return when.toLocaleDateString(undefined, { year: "numeric", month: month, day: "numeric" });
  }

  function fillTokens(text) {
    if (!text) return "";
    var c = DATA.counts || {};
    var total = c.records || DATA.records.length;
    var yearMax = c.year_max || 0;
    var from = yearMax ? yearMax - 2 : 0;
    var recent = DATA.records.filter(function (r) { return r.year && r.year >= from; }).length;
    var map = {
      records: total,
      yearMin: c.year_min || "",
      yearMax: yearMax || "",
      themes: (DATA.facets.theme || []).length,
      sourceTypes: (DATA.facets.resource_type || []).length,
      organizations: (DATA.facets.institution || []).length,
      recentFrom: from,
      recentShare: total ? Math.round(recent * 100 / total) + " per cent" : "",
      updated: exportDate("long")
    };
    return String(text).replace(/\{(\w+)\}/g, function (whole, key) {
      return Object.prototype.hasOwnProperty.call(map, key) ? String(map[key]) : whole;
    });
  }

  function renderIntro() {
    var intro = (ED && ED.intro) || null;
    if (!intro) { $("about").hidden = true; return; }

    $("intro-lede").textContent = fillTokens(intro.lede);

    var beta = $("beta-note");
    if (intro.beta) { beta.hidden = false; beta.textContent = fillTokens(intro.beta); }
    else { beta.hidden = true; }

    var host = $("about-blocks");
    host.textContent = "";
    (intro.blocks || []).forEach(function (b) {
      var d = el("div", "about-block");
      d.appendChild(el("h3", null, fillTokens(b.heading)));
      d.appendChild(el("p", null, fillTokens(b.body)));
      host.appendChild(d);
    });

    var crit = intro.criteria;
    if (crit && (crit.items || []).length) {
      $("criteria").hidden = false;
      $("criteria-heading").textContent = fillTokens(crit.heading);
      $("criteria-lede").textContent = fillTokens(crit.lede);
      var list = $("criteria-list");
      list.textContent = "";
      crit.items.forEach(function (it) {
        var li = el("li");
        li.appendChild(el("span", "criteria-term", fillTokens(it.term)));
        li.appendChild(el("span", "criteria-gloss", fillTokens(it.gloss)));
        list.appendChild(li);
      });
    } else {
      $("criteria").hidden = true;
    }

    if (intro.updates && intro.updates.body) {
      $("updates").hidden = false;
      $("updates-heading").textContent = fillTokens(intro.updates.heading);
      $("updates-body").textContent = fillTokens(intro.updates.body);
    } else {
      $("updates").hidden = true;
    }

    $("about").hidden = !(intro.blocks || []).length && !crit && !intro.updates;
  }

  /* ── landing sections ────────────────────────────────────────────────── */

  function byNnn(nnn) {
    for (var i = 0; i < DATA.records.length; i++) {
      if (String(DATA.records[i].nnn) === String(nnn)) return DATA.records[i];
    }
    return null;
  }

  function clearAll() {
    FACETS.forEach(function (f) { state.selected[f.param].clear(); });
    yearRange.from = yearRange.to = null;
    state.q = ""; $("q").value = ""; $("clear").hidden = true;
    state.sort = "newest"; state.shown = PAGE; state.open = null;
  }

  /* Everything drawn on the Overview counts the WHOLE collection, so what it opens is
     the whole answer too: a filter left over from Browse is dropped first, or the tile
     that says 111 would open a list of nine. */
  function browseOnly(param, value) {
    clearAll();
    state.selected[param].add(value);
    go("browse");
  }

  function openRecord(nnn) {
    clearAll();
    state.open = String(nnn);
    scrollToOpen = true;
    go("browse");
  }

  function byDateDesc(a, b) {
    return String(b.date || b.year + "-00-00").localeCompare(String(a.date || a.year + "-00-00"));
  }

  /* As many whole sentences of a summary as fit in `max` characters, and always one. */
  function opening(text, max) {
    var out = "", re = /[^\s][\s\S]*?[a-z0-9%)]\.(?=\s+[A-Z]|\s*$)/g, m;
    while ((m = re.exec(text || "")) && (!out || out.length + m[0].length < max)) out += (out ? " " : "") + m[0];
    return out || text || "";
  }

  /* The newest published is the lead story, drawn large with the opening of its summary. */
  function renderFeeds() {
    var newest = DATA.records.filter(function (r) { return r.date || r.year; }).sort(byDateDesc);
    var host = $("feed-new");
    host.textContent = "";
    newest.slice(0, 4).forEach(function (r, i) {
      var item = el("button", "feed-item" + (i ? "" : " lead"));
      item.type = "button";
      item.appendChild(thumbFor(r, true));
      var txt = el("span", "feed-text");
      txt.appendChild(el("span", "feed-title", r.title));
      // WHO A RECORD IS BY IS `authors`, AND THERE IS ONE RULE FOR IT.
      // This tile read `institutions[0]` until 2026-10-05, which is the first entry of
      // `Organization(s)`: every organization NAMED IN THE CONTENT, in no meaningful
      // order. CLAUDE.md says in as many words that the field does not answer who
      // published a record, and the numbers agree. Measured over the 670 published
      // records that day, it disagreed with `authors` on 424 and matched on 78, and
      // six of the eight tiles then on the landing page named the wrong party: an
      // Epicenter newsletter was bylined `NOAA Climate Prediction Center` because the
      // article's first paragraph cites a NOAA forecast. The card in Browse all had
      // been right the whole time, so the two surfaces disagreed about the same record.
      // A record with no `authors` now shows its date alone, which is what the card
      // does. That is 166 of 670, and a bare tile is better than a confident wrong name.
      txt.appendChild(el("span", "feed-meta", bylineBits(r).join(" · ")));
      if (!i && r.summary) txt.appendChild(el("span", "feed-sum", opening(r.summary, 420)));
      item.appendChild(txt);
      item.addEventListener("click", function () { openRecord(r.nnn); });
      host.appendChild(item);
    });
  }

  /* ── the band ────────────────────────────────────────────────────────── */

  function plural(n) { return n.toLocaleString() + (n === 1 ? " record" : " records"); }

  function renderBand() {
    var band = (ED && ED.band) || {};
    $("band-heading").textContent = fillTokens(band.heading) || "Search the repository.";
    $("band-line").textContent = fillTokens(band.line);
    $("band-line").hidden = !band.line;

    var c = DATA.counts || {};
    var cases = DATA.records.filter(function (r) { return r.resource_type === "Case Study / Deal Profile"; }).length;
    var free = DATA.records.filter(function (r) { return r.access === "source" || r.access === "mirror"; }).length;
    var host = $("band-stats");
    host.textContent = "";
    [[(c.records || DATA.records.length).toLocaleString(), "records"],
     [cases.toLocaleString(), "case studies and deals"],
     [free.toLocaleString(), "free to read"]].forEach(function (r) {
      var d = el("div");
      d.appendChild(el("dt", null, r[1]));
      d.appendChild(el("dd", null, r[0]));
      host.appendChild(d);
    });
  }

  /* ── at a glance: the themes, built from their records ────────────────── */

  function tally(key) {
    var t = {};
    DATA.records.forEach(function (r) {
      valuesOf(r, key).forEach(function (v) { t[v] = (t[v] || 0) + 1; });
    });
    return t;
  }

  /* One line under a chart or map that names what the pointer or the keyboard is on.
     A tile four characters wide cannot carry its own name, and a native tooltip never
     shows for a keyboard or a finger. */
  function readout(host, resting) {
    var p = el("p", "readout", resting);
    host.appendChild(p);
    return function (node, text) {
      function on() { p.textContent = text; p.classList.add("live"); }
      function off() { p.textContent = resting; p.classList.remove("live"); }
      node.addEventListener("mouseenter", on); node.addEventListener("focus", on);
      node.addEventListener("mouseleave", off); node.addEventListener("blur", off);
    };
  }

  /* Where each finance theme sits: a plain name for its bubble, the bar
     marking the line break, then its place in the wide
     layout and in the tall one a phone gets. Placed by hand, because a layout worked out
     from the data would move every bubble at each export. A theme missing from here is not
     drawn; scripts/tests/test_glance_themes.py fails when the data has one. */
  var GLANCE = {
    "Insurance / Risk Transfer": ["Insurance and|risk transfer", 254, 164, 180, 118],
    "State / Local / Community Resilience Finance": ["State, local and|community finance", 158, 300, 66, 320],
    "Infrastructure & Real Estate Resilience": ["Infrastructure|and real estate", 282, 318, 184, 272],
    "Capital Markets / Credit / Risk Pricing": ["Capital markets|and credit", 392, 212, 292, 292],
    "Climate Risk Data / Models / Analytics": ["Climate risk data|and models", 400, 348, 296, 436],
    "Adaptation Finance Flows & Capital Mobilization": ["Adaptation|finance flows", 142, 60, 62, 50],
    "Policy / Regulation / Supervision": ["Policy and|regulation", 334, 58, 298, 48],
    "Resilience Returns & the Economic Case": ["Economic case|for resilience", 250, 452, 180, 410],
    "Blended / Catalytic / Outcomes-Based Finance": ["Blended and|catalytic finance", 58, 166, 58, 186],
    "Nature-Based Solutions & Natural Capital": ["Nature-based|solutions", 56, 290, 58, 452],
    "Disclosure / Metrics / Taxonomies": ["Disclosure|and metrics", 462, 100, 300, 172],
    "Federal Resilience Policy & Funding": ["Federal policy|and funding", 66, 424, 170, 526]
  };
  function themeName(k) { return GLANCE[k][0].replace("|", " "); }
  var KIND_WORDS = {
    "Report": ["report", "reports"], "Academic Paper": ["academic paper", "academic papers"],
    "News Article / Blog Post": ["news article or blog post", "news articles or blog posts"],
    "Case Study / Deal Profile": ["case study or deal profile", "case studies or deal profiles"]
  };
  var LINKS = 22, GOLDEN = Math.PI * (3 - Math.sqrt(5));
  var glancePick = null, glanceTall = null;

  /* The four commonest kinds, each in the colour its drawn tile wears. Two of them may
     share a tile colour, so a kind whose colour is taken steps to the next unused one. */
  function commonKinds() {
    var t = tally("resource_type"), used = {}, order = ["green", "gold", "blue", "red"];
    return Object.keys(t).sort(function (a, b) { return t[b] - t[a]; }).slice(0, 4).map(function (name) {
      var h = TYPE_HUE[name] || "green";
      if (used[h]) h = order.filter(function (x) { return !used[x]; })[0];
      used[h] = true;
      return { name: name, n: t[name], hue: h };
    });
  }

  /* The bubbles drift slowly and make way for the pointer (curator, 2026-12-30: "calming").
     Each follows a TARGET, its home plus a drift plus a push from the pointer, through a
     damped spring: the pointer moves the target and never the bubble, so nothing can jump.
     Bubbles that would run into each other, or over a name, ease apart. Nothing moves for a
     reader who asked their device for less motion, or who pauses it, or off the screen. */
  var FLOAT = { drift: 7, push: 42, reach: 130, wake: 0.09, cap: 36, k: 5, c: 4.6, bump: 26 };
  var floatPaused = false, stopFloat = null;

  function floatBubbles(svg, balls, ties, pause) {
    var calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    // The pointer as the bubbles feel it: smoothed, and fading in and out.
    var at = { x: 0, y: 0, vx: 0, vy: 0, toX: 0, toY: 0, on: 0, want: 0 };
    var clock = 0, last = 0, raf = 0, seen = false, pairs = [];
    balls.forEach(function (b, i) {
      b.x = b.hx; b.y = b.hy; b.vx = b.vy = b.hold = 0;
      b.phase = i * 2.4; b.wx = 0.42 + 0.05 * (i % 5); b.wy = 0.34 + 0.06 * (i % 4);
      b.discs = [[0, b.r], [b.r + 24, 19]];     // the bubble, and the name under it
    });
    balls.forEach(function (a, i) {
      balls.slice(i + 1).forEach(function (b) {
        a.discs.forEach(function (d) {
          b.discs.forEach(function (e) {
            pairs.push({ a: a, b: b, da: d[0], db: e[0],
              min: Math.min(Math.hypot(b.hx - a.hx, b.hy + e[0] - a.hy - d[0]), d[1] + e[1] + 5) });
          });
        });
      });
    });

    function step(dt) {
      function toward(rate) { return 1 - Math.exp(-dt * rate); }
      var F = FLOAT, ox = at.x, oy = at.y;
      clock += dt;
      at.on += (at.want - at.on) * toward(at.want ? 3.5 : 1.6);
      at.x += (at.toX - at.x) * toward(9); at.y += (at.toY - at.y) * toward(9);
      at.vx += ((at.x - ox) / dt - at.vx) * toward(5); at.vy += ((at.y - oy) / dt - at.vy) * toward(5);
      var speed = Math.hypot(at.vx, at.vy), wake = F.wake * Math.min(1, 420 / (speed || 1));
      balls.forEach(function (b) {
        var dx = b.x - at.x, dy = b.y - at.y, d = Math.hypot(dx, dy) || 1, f;
        // Strongest at the rim, fading outside it, and to nothing at the centre.
        f = d > b.r ? Math.pow(Math.max(0, 1 - (d - b.r) / F.reach), 2) : Math.pow(d / b.r, 3);
        // A pointer that slows down over a bubble, or over the place it was pushed from,
        // wants that bubble: it comes back, so it can always be chosen.
        var over = Math.min(d, Math.hypot(b.hx - at.x, b.hy - at.y)) < b.r;
        b.hold += ((over ? Math.exp(-speed * speed / 3600) : 0) - b.hold) * toward(3);
        f *= at.on * (1 - b.hold);
        var px = (dx / d * F.push + at.vx * wake) * f, py = (dy / d * F.push + at.vy * wake) * f;
        var far = Math.hypot(px, py) || 1, keep = F.cap * Math.tanh(far / F.cap) / far;
        b.ax = F.k * (b.hx + F.drift * Math.sin(clock * b.wx + b.phase) + px * keep - b.x) - F.c * b.vx;
        b.ay = F.k * (b.hy + F.drift * Math.cos(clock * b.wy + b.phase * 1.7) + py * keep - b.y) - F.c * b.vy;
      });
      pairs.forEach(function (p) {
        var a = p.a, b = p.b, dx = b.x - a.x, dy = b.y + p.db - a.y - p.da, d = Math.hypot(dx, dy) || 1;
        if (d >= p.min) return;
        var q = 2 * F.bump * (p.min - d) / d / (a.r * a.r + b.r * b.r), qa = q * b.r * b.r, qb = q * a.r * a.r;
        a.ax -= dx * qa; a.ay -= dy * qa; b.ax += dx * qb; b.ay += dy * qb;   // the small one gives way
      });
      balls.forEach(function (b) {
        b.vx += b.ax * dt; b.vy += b.ay * dt; b.x += b.vx * dt; b.y += b.vy * dt;
      });
    }

    function frame(now) {
      raf = 0;
      if (!moving()) return;
      var left = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      while (left > 0.0005) { var dt = Math.min(1 / 90, left); step(dt); left -= dt; }
      balls.forEach(function (b) {
        b.node.setAttribute("transform", "translate(" + (b.x - b.hx).toFixed(2) + " " + (b.y - b.hy).toFixed(2) + ")");
      });
      ties.forEach(function (t) { t.node.setAttribute("d", linkPath([t.a.x, t.a.y], [t.b.x, t.b.y])); });
      raf = requestAnimationFrame(frame);
    }
    function moving() { return seen && !floatPaused && !calm.matches; }
    function go() {
      pause.hidden = calm.matches;
      pause.textContent = floatPaused ? "Let the bubbles move" : "Pause the movement";
      if (moving() && !raf) { last = 0; raf = requestAnimationFrame(frame); }
    }

    svg.addEventListener("pointermove", function (e) {
      var m = svg.getScreenCTM();
      if (!m) return;
      at.toX = (e.clientX - m.e) / m.a; at.toY = (e.clientY - m.f) / m.d; at.want = 1;
      if (at.on < 0.02) { at.x = at.toX; at.y = at.toY; at.vx = at.vy = 0; }
    });
    ["pointerleave", "pointercancel"].forEach(function (n) {
      svg.addEventListener(n, function () { at.want = 0; });
    });
    pause.addEventListener("click", function () { floatPaused = !floatPaused; go(); });
    calm.addEventListener("change", go);
    var eye = new IntersectionObserver(function (es) { seen = es[es.length - 1].isIntersecting; go(); });
    eye.observe(svg);
    go();
    return function () { cancelAnimationFrame(raf); eye.disconnect(); calm.removeEventListener("change", go); };
  }

  function linkPath(f, g) {
    var dx = g[0] - f[0], dy = g[1] - f[1];
    return "M" + f[0].toFixed(1) + " " + f[1].toFixed(1) + "Q" + ((f[0] + g[0]) / 2 - dy * 0.12).toFixed(1) + " " +
      ((f[1] + g[1]) / 2 + dx * 0.12).toFixed(1) + " " + g[0].toFixed(1) + " " + g[1].toFixed(1);
  }

  /* The finance themes as a network. A bubble is built from its records, one dot each,
     coloured by kind of source; a line joins two themes that share records. It says that
     documents carry both tags and nothing about how the themes relate (D140, D165). */
  function renderGlance() {
    var host = $("glance"), width = host.clientWidth;
    if (!width) return;                         // another tab is showing
    if (stopFloat) stopFloat();
    stopFloat = null;
    var tall = glanceTall = width < 440, ns = "http://www.w3.org/2000/svg";
    host.textContent = "";
    var kinds = commonKinds(), t = tally("themes");
    var names = Object.keys(t).filter(function (k) { return GLANCE[k]; })
      .sort(function (a, b) { return t[b] - t[a]; });
    if (!names.length) return;
    function make(tag, attrs, parent, text) {
      var n = document.createElementNS(ns, tag);
      Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
      if (text != null) n.textContent = text;
      parent.appendChild(n);
      return n;
    }

    var mix = {}, shared = {};
    names.forEach(function (k) { mix[k] = kinds.map(function () { return 0; }).concat(0); });
    DATA.records.forEach(function (r) {
      var at = kinds.map(function (k) { return k.name; }).indexOf(r.resource_type);
      var has = names.filter(function (k) { return valuesOf(r, "themes").indexOf(k) >= 0; });
      has.forEach(function (k, i) {
        mix[k][at < 0 ? kinds.length : at]++;
        has.slice(i + 1).forEach(function (o) {
          var id = names.indexOf(k) + "," + names.indexOf(o);
          shared[id] = (shared[id] || 0) + 1;
        });
      });
    });
    var pairs = Object.keys(shared).map(function (id) {
      var e = id.split(",");
      return { a: names[e[0]], b: names[e[1]], n: shared[id] };
    }).sort(function (x, y) { return y.n - x.n; });
    // The strongest links, and for a theme with none of those, its own strongest.
    var links = pairs.slice(0, LINKS);
    names.forEach(function (k) {
      function of(p) { return p.a === k || p.b === k; }
      if (!links.some(of)) links = links.concat(pairs.filter(of).slice(0, 1));
    });

    var svg = make("svg", { "class": "glance", viewBox: tall ? "0 8 360 584" : "0 16 520 512",
                            role: "group", "aria-label": "Finance themes and the kinds of source in each" }, host);
    // The largest bubble keeps its size as the collection grows, so the places above hold.
    var gap = 50.3 / Math.sqrt(t[names[0]]);
    function at(k) { return GLANCE[k].slice(tall ? 3 : 1, tall ? 5 : 3); }
    var lines = links.map(function (p) {
      return make("path", { "class": "gl-link", "stroke-width": (3.6 * p.n / links[0].n).toFixed(1),
        d: linkPath(at(p.a), at(p.b)) }, svg);
    });

    var bubbles = names.map(function (k) {
      var c = at(k), n = t[k], r = gap * Math.sqrt(n), pts = [], used = 0;
      var g = make("g", { "class": "gl-theme", tabindex: 0, role: "button" }, svg);
      g.setAttribute("aria-label", themeName(k) + ", " + plural(n));
      make("circle", { "class": "gl-back", cx: c[0], cy: c[1], r: r + 1.5 }, g);
      for (var i = 0; i < n; i++) {
        var a = i * GOLDEN % (2 * Math.PI), q = gap * Math.sqrt(i + 0.5);
        pts.push([a, c[0] + q * Math.sin(a), c[1] - q * Math.cos(a)]);
      }
      pts.sort(function (x, y) { return x[0] - y[0]; });   // clockwise from the top, a wedge a kind
      mix[k].forEach(function (m, i) {
        if (!m) return;
        make("path", { "class": "gl-dots hue-" + (kinds[i] ? kinds[i].hue : "rest"),
          "stroke-width": (gap * 1.45).toFixed(2),
          d: pts.slice(used, used + m).map(function (p) { return "M" + p[1].toFixed(1) + " " + p[2].toFixed(1) + "h0"; }).join("") }, g);
        used += m;
      });
      make("circle", { "class": "gl-ring", cx: c[0], cy: c[1], r: r + 5.5 }, g);
      GLANCE[k][0].split("|").forEach(function (part, i) {
        make("text", { x: c[0], y: c[1] + r + 18 + 15 * i, "text-anchor": "middle" }, g, part);
      });
      g.addEventListener("click", function () { pick(glancePick === k ? null : k); });
      g.addEventListener("keydown", function (e) {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        pick(glancePick === k ? null : k);
      });
      return g;
    });

    var pause = el("button", "text-link gl-pause");
    pause.type = "button";
    host.appendChild(pause);
    var balls = names.map(function (k, i) {
      return { node: bubbles[i], hx: at(k)[0], hy: at(k)[1], r: gap * Math.sqrt(t[k]) };
    });
    stopFloat = floatBubbles(svg, balls, links.map(function (p, i) {
      return { node: lines[i], a: balls[names.indexOf(p.a)], b: balls[names.indexOf(p.b)] };
    }), pause);

    var key = el("div", "mix-key");
    kinds.forEach(function (k) {
      var b = el("button", "mix-item hue-" + k.hue);
      b.type = "button";
      b.appendChild(el("i"));
      b.appendChild(el("span", null, k.name));
      b.appendChild(el("b", null, k.n.toLocaleString()));
      b.addEventListener("click", function () { browseOnly("type", k.name); });
      key.appendChild(b);
    });
    var rest = DATA.records.length - kinds.reduce(function (s, k) { return s + k.n; }, 0);
    if (rest) {
      var o = el("span", "mix-item hue-rest");
      o.appendChild(el("i"));
      o.appendChild(el("span", null, "Other kinds"));
      o.appendChild(el("b", null, rest.toLocaleString()));
      key.appendChild(o);
    }
    host.appendChild(key);
    var say = el("div", "gl-say"), line = el("p"), open = el("button", "text-link");
    line.setAttribute("aria-live", "polite");
    open.type = "button";
    open.addEventListener("click", function () { browseOnly("theme", glancePick); });
    say.appendChild(line); say.appendChild(open);
    host.appendChild(say);

    function pick(k) {
      glancePick = k;
      var near = links.filter(function (p) { return p.a === k || p.b === k; });
      svg.classList.toggle("dim", !!k);
      lines.forEach(function (l, i) { l.classList.toggle("on", near.indexOf(links[i]) >= 0); });
      bubbles.forEach(function (g, i) {
        var me = names[i];
        g.classList.toggle("cur", me === k);
        g.classList.toggle("on", me === k || near.some(function (p) { return p.a === me || p.b === me; }));
        g.setAttribute("aria-pressed", me === k ? "true" : "false");
      });
      open.hidden = !k;
      if (!k) {
        line.textContent = "One dot is one record, in every theme it carries. Lines join the themes that share the most records. Choose a theme to see its mix.";
        return;
      }
      var parts = kinds.map(function (d, i) {
        var m = mix[k][i], w = KIND_WORDS[d.name];
        return { n: m, text: m + " " + (w ? w[m === 1 ? 0 : 1] : d.name) };
      }).filter(function (d) { return d.n; }).sort(function (a, b) { return b.n - a.n; })
        .map(function (d) { return d.text; });
      if (mix[k][kinds.length]) parts.push(mix[k][kinds.length] + " of other kinds");
      line.textContent = themeName(k) + ": " + parts.join(", ") + ".";
      open.textContent = "See " + (t[k] === 1 ? "this record" : "these " + plural(t[k])) + " \u2192";
    }
    pick(names.indexOf(glancePick) >= 0 ? glancePick : null);
  }

  /* ── the numbers inside ──────────────────────────────────────────────────
     Curator picks from editorial.json (S157). An item is shown only while its record
     is published AND its number still stands in that record's own published text, so a
     correction upstream takes the figure off this page without anyone remembering to.
     Whether a figure is held in the evidence review queue cannot be known here;
     scripts/check_highlights.py fails the standing checks on that. */
  var SET = 5, highlightSet = null;

  function liveHighlights() {
    return ((ED && ED.highlights && ED.highlights.items) || []).filter(function (it) {
      var r = byNnn(it.nnn);
      if (!r || !it.figure || !it.match) return false;
      var text = [r.title, r.summary].concat(r.insights || []).join(" ");
      return new RegExp("(^|[^\\d.,])" + esc(it.match) + "(?![\\d]|[.,]\\d)").test(text);
    });
  }

  function shortDate(rec) {
    var p = String(rec.date || rec.year || "").split("-");
    // The first of January is how a year-only date is stored, so it prints as a year.
    if (p.length < 2 || (p[1] === "01" && p[2] === "01")) return p[0];
    return fmtDate(p[0] + "-" + p[1]);
  }

  function renderHighlights() {
    var items = liveHighlights(), h = (ED && ED.highlights) || {};
    $("highlights").hidden = items.length < SET;
    if (items.length < SET) return;
    var sets = Math.floor(items.length / SET);
    // A new five each week, without anybody having to publish.
    if (highlightSet === null) highlightSet = Math.floor(Date.now() / 604800000);
    var start = (highlightSet % sets) * SET;
    $("highlights-heading").textContent = fillTokens(h.heading);
    $("highlights-lede").textContent = fillTokens(h.lede);
    $("highlights-more").hidden = sets < 2;
    var host = $("highlights-grid");
    host.textContent = "";
    items.slice(start, start + SET).forEach(function (it, i) {
      var r = byNnn(it.nnn);
      var c = el("button", "figure" + (i ? "" : " lead"));
      c.type = "button";
      if (it.kind) c.appendChild(el("span", "fig-k", it.kind));
      c.appendChild(el("span", "fig-n", it.figure));
      c.appendChild(el("span", "fig-t", it.text));
      c.appendChild(el("span", "fig-s", [r.publisher || r.authors, shortDate(r)].filter(Boolean).join(" · ")));
      c.addEventListener("click", function () { openRecord(r.nnn); });
      host.appendChild(c);
    });
  }

  /* ── the maps ────────────────────────────────────────────────────────────
     Two tile maps in one vocabulary, drawn from what is below and nothing fetched, so
     they work in the offline bundle too. A state is one tile whatever its area, since
     the subject is records and not land. The world is a grid of tiles five degrees by
     four: which cells are land was sampled from a public relief raster (ETOPO), and
     the letter says which of the collection's own region tags the cell belongs to.
     Greenland is drawn with North America. A few
     islands smaller than a cell are placed by hand or they would not show at all. */
  var WORLD = [
    "...........NNNN.NNNN....NNNNNNNN.....................AAAAAAA....A.......",
    "...NNNN..NNNNNNNNNNNNN...NNNNNN.........EE....EEEAAAAAAAAAAAAAAAAAAAAA.A",
    "AA.NNNNNNNNNNNNNNNNN.NN..NNNN...N......EEEEEEEEEEAAAAAAAAAAAAAAAAAAAAAAA",
    "...NNNNNNNNNNNNNNN..NN....NN.........EEEEEEEEEEEEAAAAAAAAAAAAAAAAAAAAAAA",
    "...NNN...NNNNNNNNN..NNNN.............EEEEEEEEEEEAAAAAAAAAAAAAAAAA...A...",
    "..........NNNNNNNNNNNNNNN.........EE.EEEEEEEEEEEAAAAAAAAAAAAAAAAA..A....",
    "...........NNNNNNNNNNNNNN..........EEEEEEEEEEEAAAAAAAAAAAAAAAAAAA.......",
    "...........NNNNNNNNNNNNN...........EEEEEEEEEEEAAAAAAAAAAAAAAAAAA........",
    "...........NNNNNNNNNNN.............EE..EEE..AAAAAAAAAAAAAAAAAA..........",
    "...........NNNNNNNNNN.............EE.....AAAAAAAAAAAAAAAAAAAAA..........",
    "............NNNNNNNNN..............FFF.....AAAAAAAAAAAAAAAAA.A..........",
    ".............NNNNNNN..............FFFFFFFFFAAAAAAAAAAAAAAAAAA...........",
    "..............NNN..N.............FFFFFFFFFFAAAAAAAAAAAAAAAAA............",
    "....N..........NN...N............FFFFFFFFFF.AAAA..AAAAAAAAAA............",
    "................NNN.NNN..........FFFFFFFFFFFAAA....AA..AAA..............",
    "..................N....N.........FFFFFFFFFFFAA.....A...AAA..............",
    ".....................SSS.........FFFFFFFFFFFFF.....A....AA..............",
    "....................SSSSS.........FFFFFFFFFFFF..........................",
    "....................SSSSSS............FFFFFFF...........A.AA............",
    "....................SSSSSSS...........FFFFFFF...........AAAA............",
    "....................SSSSSSSSS.........FFFFFF.............AA....OO.......",
    "....................SSSSSSSSS..........FFFFF....................O.......",
    ".....................SSSSSSS...........FFFFF..................OOO.......",
    "......................SSSSSS..........FFFFFF.F..............OOOOO.......",
    "......................SSSSSS...........FFFF..F.............OOOOOOO......",
    "......................SSSSS............FFFF................OOOOOOOO.....",
    "......................SSSS.............FFF.................OOOOOOOO.....",
    "......................SSSS..............F..................OO..OOO......",
    ".....................SSSS.......................................OO.....O",
    ".....................SSS..............................................O.",
    ".....................SS...............................................O.",
    ".....................SS.................................................",
    ".....................SS................................................."
  ];
  var REGION = { N: "North America", S: "South America", E: "Europe", F: "Africa", A: "Asia", O: "Oceania" };

  // Where each name sits, in the drawing's own units: over the land where the land is wide
  // and dark enough to carry white letters, and otherwise in the sea beside it.
  var REGION_LABEL = {
    "North America": [160, 72, "middle"], "Europe": [432, 62, "middle"], "Asia": [560, 62, "middle"],
    "Africa": [402, 160, "middle"], "South America": [192, 222, "end"],
    "Oceania": [615, 303, "middle"]
  };

  var US_TILES = [
    "AK .. .. .. .. .. .. .. .. .. ME", ".. .. .. .. .. .. .. .. .. VT NH",
    "WA ID MT ND MN IL WI MI NY RI MA", "OR NV WY SD IA IN OH PA NJ CT ..",
    "CA UT CO NE MO KY WV VA MD DE ..", ".. AZ NM KS AR TN NC SC DC .. ..",
    ".. .. .. OK LA MS AL GA .. .. ..", "HI .. .. TX .. .. .. .. FL PR VI"
  ];
  var STATE = {
    AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado",
    CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia",
    HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas",
    KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts",
    MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
    NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico",
    NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma",
    OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina",
    SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia",
    WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
    PR: "Puerto Rico", VI: "U.S. Virgin Islands"
  };
  // Other spellings US_SUB accepts for the same place.
  var STATE_ALSO = { NY: ["New York State"], DC: ["Washington DC"], VI: ["US Virgin Islands"] };

  var STEPS = [1, 10, 25, 50, 100];
  function step(n) {
    var s = 0;
    STEPS.forEach(function (from, i) { if (n >= from) s = i + 1; });
    return s;
  }

  function usCount() {
    return DATA.records.filter(function (r) { return (r.geographies || []).some(isUsPlace); }).length;
  }

  function renderWorld() {
    var host = $("map-world"), t = tally("geographies");
    // What choosing North America returns: its own tag, the US or any state.
    t["North America"] = DATA.records.filter(function (r) { return (r.geographies || []).some(inNorthAmerica); }).length;
    host.textContent = "";
    host.appendChild(el("h3", null, "Around the world"));
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 720 330");
    svg.setAttribute("class", "world");
    svg.setAttribute("aria-hidden", "true");     // the buttons below say the same, in words
    var paths = {};
    WORLD.forEach(function (row, y) {
      for (var x = 0; x < row.length; x++) {
        var k = row.charAt(x);
        if (k === ".") continue;
        paths[k] = (paths[k] || "") + "M" + (x * 10 + 0.8) + " " + (y * 10 + 0.8) + "h8.4v8.4h-8.4z";
      }
    });
    host.appendChild(svg);
    var say = readout(host, "The stronger the shade, the more records.");
    var list = el("div", "regions");
    host.appendChild(list);

    var shapes = {};
    Object.keys(paths).forEach(function (k) {
      var p = document.createElementNS(ns, "path");
      var name = REGION[k], n = name ? t[name] || 0 : 0;
      p.setAttribute("d", paths[k]);
      p.setAttribute("class", "land m" + step(n));
      if (n) {
        shapes[name] = p;
        p.classList.add("go");
        say(p, name + ": " + plural(n));
        p.addEventListener("click", function () { browseOnly("geo", name); });
      }
      svg.appendChild(p);
    });

    Object.keys(shapes).forEach(function (name) {
      var at = REGION_LABEL[name], s = step(t[name]);
      if (!at) return;
      var over = at[2] === "middle" && name !== "Oceania" && s >= 4;
      var l = document.createElementNS(ns, "text");
      l.setAttribute("x", at[0]); l.setAttribute("y", at[1]); l.setAttribute("text-anchor", at[2]);
      l.setAttribute("class", over ? "over m" + s : "");
      l.textContent = name;
      svg.appendChild(l);
    });

    Object.keys(t).filter(function (g) { return !isUsPlace(g); })
      .sort(function (a, b) { return t[b] - t[a]; })
      .forEach(function (name) {
        var b = el("button", "region");
        b.type = "button";
        // No swatch: the counts say it, and several regions share a shade.
        b.appendChild(el("span", null, name));
        b.appendChild(el("b", null, t[name].toLocaleString()));
        b.addEventListener("click", function () { browseOnly("geo", name); });
        if (shapes[name]) {
          [b, shapes[name]].forEach(function (n) {
            n.addEventListener("mouseenter", function () { shapes[name].classList.add("on"); b.classList.add("on"); });
            n.addEventListener("mouseleave", function () { shapes[name].classList.remove("on"); b.classList.remove("on"); });
          });
        }
        list.appendChild(b);
      });
  }

  function renderUs() {
    var host = $("map-us"), t = tally("geographies"), drawn = {};
    host.textContent = "";
    // Counted as Browse counts it: a record tagged only with a state is a US record too.
    var us = DATA.records.filter(function (r) {
      return valuesOf(r, "geographies").some(function (v) { return v === "US" || isUsPlace(String(v)); });
    }).length;
    $("open-us").textContent = "All " + plural(us) + " on the United States \u2192";
    var grid = el("div", "tiles");
    host.appendChild(grid);
    var say = readout(host, "States without a number have no records of their own yet.");
    US_TILES.forEach(function (row, y) {
      row.split(" ").forEach(function (code, x) {
        if (code === "..") return;
        var name = STATE[code], names = [name].concat(STATE_ALSO[code] || []);
        // The spelling the records use; two in use at once would need a retag, not a sum.
        var tag = names.filter(function (v) { return t[v]; })[0] || name;
        var n = t[tag] || 0;
        names.forEach(function (v) { drawn[v] = true; });
        var c = el(n ? "button" : "span", "tile m" + step(n));
        c.style.gridArea = (y + 1) + " / " + (x + 1);
        c.appendChild(el("abbr", null, code));
        if (n) {
          c.type = "button";
          c.appendChild(el("b", null, n));
          c.setAttribute("aria-label", name + ", " + plural(n));
          c.addEventListener("click", function () { browseOnly("geo", tag); });
        } else {
          c.setAttribute("aria-hidden", "true");
        }
        say(c, name + ": " + (n ? plural(n) : "no records yet"));
        grid.appendChild(c);
      });
    });
    var foot = el("div", "regions");
    // A US place in the data with no tile (Guam, say) is listed rather than lost.
    Object.keys(t).forEach(function (name) {
      if (!US_SUB.has(name) || drawn[name]) return;
      var b = el("button", "region");
      b.type = "button";
      b.appendChild(el("span", null, name));
      b.appendChild(el("b", null, t[name].toLocaleString()));
      b.addEventListener("click", function () { browseOnly("geo", name); });
      foot.appendChild(b);
    });
    if (foot.childNodes.length) host.appendChild(foot);
  }

  function renderMaps() {
    // The world map is off the page until the region tags are relabelled (curator,
    // 2026-12-30). It is drawn again wherever index.html has a #map-world for it.
    if ($("map-world")) renderWorld();
    renderUs();
  }

  window.addEventListener("resize", function () {
    if (!DATA || state.view !== "start") return;
    if ($("glance").clientWidth < 440 !== glanceTall) renderGlance();
  });

  function renderFooter() {
    var host = $("foot-blocks");
    host.textContent = "";
    ((ED && ED.footer && ED.footer.blocks) || []).forEach(function (b) {
      var d = el("div");
      d.appendChild(el("h2", null, fillTokens(b.heading)));
      d.appendChild(el("p", null, fillTokens(b.body)));
      host.appendChild(d);
    });
  }

  /* ── results ─────────────────────────────────────────────────────────── */

  function renderActive() {
    var host = $("active-filters");
    host.textContent = "";
    var any = false;
    if (yearActive()) {
      any = true;
      var ysp = yearSpan();
      var yb = el("button", "pill pill-year");
      yb.type = "button";
      yb.setAttribute("aria-pressed", "true");
      yb.appendChild(el("b", null, ysp[0] === ysp[1] ? String(ysp[0]) : ysp[0] + " to " + ysp[1]));
      yb.title = "Remove this filter";
      yb.addEventListener("click", function () {
        yearRange.from = yearRange.to = null;
        state.shown = PAGE;
        go("browse");
      });
      host.appendChild(yb);
    }
    FACETS.forEach(function (f) {
      if (f.kind === "range") return;
      state.selected[f.param].forEach(function (v) {
        any = true;
        var b = el("button", "pill " + f.pill);
        b.type = "button";
        b.setAttribute("aria-pressed", "true");
        b.appendChild(el("b", null, facetLabel(f, v)));
        b.title = "Remove this filter";
        b.addEventListener("click", function () { toggle(f.param, v); });
        host.appendChild(b);
      });
    });
    if (any) {
      var clear = el("button", "pill", "Clear all");
      clear.type = "button";
      clear.addEventListener("click", function () {
        FACETS.forEach(function (f) { state.selected[f.param].clear(); });
      yearRange.from = yearRange.to = null;
        yearRange.from = yearRange.to = null;
        go("browse");
      });
      host.appendChild(clear);
    }
    host.hidden = !any;
  }

  /* An opened record is always on the page. Records arrive here from a shared link, a
     related record or a figure on the Overview, and until 2026-12-30 one that fell
     past the first page of results was simply not drawn, so the link opened a list
     without it. It is lifted to the top instead. PAGE rather than state.shown decides,
     so that it does not jump back down when the reader asks for more. */
  function liftOpen(rows) {
    if (!state.open) return rows;
    var i = rows.findIndex(function (r) { return String(r.nnn) === String(state.open); });
    if (i >= PAGE) rows.unshift(rows.splice(i, 1)[0]);
    return rows;
  }

  function renderResults() {
    var tokens = tokenize(state.q);
    var rows = liftOpen(current());

    $("count").textContent = "";
    var b = el("b", null, String(rows.length));
    $("count").appendChild(b);
    $("count").appendChild(document.createTextNode(
      rows.length === DATA.records.length ? " records in the repository"
                                          : " records of " + DATA.records.length));

    var host = $("results");
    host.textContent = "";
    rows.slice(0, state.shown).forEach(function (r) { host.appendChild(card(r, tokens)); });

    var more = $("more");
    if (rows.length > state.shown) {
      more.hidden = false;
      more.textContent = "Show " + Math.min(PAGE, rows.length - state.shown) + " more";
      more.onclick = function () { state.shown += PAGE; renderResults(); };
    } else {
      more.hidden = true;
    }

    $("empty").hidden = rows.length !== 0;
    renderActive();
    renderFacets($("facets-browse"));
    /* Opened whenever a filter is active: a collapsed panel that is quietly cutting
       the result count is a worse trade than a tall page. Left alone otherwise, so
       a reader who opens it to browse keeps it open. */
    var filters = $("filters-browse");
    if (filters && (yearActive() || FACETS.some(function (f) { return state.selected[f.param].size; }))) filters.open = true;
  }

  /* ── view switching ──────────────────────────────────────────────────── */

  var scrollToOpen = false;

  function go(view) {
    if (view) state.view = view;
    if (state.view !== "browse") state.open = null;   // or ?open= outlives the list it was in
    var browse = state.view === "browse";
    ["start", "browse", "about"].forEach(function (v) {
      $("view-" + v).hidden = v !== state.view;
      $("tab-" + v).setAttribute("aria-selected", v === state.view ? "true" : "false");
    });
    $("sort").value = state.sort;
    if (browse) renderResults();
    else if (state.view === "start") {
      renderBand(); renderIntro(); renderGlance();
      renderFeeds(); renderHighlights(); renderMaps();
    } else renderIntro();
    writeUrl();

    /* `state.open` USED TO BE CLEARED HERE, which is why an expanded record was not
       in the URL and could not be shared or returned to. It now persists, so the
       one-shot "scroll to it" intent needs a flag of its own: go() runs again on a
       sort change and on a height post, and re-scrolling the reader then would yank
       the page out from under them. */
    if (browse && state.open && scrollToOpen) {
      var target = document.querySelector('[data-nnn="' + String(state.open).replace(/"/g, "") + '"]');
      if (target) target.scrollIntoView({ block: "start" });
    } else if (!browse || !state.open) {
      window.scrollTo({ top: 0 });
    }
    scrollToOpen = false;
    postHeight();
  }

  /* ── back to top ─────────────────────────────────────────────────────────
     Appears once there is enough behind the reader to be worth returning from.
     The jump is instant rather than smooth when the reader has asked for reduced
     motion, which a long list makes more than a nicety. */

  function wireToTop() {
    var btn = $("to-top");
    if (!btn) return;
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    function sync() { btn.hidden = window.scrollY < 600; }
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync, { passive: true });
    btn.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
      /* Focus moves to the first tab so a keyboard reader carries on from the top
         rather than from a control that has just scrolled out of sight. */
      var first = $("tab-start");
      if (first) first.focus({ preventScroll: true });
    });
    sync();
  }

  /* ── embedding ───────────────────────────────────────────────────────── */

  function postHeight() {
    if (window.parent === window) return;
    try {
      window.parent.postMessage({
        source: "resilience-finance-repository",
        height: document.documentElement.scrollHeight
      }, "*");
    } catch (e) { /* a parent on another origin that refuses the message is fine */ }
  }

  /* ── boot ────────────────────────────────────────────────────────────── */

  function wire() {
    var q = $("q");
    var timer = null;
    q.addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        state.q = q.value.trim();
        state.shown = PAGE;
        if (state.q && state.sort === "newest") state.sort = "relevance";
        $("clear").hidden = !state.q;
        go("browse");
      }, 140);
    });
    $("clear").addEventListener("click", function () {
      q.value = ""; state.q = ""; $("clear").hidden = true;
      state.sort = "newest"; go("browse");
    });
    $("sort").addEventListener("change", function () {
      state.sort = $("sort").value; renderResults(); writeUrl();
    });
    function runSearch() {
      state.q = q.value.trim();
      state.shown = PAGE;
      if (state.q && state.sort === "newest") state.sort = "relevance";
      $("clear").hidden = !state.q;
      go("browse");
    }
    q.addEventListener("keydown", function (e) { if (e.key === "Enter") { clearTimeout(timer); runSearch(); } });
    $("search-go").addEventListener("click", function () { clearTimeout(timer); runSearch(); });
    /* The example chips are the explorer's "Try:" row. They fill the box rather than
       searching behind the reader's back, so the query is visible and editable. */
    Array.prototype.forEach.call(document.querySelectorAll(".try-row [data-try]"), function (b) {
      b.addEventListener("click", function () {
        if (state.view === "start") clearAll();
        q.value = b.getAttribute("data-try");
        runSearch();
      });
    });
    $("tab-start").addEventListener("click", function () { go("start"); });
    $("tab-browse").addEventListener("click", function () { go("browse"); });
    $("tab-about").addEventListener("click", function () { go("about"); });
    $("home-search").addEventListener("submit", function (e) {
      e.preventDefault();
      var typed = $("q-home").value;
      clearAll();
      q.value = typed;
      runSearch();
    });
    $("highlights-more").addEventListener("click", function () { highlightSet++; renderHighlights(); });
    $("open-us").addEventListener("click", function () { browseOnly("geo", "US"); });
    $("view-all-new").addEventListener("click", function () {
      FACETS.forEach(function (f) { state.selected[f.param].clear(); });
      yearRange.from = yearRange.to = null;
      state.q = ""; q.value = ""; state.sort = "newest";
      go("browse");
    });
    $("clear-all").addEventListener("click", function () {
      FACETS.forEach(function (f) { state.selected[f.param].clear(); });
      yearRange.from = yearRange.to = null;
      state.q = ""; q.value = "";
      go("browse");
    });
    window.addEventListener("resize", postHeight);
    wireToTop();
    wireReportDialog();
  }

  function stamp() {
    var when = DATA.generated_utc ? new Date(DATA.generated_utc) : null;
    var c = DATA.counts || {};
    var s = (c.records || DATA.records.length) + " records";
    if (when && !isNaN(when)) {
      s += ", last updated " + when.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
    }
    /* `origin` says whether the payload was read from the live collection or from a
       saved copy. A reader needs that distinction, because a snapshot predates any
       edit made since, but NOT the name of the tool it came out of: which database
       the Lab keeps its records in is our plumbing, not a fact about the collection
       (curator ruling, 2026-09-29). `notion_live` and `notion_snapshot` are still
       accepted so an older payload keeps rendering. */
    var o = DATA.origin || {};
    var stale = (o.kind === "snapshot" || o.kind === "notion_snapshot");
    var host = $("stamp");
    host.textContent = "";
    /* The date and not the count: the band under it opens with the count. */
    if (when && !isNaN(when)) {
      host.appendChild(el("div", null, "Updated " + when.toLocaleDateString(undefined,
        { year: "numeric", month: "short", day: "numeric" })));
    }
    if (stale) host.appendChild(el("div", null, "From a saved copy"));
    void s;
    var fr = $("foot-report");
    if (fr && reportParts(null)) {
      var fcfg = (ED && ED.feedback) || {};
      fr.textContent = "";
      var fbtn = el("button", "report-link", fcfg.page_label || "Report a problem");
      fbtn.type = "button";
      fbtn.addEventListener("click", function () { openReport(null); });
      fr.appendChild(fbtn);
    }
    var on = exportDate("long");
    $("foot-stamp").textContent = on ? "Records as of " + on + ". New ones are added each week." : "";
    renderFooter();
  }

  function fail(msg) {
    var box = $("load-error");
    box.hidden = false;
    box.textContent = msg;
  }

  function load() {
    if (BUNDLE) {
      /* A bundle carries its thumbnails inline, re-encoded small: the 400px renders
         are 10.6 MB, which base64 would push past every mail limit, so the builder
         shrinks them to 200px WebP data URIs. Shaped here like the manifest the
         hosted page fetches, so nothing downstream has to know the difference. */
      var inlined = null;
      if (BUNDLE.thumbs) {
        inlined = { records: {} };
        Object.keys(BUNDLE.thumbs).forEach(function (nnn) {
          inlined.records[nnn] = { file: BUNDLE.thumbs[nnn] };
        });
      }
      return Promise.resolve([BUNDLE.repository, BUNDLE.editorial || null, BUNDLE.pdf_embed || null, inlined]);
    }
    /* `cache: "no-cache"` REVALIDATES rather than skipping the cache: the browser
       still sends a conditional request and still takes a 304, so an unchanged
       payload costs nothing, but a re-exported one is never served stale. Without
       it these files are cached heuristically, with no Cache-Control to bound it,
       and a reader who visited before an export keeps the old corpus with no way
       to know. Seen on 2026-09-17: the page rendered 352 records against a payload
       on disk holding 391, and a hard reload did not shift it. */
    var opts = { cache: "no-cache" };
    return Promise.all([
      fetch("data/repository.json", opts).then(function (r) {
        if (!r.ok) throw new Error("repository.json returned " + r.status);
        return r.json();
      }),
      fetch("data/editorial.json", opts).then(function (r) { return r.ok ? r.json() : null; })
        .catch(function () { return null; }),
      fetch("data/pdf_embed.json", opts).then(function (r) { return r.ok ? r.json() : null; })
        .catch(function () { return null; }),
      fetch("data/thumbnails.json", opts).then(function (r) { return r.ok ? r.json() : null; })
        .catch(function () { return null; })
    ]);
  }

  /* The back and forward buttons. The browser has already moved the URL by the time
     this runs, so the render must not write to history: suppressHistory says so. */
  window.addEventListener("popstate", function () {
    if (!DATA) return;
    suppressHistory = true;
    try {
      readUrl();
      $("q").value = state.q;
      $("clear").hidden = !state.q;
      /* The facet checkboxes need no separate sync: go() calls renderResults, which
         rebuilds facets-browse from state. The sort select is set by go() too. */
      scrollToOpen = !!state.open;
      go(state.view);
    } finally {
      suppressHistory = false;
    }
  });

  load().then(function (both) {
    DATA = both[0];
    ED = both[1];
    EMBED = both[2];
    THUMBS = both[3];
    if (!ED) console.warn("data/editorial.json did not load. The curator sections are hidden and the rest of the page is unaffected.");
    if (!EMBED && !BUNDLE) console.warn("data/pdf_embed.json did not load. No Read in browser button is offered, which is the safe direction: the button is only ever shown where framing was measured as allowed.");
    readUrl();
    $("q").value = state.q;
    $("clear").hidden = !state.q;
    wire();
    stamp();
    scrollToOpen = !!state.open;
    go(state.view);
    firstRender = false;
  }).catch(function (e) {
    fail("The repository data could not be loaded (" + e.message + "). This page fetches "
       + "data/repository.json over HTTP, so it has to be served rather than opened from the file "
       + "system: python3 -m http.server 8765 --directory site");
  });

})();
