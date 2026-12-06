//! The project's debug file, `debug.toml`: the nets Debug watches and drives.
//!
//! A project file held in memory like the sources (`project::is_debug_file`),
//! so these work on its text. Logix Engine reads it in a debug build
//! (`build`'s `debug_file`, from the build folder's copy) and
//! owns its format (its `docs/debugger.md`, schema `logix-debug-v1.json`).
//! The IDE reads it here to know which nets are chosen, and its net picker
//! rewrites only the parts it owns (its Debugger settings: `clock`,
//! `clock_mhz` and the `uplink`'s UART and baud rate; the `[[watch]]`,
//! `[[drive]]` and `[[test_point]]` entries), with `toml_edit`, so the user's
//! comments and other settings (triggers, counters, formats, names) stay.
//! The Debugger window's layout (its rows dragged into a new order, its
//! read rate and chart span, and the formats and colors chosen for its rows)
//! is written the same way (`set_layout`): it reorders the entries, sets
//! their `format` and `color`, and sets `[panel]`.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use toml_edit::{value, ArrayOfTables, DocumentMut, InlineTable, Item, Table};

use crate::engine::DEBUG_FILE;

/// The first line of a new debug file, so editors can check it.
const SCHEMA_LINE: &str = "#:schema https://www.openlogix.org/schemas/logix-debug-v1.json\n";

/// The net picker's Debugger settings (the user's request, 2026-12-04):
/// what the debugger runs on and how it reaches the computer.
#[derive(Debug, Default, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    /// The clock: a top-level port (`clk`) or an internal net's path from
    /// the top module (`main.u_pll.clk_out`); empty when unset.
    pub clock: String,
    /// The clock's frequency in MHz: needed for an internal clock, else
    /// the board's clock pin gives it.
    pub clock_mhz: Option<f64>,
    /// The board's UART, by its resource name (`uart`); None with pins.
    pub uart: Option<String>,
    /// Instead of `uart`, the FPGA pins the debugger transmits and
    /// receives on, such as a USB serial adapter's.
    pub tx: Option<String>,
    pub rx: Option<String>,
    /// Bits per second; None is the engine's default, 115200.
    pub baud: Option<u32>,
}

/// A test point the picker shows: one net wired to FPGA pins (R20 of
/// Logix Engine's `docs/debugger.md`), its pins most significant bit first.
#[derive(Debug, Default, Clone, Serialize, Deserialize, PartialEq)]
pub struct TestPoint {
    pub net: String,
    pub pins: Vec<String>,
}

/// An entry naming a list of nets (`net = ["main.a", "main.b"]`, read as
/// one value), which the picker doesn't show but checks: a list with a net
/// the design no longer has can only be dropped.
#[derive(Debug, Default, Clone, Serialize, Deserialize, PartialEq)]
pub struct NetList {
    /// `watch`, `drive` or `test_point`.
    pub section: String,
    pub nets: Vec<String>,
}

/// What the IDE needs from a project's debug file.
#[derive(Debug, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DebugConfig {
    /// Whether the project has a debug file.
    pub exists: bool,
    /// Why the file can't be read (it isn't valid TOML), or None: the
    /// picker then starts empty, and Debug writes a new file in its place.
    pub error: Option<String>,
    /// Its Debugger settings.
    #[serde(flatten)]
    pub settings: Settings,
    /// The watched nets, by path (only entries with one net).
    pub watch: Vec<String>,
    /// The driven nets, by path (only entries with one net).
    pub drive: Vec<String>,
    /// The test points (only entries with one net; no pins when the
    /// entry has none).
    pub test_points: Vec<TestPoint>,
    /// The entries naming a list of nets.
    pub net_lists: Vec<NetList>,
    /// What the file has that Logix Engine would refuse and Debug leaves
    /// out when it writes the file (an entry without a net, an unknown
    /// setting, a value of the wrong kind), each said for people.
    pub unusable: Vec<String>,
    /// Whether any net is chosen at all, including entries the picker
    /// doesn't show (a net list).
    pub has_nets: bool,
}

/// Reads the project's debug file; none is an empty config, and one that
/// isn't valid TOML is an empty config with its `error`.
pub fn read(text: Option<&str>) -> Result<DebugConfig, String> {
    text.map_or_else(|| Ok(DebugConfig::default()), parse)
}

fn parse(text: &str) -> Result<DebugConfig, String> {
    let mut doc: DocumentMut = match text.parse() {
        Ok(doc) => doc,
        Err(e) => {
            return Ok(DebugConfig {
                exists: true,
                error: Some(format!("{DEBUG_FILE} isn't valid TOML: {e}")),
                ..DebugConfig::default()
            })
        }
    };
    let unusable = clean(&mut doc);
    let mut net_lists = Vec::new();
    let mut nets = |key: &str| -> (Vec<String>, usize) {
        let Some(arr) = doc.get(key).and_then(Item::as_array_of_tables) else {
            return (Vec::new(), 0);
        };
        let mut single = Vec::new();
        for t in arr.iter() {
            match net_of(t) {
                Some(Net::One(n)) => single.push(n),
                Some(Net::List(nets)) => net_lists.push(NetList {
                    section: key.to_string(),
                    nets,
                }),
                None => {}
            }
        }
        (single, arr.len())
    };
    let (watch, nw) = nets("watch");
    let (drive, nd) = nets("drive");
    let points = doc.get("test_point").and_then(Item::as_array_of_tables);
    let nt = points.map_or(0, ArrayOfTables::len);
    let mut test_points = Vec::new();
    for t in points.into_iter().flat_map(|arr| arr.iter()) {
        match net_of(t) {
            Some(Net::One(net)) => test_points.push(TestPoint {
                net,
                pins: t.get("pin").map(pins_of).unwrap_or_default(),
            }),
            Some(Net::List(nets)) => net_lists.push(NetList {
                section: "test_point".into(),
                nets,
            }),
            None => {}
        }
    }
    let text_of = |item: Option<&Item>, key: &str| {
        item.and_then(|i| i.get(key))
            .and_then(Item::as_str)
            .map(str::to_string)
    };
    let uplink = doc.get("uplink");
    let settings = Settings {
        clock: text_of(Some(doc.as_item()), "clock").unwrap_or_default(),
        clock_mhz: doc
            .get("clock_mhz")
            .and_then(|i| i.as_float().or_else(|| i.as_integer().map(|n| n as f64))),
        uart: text_of(uplink, "resource"),
        tx: text_of(uplink, "tx"),
        rx: text_of(uplink, "rx"),
        baud: uplink
            .and_then(|u| u.get("baud"))
            .and_then(Item::as_integer)
            .and_then(|n| u32::try_from(n).ok()),
    };
    Ok(DebugConfig {
        exists: true,
        error: None,
        settings,
        watch,
        drive,
        test_points,
        net_lists,
        unusable,
        has_nets: nw + nd + nt > 0,
    })
}

/// An entry's `net`: one net, or a list of them.
enum Net {
    One(String),
    List(Vec<String>),
}

fn net_of(t: &Table) -> Option<Net> {
    let net = t.get("net")?;
    if let Some(one) = net.as_str() {
        return Some(Net::One(one.to_string()));
    }
    let arr = net.as_array()?;
    let nets: Vec<String> = arr
        .iter()
        .filter_map(|v| v.as_str().map(str::to_string))
        .collect();
    (nets.len() == arr.len() && !nets.is_empty()).then_some(Net::List(nets))
}

/// A test point's pins: one pin, or a list, most significant bit first.
fn pins_of(pin: &Item) -> Vec<String> {
    match pin.as_str() {
        Some(one) => vec![one.to_string()],
        None => pin
            .as_array()
            .map(|a| {
                a.iter()
                    .filter_map(|v| v.as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default(),
    }
}

/// The keys `logix-debug-v1.json` allows, by place.
const TOP_KEYS: &[&str] = &[
    "clock",
    "clock_mhz",
    "uplink",
    "drive",
    "watch",
    "test_point",
    "panel",
];
const UPLINK_KEYS: &[&str] = &["kind", "resource", "tx", "rx", "baud"];
const NET_KEYS: &[&str] = &["name", "net", "format", "color"];
const TEST_POINT_KEYS: &[&str] = &["name", "net", "pin", "io_standard"];
const PANEL_KEYS: &[&str] = &["refresh_ms", "window_s"];
const FORMATS: &[&str] = &["hex", "dec", "bin"];
const COLORS: &[&str] = &[
    "default", "green", "blue", "orange", "purple", "magenta", "teal",
];

/// Takes out of the file what Logix Engine would refuse (its
/// `logix-debug-v1.json`): unknown settings, values of the wrong kind,
/// entries without a net, so Debug never hands the engine a file it can't
/// read. Says what it took, for people. A list of inline tables
/// (`watch = [{ net = "a" }]`) becomes `[[watch]]` entries, as the picker
/// writes them.
fn clean(doc: &mut DocumentMut) -> Vec<String> {
    let mut out = Vec::new();
    let keys: Vec<String> = doc.iter().map(|(k, _)| k.to_string()).collect();
    for k in keys {
        if !TOP_KEYS.contains(&k.as_str()) {
            doc.remove(&k);
            out.push(format!("the unknown setting `{k}`"));
        }
    }
    let wrong = |doc: &mut DocumentMut,
                 key: &str,
                 ok: fn(&Item) -> bool,
                 what: &str,
                 out: &mut Vec<String>| {
        if doc.get(key).is_some_and(|i| !ok(i)) {
            doc.remove(key);
            out.push(format!("`{key}`, which isn't {what}"));
        }
    };
    wrong(doc, "clock", |i| i.is_str(), "a net's name", &mut out);
    wrong(
        doc,
        "clock_mhz",
        |i| i.is_float() || i.is_integer(),
        "a number",
        &mut out,
    );
    wrong(doc, "uplink", Item::is_table_like, "a table", &mut out);
    wrong(doc, "panel", Item::is_table_like, "a table", &mut out);
    if let Some(up) = doc.get_mut("uplink").and_then(Item::as_table_like_mut) {
        let keys: Vec<String> = up.iter().map(|(k, _)| k.to_string()).collect();
        for k in keys {
            let item = up.get(&k);
            let bad = match k.as_str() {
                "kind" => item.and_then(Item::as_str) != Some("uart"),
                "resource" | "tx" | "rx" => !item.is_some_and(Item::is_str),
                "baud" => !item
                    .and_then(Item::as_integer)
                    .is_some_and(|n| u32::try_from(n).is_ok()),
                _ => true,
            };
            if bad {
                up.remove(&k);
                out.push(if UPLINK_KEYS.contains(&k.as_str()) {
                    format!("the uplink's `{k}`, which isn't valid")
                } else {
                    format!("the unknown uplink setting `{k}`")
                });
            }
        }
    }
    if let Some(panel) = doc.get_mut("panel").and_then(Item::as_table_like_mut) {
        let keys: Vec<String> = panel.iter().map(|(k, _)| k.to_string()).collect();
        for k in keys {
            let ok = PANEL_KEYS.contains(&k.as_str())
                && panel
                    .get(&k)
                    .and_then(Item::as_integer)
                    .is_some_and(|n| n >= 0);
            if !ok {
                panel.remove(&k);
                out.push(format!("the panel setting `{k}`, which isn't valid"));
            }
        }
    }
    for key in ["watch", "drive", "test_point"] {
        // Inline tables in a list, as `[[key]]` entries.
        let inline: Option<ArrayOfTables> = doc.get(key).and_then(Item::as_array).and_then(|a| {
            a.iter()
                .map(|v| v.as_inline_table().map(|t| t.clone().into_table()))
                .collect::<Option<Vec<Table>>>()
                .map(|ts| ts.into_iter().collect())
        });
        if let Some(arr) = inline {
            doc[key] = Item::ArrayOfTables(arr);
        }
        if doc.get(key).is_some_and(|i| !i.is_array_of_tables()) {
            doc.remove(key);
            out.push(format!("`{key}`, which isn't a list of [[{key}]] entries"));
            continue;
        }
        let Some(arr) = doc.get_mut(key).and_then(Item::as_array_of_tables_mut) else {
            continue;
        };
        let allowed = if key == "test_point" {
            TEST_POINT_KEYS
        } else {
            NET_KEYS
        };
        let mut kept = ArrayOfTables::new();
        for t in arr.iter() {
            let label = match net_of(t) {
                Some(Net::One(n)) => n,
                Some(Net::List(ns)) => ns.join(", "),
                None => {
                    out.push(format!("a [[{key}]] entry without a net"));
                    continue;
                }
            };
            let mut t = t.clone();
            let keys: Vec<String> = t.iter().map(|(k, _)| k.to_string()).collect();
            for k in keys {
                let item = t.get(&k);
                let bad = if !allowed.contains(&k.as_str()) {
                    Some(format!("the unknown setting `{k}` of [[{key}]] {label}"))
                } else {
                    let ok = match k.as_str() {
                        "name" | "io_standard" => item.is_some_and(Item::is_str),
                        "format" => item
                            .and_then(Item::as_str)
                            .is_some_and(|f| FORMATS.contains(&f)),
                        "color" => item
                            .and_then(Item::as_str)
                            .is_some_and(|c| COLORS.contains(&c)),
                        "pin" => item.is_some_and(|p| {
                            p.is_str() || p.as_array().is_some_and(|a| a.iter().all(|v| v.is_str()))
                        }),
                        _ => true,
                    };
                    (!ok).then(|| format!("the {k} of [[{key}]] {label}, which isn't valid"))
                };
                if let Some(why) = bad {
                    t.remove(&k);
                    out.push(why);
                }
            }
            // A net list's test point needs its pins: the picker can't
            // give them, so it's left out.
            if key == "test_point"
                && t.get("pin").is_none()
                && matches!(net_of(&t), Some(Net::List(_)))
            {
                out.push(format!("[[test_point]] {label}, which has no pins"));
                continue;
            }
            kept.push(t);
        }
        if kept.is_empty() {
            doc.remove(key);
        } else {
            doc[key] = Item::ArrayOfTables(kept);
        }
    }
    out
}

/// The project's debug file with the picker's choice written in, keeping
/// the rest of it; a new file when there's none, or when the old one isn't
/// valid TOML (the picker said so and the user chose to start over). It
/// leaves out what Logix Engine would refuse (`clean`) and the net lists
/// in `drop_lists`, so Debug never hands the engine a broken file.
pub fn update(
    old: Option<&str>,
    settings: &Settings,
    watch: &[String],
    drive: &[String],
    test_points: &[TestPoint],
    drop_lists: &[NetList],
) -> Result<String, String> {
    let parsed = old.and_then(|o| o.parse::<DocumentMut>().ok());
    let fresh = parsed.is_none();
    let mut doc = parsed.unwrap_or_default();
    clean(&mut doc);
    drop_net_lists(&mut doc, drop_lists);
    doc["clock"] = value(settings.clock.as_str());
    match settings.clock_mhz {
        Some(mhz) => {
            // Whole numbers as integers (12, not 12.0), as people write them.
            doc["clock_mhz"] = if mhz.fract() == 0.0 && mhz.abs() < 1e9 {
                value(mhz as i64)
            } else {
                value(mhz)
            }
        }
        None => {
            doc.remove("clock_mhz");
        }
    }
    set_uplink(&mut doc, settings);
    set_nets(&mut doc, "watch", watch);
    set_nets(&mut doc, "drive", drive);
    set_test_points(&mut doc, test_points);
    // A new file starts with the schema line (as a document's only line,
    // toml_edit would keep it after the values).
    let text = doc.to_string();
    Ok(if fresh {
        format!("{SCHEMA_LINE}{text}")
    } else {
        text
    })
}

/// Writes the uplink's UART (a resource, or tx and rx pins) and baud rate
/// into the file's `uplink`, inline or a table, keeping its other keys and
/// comments; a new inline one when there's none. Without a UART or pins,
/// neither is written, and Logix Engine uses the board's first resource of
/// type `uart`, whatever its name.
fn set_uplink(doc: &mut DocumentMut, s: &Settings) {
    if !doc.get("uplink").is_some_and(Item::is_table_like) {
        let mut up = InlineTable::new();
        up.insert("kind", "uart".into());
        doc["uplink"] = value(up);
    }
    let Some(up) = doc["uplink"].as_table_like_mut() else {
        return;
    };
    if up.get("kind").and_then(Item::as_str) != Some("uart") {
        up.insert("kind", value("uart"));
    }
    match (s.uart.as_deref(), s.tx.as_deref().zip(s.rx.as_deref())) {
        (None, Some((tx, rx))) => {
            up.remove("resource");
            up.insert("tx", value(tx));
            up.insert("rx", value(rx));
        }
        (uart, _) => {
            match uart {
                Some(u) => {
                    up.insert("resource", value(u));
                }
                None => {
                    up.remove("resource");
                }
            }
            up.remove("tx");
            up.remove("rx");
        }
    }
    match s.baud {
        Some(b) => {
            up.insert("baud", value(i64::from(b)));
        }
        None => {
            up.remove("baud");
        }
    }
}

/// Removes the entries naming one of these net lists.
fn drop_net_lists(doc: &mut DocumentMut, lists: &[NetList]) {
    for key in ["watch", "drive", "test_point"] {
        let Some(arr) = doc.get(key).and_then(Item::as_array_of_tables) else {
            continue;
        };
        let mut kept = ArrayOfTables::new();
        for t in arr.iter() {
            let dropped = matches!(net_of(t), Some(Net::List(nets))
                if lists.iter().any(|l| l.section == key && l.nets == nets));
            if !dropped {
                kept.push(t.clone());
            }
        }
        if kept.is_empty() {
            doc.remove(key);
        } else {
            doc[key] = Item::ArrayOfTables(kept);
        }
    }
}

/// Keeps the entries whose net is still chosen (and those with a net list,
/// which the picker doesn't show), then adds an entry per new net.
fn set_nets(doc: &mut DocumentMut, key: &str, chosen: &[String]) {
    let mut kept = ArrayOfTables::new();
    let mut have: Vec<String> = Vec::new();
    if let Some(arr) = doc.get(key).and_then(Item::as_array_of_tables) {
        for t in arr.iter() {
            match t.get("net").and_then(Item::as_str) {
                Some(n) if chosen.iter().any(|c| c == n) => {
                    have.push(n.to_string());
                    kept.push(t.clone());
                }
                Some(_) => {}
                None => kept.push(t.clone()),
            }
        }
    }
    for net in chosen {
        if !have.contains(net) {
            let mut t = Table::new();
            t["net"] = value(net.as_str());
            kept.push(t);
            have.push(net.clone());
        }
    }
    if kept.is_empty() {
        doc.remove(key);
    } else {
        doc[key] = Item::ArrayOfTables(kept);
    }
}

/// Like `set_nets` for `[[test_point]]`: an entry whose net is still a
/// test point keeps its other keys (`name`, `io_standard`, comments) and
/// gets its pins (a string for one, a list for several); an entry with a
/// net list stays as it is.
fn set_test_points(doc: &mut DocumentMut, chosen: &[TestPoint]) {
    let pin_value = |pins: &[String]| {
        if let [one] = pins {
            value(one.as_str())
        } else {
            let mut a = toml_edit::Array::new();
            for p in pins {
                a.push(p.as_str());
            }
            value(a)
        }
    };
    let mut kept = ArrayOfTables::new();
    let mut have: Vec<&str> = Vec::new();
    if let Some(arr) = doc.get("test_point").and_then(Item::as_array_of_tables) {
        for t in arr.iter() {
            match t.get("net").and_then(Item::as_str) {
                Some(n) => {
                    if let Some(tp) = chosen.iter().find(|c| c.net == n) {
                        let mut t = t.clone();
                        let same = t.get("pin").map(|p| p.to_string().trim().to_string())
                            == Some(pin_value(&tp.pins).to_string().trim().to_string());
                        if !same {
                            t["pin"] = pin_value(&tp.pins);
                        }
                        have.push(&tp.net);
                        kept.push(t);
                    }
                }
                None => kept.push(t.clone()),
            }
        }
    }
    for tp in chosen {
        if !have.contains(&tp.net.as_str()) {
            let mut t = Table::new();
            t["net"] = value(tp.net.as_str());
            t["pin"] = pin_value(&tp.pins);
            kept.push(t);
            have.push(&tp.net);
        }
    }
    if kept.is_empty() {
        doc.remove("test_point");
    } else {
        doc["test_point"] = Item::ArrayOfTables(kept);
    }
}

/// The project's debug file with the Debugger window's layout written in:
/// the `[[watch]]` and `[[drive]]` entries in the panel's order (by their
/// `name`, else their net; entries it didn't list keep their place after
/// the listed ones), each kept as it is, and `[panel]`'s `refresh_ms` and
/// `window_s` (the read rate and the chart span). With `formats` or
/// `colors` (the panel's rows by name, each with its `format` or `color`),
/// each listed entry gets that value and the other entries the panel shows
/// lose theirs (the panel lists every row whose value isn't the default);
/// without them, formats and colors stay as they are. None when nothing
/// changes, so an unchanged layout isn't an edit.
pub fn set_layout(
    old: &str,
    watch: &[String],
    drive: &[String],
    refresh_ms: Option<u32>,
    window_s: Option<u32>,
    formats: Option<&BTreeMap<String, String>>,
    colors: Option<&BTreeMap<String, String>>,
) -> Result<Option<String>, String> {
    let mut doc: DocumentMut = old
        .parse()
        .map_err(|e| format!("{DEBUG_FILE} isn't valid TOML: {e}"))?;
    reorder(&mut doc, "watch", watch);
    reorder(&mut doc, "drive", drive);
    for (key, shown) in [("watch", watch), ("drive", drive)] {
        for (field, values) in [("format", formats), ("color", colors)] {
            if let Some(values) = values {
                set_field(&mut doc, key, shown, field, values);
            }
        }
    }
    for (key, v) in [("refresh_ms", refresh_ms), ("window_s", window_s)] {
        let Some(v) = v else { continue };
        if !doc.contains_table("panel") {
            doc["panel"] = Item::Table(Table::new());
        }
        let panel = &mut doc["panel"];
        if panel.get(key).and_then(Item::as_integer) != Some(i64::from(v)) {
            panel[key] = value(i64::from(v));
        }
    }
    let text = doc.to_string();
    Ok((text != old).then_some(text))
}

/// The name the panel shows an entry by: its `name`, else its net.
fn entry_name(t: &Table) -> Option<&str> {
    t.get("name")
        .and_then(Item::as_str)
        .or_else(|| t.get("net").and_then(Item::as_str))
}

/// Sets `field` on the entries of `key` the panel shows (by name, in
/// `shown`) to their value in `values`, removing it from those without one.
fn set_field(
    doc: &mut DocumentMut,
    key: &str,
    shown: &[String],
    field: &str,
    values: &BTreeMap<String, String>,
) {
    let Some(arr) = doc.get_mut(key).and_then(Item::as_array_of_tables_mut) else {
        return;
    };
    for t in arr.iter_mut() {
        let Some(name) = entry_name(t).map(str::to_string) else {
            continue;
        };
        if !shown.contains(&name) {
            continue;
        }
        match values.get(&name) {
            Some(v) if t.get(field).and_then(Item::as_str) != Some(v.as_str()) => {
                t[field] = value(v.as_str());
            }
            Some(_) => {}
            None => {
                t.remove(field);
            }
        }
    }
}

/// Puts the entries of `key` in the order of `names`.
fn reorder(doc: &mut DocumentMut, key: &str, names: &[String]) {
    let Some(arr) = doc.get(key).and_then(Item::as_array_of_tables) else {
        return;
    };
    let tables: Vec<Table> = arr.iter().cloned().collect();
    let rank = |t: &Table| {
        entry_name(t)
            .and_then(|n| names.iter().position(|x| x == n))
            .unwrap_or(names.len())
    };
    let mut order: Vec<usize> = (0..tables.len()).collect();
    // Stable: unlisted entries keep their order, after the listed ones.
    order.sort_by_key(|&i| rank(&tables[i]));
    if order.iter().enumerate().all(|(i, &j)| i == j) {
        return;
    }
    // toml_edit writes tables by their place in the document, so the
    // entries trade places: each takes the place of the one it replaces.
    let places: Vec<Option<isize>> = tables.iter().map(Table::position).collect();
    let mut out = ArrayOfTables::new();
    for (place, i) in places.into_iter().zip(order) {
        let mut t = tables[i].clone();
        t.set_position(place);
        out.push(t);
    }
    doc[key] = Item::ArrayOfTables(out);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn s(v: &[&str]) -> Vec<String> {
        v.iter().map(|x| x.to_string()).collect()
    }

    fn clk(clock: &str) -> Settings {
        Settings {
            clock: clock.into(),
            uart: Some("uart".into()),
            baud: Some(115200),
            ..Settings::default()
        }
    }

    #[test]
    fn a_new_file_has_the_schema_line_and_the_uart() {
        let text = update(
            None,
            &clk("clk"),
            &s(&["main.count"]),
            &s(&["main.led"]),
            &[],
            &[],
        )
        .unwrap();
        assert!(text.starts_with(SCHEMA_LINE), "{text}");
        assert!(text.contains("uplink = { kind = \"uart\", resource = \"uart\", baud = 115200 }"));
        let c = parse(&text).unwrap();
        assert_eq!(c.settings.clock, "clk");
        assert_eq!(c.watch, s(&["main.count"]));
        assert_eq!(c.drive, s(&["main.led"]));
        assert!(c.has_nets);
    }

    #[test]
    fn without_a_uart_or_pins_the_engine_picks_the_first_uart() {
        let mut settings = clk("clk");
        settings.uart = None;
        let old = "clock = \"clk\"\nuplink = { kind = \"uart\", resource = \"uart\" }\n";
        let text = update(Some(old), &settings, &s(&["main.count"]), &[], &[], &[]).unwrap();
        assert!(
            text.contains("uplink = { kind = \"uart\", baud = 115200 }"),
            "{text}"
        );
        assert_eq!(parse(&text).unwrap().settings.uart, None);
    }

    #[test]
    fn comments_and_other_settings_stay() {
        let old = "# My debug setup\nclock = \"clk\"\nuplink = { kind = \"uart\", resource = \"uart2\" }\n\n\
                   [[watch]]\n# the counter\nname = \"counter\"\nnet = \"main.count\"\nformat = \"dec\"\n\n\
                   [[watch]]\nnet = \"main.old\"\n\n[[watch]]\nname = \"bus\"\nnet = [\"main.a\", \"main.b\"]\n";
        let mut set = clk("clk");
        set.uart = Some("uart2".into());
        set.baud = None;
        let text = update(
            Some(old),
            &set,
            &s(&["main.count", "main.new"]),
            &[],
            &[],
            &[],
        )
        .unwrap();
        assert!(text.contains("# My debug setup"));
        assert!(text.contains("# the counter"));
        assert!(text.contains("format = \"dec\""));
        assert!(
            text.contains("uplink = { kind = \"uart\", resource = \"uart2\" }"),
            "{text}"
        );
        assert!(!text.contains("main.old"));
        assert!(
            text.contains("[\"main.a\", \"main.b\"]"),
            "a net list stays"
        );
        assert!(!text.contains("[[drive]]"));
        let c = parse(&text).unwrap();
        assert_eq!(c.watch, s(&["main.count", "main.new"]));
    }

    #[test]
    fn the_settings_round_trip() {
        // An internal clock on a USB serial adapter's pins.
        let pll = Settings {
            clock: "main.u_pll.clk_out".into(),
            clock_mhz: Some(48.0),
            tx: Some("31".into()),
            rx: Some("32".into()),
            baud: Some(1_000_000),
            ..Settings::default()
        };
        let text = update(None, &pll, &s(&["main.x"]), &[], &[], &[]).unwrap();
        assert!(text.contains("clock_mhz = 48\n"), "{text}");
        assert!(
            text.contains("uplink = { kind = \"uart\", tx = \"31\", rx = \"32\", baud = 1000000 }"),
            "{text}"
        );
        assert_eq!(parse(&text).unwrap().settings, pll);
        // Back to the board's UART and clock pin, at the default rate: the
        // pins and the frequency go.
        let board = Settings {
            clock: "clk".into(),
            uart: Some("uart".into()),
            ..Settings::default()
        };
        let text = update(Some(&text), &board, &s(&["main.x"]), &[], &[], &[]).unwrap();
        assert!(
            !text.contains("clock_mhz") && !text.contains("tx") && !text.contains("baud"),
            "{text}"
        );
        assert_eq!(parse(&text).unwrap().settings, board);
        // A fraction stays one.
        let odd = Settings {
            clock_mhz: Some(25.175),
            ..pll
        };
        let text = update(None, &odd, &[], &[], &[], &[]).unwrap();
        assert_eq!(parse(&text).unwrap().settings.clock_mhz, Some(25.175));
    }

    #[test]
    fn an_uplink_table_keeps_its_comments() {
        let old =
            "clock = \"clk\"\n\n[uplink]\n# the adapter\nkind = \"uart\"\ntx = \"1\"\nrx = \"2\"\n";
        let mut set = clk("clk");
        set.uart = None;
        set.tx = Some("3".into());
        set.rx = Some("4".into());
        let text = update(Some(old), &set, &[], &[], &[], &[]).unwrap();
        assert!(
            text.contains(
                "[uplink]\n# the adapter\nkind = \"uart\"\ntx = \"3\"\nrx = \"4\"\nbaud = 115200\n"
            ),
            "{text}"
        );
    }

    fn tp(net: &str, pins: &[&str]) -> TestPoint {
        TestPoint {
            net: net.into(),
            pins: s(pins),
        }
    }

    #[test]
    fn test_points_round_trip() {
        let text = update(
            None,
            &clk("clk"),
            &[],
            &[],
            &[
                tp("main.done", &["2"]),
                tp("main.state", &["44", "45"]),
                // A bit left off the pins: an empty string.
                tp("main.count", &["46", ""]),
            ],
            &[],
        )
        .unwrap();
        assert!(
            text.contains("[[test_point]]\nnet = \"main.done\"\npin = \"2\"\n"),
            "one pin is a string: {text}"
        );
        assert!(text.contains("pin = [\"44\", \"45\"]"), "{text}");
        assert!(text.contains("pin = [\"46\", \"\"]"), "{text}");
        let c = parse(&text).unwrap();
        assert_eq!(
            c.test_points,
            vec![
                tp("main.done", &["2"]),
                tp("main.state", &["44", "45"]),
                tp("main.count", &["46", ""])
            ]
        );
        assert!(c.has_nets, "test points alone make a debug build");
    }

    #[test]
    fn test_points_keep_their_other_keys() {
        let old = "clock = \"clk\"\n\n[[test_point]]\n# to the scope\nname = \"done\"\n\
                   net = \"main.done\"\npin = \"2\"\nio_standard = \"LVCMOS33\"\n\n\
                   [[test_point]]\nnet = \"main.old\"\npin = \"3\"\n\n\
                   [[test_point]]\nname = \"pair\"\nnet = [\"main.a\", \"main.b\"]\npin = [\"5\", \"6\"]\n";
        let text = update(
            Some(old),
            &clk("clk"),
            &[],
            &[],
            &[tp("main.done", &["7"])],
            &[],
        )
        .unwrap();
        assert!(text.contains("# to the scope"), "{text}");
        assert!(text.contains("name = \"done\""));
        assert!(text.contains("io_standard = \"LVCMOS33\""));
        assert!(text.contains("pin = \"7\""), "{text}");
        assert!(!text.contains("main.old"));
        assert!(
            text.contains("[\"main.a\", \"main.b\"]"),
            "a net list stays"
        );
        // Unchanged pins are no edit.
        let same = update(
            Some(old),
            &clk("clk"),
            &[],
            &[],
            &[tp("main.done", &["2"]), tp("main.old", &["3"])],
            &[],
        )
        .unwrap();
        assert_eq!(
            same,
            old.replacen(
                "\n",
                "\nuplink = { kind = \"uart\", resource = \"uart\", baud = 115200 }\n",
                1
            ),
            "only the uplink is added"
        );
        // No test points: the key goes, the net list with it only if it's gone too.
        let none = update(
            Some("clock = \"clk\"\n\n[[test_point]]\nnet = \"main.x\"\npin = \"1\"\n"),
            &clk("clk"),
            &[],
            &[],
            &[],
            &[],
        )
        .unwrap();
        assert!(!none.contains("test_point"), "{none}");
    }

    #[test]
    fn a_missing_file_is_empty() {
        assert_eq!(read(None).unwrap(), DebugConfig::default());
        let text = update(None, &clk("clk"), &s(&["main.x"]), &[], &[], &[]).unwrap();
        let c = read(Some(&text)).unwrap();
        assert!(c.exists && c.has_nets);
    }

    #[test]
    fn bad_toml_is_reported_and_debug_starts_over() {
        let c = parse("clock = ").unwrap();
        assert!(c.exists);
        assert!(
            c.error.as_deref().unwrap().contains("isn't valid TOML"),
            "{c:?}"
        );
        assert!(c.watch.is_empty() && !c.has_nets);
        // Debug writes a new file in its place.
        let text = update(
            Some("clock = "),
            &clk("clk"),
            &s(&["main.x"]),
            &[],
            &[],
            &[],
        )
        .unwrap();
        assert!(text.starts_with(SCHEMA_LINE), "{text}");
        let c = parse(&text).unwrap();
        assert!(c.error.is_none());
        assert_eq!(c.watch, s(&["main.x"]));
    }

    #[test]
    fn what_the_engine_would_refuse_is_reported_and_left_out() {
        let old = "clock = \"clk\"\nspeed = 3\n\
                   uplink = { kind = \"spi\", resource = \"uart\", baud = \"fast\", parity = 1 }\n\n\
                   [[watch]]\nname = \"a\"\n\n\
                   [[watch]]\nnet = \"main.b\"\nformat = \"oct\"\nlabel = \"x\"\n\n\
                   [[test_point]]\nnet = \"main.c\"\npin = 3\n\n\
                   [[test_point]]\nnet = [\"main.d\", \"main.e\"]\n";
        let c = parse(old).unwrap();
        let has = |what: &str| c.unusable.iter().any(|u| u.contains(what));
        assert!(has("`speed`"), "{:?}", c.unusable);
        assert!(has("uplink's `kind`") && has("uplink's `baud`") && has("uplink setting `parity`"));
        assert!(has("[[watch]] entry without a net"));
        assert!(has("format of [[watch]] main.b") && has("`label` of [[watch]] main.b"));
        assert!(has("pin of [[test_point]] main.c"));
        assert!(has("main.d, main.e, which has no pins"));
        assert_eq!(c.unusable.len(), 9, "{:?}", c.unusable);
        assert_eq!(c.watch, s(&["main.b"]));
        // A test point whose pins are gone comes back without them.
        assert_eq!(c.test_points, vec![tp("main.c", &[])]);
        assert!(c.net_lists.is_empty());
        // Debug writes none of it.
        let text = update(
            Some(old),
            &clk("clk"),
            &s(&["main.b"]),
            &[],
            &[tp("main.c", &["4"])],
            &[],
        )
        .unwrap();
        let again = parse(&text).unwrap();
        assert!(again.unusable.is_empty(), "{:?}\n{text}", again.unusable);
        assert!(
            text.contains("kind = \"uart\"") && !text.contains("spi"),
            "{text}"
        );
        assert_eq!(again.test_points, vec![tp("main.c", &["4"])]);
    }

    #[test]
    fn inline_entries_become_tables() {
        let c = parse("clock = \"clk\"\nwatch = [{ net = \"main.a\" }]\n").unwrap();
        assert!(c.unusable.is_empty(), "{:?}", c.unusable);
        assert_eq!(c.watch, s(&["main.a"]));
        let c = parse("clock = \"clk\"\nwatch = \"main.a\"\n").unwrap();
        assert_eq!(c.unusable.len(), 1, "{:?}", c.unusable);
    }

    #[test]
    fn net_lists_are_reported_and_can_be_dropped() {
        let old =
            "clock = \"clk\"\n\n[[watch]]\nname = \"bus\"\nnet = [\"main.a\", \"main.b\"]\n\n\
                   [[drive]]\nnet = [\"main.c\", \"main.d\"]\n\n\
                   [[test_point]]\nnet = [\"main.e\", \"main.f\"]\npin = [\"1\", \"2\"]\n";
        let c = parse(old).unwrap();
        let list = |section: &str, nets: &[&str]| NetList {
            section: section.into(),
            nets: s(nets),
        };
        assert_eq!(
            c.net_lists,
            vec![
                list("watch", &["main.a", "main.b"]),
                list("drive", &["main.c", "main.d"]),
                list("test_point", &["main.e", "main.f"]),
            ]
        );
        assert!(c.has_nets && c.unusable.is_empty());
        let text = update(
            Some(old),
            &clk("clk"),
            &[],
            &[],
            &[],
            &[
                list("watch", &["main.a", "main.b"]),
                list("test_point", &["main.e", "main.f"]),
            ],
        )
        .unwrap();
        assert!(
            !text.contains("[[watch]]") && !text.contains("[[test_point]]"),
            "{text}"
        );
        assert_eq!(
            parse(&text).unwrap().net_lists,
            vec![list("drive", &["main.c", "main.d"])]
        );
    }

    const LAID_OUT: &str = r#"#:schema https://www.openlogix.org/schemas/logix-debug-v1.json
clock = "main.clk"

# The counter.
[[watch]]
net = "main.count"
format = "hex"

[[watch]]
name = "LED"
net = "main.led"

[[watch]]
net = "main.btn"

[[drive]]
net = "main.a"

[[drive]]
net = "main.b"
"#;

    #[test]
    fn the_layout_reorders_the_entries_as_they_are() {
        let text = set_layout(
            LAID_OUT,
            &s(&["LED", "main.count"]),
            &s(&["main.b", "main.a"]),
            None,
            None,
            None,
            None,
        )
        .unwrap()
        .unwrap();
        let cfg = parse(&text).unwrap();
        assert_eq!(cfg.watch, s(&["main.led", "main.count", "main.btn"]));
        assert_eq!(cfg.drive, s(&["main.b", "main.a"]));
        assert!(text.contains("# The counter.\n[[watch]]\nnet = \"main.count\"\nformat = \"hex\""));
        assert!(text.contains("name = \"LED\""));
        assert!(!text.contains("[panel]"));
    }

    #[test]
    fn the_layout_sets_the_rate_and_span() {
        let text = set_layout(LAID_OUT, &[], &[], Some(500), Some(30), None, None)
            .unwrap()
            .unwrap();
        assert!(
            text.contains("[panel]\nrefresh_ms = 500\nwindow_s = 30\n"),
            "{text}"
        );
        // The order didn't change.
        assert_eq!(
            parse(&text).unwrap().watch,
            s(&["main.count", "main.led", "main.btn"])
        );
        // The same again changes nothing.
        assert_eq!(
            set_layout(&text, &[], &[], Some(500), Some(30), None, None).unwrap(),
            None
        );
        let text = set_layout(&text, &[], &[], Some(250), None, None, None)
            .unwrap()
            .unwrap();
        assert!(text.contains("refresh_ms = 250\nwindow_s = 30"), "{text}");
    }

    #[test]
    fn an_unchanged_layout_is_no_edit() {
        let names = s(&["main.count", "LED", "main.btn"]);
        assert_eq!(
            set_layout(LAID_OUT, &names, &s(&["main.a"]), None, None, None, None).unwrap(),
            None
        );
    }

    fn map(v: &[(&str, &str)]) -> BTreeMap<String, String> {
        v.iter()
            .map(|(k, x)| (k.to_string(), x.to_string()))
            .collect()
    }

    #[test]
    fn the_layout_sets_formats_and_colors() {
        let names = s(&["main.count", "LED", "main.btn"]);
        let text = set_layout(
            LAID_OUT,
            &names,
            &s(&["main.a"]),
            None,
            None,
            Some(&map(&[("LED", "bin"), ("main.a", "dec")])),
            Some(&map(&[("LED", "magenta")])),
        )
        .unwrap()
        .unwrap();
        // The counter's hex is gone (not listed), the LED's set, the
        // comment kept, and main.b (not shown) untouched.
        assert!(
            text.contains("# The counter.\n[[watch]]\nnet = \"main.count\"\n\n"),
            "{text}"
        );
        assert!(
            text.contains(
                "name = \"LED\"\nnet = \"main.led\"\nformat = \"bin\"\ncolor = \"magenta\""
            ),
            "{text}"
        );
        assert!(
            text.contains("[[drive]]\nnet = \"main.a\"\nformat = \"dec\""),
            "{text}"
        );
        assert!(text.contains("[[drive]]\nnet = \"main.b\"\n"), "{text}");
        // The same again changes nothing; without the maps, nothing moves.
        let (formats, colors) = (
            map(&[("LED", "bin"), ("main.a", "dec")]),
            map(&[("LED", "magenta")]),
        );
        let again = |f: Option<&BTreeMap<String, String>>, c: Option<&BTreeMap<String, String>>| {
            set_layout(&text, &names, &s(&["main.a"]), None, None, f, c).unwrap()
        };
        assert_eq!(again(Some(&formats), Some(&colors)), None);
        assert_eq!(again(None, None), None);
    }
}
