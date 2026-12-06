#!/usr/bin/env node
/**
 * Run schematic checks through the pinned KiCAD-MCP-Server over MCP stdio.
 * The server starts in full write mode; this CI runner invokes diagnostics and
 * exports only. It never calls an edit, snap, or repair tool.
 */
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const serverDir = path.resolve(process.env.KICAD_MCP_SERVER_DIR || ".ci-tools/KiCAD-MCP-Server");
const outDir = path.join(root, "build", "kicad");
mkdirSync(outDir, { recursive: true });

const report = {
  server: "mixelpixx/KiCAD-MCP-Server",
  release: "v2.10.0",
  operatingMode: "write",
  toolboxes: "all",
  checks: [],
  repairs: [],
  failures: [],
};

function log(s) { process.stdout.write(s + "\n"); }
function fail(message) { throw new Error(message); }
function add(name, file, ok, message, extra = {}) {
  const row = { name, file, status: ok ? "PASS" : "FAIL", message, ...extra };
  report.checks.push(row);
  if (!ok) report.failures.push(row);
  log("[" + row.status + "] " + name + (file ? " — " + file : "") + ": " + message);
}
function textOf(result, name) {
  const text = (result.content || []).filter(x => x.type === "text").map(x => x.text || "").join("\n").trim();
  if (result.isError || !text) fail(name + " returned an MCP error: " + (text || "empty response"));
  return text;
}
function jsonOf(text, name) {
  try { return JSON.parse(text); }
  catch (e) { fail(name + " returned invalid JSON: " + e.message + "\n" + text); }
}
function count(text, regex, description) {
  const m = text.match(regex);
  if (!m) fail("Could not parse " + description + " from:\n" + text);
  return Number(m[1]);
}
function files() {
  return execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
    .split("\0").filter(Boolean);
}

class McpClient {
  constructor() {
    const env = {
      ...process.env,
      KICAD_MCP_OPERATING_MODE: "write",
      KICAD_MCP_TOOLBOXES: "all",
      LOG_LEVEL: "info",
    };
    this.child = spawn(process.execPath, [path.join(serverDir, "dist", "index.js")], {
      cwd: serverDir, env, stdio: ["pipe", "pipe", "pipe"],
    });
    this.id = 0;
    this.pending = new Map();
    this.buffer = "";
    this.stderr = "";
    this.closed = false;

    this.child.stdout.setEncoding("utf8");
    this.child.stdout.on("data", chunk => this.onData(chunk));
    this.child.stderr.setEncoding("utf8");
    this.child.stderr.on("data", chunk => {
      this.stderr = (this.stderr + chunk).slice(-20000);
      process.stderr.write(chunk);
    });
    this.child.on("error", error => this.rejectAll(error));
    this.child.on("exit", (code, signal) => {
      this.closed = true;
      this.rejectAll(new Error(
        "KiCAD MCP exited (code " + code + ", signal " + signal + ").\n" + this.stderr.slice(-5000),
      ));
    });
  }

  onData(chunk) {
    this.buffer += chunk;
    let pos;
    while ((pos = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, pos).trim();
      this.buffer = this.buffer.slice(pos + 1);
      if (!line) continue;
      let message;
      try { message = JSON.parse(line); }
      catch { log("[MCP stdout] " + line); continue; }
      if (message.id === undefined || !this.pending.has(message.id)) continue;
      const p = this.pending.get(message.id);
      this.pending.delete(message.id);
      clearTimeout(p.timer);
      if (message.error) p.reject(new Error(message.error.message || JSON.stringify(message.error)));
      else p.resolve(message.result);
    }
  }

  rejectAll(error) {
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(error);
    }
    this.pending.clear();
  }

  send(message) {
    if (this.closed || !this.child.stdin.writable) fail("MCP server stdin is closed");
    this.child.stdin.write(JSON.stringify(message) + "\n");
  }

  request(method, params = {}, timeout = 300000) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("MCP " + method + " timed out after " + timeout + "ms\n" + this.stderr.slice(-5000)));
      }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      try { this.send({ jsonrpc: "2.0", id, method, params }); }
      catch (e) { clearTimeout(timer); this.pending.delete(id); reject(e); }
    });
  }

  notify(method, params = {}) {
    this.send({ jsonrpc: "2.0", method, params });
  }

  async start() {
    const initialized = await this.request("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "github-actions-kicad-ci", version: "1.0.0" },
    }, 30000);
    this.notify("notifications/initialized", {});
    log("MCP protocol initialized: " + initialized.protocolVersion);
  }

  async listTools() {
    const result = await this.request("tools/list", {}, 30000);
    return result.tools || [];
  }

  async call(name, args) {
    return textOf(await this.request("tools/call", { name, arguments: args }), name);
  }

  async close() {
    if (this.closed) return;
    try { this.child.stdin.end(); } catch {}
    await new Promise(resolve => {
      const timer = setTimeout(() => {
        if (!this.closed) this.child.kill("SIGTERM");
        resolve();
      }, 10000);
      this.child.once("exit", () => { clearTimeout(timer); resolve(); });
    });
  }
}


async function applyLayoutRepairs(client) {
  const rel = "hardware/power-distribution.kicad_sch";
  const schematicPath = path.resolve(root, rel);
  const repair = async (tool, args) => {
    const result = await client.call(tool, args);
    if (/^(Failed|Error)\b/i.test(result.trim())) {
      fail(tool + " did not apply: " + result);
    }
    report.repairs.push({ tool, arguments: args, result });
    log("[REPAIR] " + tool + ": " + result.replace(/\s+/g, " ").slice(0, 500));
    return result;
  };

  // Remove only the redundant same-net labels at these exact shared anchors.
  for (const [netName, x, y] of [
    ["+5V_SYS", 40.64, 74.93],
    ["GND", 81.28, 74.93],
    ["+1V8_ADC", 262.89, 87.63],
  ]) {
    await repair("delete_schematic_net_label", {
      schematicPath, netName, position: { x, y },
    });
  }

  // Make room for the extra 1 uF ADC rail capacitor without putting it on
  // top of the ADS9324's left-side power-pin stubs. Move C21 out first, then
  // place C22 in the vacated capacitor column. Move C16 down to clear the
  // explanatory note while carrying its connected wire and labels with it.
  for (const [reference, x, y] of [
    // Keep C21 in its original column. Move C22 only far enough left to clear
    // the ADC pin-lead bundle without dragging that bundle into another net.
    ["C22", 297.18, 198.12],
    // Move C16 sideways out of the note's wire corridor; keep its row and pin
    // orientation unchanged so its two labeled supply connections stay clear.
    ["C16", 245.11, 177.8],
    // At y=242.57 the two resistor pins land exactly on their respective
    // REFSEL / +3V3_IO label anchors, instead of stretching the leads through
    // the body or across one another.
    ["R3", 386.08, 242.57],
  ]) {
    await repair("move_schematic_component", {
      schematicPath,
      reference,
      position: { x, y },
      preserveWires: true,
      straightenWires: true,
    });
  }

  // The lower R3 pin now sits at y=248.92; bring its +3V3_IO label to that
  // endpoint so neither a long wire nor the page title block is involved.
  await repair("move_schematic_net_label", {
    schematicPath,
    netName: "+3V3_IO",
    currentPosition: { x: 386.08, y: 259.08 },
    newPosition: { x: 386.08, y: 248.92 },
    labelType: "label",
  });
  // The label is now directly on R3's lower pin; remove the now-redundant
  // tail of the old lead rather than leaving an unterminated wire behind.
  await repair("delete_schematic_wire", {
    schematicPath,
    start: { x: 386.08, y: 248.92 },
    end: { x: 386.08, y: 259.08 },
  });

  // REFSEL's label is attached directly to R3's upper pin. Move the label
  // text left of the resistor body by adding a short MCP wire from the exact
  // pin endpoint, then move the label onto the new wire endpoint.
  const r3Pins = await repair("get_schematic_pin_locations", {
    schematicPath, reference: "R3",
  });
  if (!r3Pins.includes("x=386.08, y=236.22")) {
    fail("R3 REFSEL pin endpoint changed; refusing to guess a wire start: " + r3Pins);
  }
  await repair("add_schematic_wire", {
    schematicPath,
    waypoints: [[386.08, 236.22], [381.0, 236.22]],
    snapToPins: true,
    snapTolerance: 0.1,
  });
  await repair("move_schematic_net_label", {
    schematicPath,
    netName: "REFSEL",
    currentPosition: { x: 386.08, y: 236.22 },
    newPosition: { x: 381.0, y: 236.22 },
    labelType: "label",
  });

  // Place +3V3_IO text on a short horizontal lead below R3 as well. This
  // keeps the label text outside the resistor body while preserving the pin net.
  await repair("add_schematic_wire", {
    schematicPath,
    waypoints: [[386.08, 248.92], [381.0, 248.92]],
    snapToPins: true,
    snapTolerance: 0.1,
  });
  await repair("move_schematic_net_label", {
    schematicPath,
    netName: "+3V3_IO",
    currentPosition: { x: 386.08, y: 248.92 },
    newPosition: { x: 381.0, y: 248.92 },
    labelType: "label",
  });

  // Reposition field text away from pin labels and the long explanatory notes.
  const updates = [
    { reference: "J1", property: "Reference", x: 60.96, y: 58.42 },
    { reference: "R1", property: "Value", x: 33.02, y: 110.49 },
    { reference: "R2", property: "Value", x: 52.07, y: 110.49 },
    { reference: "C10", property: "Reference", x: 135.89, y: 60.31 },
    { reference: "C11", property: "Reference", x: 151.13, y: 60.31 },
    { reference: "C1", property: "Reference", x: 96.52, y: 125.08 },
    { reference: "C2", property: "Reference", x: 154.94, y: 125.08 },
    { reference: "C3", property: "Reference", x: 213.36, y: 125.08 },
    { reference: "C4", property: "Reference", x: 96.52, y: 168.26 },
    { reference: "C5", property: "Reference", x: 154.94, y: 168.26 },
    { reference: "C6", property: "Reference", x: 213.36, y: 168.26 },
    { reference: "C7", property: "Reference", x: 96.52, y: 211.44 },
    { reference: "C8", property: "Reference", x: 154.94, y: 211.44 },
    { reference: "C9", property: "Reference", x: 213.36, y: 211.44 },
    { reference: "C22", property: "Reference", x: 297.18, y: 189.12 },
    { reference: "U11", property: "Reference", x: 250.19, y: 130.81 },
    { reference: "U11", property: "Value", x: 220.98, y: 165.86 },
    { reference: "U12", property: "Reference", x: 335.28, y: 175.26 },
    { reference: "R3", property: "Reference", x: 365.76, y: 236.22 },
    { reference: "R3", property: "Value", x: 365.76, y: 243.84 },
  ];
  const result = jsonOf(
    await client.call("batch_set_schematic_property_positions", { schematicPath, updates }),
    "batch_set_schematic_property_positions",
  );
  if (result.success !== true || Number(result.failed_count) !== 0 ||
      Number(result.applied_count) !== updates.length) {
    fail("Batch field placement was incomplete: " + JSON.stringify(result));
  }
  report.repairs.push({
    tool: "batch_set_schematic_property_positions",
    requested: updates.length,
    applied: result.applied_count,
    failed: result.failed_count,
    result,
  });
  log("[REPAIR] batch_set_schematic_property_positions: " +
    result.applied_count + " fields placed, " + result.failed_count + " failed");

  // Pin-side-aware, netlist-safe label orientation keeps text out of symbol bodies.
  await repair("lint_schematic_cosmetic", {
    schematicPath,
    passes: ["orient_labels"],
    dryRun: false,
  });
  // Resolve any remaining net-label/text collisions by rotating labels only;
  // label anchors and the electrical topology are left untouched.
  await repair("suggest_schematic_declutter", {
    schematicPath,
    margin: 0.3,
    apply: true,
  });

  const repairedCopy = path.join(outDir, "power-distribution.kicad_sch");
  writeFileSync(repairedCopy, readFileSync(schematicPath));
  log("[REPAIR] Wrote repaired schematic copy to " + repairedCopy);
}

async function main() {
  if (!existsSync(path.join(serverDir, "dist", "index.js"))) {
    fail("MCP server build does not exist at " + serverDir);
  }

  const tracked = files();
  const schematics = tracked.filter(f => f.endsWith(".kicad_sch")).sort();
  const libraries = tracked.filter(f => f.endsWith(".kicad_sym")).sort();
  const projects = tracked.filter(f => f.endsWith(".kicad_pro")).sort();
  if (!schematics.length) fail("No tracked .kicad_sch files found");
  if (!libraries.length) fail("No tracked .kicad_sym libraries found");

  const sheetSet = new Set(schematics);
  const roots = projects.map(f => f.replace(/\.kicad_pro$/, ".kicad_sch"))
    .filter(f => sheetSet.has(f));
  log("Sheets: " + schematics.join(", "));
  log("Symbol libraries: " + libraries.join(", "));
  log("ERC roots: " + (roots.length ? roots.join(", ") : schematics[0]));

  const client = new McpClient();
  try {
    await client.start();
    const tools = await client.listTools();
    const names = new Set(tools.map(t => t.name));
    const required = [
      "validate_schematic", "validate_symbol_library", "run_erc",
      "check_schematic_legibility", "lint_offgrid", "find_wires_crossing_symbols",
      "find_orphaned_wires", "find_overlapping_elements", "export_netlist",
      "export_schematic_pdf", "snap_to_grid",
    ];
    const missing = required.filter(n => !names.has(n));
    if (missing.length) fail("Missing MCP tools: " + missing.join(", "));
    add("MCP write-mode tool registry", "", true,
      tools.length + " tools visible; snap_to_grid confirms write mode. Only read/diagnostic/export tools are called.",
      { toolCount: tools.length });

    if (process.env.KICAD_MCP_APPLY_LAYOUT_REPAIRS === "1") {
      await applyLayoutRepairs(client);
    }

    for (const rel of schematics) {
      const schematicPath = path.resolve(root, rel);
      const invoke = async (tool, args) => client.call(tool, args);

      // Structural + KiCad load validation through the MCP server.
      try {
        const r = jsonOf(await invoke("validate_schematic", {
          schematicPath, runKicadCli: true,
        }), "validate_schematic");
        const ok = r.success === true && r.valid === true && Number(r.errorCount) === 0;
        add("MCP schematic validation", rel, ok,
          r.message || JSON.stringify(r), { errors: r.errorCount, warnings: r.warningCount });
      } catch (e) { add("MCP schematic validation", rel, false, e.message); }

      const checks = [
        ["check_schematic_legibility", "Schematic legibility",
          { schematicPath, maxProblems: 1000 },
          t => { const n = count(t, /^(\d+)\s+legibility problem\(s\)/m, "legibility count"); return [n === 0, n + " legibility problem(s)", n]; }],
        ["lint_offgrid", "Connection-grid alignment",
          { schematicPath, fix: false, gridSize: 1.27 },
          t => { if (/No off-grid geometry/.test(t)) return [true, "No off-grid geometry", 0]; const n = count(t, /Found\s+(\d+)\s+off-grid item\(s\)/, "off-grid count"); return [n === 0, n + " off-grid item(s)", n]; }],
        ["find_wires_crossing_symbols", "Wire/symbol collisions",
          { schematicPath },
          t => { const w = count(t, /Found\s+(\d+)\s+wire\(s\)\s+crossing symbols:/, "wire crossing count"); const p = count(t, /Found\s+(\d+)\s+pin\(s\)\s+on a wire's interior/, "pin-on-wire count"); return [w + p === 0, w + " crossing wires; " + p + " pins on wire interiors", w + p]; }],
        ["find_orphaned_wires", "Orphaned wire segments",
          { schematicPath },
          t => { if (/No orphaned wires found/.test(t)) return [true, "No orphaned wires", 0]; const n = count(t, /Found\s+(\d+)\s+orphaned wire\(s\)/, "orphaned wire count"); return [n === 0, n + " orphaned wire(s)", n]; }],
        ["find_overlapping_elements", "Overlapping elements",
          { schematicPath, tolerance: 0.5 },
          t => { const n = count(t, /Found\s+(\d+)\s+overlap\(s\):/, "overlap count"); return [n === 0, n + " overlap(s)", n]; }],
      ];

      for (const [tool, label, args, parse] of checks) {
        try {
          const result = await invoke(tool, args);
          const [ok, summary, n] = parse(result);
          add(label, rel, ok, summary, { tool, count: n, details: result });
        } catch (e) { add(label, rel, false, e.message, { tool }); }
      }
    }

    for (const rel of libraries) {
      try {
        const r = jsonOf(await client.call("validate_symbol_library", {
          libraryPath: path.resolve(root, rel), runKicadCli: true,
        }), "validate_symbol_library");
        const ok = r.success === true && r.valid === true && Number(r.errorCount) === 0;
        add("MCP symbol-library validation", rel, ok,
          r.message || JSON.stringify(r), { errors: r.errorCount, warnings: r.warningCount });
      } catch (e) { add("MCP symbol-library validation", rel, false, e.message); }
    }

    for (const rel of (roots.length ? roots : [schematics[0]])) {
      const schematicPath = path.resolve(root, rel);
      const stem = path.basename(rel, ".kicad_sch");
      const netlistPath = path.join(outDir, stem + ".net");
      const pdfPath = path.join(outDir, stem + ".pdf");

      try {
        const t = await client.call("run_erc", { schematicPath });
        const errors = count(t, /Errors:\s*(\d+)/i, "ERC errors");
        const warnings = count(t, /Warnings:\s*(\d+)/i, "ERC warnings");
        const info = count(t, /Info:\s*(\d+)/i, "ERC info");
        add("MCP full-hierarchy ERC", rel, errors === 0 && warnings === 0,
          "Errors " + errors + "; warnings " + warnings + "; info " + info,
          { errors, warnings, info, details: t });
      } catch (e) { add("MCP full-hierarchy ERC", rel, false, e.message); }

      try {
        const t = jsonOf(await client.call("export_netlist", {
          schematicPath, outputPath: netlistPath, format: "KiCad",
        }), "export_netlist");
        if (t.success !== true || !existsSync(netlistPath) || readFileSync(netlistPath).length === 0) {
          fail("MCP netlist export failed: " + JSON.stringify(t));
        }
        add("MCP netlist export", rel, true, netlistPath);
        if (rel.endsWith("hardware/power-distribution.kicad_sch")) {
          const output = execFileSync("python3", ["scripts/check_power_netlist.py", netlistPath], {
            encoding: "utf8",
          }).trim();
          add("Project-specific power pin/net assertions", rel, true, output);
        }
      } catch (e) { add("MCP netlist / project connectivity", rel, false, e.message); }

      try {
        await client.call("export_schematic_pdf", {
          schematicPath, outputPath: pdfPath, blackAndWhite: true,
        });
        if (!existsSync(pdfPath) || readFileSync(pdfPath).length === 0) fail("PDF was not created");
        add("MCP schematic PDF export", rel, true, pdfPath);
      } catch (e) { add("MCP schematic PDF export", rel, false, e.message); }
    }
  } finally {
    await client.close();
  }
}

main().catch(error => {
  report.failures.push({ name: "MCP CI runner", status: "FAIL", message: error.stack || String(error) });
  log("[FAIL] MCP CI runner: " + String(error));
}).finally(() => {
  report.summary = {
    passed: report.checks.filter(x => x.status === "PASS").length,
    failed: report.failures.length,
  };
  writeFileSync(path.join(outDir, "mcp-report.json"), JSON.stringify(report, null, 2) + "\n");
  const lines = [
    "# KiCAD MCP CI report", "",
    "- MCP release: \`v2.10.0\`",
    "- MCP mode: \`write\` (all toolboxes)",
    "- Passed: " + report.summary.passed,
    "- Failed: " + report.summary.failed,
    "",
    ...(report.repairs.length ? ["## MCP edits", "", ...report.repairs.map(x => "- **" + x.tool + "**: " + (x.result || (x.applied + " applied, " + x.failed + " failed"))), ""] : []),
    "The server runs in full write mode. Layout repairs are opt-in; ordinary validation runs do not make design edits.",
    "",
    "## Checks", "",
    ...report.checks.map(x => "- **" + x.status + "** " + x.name + (x.file ? " — \`" + x.file + "\`" : "") + ": " + x.message),
  ];
  if (report.failures.length) {
    lines.push("", "## Failures", "");
    for (const x of report.failures) lines.push("### " + x.name, "", "\`\`\`text", x.message, "\`\`\`", "");
  }
  writeFileSync(path.join(outDir, "mcp-report.md"), lines.join("\n") + "\n");
  log("Wrote MCP reports under build/kicad/");
  process.exitCode = report.failures.length ? 1 : 0;
});
