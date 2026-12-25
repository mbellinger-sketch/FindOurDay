// Find our day: shareable events + live availability (no login for friends)
// Backend for the phone page (index.html). Deploy as a web app: Execute as Me, access Anyone.
// Only this one file is needed in the Apps Script project.
// Where the phone page lives (GitHub Pages). Used only for the "Open the app" button.
var SITE_URL = 'https://mbellinger-sketch.github.io/FindOurDay/';
var DEFAULT_DAYS = 56;               // dates offered when an event has no range
var MAX_DAYS = 120;                  // longest range an event can offer
var STALE_MS = 30 * 60 * 1000;       // re-read a calendar after 30 minutes
var SLOT_HOURS = { m: [8, 12], a: [12, 17], e: [17, 23] };   // morning, afternoon, evening
var WINDOW_SLOTS = { evening: 'e', daytime: 'ma', any: 'mae' }; // older events used one time of day
function normSlots(v) { v = String(v || ''); return 'mae'.split('').filter(function (c) { return v.indexOf(c) > -1; }).join(''); }

// ---------- web entry points ----------
var API_VERSION = 3;
var MAX_PEOPLE = 40;
var MAX_EVENTS = 300;

// POST {action, room, ...} as text/plain JSON  ->  JSON reply
function doPost(e) {
  var body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) {}
  return json(handle(body));
}
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.api) return json(handle({ action: p.api === 'room' ? 'room' : '', room: p.room }));   // read-only GET, e.g. ?api=room&room=x
  // Someone opened the script link itself: show a short status page that points to the app.
  var app = SITE_URL + (p.room || p.e ? '?e=' + encodeURIComponent(cleanRoom(p.room || p.e)) : '');
  var html = '<div style="font:16px/1.5 -apple-system,system-ui,sans-serif;max-width:420px;margin:60px auto;padding:0 20px;color:#3e3428;text-align:center">' +
    '<div style="font-size:56px">🗓️</div><h2 style="margin:8px 0">Find our day is running ✅</h2>' +
    '<p>This is the behind-the-scenes link. Put it in <b>config.js</b> on GitHub. Friends use the app link instead.</p>' +
    '<p><a href="' + app + '" target="_top" style="display:inline-block;padding:12px 22px;border-radius:99px;background:#8f5e2c;color:#fff;text-decoration:none;font-weight:700">Open the app</a></p></div>';
  return HtmlService.createHtmlOutput(html).setTitle('Find our day')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
var ACTIONS = {
  room: function (b) { return getRoom(b.room, b); },
  create: function (b) { limit('create', 40, 3600); return createEvent(b); },
  update: function (b) { return updateEvent(b.room, b); },
  finalize: function (b) { return finalizeEvent(b.room, b); },
  join: function (b) { return addMember(b.room, b.name, b); },
  leave: function (b) { return removeMember(b.room, b.name, b); },
  days: function (b) { return setDays(b.room, b.name, b.days, b); },
  window: function (b) { return setWindow(b.room, b.window, b); },
  link: function (b) { return linkCalendar(b.room, b.name, b.url, b); },
  unlink: function (b) { return unlinkCalendar(b.room, b.name, b); },
  resync: function (b) { return resyncCalendar(b.room, b.name, b); },
  prefs: function (b) { return setPrefs(b.room, b.name, b); }
};
function handle(b) {
  try {
    if (!b || !ACTIONS[b.action]) throw new Error('Unknown action.');
    if (b.action !== 'room' && b.action !== 'create') limit('w|' + cleanRoom(b.room), 60, 60);
    return ACTIONS[b.action](b);
  } catch (err) {
    return { error: String(err && err.message || err).replace(/^Error: /, '') };
  }
}

// Simple rate limit so one prankster can't flood an event or use up the owner's Google quota.
function limit(name, max, seconds) {
  var cache = CacheService.getScriptCache(), k = 'rl|' + name, n = +(cache.get(k) || 0);
  if (n >= max) throw new Error('Too many changes at once. Wait a minute and try again.');
  cache.put(k, String(n + 1), seconds);
}

function cleanRoom(r) { return String(r || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40) || 'friends'; }
function cleanName(n) {
  n = String(n || '');
  if (n.normalize) n = n.normalize('NFKC');
  // drop invisible and control characters so "Ma​ya" can't pose as "Maya"
  n = n.replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202f\u205f-\u206f\ufeff]/g, '');
  n = n.replace(/\s+/g, ' ').trim().slice(0, 30);
  if (!n) throw new Error('Enter a name.');
  return n;
}
function cleanDate(d) {
  d = String(d || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d + 'T00:00:00Z'))) throw new Error('Bad date.');
  return d;
}
function newKey() { return Utilities.getUuid().replace(/-/g, ''); }
function randomId(n) { return newKey().replace(/[^a-z0-9]/g, '').slice(0, n); }

// ---------- storage ----------
function store() { return PropertiesService.getScriptProperties(); }
function mkey(room, name) { return 'm|' + room + '|' + name.toLowerCase(); }
function ekey(room) { return 'e|' + room; }
function readJson(key) { var v = store().getProperty(key); return v ? JSON.parse(v) : null; }
function withLock(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function memberKeys(room, all) {
  var prefix = 'm|' + room + '|';
  return Object.keys(all || store().getProperties()).filter(function (k) { return k.indexOf(prefix) === 0; });
}

// ---------- who may change what (no logins: each phone keeps a private key) ----------
// The phone that made an event keeps its hostKey; each person's phone keeps their own key.
function isHost(ev, b) { return !!(ev && ev.hostKey && b && b.hostKey && b.hostKey === ev.hostKey); }
function needHost(ev, b) {
  if (ev && ev.hostKey && !isHost(ev, b)) throw new Error('Only the host can change the event.');
}
// Returns the key to hand back to this phone if it just claimed an older, unprotected entry.
function needMember(m, ev, b) {
  if (!m.key) { m.key = newKey(); return m.key; }          // first phone to use an old entry claims it
  if (b && b.key === m.key) return '';
  if (isHost(ev, b)) return '';
  throw new Error(m.name + ' is already answering from another phone. Pick a different name, or open ' + m.name + '\'s personal link.');
}

// ---------- events ----------
function cleanEvent(b, old) {
  old = old || {};
  var title = String(b.title != null ? b.title : old.title || '').replace(/[\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!title) throw new Error('Give your event a name.');
  var emoji = Array.from(String(b.emoji != null ? b.emoji : old.emoji || '🎉')).slice(0, 4).join('') || '🎉';
  var from = cleanDate(b.from || old.from), to = cleanDate(b.to || old.to);
  if (to < from) throw new Error('The last date is before the first date.');
  if (daysBetween(from, to) >= MAX_DAYS) throw new Error('Pick a range of ' + MAX_DAYS + ' days or less.');
  if (to < todayStr()) throw new Error('Those dates are in the past.');
  var slots = normSlots(b.slots != null ? b.slots : old.slots || WINDOW_SLOTS[b.window] || WINDOW_SLOTS[old.window] || 'mae');
  if (!slots) throw new Error('Pick at least one time of day.');
  var host = old.host || (b.host != null ? cleanName(b.host) : '');
  var ev = { title: title, emoji: emoji, from: from, to: to, slots: slots, host: host, created: old.created || Date.now() };
  if (old.hostKey) ev.hostKey = old.hostKey;
  if (old.final && old.final.date >= from && old.final.date <= to) ev.final = old.final;
  return ev;
}

function createEvent(b) {
  var ev = cleanEvent(b);
  ev.hostKey = newKey();
  var base = ev.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'plans';
  var room = withLock(function () {
    var all = store().getProperties();
    if (Object.keys(all).filter(function (k) { return k.indexOf('e|') === 0; }).length >= MAX_EVENTS) {
      sweepOld();
      all = store().getProperties();
      if (Object.keys(all).filter(function (k) { return k.indexOf('e|') === 0; }).length >= MAX_EVENTS) throw new Error('Too many events right now. Try again later.');
    } else sweepOld();
    for (var i = 0; i < 20; i++) {
      var id = base + '-' + randomId(10);           // hard to guess
      if (!store().getProperty(ekey(id))) {
        store().setProperty(ekey(id), JSON.stringify(ev));
        return id;
      }
    }
    throw new Error('Try again.');
  });
  var memberKey = '';
  if (ev.host) {
    memberKey = newKey();
    withLock(function () {
      store().setProperty(mkey(room, ev.host), JSON.stringify({ name: ev.host, days: {}, joined: Date.now(), key: memberKey }));
    });
  }
  var out = getRoom(room, { hostKey: ev.hostKey, key: memberKey });
  out.room = room; out.hostKey = ev.hostKey; out.key = memberKey;
  return out;
}

function updateEvent(room, b) {
  room = cleanRoom(room);
  withLock(function () {
    var old = readJson(ekey(room));
    if (!old) throw new Error('This event doesn\'t exist or has ended.');
    needHost(old, b);
    var ev = cleanEvent(b, old);
    store().setProperty(ekey(room), JSON.stringify(ev));
  });
  return getRoom(room, b);
}

// The host locks in the day: { date, slot: 'm' | 'a' | 'e' | '' (all day) }, or { clear: true } to reopen.
function finalizeEvent(room, b) {
  room = cleanRoom(room);
  withLock(function () {
    var ev = readJson(ekey(room));
    if (!ev) throw new Error('This event doesn\'t exist or has ended.');
    needHost(ev, b);
    if (b.clear) delete ev.final;
    else {
      var date = cleanDate(b.date), slot = normSlots(b.slot).slice(0, 1);
      if (date < ev.from || date > ev.to) throw new Error('That date isn\'t part of this event.');
      ev.final = { date: date, slot: slot, at: Date.now() };
    }
    store().setProperty(ekey(room), JSON.stringify(ev));
  });
  return getRoom(room, b);
}

function roomSlots(ev, all, room) {
  if (ev) return normSlots(ev.slots || WINDOW_SLOTS[ev.window] || 'mae') || 'mae';
  return WINDOW_SLOTS[all['w|' + room]] || 'mae';
}

// Delete events (and their people) that ended more than 30 days ago.
function sweepOld() {
  var all = store().getProperties(), cutoff = addDays(todayStr(), -30);
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('e|') !== 0) return;
    var ev = JSON.parse(all[k]);
    if (ev.to >= cutoff) return;
    var room = k.slice(2);
    store().deleteProperty(k);
    store().deleteProperty('w|' + room);
    memberKeys(room, all).forEach(function (mk) { store().deleteProperty(mk); });
  });
}

// ---------- calls from the page ----------
function roomDates(ev, today) {
  var from = ev && ev.from > today ? ev.from : today;
  var to = ev ? ev.to : addDays(today, DEFAULT_DAYS - 1);
  var dates = [];
  for (var d = from; d <= to && dates.length < MAX_DAYS; d = addDays(d, 1)) dates.push(d);
  return dates;
}

// b may carry this phone's key / hostKey; the reply then says who this phone is.
function getRoom(room, b) {
  room = cleanRoom(room);
  var all = store().getProperties(); // one read per refresh, to stay inside the daily quota
  var ev = all[ekey(room)] ? JSON.parse(all[ekey(room)]) : null;
  var keys = memberKeys(room, all);
  if (!ev && !keys.length) throw new Error('This event doesn\'t exist or has ended.');
  var slots = roomSlots(ev, all, room), today = todayStr(), started = Date.now();
  var dates = roomDates(ev, today);
  var span = 'v2|' + (dates[0] || '') + '|' + (dates[dates.length - 1] || '');
  var refreshed = 0, you = '';
  var members = keys.map(function (key) {
    var m = JSON.parse(all[key]);
    var stale = m.feed && dates.length && (Date.now() - (m.synced || 0) > STALE_MS || m.span !== span);
    if (stale && refreshed < 3 && Date.now() - started < 15000) { refreshed++; m = syncMember(key, dates, span) || m; }
    if (b && b.key && m.key === b.key) you = m.name;
    return m;
  });
  members.sort(function (a, b) { return (a.joined || 0) - (b.joined || 0) || a.name.localeCompare(b.name); });
  return {
    version: API_VERSION, room: room, zone: groupZone(),
    event: ev ? { title: ev.title, emoji: ev.emoji, host: ev.host, from: ev.from, to: ev.to, slots: slots,
                  final: ev.final || null, protected: !!ev.hostKey } : null,
    slots: slots, dates: dates, today: today, maxPeople: MAX_PEOPLE,
    you: you, isHost: isHost(ev, b),
    window: { e: 'evening', ma: 'daytime' }[slots] || 'any',   // for the older Apps Script page
    // Calendar links and private keys are never sent to the page.
    members: members.map(function (m) {
      var bs = m.busySlots || {};
      return { name: m.name, days: m.days || {}, linked: !!m.feed, busySlots: bs, locked: !!m.key,
               updated: m.updated || m.joined || 0, calMode: m.calMode || 'free',
               busy: Object.keys(bs).filter(function (d) { return slots.split('').every(function (c) { return bs[d].indexOf(c) > -1; }); }),
               synced: m.synced || 0, error: m.error || '' };
    })
  };
}
function withKey(out, key) { if (key) out.key = key; return out; }

function addMember(room, name, b) {
  room = cleanRoom(room); name = cleanName(name);
  var ev = readJson(ekey(room)), given = '';
  if (!ev && !memberKeys(room).length) throw new Error('This event doesn\'t exist or has ended.');
  withLock(function () {
    var key = mkey(room, name), m = readJson(key);
    if (m) { given = needMember(m, ev, b); if (given) store().setProperty(key, JSON.stringify(m)); return; }
    if (memberKeys(room).length >= MAX_PEOPLE) throw new Error('This event is full (' + MAX_PEOPLE + ' people). The host can remove people who aren\'t coming.');
    given = newKey();
    store().setProperty(key, JSON.stringify({ name: name, days: {}, joined: Date.now(), key: given }));
  });
  return withKey(getRoom(room, { key: given || (b && b.key), hostKey: b && b.hostKey }), given);
}

// Removes yourself, or (host only) someone else.
function removeMember(room, name, b) {
  room = cleanRoom(room);
  var ev = readJson(ekey(room));
  withLock(function () {
    var key = mkey(room, cleanName(name)), m = readJson(key);
    if (!m) return;
    if (m.key && !(b && b.key === m.key) && !isHost(ev, b)) throw new Error('Only ' + m.name + ' or the host can remove ' + m.name + '.');
    store().deleteProperty(key);
  });
  return getRoom(room, b);
}

// days: { 'yyyy-MM-dd': 'y' | 'n' | 'mae' letters | '' }   ('' = clear)
function setDays(room, name, days, b) {
  room = cleanRoom(room); name = cleanName(name);
  var ev = readJson(ekey(room)), given = '';
  if (!ev && !memberKeys(room).length) throw new Error('This event doesn\'t exist or has ended.');
  var changes = days && typeof days === 'object' ? days : {};
  var keys = Object.keys(changes);
  if (keys.length > MAX_DAYS) throw new Error('Too many days at once.');
  var today = todayStr(), from = ev ? ev.from : today, to = ev ? ev.to : addDays(today, DEFAULT_DAYS - 1);
  keys.forEach(cleanDate);
  keys = keys.filter(function (d) { return d >= from && d <= to; });   // only dates this event offers
  withLock(function () {
    var key = mkey(room, name), m = readJson(key);
    if (!m) {
      if (memberKeys(room).length >= MAX_PEOPLE) throw new Error('This event is full (' + MAX_PEOPLE + ' people).');
      m = { name: name, days: {}, joined: Date.now(), key: newKey() }; given = m.key;
    } else given = needMember(m, ev, b);
    keys.forEach(function (d) {
      var v = changes[d];
      // 'y' = free all day, 'n' = can't, or the free times as letters: m(orning) a(fternoon) e(vening)
      var t = v === 'y' || v === 'n' ? v : normSlots(v);
      if (t) m.days[d] = t; else delete m.days[d];
    });
    Object.keys(m.days).forEach(function (d) { if (d < today) delete m.days[d]; });
    m.updated = Date.now();
    store().setProperty(key, JSON.stringify(m));
  });
  return withKey(getRoom(room, { key: given || (b && b.key), hostKey: b && b.hostKey }), given);
}

function setWindow(room, win, b) {   // older page only
  room = cleanRoom(room);
  if (!WINDOW_SLOTS[win]) throw new Error('Bad time of day.');
  withLock(function () {
    var ev = readJson(ekey(room));
    needHost(ev, b);
    store().setProperty('w|' + room, win);
    if (ev) { ev.slots = WINDOW_SLOTS[win]; delete ev.window; store().setProperty(ekey(room), JSON.stringify(ev)); }
  });
  return getRoom(room, b);
}

function checkFeedUrl(url) {
  url = String(url || '').trim().replace(/^webcals?:\/\//i, 'https://');
  if (!/^https:\/\/\S+$/i.test(url) || url.length > 1000) throw new Error('Paste a link that starts with https:// or webcal://');
  var host = (/^https:\/\/([^\/?#:]+)/i.exec(url) || [])[1] || '';
  host = host.toLowerCase();
  if (!/\./.test(host) || /^[\d.]+$/.test(host) || /^\[/.test(host) || /(^|\.)(localhost|local|internal|lan|home)$/.test(host)) {
    throw new Error('That doesn\'t look like a calendar link.');
  }
  return url;
}

function linkCalendar(room, name, url, b) {
  room = cleanRoom(room); name = cleanName(name);
  url = checkFeedUrl(url);
  var ev = readJson(ekey(room)), given = '';
  var existing = readJson(mkey(room, name));
  if (existing && existing.key && !(b && b.key === existing.key) && !isHost(ev, b)) needMember(existing, ev, b);  // throws
  var dates = roomDates(ev, todayStr());
  var busy = fetchBusy(url, dates); // fails here if the link is wrong
  withLock(function () {
    var key = mkey(room, name), m = readJson(key);
    if (!m) {
      if (memberKeys(room).length >= MAX_PEOPLE) throw new Error('This event is full (' + MAX_PEOPLE + ' people).');
      m = { name: name, days: {}, joined: Date.now(), key: newKey() }; given = m.key;
    } else given = needMember(m, ev, b);
    m.feed = url; m.busySlots = busy; delete m.busy; m.synced = Date.now(); m.error = ''; m.updated = Date.now();
    m.span = 'v2|' + (dates[0] || '') + '|' + (dates[dates.length - 1] || '');
    store().setProperty(key, JSON.stringify(m));
  });
  return withKey(getRoom(room, { key: given || (b && b.key), hostKey: b && b.hostKey }), given);
}

function unlinkCalendar(room, name, b) {
  room = cleanRoom(room);
  var ev = readJson(ekey(room)), given = '';
  withLock(function () {
    var key = mkey(room, cleanName(name)), m = readJson(key);
    if (!m) return;
    given = needMember(m, ev, b);
    delete m.feed; delete m.busy; delete m.busySlots; delete m.synced; delete m.span; delete m.error;
    store().setProperty(key, JSON.stringify(m));
  });
  return withKey(getRoom(room, { key: given || (b && b.key), hostKey: b && b.hostKey }), given);
}

// Read this person's calendar again right now (after a shift swap).
function resyncCalendar(room, name, b) {
  room = cleanRoom(room);
  var ev = readJson(ekey(room)), key = mkey(room, cleanName(name)), m = readJson(key);
  if (!m || !m.feed) throw new Error('No calendar is linked.');
  if (m.key && !(b && b.key === m.key) && !isHost(ev, b)) needMember(m, ev, b);   // throws
  var dates = roomDates(ev, todayStr());
  syncMember(key, dates, 'v2|' + (dates[0] || '') + '|' + (dates[dates.length - 1] || ''));
  return getRoom(room, b);
}

// calMode: 'free' = days with nothing on the calendar count as free; 'ask' = leave them unanswered.
function setPrefs(room, name, b) {
  room = cleanRoom(room);
  var ev = readJson(ekey(room)), given = '';
  withLock(function () {
    var key = mkey(room, cleanName(name)), m = readJson(key);
    if (!m) throw new Error('That person is no longer in the event.');
    given = needMember(m, ev, b);
    if (b.calMode === 'free' || b.calMode === 'ask') m.calMode = b.calMode;
    m.updated = Date.now();
    store().setProperty(key, JSON.stringify(m));
  });
  return withKey(getRoom(room, { key: given || (b && b.key), hostKey: b && b.hostKey }), given);
}

function syncMember(key, dates, span) {
  var before = readJson(key);
  if (!before || !before.feed) return before;
  var busy = null, error = '';
  try { busy = fetchBusy(before.feed, dates); }
  catch (err) { error = 'Could not refresh calendar'; }
  return withLock(function () {
    var m = readJson(key);
    if (!m || m.feed !== before.feed) return m;
    if (busy) { if (JSON.stringify(busy) !== JSON.stringify(m.busySlots || {})) m.updated = Date.now(); m.busySlots = busy; delete m.busy; }
    m.error = error; m.synced = Date.now(); m.span = span;
    store().setProperty(key, JSON.stringify(m));
    return m;
  });
}

function fetchBusy(url, dates) {
  var text;
  try {
    var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
    if (res.getResponseCode() !== 200) throw new Error();
    text = res.getContentText();
  } catch (err) {
    throw new Error('Could not open that calendar link.'); // never echo the link
  }
  if (text.length > 3000000) throw new Error('That calendar is too big to read.');
  if (text.indexOf('BEGIN:VCALENDAR') === -1) throw new Error('That link is not a calendar feed (.ics).');
  return busySlots(text, dates);
}

// ---------- dates ----------
var DAY = 86400000;
function groupZone() { return Session.getScriptTimeZone(); }
function todayStr() { return Utilities.formatDate(new Date(), groupZone(), 'yyyy-MM-dd'); }
function addDays(s, n) { return new Date(Date.parse(s + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10); }
function daysBetween(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY); }
// "wall" = clock time stored as if it were UTC
function toEpoch(wall, zone) {
  if (zone === 'UTC') return wall;
  var s = new Date(wall).toISOString().slice(0, 19);
  return Utilities.parseDate(s, zone, "yyyy-MM-dd'T'HH:mm:ss").getTime();
}
var WINDOWS_ZONES = {
  'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago',
  'Mountain Standard Time': 'America/Denver', 'US Mountain Standard Time': 'America/Phoenix',
  'Pacific Standard Time': 'America/Los_Angeles', 'GMT Standard Time': 'Europe/London',
  'W. Europe Standard Time': 'Europe/Berlin', 'Romance Standard Time': 'Europe/Paris',
  'India Standard Time': 'Asia/Kolkata', 'AUS Eastern Standard Time': 'Australia/Sydney'
};

// ---------- calendar (.ics) reading ----------
function parseStamp(value, params) {
  var m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z)?)?/.exec(value);
  if (!m) return null;
  var wall = Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  var tz = (/TZID="?([^";:]+)/.exec(params) || [])[1];
  if (tz) tz = WINDOWS_ZONES[tz] || (tz.indexOf('/') > 0 ? tz : null);
  return { wall: wall, allDay: !m[4], zone: m[7] ? 'UTC' : (tz || groupZone()) };
}

function parseEvents(text) {
  var lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  var events = [], ev = null, depth = 0;
  lines.forEach(function (line) {
    if (line === 'BEGIN:VEVENT') { ev = { ex: [] }; depth = 0; return; }
    if (!ev) return;
    if (line === 'END:VEVENT') { if (ev.start) events.push(ev); ev = null; return; }
    if (line.indexOf('BEGIN:') === 0) depth++;          // skip alarms
    else if (line.indexOf('END:') === 0) depth--;
    if (depth) return;
    var m = /^([A-Z-]+)((?:;[^=;:]+=(?:"[^"]*"|[^;:]*))*):(.*)$/.exec(line);
    if (!m) return;
    var name = m[1], params = m[2], value = m[3];
    if (name === 'UID') ev.uid = value;
    else if (name === 'DTSTART') ev.start = parseStamp(value, params);
    else if (name === 'DTEND') ev.end = parseStamp(value, params);
    else if (name === 'DURATION') ev.duration = parseDuration(value);
    else if (name === 'RRULE') {
      ev.rule = {};
      value.split(';').forEach(function (p) { var kv = p.split('='); ev.rule[kv[0]] = kv[1]; });
    }
    else if (name === 'EXDATE') value.split(',').forEach(function (v) { var s = parseStamp(v, params); if (s) ev.ex.push(s); });
    else if (name === 'RECURRENCE-ID') ev.recId = parseStamp(value, params);
    else if (name === 'STATUS') ev.cancelled = value === 'CANCELLED';
    else if (name === 'TRANSP') ev.free = value === 'TRANSPARENT';
  });
  return events;
}
function parseDuration(v) {
  var m = /P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?/.exec(v) || [];
  return ((+m[1] || 0) * 7 * DAY) + (+m[2] || 0) * DAY + (+m[3] || 0) * 3600000 + (+m[4] || 0) * 60000 + (+m[5] || 0) * 1000;
}

var WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
function monthLength(d) { return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); }
function byDayMatch(d, list) {
  var date = d.getUTCDate(), len = monthLength(d);
  return list.split(',').some(function (item) {
    var n = parseInt(item, 10);
    if (item.slice(-2) !== WD[d.getUTCDay()]) return false;
    if (!n) return true;
    return n > 0 ? Math.ceil(date / 7) === n : Math.ceil((len - date + 1) / 7) === -n;
  });
}
function monthDayMatch(d, list) {
  var date = d.getUTCDate(), len = monthLength(d);
  return list.split(',').some(function (x) { x = +x; return x > 0 ? date === x : date === len + x + 1; });
}
function ruleDay(d, r) { // does this day fit the BY... parts (monthly/yearly)?
  if (r.BYMONTHDAY && !monthDayMatch(d, r.BYMONTHDAY)) return false;
  if (r.BYDAY && !byDayMatch(d, r.BYDAY)) return false;
  return true;
}
function matches(t, start, r) {
  var d = new Date(t), s = new Date(start), every = +r.INTERVAL || 1;
  var months = (d.getUTCFullYear() - s.getUTCFullYear()) * 12 + d.getUTCMonth() - s.getUTCMonth();
  if (r.BYMONTH && r.BYMONTH.split(',').indexOf(String(d.getUTCMonth() + 1)) === -1) return false;
  if (r.FREQ === 'DAILY') {
    return Math.round((t - start) / DAY) % every === 0 && (!r.BYDAY || byDayMatch(d, r.BYDAY));
  }
  if (r.FREQ === 'WEEKLY') {
    var wkst = Math.max(WD.indexOf(r.WKST || 'MO'), 0);
    var weekStart = function (x) { return x - ((new Date(x).getUTCDay() - wkst + 7) % 7) * DAY; };
    if (Math.round((weekStart(t) - weekStart(start)) / (7 * DAY)) % every) return false;
    return r.BYDAY ? byDayMatch(d, r.BYDAY) : d.getUTCDay() === s.getUTCDay();
  }
  if (r.FREQ === 'MONTHLY') { if (months % every) return false; }
  else if (r.FREQ === 'YEARLY') {
    if ((d.getUTCFullYear() - s.getUTCFullYear()) % every) return false;
    if (!r.BYMONTH && d.getUTCMonth() !== s.getUTCMonth()) return false;
  } else return false;
  if (!r.BYDAY && !r.BYMONTHDAY) return d.getUTCDate() === s.getUTCDate();
  if (!ruleDay(d, r)) return false;
  if (!r.BYSETPOS) return true;
  var set = [];
  for (var i = 1; i <= monthLength(d); i++) {
    var x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), i));
    if (ruleDay(x, r)) set.push(i);
  }
  return r.BYSETPOS.split(',').some(function (p) { p = +p; return set[p > 0 ? p - 1 : set.length + p] === d.getUTCDate(); });
}

function occurrences(ev, from, to) { // wall-clock start times inside [from, to]
  var start = ev.start.wall, r = ev.rule, length = eventLength(ev);
  if (!r) return (start <= to && start + length >= from) ? [start] : [];
  var out = [], count = 0, until = r.UNTIL ? parseStamp(r.UNTIL, '') : null;
  var last = until ? until.wall + (until.allDay ? DAY - 1 : 0) : Infinity;
  if (until && until.zone === 'UTC' && ev.start.zone !== 'UTC') last += DAY / 2; // zone slack
  for (var t = start, i = 0; t <= to && t <= last && i < 40000; t += DAY, i++) {
    if (t !== start && !matches(t, start, r)) continue;
    if (r.COUNT && ++count > +r.COUNT) break;
    if (t + length >= from) out.push(t);
  }
  return out;
}
function eventLength(ev) {
  if (ev.end) return Math.max(ev.end.wall - ev.start.wall, 0);
  if (ev.duration) return ev.duration;
  return ev.start.allDay ? DAY : 0;
}

// Returns { 'yyyy-MM-dd': 'mae' }: the times of day (m/a/e) with something on the calendar.
function busySlots(text, dates) {
  if (!dates || !dates.length) return {};
  var zone = groupZone(), parts = [];
  dates.forEach(function (date) {
    var midnight = Date.parse(date + 'T00:00:00Z');
    Object.keys(SLOT_HOURS).forEach(function (c) {
      var h = SLOT_HOURS[c];
      parts.push({ date: date, slot: c, wall: midnight,
        from: toEpoch(midnight + h[0] * 3600000, zone), to: toEpoch(midnight + h[1] * 3600000, zone) });
    });
  });
  var from = parts[0].wall - 2 * DAY, to = parts[parts.length - 1].wall + 2 * DAY;
  var events = parseEvents(text), moved = {}, busy = {};
  function mark(p) { busy[p.date] = normSlots((busy[p.date] || '') + p.slot); }
  events.forEach(function (e) { if (e.recId) moved[e.uid + '|' + e.recId.wall] = true; });
  events.forEach(function (ev) {
    if (ev.cancelled || ev.free) return;
    var skip = {};
    ev.ex.forEach(function (x) { skip[x.wall] = true; });
    var length = eventLength(ev);
    occurrences(ev, from, to).forEach(function (wall) {
      if (skip[wall] || (ev.rule && moved[ev.uid + '|' + wall])) return;
      if (ev.start.allDay) {
        parts.forEach(function (p) { if (p.wall >= wall && p.wall < wall + Math.max(length, DAY)) mark(p); });
      } else {
        var s = toEpoch(wall, ev.start.zone), e = s + length;
        parts.forEach(function (p) {
          if (s < p.to && e > p.from) mark(p);
          // overnight shift (6h+) that ends before 9am: that morning is for sleeping
          else if (p.slot === 'm' && length >= 6 * 3600000 && e > p.from - 8 * 3600000 && e <= p.from + 3600000) mark(p);
        });
      }
    });
  });
  return busy;
}
