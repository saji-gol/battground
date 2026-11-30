import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import St from 'gi://St';
import Cairo from 'gi://cairo';
import Pango from 'gi://Pango';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

// ---- logo-path-begin ----
const ARCH_D = 'M11.39.605C10.376 3.092 9.764 4.72 8.635 7.132c.693.734 1.543 1.589 2.923 2.554-1.484-.61-2.496-1.224-3.252-1.86C6.86 10.842 4.596 15.138 0 23.395c3.612-2.085 6.412-3.37 9.021-3.862a6.61 6.61 0 01-.171-1.547l.003-.115c.058-2.315 1.261-4.095 2.687-3.973 1.426.12 2.534 2.096 2.478 4.409a6.52 6.52 0 01-.146 1.243c2.58.505 5.352 1.787 8.914 3.844-.702-1.293-1.33-2.459-1.929-3.57-.943-.73-1.926-1.682-3.933-2.713 1.38.359 2.367.772 3.137 1.234-6.09-11.334-6.582-12.84-8.67-17.74z';

function arcToBeziers(x1, y1, rx, ry, phiDeg, fa, fs, x2, y2, out) {
    if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2)) {
        out.push(['L', x2, y2]);
        return;
    }
    rx = Math.abs(rx);
    ry = Math.abs(ry);
    const phi = phiDeg * Math.PI / 180;
    const cp = Math.cos(phi), sp = Math.sin(phi);
    const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
    const x1p = cp * dx + sp * dy;
    const y1p = -sp * dx + cp * dy;
    const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
    if (lam > 1) {
        const s = Math.sqrt(lam);
        rx *= s;
        ry *= s;
    }
    const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
    const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
    if (den === 0) {
        out.push(['L', x2, y2]);
        return;
    }
    let co = Math.sqrt(Math.max(0, num / den));
    if (fa === fs)
        co = -co;
    const cxp = co * rx * y1p / ry;
    const cyp = -co * ry * x1p / rx;
    const cx = cp * cxp - sp * cyp + (x1 + x2) / 2;
    const cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
    const th1 = Math.atan2((y1p - cyp) / ry, (x1p - cxp) / rx);
    const ux = (x1p - cxp) / rx, uy = (y1p - cyp) / ry;
    const vx = (-x1p - cxp) / rx, vy = (-y1p - cyp) / ry;
    let dth = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    if (!fs && dth > 0)
        dth -= 2 * Math.PI;
    else if (fs && dth < 0)
        dth += 2 * Math.PI;
    const segs = Math.max(1, Math.ceil(Math.abs(dth) / (Math.PI / 2) - 1e-9));
    const delta = dth / segs;
    const t = 4 / 3 * Math.tan(delta / 4);
    const P = (a, b) => [cp * rx * a - sp * ry * b + cx, sp * rx * a + cp * ry * b + cy];
    let th = th1;
    for (let k = 0; k < segs; k++) {
        const c1 = Math.cos(th), s1 = Math.sin(th);
        const c2 = Math.cos(th + delta), s2 = Math.sin(th + delta);
        const e1 = P(c1 - t * s1, s1 + t * c1);
        const e2 = P(c2 + t * s2, s2 - t * c2);
        const e = P(c2, s2);
        out.push(['C', e1[0], e1[1], e2[0], e2[1], e[0], e[1]]);
        th += delta;
    }
}

function parsePath(d) {
    let i = 0;
    const n = d.length;
    const isWs = c => c === ' ' || c === ',' || c === '\n' || c === '\t' || c === '\r';
    const skip = () => { while (i < n && isWs(d[i])) i++; };
    const num = () => {
        skip();
        const m = /^[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/.exec(d.slice(i));
        if (!m)
            throw new Error('bad path data');
        i += m[0].length;
        return parseFloat(m[0]);
    };
    const flag = () => { skip(); return d[i++] === '1' ? 1 : 0; };

    const out = [];
    let cx = 0, cy = 0, sx = 0, sy = 0, lcx = 0, lcy = 0;
    let cmd = '', prev = '';
    for (;;) {
        skip();
        if (i >= n)
            break;
        if (/[a-zA-Z]/.test(d[i]))
            cmd = d[i++];
        else if (!cmd)
            break;
        const rel = cmd === cmd.toLowerCase();
        const C = cmd.toUpperCase();
        switch (C) {
        case 'M': {
            let x = num(), y = num();
            if (rel) { x += cx; y += cy; }
            out.push(['M', x, y]);
            cx = sx = x; cy = sy = y;
            cmd = rel ? 'l' : 'L';
            break;
        }
        case 'L': {
            let x = num(), y = num();
            if (rel) { x += cx; y += cy; }
            out.push(['L', x, y]);
            cx = x; cy = y;
            break;
        }
        case 'H': {
            let x = num();
            if (rel) x += cx;
            out.push(['L', x, cy]);
            cx = x;
            break;
        }
        case 'V': {
            let y = num();
            if (rel) y += cy;
            out.push(['L', cx, y]);
            cy = y;
            break;
        }
        case 'C': {
            let x1 = num(), y1 = num(), x2 = num(), y2 = num(), x = num(), y = num();
            if (rel) { x1 += cx; y1 += cy; x2 += cx; y2 += cy; x += cx; y += cy; }
            out.push(['C', x1, y1, x2, y2, x, y]);
            lcx = x2; lcy = y2; cx = x; cy = y;
            break;
        }
        case 'S': {
            let x2 = num(), y2 = num(), x = num(), y = num();
            if (rel) { x2 += cx; y2 += cy; x += cx; y += cy; }
            const x1 = (prev === 'C' || prev === 'S') ? 2 * cx - lcx : cx;
            const y1 = (prev === 'C' || prev === 'S') ? 2 * cy - lcy : cy;
            out.push(['C', x1, y1, x2, y2, x, y]);
            lcx = x2; lcy = y2; cx = x; cy = y;
            break;
        }
        case 'Q': {
            let qx = num(), qy = num(), x = num(), y = num();
            if (rel) { qx += cx; qy += cy; x += cx; y += cy; }
            out.push(['C', cx + 2 / 3 * (qx - cx), cy + 2 / 3 * (qy - cy),
                x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y), x, y]);
            lcx = qx; lcy = qy; cx = x; cy = y;
            break;
        }
        case 'T': {
            let x = num(), y = num();
            if (rel) { x += cx; y += cy; }
            const qx = (prev === 'Q' || prev === 'T') ? 2 * cx - lcx : cx;
            const qy = (prev === 'Q' || prev === 'T') ? 2 * cy - lcy : cy;
            out.push(['C', cx + 2 / 3 * (qx - cx), cy + 2 / 3 * (qy - cy),
                x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y), x, y]);
            lcx = qx; lcy = qy; cx = x; cy = y;
            break;
        }
        case 'A': {
            const rx = num(), ry = num(), rot = num();
            const fa = flag(), fs = flag();
            let x = num(), y = num();
            if (rel) { x += cx; y += cy; }
            arcToBeziers(cx, cy, rx, ry, rot, fa, fs, x, y, out);
            cx = x; cy = y;
            break;
        }
        case 'Z':
            out.push(['Z']);
            cx = sx; cy = sy;
            cmd = '';
            break;
        default:
            throw new Error(`unsupported command ${cmd}`);
        }
        prev = C;
    }
    return out;
}
// ---- logo-path-end ----

function bounds(cmds) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (x, y) => {
        x0 = Math.min(x0, x); x1 = Math.max(x1, x);
        y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    };
    let cx = 0, cy = 0, sx = 0, sy = 0;
    for (const c of cmds) {
        if (c[0] === 'M') {
            cx = sx = c[1]; cy = sy = c[2];
            add(cx, cy);
        } else if (c[0] === 'L') {
            cx = c[1]; cy = c[2];
            add(cx, cy);
        } else if (c[0] === 'C') {
            for (let i = 1; i <= 16; i++) {
                const t = i / 16, u = 1 - t;
                add(u * u * u * cx + 3 * u * u * t * c[1] + 3 * u * t * t * c[3] + t * t * t * c[5],
                    u * u * u * cy + 3 * u * u * t * c[2] + 3 * u * t * t * c[4] + t * t * t * c[6]);
            }
            cx = c[5]; cy = c[6];
        } else {
            cx = sx; cy = sy;
        }
    }
    if (!(x1 > x0 && y1 > y0))
        return [0, 0, 24, 24];
    return [x0, y0, x1 - x0, y1 - y0];
}

function makeLogo(cmds) {
    return {cmds, vb: bounds(cmds)};
}

function loadLogo(file) {
    const fallback = () => makeLogo(parsePath(ARCH_D));
    if (!file)
        return fallback();
    try {
        const [ok, bytes] = Gio.File.new_for_path(file).load_contents(null);
        if (!ok)
            return fallback();
        const txt = new TextDecoder().decode(bytes);
        const ds = [...txt.matchAll(/<path\b[^>]*?\sd\s*=\s*"([^"]+)"/g)].map(m => m[1]);
        if (!ds.length)
            return fallback();
        return makeLogo(ds.flatMap(d => parsePath(d)));
    } catch (e) {
        console.error(`battground: cannot load logo ${file}: ${e}`);
        return fallback();
    }
}

function findBattery() {
    const base = '/sys/class/power_supply';
    try {
        const en = Gio.File.new_for_path(base).enumerate_children(
            'standard::name', Gio.FileQueryInfoFlags.NONE, null);
        let info;
        while ((info = en.next_file(null))) {
            const name = info.get_name();
            if (name.startsWith('BAT'))
                return `${base}/${name}`;
        }
    } catch (e) {
        // ignore
    }
    return `${base}/BAT0`;
}

function readFile(path) {
    try {
        const [ok, bytes] = Gio.File.new_for_path(path).load_contents(null);
        return ok ? new TextDecoder().decode(bytes).trim() : null;
    } catch (e) {
        return null;
    }
}

function readNum(path) {
    const v = parseFloat(readFile(path) ?? '');
    return Number.isFinite(v) ? v : null;
}

function hex(str, fallback) {
    const m = /^#?([0-9a-f]{6})$/i.exec((str ?? '').trim());
    const v = m ? parseInt(m[1], 16) : fallback;
    return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

function tracePath(cr, cmds) {
    cr.newPath();
    for (const c of cmds) {
        if (c[0] === 'M') cr.moveTo(c[1], c[2]);
        else if (c[0] === 'L') cr.lineTo(c[1], c[2]);
        else if (c[0] === 'C') cr.curveTo(c[1], c[2], c[3], c[4], c[5], c[6]);
        else cr.closePath();
    }
}

function waveFill(cr, x0, x1, level, bottom, amp, lam, phase) {
    const step = (x1 - x0) / 64;
    cr.newPath();
    let first = true;
    for (let x = x0 - lam; x <= x1 + lam; x += step) {
        const y = level + amp * Math.sin(2 * Math.PI * (x + phase) / lam);
        if (first) { cr.moveTo(x, y); first = false; } else cr.lineTo(x, y);
    }
    cr.lineTo(x1 + lam, bottom);
    cr.lineTo(x0 - lam, bottom);
    cr.closePath();
    cr.fill();
}

function halo(cr, cmds, color, opacity, blurLogoUnits, fillBody) {
    const steps = 8;
    tracePath(cr, cmds);
    if (fillBody) {
        cr.setSourceRGBA(color[0], color[1], color[2], opacity);
        cr.fillPreserve();
    }
    if (blurLogoUnits > 0) {
        cr.setLineJoin(Cairo.LineJoin.ROUND);
        cr.setSourceRGBA(color[0], color[1], color[2], opacity / steps);
        for (let i = steps; i >= 1; i--) {
            cr.setLineWidth(2 * blurLogoUnits * i / steps);
            cr.strokePreserve();
        }
    }
    cr.newPath();
}

function fmtTime(secs) {
    if (secs == null || !Number.isFinite(secs) || secs <= 0 || secs > 99 * 3600)
        return null;
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    return `${h}:${String(m).padStart(2, '0')}`;
}

function parseTexts(json) {
    let arr = [];
    try {
        const v = JSON.parse(json);
        if (Array.isArray(v)) arr = v;
    } catch (e) {
        // ignore
    }
    return arr.map(t => ({
        text: String(t.text ?? ''),
        anchor: String(t.anchor ?? 'bottom'),
        x: Number(t.x) || 0,
        y: Number(t.y) || 0,
        size: Number(t.size) > 0 ? Number(t.size) : 3,
        color: hex(t.color, 0x8b909c),
        family: String(t.font ?? 'sans-serif'),
        bold: !!t.bold,
        italic: !!t.italic,
        opacity: Number.isFinite(Number(t.opacity)) ? Math.min(1, Math.max(0, Number(t.opacity))) : 1,
    }));
}

const STATUS_TEXT = {
    'Charging': 'Charging',
    'Discharging': 'On battery',
    'Full': 'Full',
    'Not charging': 'Plugged in',
};

function cssHex(c) {
    return '#' + c.map(v => Math.round(Math.min(1, Math.max(0, v)) * 255)
        .toString(16).padStart(2, '0')).join('');
}

const TEXT_KEYS = /^(texts|text-|info-size|show-(text|time|clock|date|temp|health)$|clock-24h|date-jalali)/;

export default class ArchBatteryExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._layers = [];
        this._pct = 0;
        this._status = 'Unknown';
        this._animId = 0;
        this._animInterval = 0;
        this._transitioning = false;
        this._disp = null;
        this._lastStep = 0;
        this._extras = {secs: null, temp: null, health: null};
        this._minuteKey = '';
        this._night = false;
        this._textSig = '';
        this._shownPct = -1;
        this._staticKey = '';
        this._fpsCap = 0;
        this._noBubbles = false;
        this._noWaves = false;
        this._perf = {ema: 0, n: 0, stalls: 0, last: 0};
        this._bat = findBattery();
        this._bubbles = Array.from({length: 40}, () => ({
            x: 0.1 + Math.random() * 0.8,
            speed: 0.12 + Math.random() * 0.2,
            ph: Math.random(),
            r: 0.008 + Math.random() * 0.018,
        }));

        this._loadCfg();
        this._readBattery(true);
        this._readExtras();
        this._step();
        this._build();

        this._monId = Main.layoutManager.connect('monitors-changed', () => this._build());
        this._setId = this._settings.connect('changed', (_s, key) => {
            this._loadCfg();
            this._resetPerf();
            if (TEXT_KEYS.test(key ?? '')) {
                this._refreshTexts(true);
                return;
            }
            this._disp = null;
            this._build();
            this._queueRepaint();
            this._updateAnim();
        });
        this._pollId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => {
            if (this._readBattery(false)) {
                this._updateAnim();
                this._queueRepaint();
                this._refreshTexts();
            }
            return GLib.SOURCE_CONTINUE;
        });
        this._slowId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
            this._readExtras();
            const night = this._isNight();
            if (night !== this._night) {
                this._night = night;
                for (const l of this._layers) l.dim.visible = night;
                this._refreshTexts(true);
            } else {
                this._refreshTexts();
            }
            return GLib.SOURCE_CONTINUE;
        });
        this._updateAnim();
    }

    disable() {
        for (const id of [this._pollId, this._animId, this._slowId]) {
            if (id) GLib.source_remove(id);
        }
        if (this._monId) Main.layoutManager.disconnect(this._monId);
        if (this._setId) this._settings.disconnect(this._setId);
        this._pollId = this._animId = this._slowId = this._monId = this._setId = 0;
        this._destroyLayers();
        this._settings = null;
        this._cfg = null;
        this._logo = null;
        this._disp = null;
    }

    _loadCfg() {
        const s = this._settings;
        const texts = parseTexts(s.get_string('texts'));
        this._cfg = {
            logoSize: s.get_double('logo-size') / 100,
            bgTransparent: s.get_boolean('bg-transparent'),
            bg: hex(s.get_string('bg-color'), 0x0f1115),
            empty: hex(s.get_string('empty-color'), 0x2a2e37),
            colors: {
                charge: hex(s.get_string('color-charge'), 0x22c55e),
                full: hex(s.get_string('color-full'), 0x22c55e),
                batt: hex(s.get_string('color-battery'), 0xe11d2e),
                low: hex(s.get_string('color-low'), 0xe11d2e),
            },
            autoColor: s.get_boolean('auto-color'),
            autoMid: s.get_int('auto-mid-threshold'),
            autoMidColor: hex(s.get_string('color-auto-mid'), 0xeab308),
            autoHighColor: hex(s.get_string('color-auto-high'), 0x22c55e),
            gradient: s.get_boolean('gradient'),
            gradientStrength: s.get_double('gradient-strength'),
            wave: {
                charge: s.get_boolean('wave-charge'),
                full: s.get_boolean('wave-full'),
                batt: s.get_boolean('wave-battery'),
                low: s.get_boolean('wave-battery'),
            },
            pulseLow: s.get_boolean('pulse-low'),
            lowThreshold: s.get_int('low-threshold'),
            period: s.get_double('wave-period') * 1000,
            waveH: s.get_double('wave-height') / 100,
            fps: s.get_int('fps'),
            adaptive: s.get_boolean('adaptive-performance'),
            bubbles: s.get_boolean('bubbles'),
            bubbleCount: s.get_int('bubble-count'),
            transitionMs: s.get_int('transition-ms'),
            shadow: {
                enabled: s.get_boolean('shadow-enabled'),
                color: hex(s.get_string('shadow-color'), 0x000000),
                opacity: s.get_double('shadow-opacity'),
                blur: s.get_double('shadow-blur'),
                x: s.get_double('shadow-x'),
                y: s.get_double('shadow-y'),
            },
            glow: {
                enabled: s.get_boolean('glow'),
                opacity: s.get_double('glow-intensity'),
                size: s.get_double('glow-size'),
            },
            night: {
                enabled: s.get_boolean('night-dim'),
                start: s.get_int('night-start'),
                end: s.get_int('night-end'),
                amount: s.get_double('night-amount'),
            },
            text: {
                show: s.get_boolean('show-text'),
                anchor: 'below-percent',
                color: hex(s.get_string('text-color'), 0x8b909c),
                family: s.get_string('text-font') || 'sans-serif',
                bold: s.get_boolean('text-bold'),
                italic: s.get_boolean('text-italic'),
                size: s.get_double('text-size'),
                opacity: 1, x: 0, y: 0,
            },
            infoSize: s.get_double('info-size'),
            info: {
                time: s.get_boolean('show-time'),
                clock: s.get_boolean('show-clock'),
                date: s.get_boolean('show-date'),
                temp: s.get_boolean('show-temp'),
                health: s.get_boolean('show-health'),
            },
            clock24: s.get_boolean('clock-24h'),
            jalali: s.get_boolean('date-jalali'),
            notify: {
                low: s.get_boolean('notify-low'),
                levels: s.get_string('notify-low-levels').split(',')
                    .map(v => parseInt(v, 10)).filter(Number.isFinite),
                limit: s.get_boolean('notify-limit'),
                limitLevel: s.get_int('notify-limit-level'),
                full: s.get_boolean('notify-full'),
                plug: s.get_boolean('notify-plug'),
            },
            monitorMode: s.get_string('monitor-mode'),
            texts,
        };

        try {
            this._dateFmt = this._cfg.jalali
                ? new Intl.DateTimeFormat('fa-IR-u-ca-persian',
                    {weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'})
                : new Intl.DateTimeFormat('en-US', {weekday: 'long', month: 'long', day: 'numeric'});
        } catch (e) {
            this._dateFmt = null;
        }

        let file = s.get_string('logo-file');
        if (!file) {
            const preset = s.get_string('logo-preset');
            if (preset && /^[a-z0-9_-]+$/i.test(preset))
                file = GLib.build_filenamev([this.path, 'logos', `${preset}.svg`]);
        }
        this._logo = loadLogo(file);
    }

    _readBattery(initial) {
        const pct = parseInt(readFile(`${this._bat}/capacity`) ?? '', 10);
        const status = readFile(`${this._bat}/status`) ?? 'Unknown';
        const prevPct = this._pct, prevStatus = this._status;
        const changed = (!isNaN(pct) && pct !== prevPct) || status !== prevStatus;
        if (!isNaN(pct)) this._pct = pct;
        this._status = status;
        if (changed && !initial)
            this._checkNotify(prevPct, prevStatus);
        return changed;
    }

    _readExtras() {
        const b = this._bat;
        const useE = readNum(`${b}/energy_now`) !== null;
        const now = readNum(`${b}/${useE ? 'energy_now' : 'charge_now'}`);
        const full = readNum(`${b}/${useE ? 'energy_full' : 'charge_full'}`);
        const design = readNum(`${b}/${useE ? 'energy_full_design' : 'charge_full_design'}`);
        const rate = Math.abs(readNum(`${b}/${useE ? 'power_now' : 'current_now'}`) ?? 0);
        const temp = readNum(`${b}/temp`);

        let secs = null;
        if (rate > 0 && now != null && full != null) {
            if (this._status === 'Charging') secs = (full - now) / rate * 3600;
            else if (this._status === 'Discharging') secs = now / rate * 3600;
        }
        this._extras = {
            secs,
            temp: temp != null ? temp / 10 : null,
            health: (full != null && design) ? Math.min(100, full / design * 100) : null,
        };
    }

    _checkNotify(prevPct, prevStatus) {
        const n = this._cfg.notify;
        const pct = this._pct, st = this._status;
        try {
            if (n.low && st === 'Discharging') {
                for (const lvl of n.levels) {
                    if (prevPct > lvl && pct <= lvl)
                        Main.notify('Battery low', `${pct}% remaining`);
                }
            }
            if (n.limit && st === 'Charging' && prevPct < n.limitLevel && pct >= n.limitLevel)
                Main.notify('Battery charge limit', `Reached ${pct}%. You can unplug the charger.`);
            if (n.full && st === 'Full' && prevStatus !== 'Full')
                Main.notify('Battery full', 'Battery is fully charged.');
            if (n.plug && st !== prevStatus) {
                if (st === 'Charging' && prevStatus === 'Discharging')
                    Main.notify('Charger connected', `${pct}%`);
                else if (st === 'Discharging' && prevStatus !== 'Discharging')
                    Main.notify('Charger disconnected', `${pct}%`);
            }
        } catch (e) {
            console.error(`battground: notify failed: ${e}`);
        }
    }

    _clockStr() {
        const d = new Date();
        const mm = String(d.getMinutes()).padStart(2, '0');
        if (this._cfg.clock24)
            return `${String(d.getHours()).padStart(2, '0')}:${mm}`;
        const h = d.getHours() % 12 || 12;
        return `${h}:${mm} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
    }

    _dateStr() {
        const d = new Date();
        try {
            return this._dateFmt ? this._dateFmt.format(d) : d.toDateString();
        } catch (e) {
            return d.toDateString();
        }
    }

    _vars() {
        const ex = this._extras;
        return {
            percent: `${this._pct}`,
            status: STATUS_TEXT[this._status] ?? this._status,
            time: fmtTime(ex.secs) ?? '--',
            clock: this._clockStr(),
            date: this._dateStr(),
            temp: ex.temp != null ? `${ex.temp.toFixed(1)}°C` : '--',
            health: ex.health != null ? `${Math.round(ex.health)}%` : '--',
        };
    }

    _fmt(str, vars) {
        return str.replace(/\{(percent|status|time|clock|date|temp|health)\}/g, (_m, k) => vars[k]);
    }

    _infoLines(vars) {
        const i = this._cfg.info, ex = this._extras, out = [];
        if (i.time) {
            const t = fmtTime(ex.secs);
            if (t)
                out.push(this._status === 'Charging' ? `${t} until full` : `${t} left`);
        }
        if (i.clock) out.push(vars.clock);
        if (i.date) out.push(vars.date);
        if (i.temp && ex.temp != null) out.push(`Temp ${vars.temp}`);
        if (i.health && ex.health != null) out.push(`Health ${vars.health}`);
        return out;
    }

    _textEntries() {
        const cfg = this._cfg, vars = this._vars(), out = [];
        const tx = cfg.text;
        if (tx.show) {
            const shown = Math.round(this._disp ? this._disp.pct : this._pct);
            out.push({str: `${shown}%`, o: tx});
        }
        const infoO = {...tx, size: cfg.infoSize};
        for (const line of this._infoLines(vars))
            out.push({str: line, o: infoO});
        for (const it of cfg.texts)
            out.push({str: this._fmt(it.text, vars), o: it});
        return out;
    }

    _refreshTexts(force = false) {
        if (!this._cfg || !this._layers.length) return;
        const entries = this._textEntries();
        const sig = JSON.stringify(entries.map(e => [e.str, e.o.anchor, e.o.x, e.o.y, e.o.size,
            e.o.family, e.o.bold, e.o.italic, e.o.opacity, e.o.color]));
        if (!force && sig === this._textSig) return;
        this._textSig = sig;
        for (const layer of this._layers)
            this._syncLabels(layer, entries);
    }

    _syncLabels(layer, entries) {
        const group = Main.layoutManager._backgroundGroup;
        while (layer.labels.length > entries.length)
            layer.labels.pop().destroy();
        while (layer.labels.length < entries.length) {
            const l = new St.Label({reactive: false, text: ''});
            group.add_child(l);
            layer.labels.push(l);
        }
        const {W, H, m} = layer;
        const mrg = Math.min(W, H) * 0.03;
        const nightMul = this._night ? 1 - this._cfg.night.amount : 1;
        let belowY = H * 0.865;

        entries.forEach((e, i) => {
            const l = layer.labels[i], o = e.o, a = o.anchor;
            const px = Math.max(4, H * o.size / 100);
            const family = String(o.family).replace(/["\\;]/g, '');
            l.set_style(`font-family: "${family}"; font-size: ${px.toFixed(1)}px; ` +
                `font-weight: ${o.bold ? 'bold' : 'normal'}; font-style: ${o.italic ? 'italic' : 'normal'}; ` +
                `color: ${cssHex(o.color)};`);
            const centered = a === 'custom' || a === 'below-percent' || a === 'top' ||
                a === 'bottom' || a === 'center';
            l.clutter_text.set_line_alignment(centered ? Pango.Alignment.CENTER
                : (a.endsWith('left') ? Pango.Alignment.LEFT : Pango.Alignment.RIGHT));
            l.set_text(e.str.replace(/\\n/g, '\n'));
            l.opacity = Math.round(255 * o.opacity * nightMul);
            l.ensure_style();
            const [, , w, h] = l.get_preferred_size();

            let x, y;
            if (a === 'custom') {
                x = W * o.x / 100 - w / 2;
                y = H * o.y / 100 - h / 2;
            } else {
                if (a === 'below-percent') y = belowY;
                else if (a.startsWith('top')) y = mrg;
                else if (a.startsWith('bottom')) y = H - mrg - h;
                else y = (H - h) / 2;
                if (centered) x = (W - w) / 2;
                else if (a.endsWith('left')) x = mrg;
                else x = W - mrg - w;
                x += W * o.x / 100;
                y += H * o.y / 100;
            }
            l.set_position(Math.round(m.x + x), Math.round(m.y + y));
            if (a === 'below-percent')
                belowY += h + H * 0.004;
        });
    }

    _mode() {
        if (this._status === 'Charging') return 'charge';
        if (this._status === 'Full' || this._status === 'Not charging') return 'full';
        return this._pct <= this._cfg.lowThreshold ? 'low' : 'batt';
    }

    _targetColor(mode) {
        const cfg = this._cfg;
        if ((mode === 'batt' || mode === 'low') && cfg.autoColor) {
            if (this._pct <= cfg.lowThreshold) return cfg.colors.low;
            if (this._pct <= cfg.autoMid) return cfg.autoMidColor;
            return cfg.autoHighColor;
        }
        return cfg.colors[mode];
    }

    _step() {
        const cfg = this._cfg;
        const target = this._targetColor(this._mode());
        const nowMs = GLib.get_monotonic_time() / 1000;
        if (!this._disp || cfg.transitionMs <= 0) {
            this._disp = {pct: this._pct, col: target.slice()};
            this._lastStep = nowMs;
        } else {
            const dt = Math.min(250, nowMs - (this._lastStep || nowMs));
            this._lastStep = nowMs;
            const k = 1 - Math.exp(-dt / (cfg.transitionMs / 3));
            this._disp.pct += (this._pct - this._disp.pct) * k;
            for (let i = 0; i < 3; i++)
                this._disp.col[i] += (target[i] - this._disp.col[i]) * k;
        }
        const moving = Math.abs(this._disp.pct - this._pct) > 0.05 ||
            target.some((v, i) => Math.abs(v - this._disp.col[i]) > 0.004);
        if (moving !== this._transitioning) {
            this._transitioning = moving;
            this._updateAnim();
        }
        const shown = Math.round(this._disp.pct);
        if (shown !== this._shownPct) {
            this._shownPct = shown;
            this._refreshTexts();
        }
    }

    _effectiveFps() {
        return this._fpsCap ? Math.min(this._cfg.fps, this._fpsCap) : this._cfg.fps;
    }

    _updateAnim() {
        const mode = this._mode();
        const cfg = this._cfg;
        const animated = (cfg.wave[mode] && !this._noWaves) ||
            (mode === 'low' && cfg.pulseLow) ||
            (mode === 'charge' && cfg.bubbles && !this._noBubbles) ||
            this._transitioning;
        const interval = Math.max(10, Math.round(1000 / this._effectiveFps()));
        if (animated && (!this._animId || interval !== this._animInterval)) {
            if (this._animId) GLib.source_remove(this._animId);
            this._animInterval = interval;
            this._perf.last = 0;
            const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, interval, () => {
                const now = GLib.get_monotonic_time() / 1000;
                if (this._perf.last)
                    this._perfSample(now - this._perf.last, interval);
                this._perf.last = now;
                this._queueRepaint();
                return this._animId === id ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE;
            });
            this._animId = id;
        } else if (!animated && this._animId) {
            GLib.source_remove(this._animId);
            this._animId = 0;
        }
    }

    _perfSample(dt, interval) {
        if (!this._cfg || !this._cfg.adaptive) return;
        const p = this._perf;
        p.ema = p.ema ? p.ema * 0.85 + dt * 0.15 : dt;
        p.n++;
        if (dt > Math.max(250, interval * 8)) p.stalls++;
        if ((p.n >= 20 && p.ema > interval * 1.7) || p.stalls >= 2)
            this._degrade(p.ema, interval);
    }

    _degrade(ema, interval) {
        const p = this._perf;
        p.ema = 0; p.n = 0; p.stalls = 0; p.last = 0;
        const cur = this._effectiveFps();
        let what;
        if (cur > 8) {
            this._fpsCap = Math.max(5, Math.floor(cur / 2));
            what = `frame rate lowered to ${this._fpsCap}`;
        } else if (this._cfg.bubbles && !this._noBubbles) {
            this._noBubbles = true;
            what = 'bubbles disabled';
        } else if (!this._noWaves) {
            this._noWaves = true;
            what = 'waves disabled';
        } else {
            return;
        }
        console.warn(`battground: shell is slow (frame ${ema.toFixed(0)} ms, wanted ${interval} ms): ${what}`);
        this._updateAnim();
    }

    _resetPerf() {
        this._fpsCap = 0;
        this._noBubbles = false;
        this._noWaves = false;
        this._perf = {ema: 0, n: 0, stalls: 0, last: 0};
    }

    _queueRepaint() {
        if (!this._cfg) return;
        this._step();
        this._syncStatic();
        for (const l of this._layers) l.fill.queue_repaint();
    }

    _syncStatic() {
        const key = this._cfg.glow.enabled
            ? this._targetColor(this._mode()).map(v => Math.round(v * 255)).join(',') : '';
        if (key !== this._staticKey) {
            this._staticKey = key;
            for (const l of this._layers) l.stat.queue_repaint();
        }
    }

    _destroyLayers() {
        for (const l of this._layers) {
            for (const a of l.actors) a.destroy();
            for (const a of l.labels) a.destroy();
        }
        this._layers = [];
        this._textSig = '';
    }

    _build() {
        this._destroyLayers();
        if (!this._cfg) return;
        const lm = Main.layoutManager;
        const cfg = this._cfg;
        const [vx, vy, vw, vh] = this._logo.vb;
        const group = lm._backgroundGroup;
        const mode = cfg.monitorMode;
        this._night = this._isNight();

        lm.monitors.forEach((m, idx) => {
            const isPrimary = idx === lm.primaryIndex;
            if (mode === 'primary' && !isPrimary) return;
            if (mode === 'secondary' && isPrimary) return;

            const W = m.width, H = m.height;
            const s = Math.min(W, H) * cfg.logoSize / Math.max(vw, vh);
            const lw = Math.max(1, Math.ceil(vw * s));
            const lh = Math.max(1, Math.ceil(vh * s));
            const lx = Math.round(m.x + (W - vw * s) / 2);
            const ly = Math.round(m.y + (H - vh * s) / 2);

            let M = 0;
            const sh = cfg.shadow, gl = cfg.glow;
            if (sh.enabled && sh.opacity > 0)
                M = Math.max(M, Math.ceil(sh.blur + Math.max(Math.abs(sh.x), Math.abs(sh.y))) + 2);
            if (gl.enabled && gl.opacity > 0)
                M = Math.max(M, Math.ceil(gl.size) + 2);

            const layer = {m, W, H, s, M, actors: [], labels: []};
            const add = a => { group.add_child(a); layer.actors.push(a); return a; };

            layer.bg = add(new St.Widget({
                reactive: false,
                style: `background-color: ${cssHex(cfg.bg)};`,
            }));
            layer.bg.set_position(m.x, m.y);
            layer.bg.set_size(W, H);
            layer.bg.visible = !cfg.bgTransparent;

            layer.stat = add(new St.DrawingArea({reactive: false}));
            layer.stat.set_position(lx - M, ly - M);
            layer.stat.set_size(lw + 2 * M, lh + 2 * M);
            layer.stat.connect('repaint', a => this._paintStatic(a, layer));

            layer.fill = add(new St.DrawingArea({reactive: false}));
            layer.fill.set_position(lx, ly);
            layer.fill.set_size(lw, lh);
            layer.fill.connect('repaint', a => this._paintFill(a, layer));

            layer.dim = add(new St.Widget({
                reactive: false,
                style: `background-color: rgba(0, 0, 0, ${cfg.night.amount});`,
            }));
            layer.dim.set_position(m.x, m.y);
            layer.dim.set_size(W, H);
            layer.dim.visible = this._night;

            this._layers.push(layer);
        });

        this._staticKey = cfg.glow.enabled
            ? this._targetColor(this._mode()).map(v => Math.round(v * 255)).join(',') : '';
        this._refreshTexts(true);
    }

    _isNight() {
        const n = this._cfg.night;
        if (!n.enabled) return false;
        const h = new Date().getHours();
        return n.start === n.end ? false
            : (n.start < n.end ? (h >= n.start && h < n.end) : (h >= n.start || h < n.end));
    }

    _paintStatic(area, layer) {
        const cfg = this._cfg, logo = this._logo;
        if (!cfg || !logo) return;
        const cr = area.get_context();
        const [vx, vy] = logo.vb;
        const s = layer.s;

        cr.save();
        cr.translate(layer.M, layer.M);
        cr.scale(s, s);
        cr.translate(-vx, -vy);

        const sh = cfg.shadow;
        if (sh.enabled && sh.opacity > 0) {
            cr.save();
            cr.translate(sh.x / s, sh.y / s);
            halo(cr, logo.cmds, sh.color, sh.opacity, sh.blur / s, true);
            cr.restore();
        }
        if (cfg.glow.enabled && cfg.glow.opacity > 0) {
            halo(cr, logo.cmds, this._targetColor(this._mode()),
                cfg.glow.opacity, cfg.glow.size / s, false);
        }
        tracePath(cr, logo.cmds);
        cr.setSourceRGBA(cfg.empty[0], cfg.empty[1], cfg.empty[2], 1);
        cr.fill();

        cr.restore();
        cr.$dispose();
    }

    _paintFill(area, layer) {
        const cfg = this._cfg, logo = this._logo;
        if (!cfg || !logo || !this._disp) return;
        const cr = area.get_context();
        const mode = this._mode();
        const pct = this._disp.pct;
        const col = this._disp.col;
        const now = GLib.get_monotonic_time() / 1000;
        const rgb = (c, a = 1) => cr.setSourceRGBA(c[0], c[1], c[2], a);
        const [vx, vy, vw, vh] = logo.vb;

        cr.save();
        cr.scale(layer.s, layer.s);
        cr.translate(-vx, -vy);
        tracePath(cr, logo.cmds);
        cr.clip();

        const waving = cfg.wave[mode] && !this._noWaves;
        const amp = waving ? vh * cfg.waveH : 0;
        const level = vy + (vh + 2 * amp) * (1 - pct / 100) - amp;
        const bottom = vy + vh + 1;
        let alpha = 1;
        if (mode === 'low' && cfg.pulseLow) {
            const t = (now % 3000) / 3000;
            alpha = 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(2 * Math.PI * t));
        }

        const setFill = () => {
            if (cfg.gradient) {
                const g = new Cairo.LinearGradient(0, vy, 0, vy + vh);
                const st = cfg.gradientStrength;
                g.addColorStopRGBA(0, col[0] + (1 - col[0]) * st, col[1] + (1 - col[1]) * st,
                    col[2] + (1 - col[2]) * st, alpha);
                g.addColorStopRGBA(1, col[0] * (1 - st), col[1] * (1 - st), col[2] * (1 - st), alpha);
                cr.setSource(g);
            } else {
                rgb(col, alpha);
            }
        };

        if (waving) {
            const t = (now % cfg.period) / cfg.period;
            cr.setSourceRGBA(col[0] * 0.6, col[1] * 0.6, col[2] * 0.6, alpha);
            waveFill(cr, vx, vx + vw, level, bottom, amp * 0.8, vw / 3, -t * vw / 3);
            setFill();
            waveFill(cr, vx, vx + vw, level, bottom, amp, vw / 2, t * vw / 2);
        } else {
            setFill();
            cr.rectangle(vx, level, vw, bottom - level);
            cr.fill();
        }

        if (mode === 'charge' && cfg.bubbles && !this._noBubbles) {
            const span = vy + vh - level;
            const t = now / 1000;
            const n = Math.min(cfg.bubbleCount, this._bubbles.length);
            for (let i = 0; i < n; i++) {
                const b = this._bubbles[i];
                const f = (t * b.speed + b.ph) % 1;
                const x = vx + vw * (b.x + 0.03 * Math.sin(t * 2 + b.ph * 6.283));
                const y = vy + vh - f * span;
                cr.newPath();
                cr.arc(x, y, vw * b.r, 0, 2 * Math.PI);
                cr.setSourceRGBA(1, 1, 1, 0.08 + 0.28 * (1 - f));
                cr.fill();
            }
        }
        cr.restore();
        cr.$dispose();
    }
}
