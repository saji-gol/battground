import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const BIND = Gio.SettingsBindFlags.DEFAULT;

const LOGO_NAMES = {
    almalinux: 'AlmaLinux', alpinelinux: 'Alpine Linux', archlinux: 'Arch Linux',
    artixlinux: 'Artix Linux', centos: 'CentOS', debian: 'Debian', deepin: 'Deepin',
    elementary: 'elementary OS', endeavouros: 'EndeavourOS', fedora: 'Fedora',
    freebsd: 'FreeBSD', garudalinux: 'Garuda Linux', gentoo: 'Gentoo',
    kalilinux: 'Kali Linux', kdeneon: 'KDE neon', linux: 'Linux (Tux)',
    linuxmint: 'Linux Mint', manjaro: 'Manjaro', mxlinux: 'MX Linux', netbsd: 'NetBSD',
    nixos: 'NixOS', openbsd: 'OpenBSD', opensuse: 'openSUSE',
    parrotsecurity: 'Parrot Security', popos: 'Pop!_OS', qubesos: 'Qubes OS',
    raspberrypi: 'Raspberry Pi', redhat: 'Red Hat', rockylinux: 'Rocky Linux',
    slackware: 'Slackware', solus: 'Solus', tails: 'Tails', ubuntu: 'Ubuntu',
    voidlinux: 'Void Linux', zorin: 'Zorin OS',
};

const ANCHORS = [
    ['below-percent', 'Under the percentage'],
    ['top-left', 'Top left'],
    ['top', 'Top center'],
    ['top-right', 'Top right'],
    ['left', 'Middle left'],
    ['center', 'Center'],
    ['right', 'Middle right'],
    ['bottom-left', 'Bottom left'],
    ['bottom', 'Bottom center'],
    ['bottom-right', 'Bottom right'],
    ['custom', 'Custom position (X, Y)'],
];

function addGroup(page, title, description = '') {
    const g = new Adw.PreferencesGroup({title, description});
    page.add(g);
    return g;
}

function addPage(window, title, icon) {
    const p = new Adw.PreferencesPage({title, icon_name: icon});
    window.add(p);
    return p;
}

function switchRow(group, settings, key, title, subtitle = '') {
    const row = new Adw.SwitchRow({title, subtitle});
    settings.bind(key, row, 'active', BIND);
    group.add(row);
    return row;
}

function spinRow(group, settings, key, title, lower, upper, step, digits = 0, subtitle = '') {
    const row = new Adw.SpinRow({
        title,
        subtitle,
        digits,
        adjustment: new Gtk.Adjustment({
            lower, upper,
            step_increment: step,
            page_increment: step * 10,
        }),
    });
    settings.bind(key, row, 'value', BIND);
    group.add(row);
    return row;
}

function entryRow(group, settings, key, title) {
    const row = new Adw.EntryRow({title});
    settings.bind(key, row, 'text', BIND);
    group.add(row);
    return row;
}

function toHex(c) {
    return '#' + [c.red, c.green, c.blue]
        .map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
}

function colorRowCustom(parent, title, getHex, setHex) {
    const row = new Adw.ActionRow({title});
    const button = new Gtk.ColorDialogButton({
        dialog: new Gtk.ColorDialog({with_alpha: false}),
        valign: Gtk.Align.CENTER,
    });
    const rgba = new Gdk.RGBA();
    rgba.parse(getHex());
    button.set_rgba(rgba);
    button.connect('notify::rgba', () => setHex(toHex(button.get_rgba())));
    row.add_suffix(button);
    row.activatable_widget = button;
    if (parent.add_row) parent.add_row(row);
    else parent.add(row);
    return row;
}

function colorRow(group, settings, key, title) {
    return colorRowCustom(group, title,
        () => settings.get_string(key), h => settings.set_string(key, h));
}

function comboRow(group, settings, key, title, items) {
    const row = new Adw.ComboRow({
        title,
        model: Gtk.StringList.new(items.map(i => i[1])),
    });
    const cur = items.findIndex(i => i[0] === settings.get_string(key));
    row.selected = cur >= 0 ? cur : 0;
    row.connect('notify::selected', () => {
        const it = items[row.selected];
        if (it) settings.set_string(key, it[0]);
    });
    group.add(row);
    return row;
}

function fontButtonRow(parent, title, getFamily, setFamily) {
    const row = new Adw.ActionRow({title});
    const btn = new Gtk.FontDialogButton({
        dialog: new Gtk.FontDialog(),
        valign: Gtk.Align.CENTER,
    });
    btn.set_font_desc(Pango.FontDescription.from_string(getFamily() || 'sans-serif'));
    btn.connect('notify::font-desc', () => {
        const fam = btn.get_font_desc()?.get_family();
        if (fam) setFamily(fam);
    });
    row.add_suffix(btn);
    row.activatable_widget = btn;
    if (parent.add_row) parent.add_row(row);
    else parent.add(row);
    return row;
}

export default class ArchBatteryPrefs extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window._settings = settings;
        window.set_default_size(620, 800);

        this._pageGeneral(window, settings);
        this._pageAnimation(window, settings);
        this._pageEffects(window, settings);
        this._pageText(window, settings);
        this._pageBehavior(window, settings);
    }

    // ================= Logo & Colors =================
    _pageGeneral(window, settings) {
        const page = addPage(window, 'Logo & Colors', 'preferences-desktop-wallpaper-symbolic');

        const logo = addGroup(page, 'Logo',
            'Pick a bundled logo or use your own SVG. A custom file overrides the bundled logo.');

        const items = [];
        try {
            const dir = Gio.File.new_for_path(GLib.build_filenamev([this.path, 'logos']));
            const en = dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
            let info;
            while ((info = en.next_file(null))) {
                const n = info.get_name();
                if (n.endsWith('.svg')) {
                    const id = n.slice(0, -4);
                    items.push([id, LOGO_NAMES[id] ?? id]);
                }
            }
        } catch (e) {
            // no logos folder
        }
        items.sort((a, b) => a[1].localeCompare(b[1]));
        if (items.length)
            comboRow(logo, settings, 'logo-preset', 'Bundled logo', items);

        const fileRow = new Adw.ActionRow({title: 'Custom logo (SVG file)'});
        const updateFileRow = () => {
            fileRow.subtitle = settings.get_string('logo-file') || 'Not set (using the bundled logo)';
        };
        updateFileRow();
        settings.connect('changed::logo-file', updateFileRow);
        const chooseBtn = new Gtk.Button({label: 'Choose…', valign: Gtk.Align.CENTER});
        chooseBtn.connect('clicked', () => {
            const dialog = new Gtk.FileDialog({title: 'Choose an SVG logo'});
            const filter = new Gtk.FileFilter({name: 'SVG images'});
            filter.add_pattern('*.svg');
            filter.add_mime_type('image/svg+xml');
            const filters = new Gio.ListStore({item_type: Gtk.FileFilter});
            filters.append(filter);
            dialog.set_filters(filters);
            dialog.open(window, null, (d, res) => {
                try {
                    settings.set_string('logo-file', d.open_finish(res).get_path());
                } catch (e) {
                    // cancelled
                }
            });
        });
        const clearBtn = new Gtk.Button({
            icon_name: 'edit-clear-symbolic',
            tooltip_text: 'Remove the custom logo',
            valign: Gtk.Align.CENTER,
        });
        clearBtn.connect('clicked', () => settings.set_string('logo-file', ''));
        fileRow.add_suffix(chooseBtn);
        fileRow.add_suffix(clearBtn);
        logo.add(fileRow);
        spinRow(logo, settings, 'logo-size', 'Logo size (%)', 20, 100, 1, 1);

        const colors = addGroup(page, 'Colors');
        switchRow(colors, settings, 'bg-transparent', 'Transparent background',
            'Do not paint a background; the normal wallpaper stays visible');
        colorRow(colors, settings, 'bg-color', 'Background color');
        colorRow(colors, settings, 'empty-color', 'Empty part of the logo');
        colorRow(colors, settings, 'color-charge', 'Charging');
        colorRow(colors, settings, 'color-full', 'Full / not charging');
        colorRow(colors, settings, 'color-battery', 'On battery');
        colorRow(colors, settings, 'color-low', 'Low battery');
        spinRow(colors, settings, 'low-threshold', 'Low battery threshold (%)', 1, 99, 1);

        const auto = addGroup(page, 'Automatic color on battery',
            'Replaces the "On battery" color by percentage: high / middle / low.');
        switchRow(auto, settings, 'auto-color', 'Enable automatic color');
        colorRow(auto, settings, 'color-auto-high', 'High color');
        colorRow(auto, settings, 'color-auto-mid', 'Middle color');
        spinRow(auto, settings, 'auto-mid-threshold', 'Middle color below (%)', 2, 99, 1,
            0, 'Below the low threshold the "Low battery" color is used');

        const grad = addGroup(page, 'Gradient');
        switchRow(grad, settings, 'gradient', 'Gradient on the filled part');
        spinRow(grad, settings, 'gradient-strength', 'Gradient strength', 0, 0.9, 0.05, 2);
    }

    // ================= Animation =================
    _pageAnimation(window, settings) {
        const page = addPage(window, 'Animation', 'media-playback-start-symbolic');

        const wave = addGroup(page, 'Waves');
        switchRow(wave, settings, 'wave-charge', 'Waves while charging');
        switchRow(wave, settings, 'wave-full', 'Waves when full / not charging');
        switchRow(wave, settings, 'wave-battery', 'Waves on battery', 'Also applies to low battery');
        spinRow(wave, settings, 'wave-period', 'Seconds per wave cycle', 0.5, 10, 0.1, 1);
        spinRow(wave, settings, 'wave-height', 'Wave height (%)', 0.5, 10, 0.1, 1);

        const other = addGroup(page, 'Other animations');
        switchRow(other, settings, 'pulse-low', 'Pulse on low battery');
        switchRow(other, settings, 'bubbles', 'Bubbles while charging');
        spinRow(other, settings, 'bubble-count', 'Number of bubbles', 1, 40, 1);
        spinRow(other, settings, 'transition-ms', 'Smooth transition (ms)', 0, 3000, 50, 0,
            '0 = instant. Level and color change smoothly');

        const perf = addGroup(page, 'Performance');
        spinRow(perf, settings, 'fps', 'Frame rate', 5, 60, 1, 0, 'Lower values use less CPU');
        switchRow(perf, settings, 'adaptive-performance', 'Adaptive performance',
            'If the desktop becomes slow, automatically lower the frame rate, then disable bubbles and waves ' +
            '(temporary, settings are not changed)');
    }

    // ================= Effects =================
    _pageEffects(window, settings) {
        const page = addPage(window, 'Effects', 'applications-graphics-symbolic');

        const shadow = addGroup(page, 'Shadow');
        switchRow(shadow, settings, 'shadow-enabled', 'Enable shadow');
        colorRow(shadow, settings, 'shadow-color', 'Shadow color');
        spinRow(shadow, settings, 'shadow-opacity', 'Intensity', 0, 1, 0.05, 2);
        spinRow(shadow, settings, 'shadow-blur', 'Blur (px)', 0, 80, 1);
        spinRow(shadow, settings, 'shadow-x', 'Horizontal offset (px)', -100, 100, 1);
        spinRow(shadow, settings, 'shadow-y', 'Vertical offset (px)', -100, 100, 1);

        const glow = addGroup(page, 'Glow', 'A soft glow around the logo in the current state color.');
        switchRow(glow, settings, 'glow', 'Enable glow');
        spinRow(glow, settings, 'glow-intensity', 'Intensity', 0, 1, 0.05, 2);
        spinRow(glow, settings, 'glow-size', 'Size (px)', 0, 120, 1);

        const night = addGroup(page, 'Night dimming',
            'Darkens the logo area and text during the chosen hours.');
        switchRow(night, settings, 'night-dim', 'Enable night dimming');
        spinRow(night, settings, 'night-start', 'Starts at hour', 0, 23, 1);
        spinRow(night, settings, 'night-end', 'Ends at hour', 0, 23, 1);
        spinRow(night, settings, 'night-amount', 'Dimming amount', 0, 0.9, 0.05, 2);
    }

    // ================= Text =================
    _pageText(window, settings) {
        const page = addPage(window, 'Text', 'format-text-bold-symbolic');

        const pct = addGroup(page, 'Percentage text');
        switchRow(pct, settings, 'show-text', 'Show percentage');
        colorRow(pct, settings, 'text-color', 'Text color');
        fontButtonRow(pct, 'Font',
            () => settings.get_string('text-font'),
            fam => settings.set_string('text-font', fam));
        switchRow(pct, settings, 'text-bold', 'Bold');
        switchRow(pct, settings, 'text-italic', 'Italic');
        spinRow(pct, settings, 'text-size', 'Text size (% of screen height)', 1, 20, 0.1, 1);

        const info = addGroup(page, 'Info lines under the percentage',
            'Use the same font and color as the percentage.');
        switchRow(info, settings, 'show-time', 'Time remaining',
            'Needs power data from the battery (not available on every laptop)');
        switchRow(info, settings, 'show-clock', 'Clock');
        switchRow(info, settings, 'clock-24h', '24 hour clock');
        switchRow(info, settings, 'show-date', 'Date');
        switchRow(info, settings, 'date-jalali', 'Persian (Jalali) calendar');
        switchRow(info, settings, 'show-temp', 'Battery temperature',
            'Only shown if the system reports it');
        switchRow(info, settings, 'show-health', 'Battery health',
            'Current full capacity compared to design capacity');
        spinRow(info, settings, 'info-size', 'Info text size (% of screen height)', 1, 12, 0.1, 1);

        this._buildTexts(page, settings);
    }

    _buildTexts(page, settings) {
        const group = addGroup(page, 'Custom texts',
            'Add any number of notes. Placeholders: {percent} {status} {time} {clock} {date} {temp} {health}. ' +
            'Type \\n for a new line.');
        const addBtn = new Gtk.Button({
            icon_name: 'list-add-symbolic',
            tooltip_text: 'Add a text',
            valign: Gtk.Align.CENTER,
        });
        group.set_header_suffix(addBtn);

        const load = () => {
            try {
                const v = JSON.parse(settings.get_string('texts'));
                return Array.isArray(v) ? v : [];
            } catch (e) {
                return [];
            }
        };
        const items = load();
        const save = () => settings.set_string('texts', JSON.stringify(items));
        let rows = [];

        const anchorLabel = a => (ANCHORS.find(x => x[0] === a) ?? ANCHORS[0])[1];
        const preview = it => (it.text && it.text.trim()) ? it.text.replace(/\\n/g, ' ') : '(empty)';

        const makeRow = it => {
            const row = new Adw.ExpanderRow({title: preview(it), subtitle: anchorLabel(it.anchor)});

            const entry = new Adw.EntryRow({title: 'Text', text: it.text ?? ''});
            entry.connect('changed', () => {
                it.text = entry.text;
                row.title = preview(it);
                save();
            });
            row.add_row(entry);

            const combo = new Adw.ComboRow({
                title: 'Position',
                model: Gtk.StringList.new(ANCHORS.map(a => a[1])),
            });
            const ai = ANCHORS.findIndex(a => a[0] === it.anchor);
            combo.selected = ai >= 0 ? ai : 8;
            combo.connect('notify::selected', () => {
                it.anchor = ANCHORS[combo.selected][0];
                row.subtitle = anchorLabel(it.anchor);
                save();
            });
            row.add_row(combo);

            const numRow = (title, subtitle, key, lo, hi, step, digits) => {
                const r = new Adw.SpinRow({
                    title, subtitle, digits,
                    adjustment: new Gtk.Adjustment({
                        lower: lo, upper: hi, step_increment: step, page_increment: step * 10,
                        value: Number(it[key] ?? 0),
                    }),
                });
                r.connect('notify::value', () => {
                    it[key] = r.value;
                    save();
                });
                row.add_row(r);
            };
            numRow('X (%)', 'Offset from the position, or the absolute X for "Custom"',
                'x', -100, 200, 0.5, 1);
            numRow('Y (%)', 'Offset from the position, or the absolute Y for "Custom"',
                'y', -100, 200, 0.5, 1);
            numRow('Size (% of screen height)', '', 'size', 0.5, 30, 0.1, 1);
            numRow('Opacity', '0 to 1', 'opacity', 0, 1, 0.05, 2);

            colorRowCustom(row, 'Color', () => it.color ?? '#8b909c', h => { it.color = h; save(); });
            fontButtonRow(row, 'Font', () => it.font ?? 'sans-serif', f => { it.font = f; save(); });

            const bold = new Adw.SwitchRow({title: 'Bold', active: !!it.bold});
            bold.connect('notify::active', () => { it.bold = bold.active; save(); });
            row.add_row(bold);
            const italic = new Adw.SwitchRow({title: 'Italic', active: !!it.italic});
            italic.connect('notify::active', () => { it.italic = italic.active; save(); });
            row.add_row(italic);

            const delRow = new Adw.ActionRow({title: 'Remove this text'});
            const delBtn = new Gtk.Button({
                label: 'Remove',
                valign: Gtk.Align.CENTER,
                css_classes: ['destructive-action'],
            });
            delBtn.connect('clicked', () => {
                const i = items.indexOf(it);
                if (i >= 0) items.splice(i, 1);
                save();
                rebuild();
            });
            delRow.add_suffix(delBtn);
            row.add_row(delRow);
            return row;
        };

        const rebuild = () => {
            for (const r of rows) group.remove(r);
            rows = [];
            for (const it of items) {
                const r = makeRow(it);
                group.add(r);
                rows.push(r);
            }
        };

        addBtn.connect('clicked', () => {
            items.push({
                text: 'Note', anchor: 'bottom', x: 0, y: 0, size: 3,
                color: '#8b909c', font: 'sans-serif', bold: false, italic: false, opacity: 1,
            });
            save();
            rebuild();
            rows[rows.length - 1].expanded = true;
        });

        rebuild();
    }

    // ================= Behavior =================
    _pageBehavior(window, settings) {
        const page = addPage(window, 'Behavior', 'preferences-system-symbolic');

        const mon = addGroup(page, 'Monitors');
        comboRow(mon, settings, 'monitor-mode', 'Draw on', [
            ['all', 'All monitors'],
            ['primary', 'Primary monitor only'],
            ['secondary', 'Secondary monitors only'],
        ]);

        const notif = addGroup(page, 'Notifications');
        switchRow(notif, settings, 'notify-low', 'Low battery levels',
            'Notify when the battery drops below these levels');
        entryRow(notif, settings, 'notify-low-levels', 'Levels (comma separated)');
        switchRow(notif, settings, 'notify-limit', 'Charge limit reached',
            'Notify when charging reaches the level below');
        spinRow(notif, settings, 'notify-limit-level', 'Charge limit (%)', 1, 100, 1);
        switchRow(notif, settings, 'notify-full', 'Battery full');
        switchRow(notif, settings, 'notify-plug', 'Charger connected / disconnected');

        const reset = addGroup(page, 'Reset');
        const resetRow = new Adw.ActionRow({title: 'Restore all defaults'});
        const resetAll = new Gtk.Button({
            label: 'Reset',
            valign: Gtk.Align.CENTER,
            css_classes: ['destructive-action'],
        });
        resetAll.connect('clicked', () => {
            for (const k of settings.list_keys())
                settings.reset(k);
            window.close();
        });
        resetRow.add_suffix(resetAll);
        reset.add(resetRow);
    }
}
