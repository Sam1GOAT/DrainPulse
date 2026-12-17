"""
DrainPulse Flask Web Application
Serves the DrainPulse monitoring, intelligence, and 2D simulation platform.
"""

from __future__ import annotations

import csv
import io
from flask import Flask, Response, jsonify, render_template, request
from engine import DrainPulseEngine

app = Flask(__name__)
engine = DrainPulseEngine()


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/telemetry", methods=["GET"])
def get_telemetry():
    return jsonify(engine.get_snapshot())


@app.route("/api/ingest", methods=["POST"])
def ingest_esp32():
    payload = request.get_json(silent=True) or {}
    reading = engine.ingest_esp32(payload)
    return jsonify({"status": "ok", "timestamp": reading.timestamp})


@app.route("/api/mode", methods=["POST"])
def set_mode():
    data = request.get_json(silent=True) or {}
    engine.set_mode(
        mode=data.get("mode", engine.mode),
        inflow_multiplier=data.get("inflow_multiplier"),
        restriction_pct=data.get("restriction_pct"),
        replay_index=data.get("replay_index"),
    )
    return jsonify({"status": "ok", "mode": engine.mode})


@app.route("/api/experiment/run", methods=["POST"])
def run_experiment():
    data = request.get_json(silent=True) or {}
    exp = engine.run_experiment(
        name=data.get("name", ""),
        exp_type=data.get("type", "Custom Experiment"),
        inflow_ls=float(data.get("inflow_ls", 20.0)),
        restriction_pct=float(data.get("restriction_pct", 0.0)),
    )
    return jsonify({"status": "ok", "experiment": exp})


@app.route("/api/alerts/<int:alert_id>/resolve", methods=["POST"])
def resolve_alert(alert_id: int):
    ok = engine.resolve_alert(alert_id)
    return jsonify({"status": "ok" if ok else "not_found"})


@app.route("/api/settings", methods=["GET", "POST"])
def handle_settings():
    if request.method == "POST":
        data = request.get_json(silent=True) or {}
        for key, val in data.items():
            if key in engine.settings:
                engine.settings[key] = val
        engine.channel_max_level_cm = float(engine.settings["channel_max_cm"])
        engine.warning_level_cm = float(engine.settings["warning_threshold_cm"])
        engine.critical_level_cm = float(engine.settings["critical_threshold_cm"])
        return jsonify({"status": "ok", "settings": engine.settings})
    return jsonify(engine.settings)


@app.route("/api/data/reset", methods=["POST"])
def reset_data():
    data = request.get_json(silent=True) or {}
    target = data.get("target", "alerts")
    if target == "alerts":
        for a in engine.alerts:
            a["status"] = "resolved"
    elif target == "baseline":
        engine.baseline["samples_learned"] = 1
        r = engine.history[-1]
        engine.baseline["upstream_mean"] = r.upstream_level
        engine.baseline["downstream_mean"] = r.downstream_level
        engine.baseline["inflow_mean"] = r.inflow
        engine.baseline["outflow_mean"] = r.outflow
    return jsonify({"status": "ok"})


@app.route("/api/export/<dataset>", methods=["GET"])
def export_csv(dataset: str):
    output = io.StringIO()
    writer = csv.writer(output)

    if dataset == "sensor_measurements":
        writer.writerow(["Timestamp", "Upstream Level (cm)", "Downstream Level (cm)", "Inflow (L/s)", "Outflow (L/s)", "Restriction (%)", "Mode", "RSSI (dBm)"])
        for r in engine.history:
            writer.writerow([r.timestamp, r.upstream_level, r.downstream_level, r.inflow, r.outflow, r.restriction_pct, r.mode, r.signal_rssi])
        filename = "drainpulse_sensor_measurements.csv"

    elif dataset == "hydraulic_analysis":
        writer.writerow(["Timestamp", "Upstream (cm)", "Downstream (cm)", "Differential (cm)", "Flow Efficiency (%)", "Attenuation (%)"])
        for r in engine.history:
            diff = round(r.upstream_level - r.downstream_level, 2)
            eff = round((r.outflow / max(0.1, r.inflow)) * 100.0, 1)
            att = round(max(0.0, 100.0 - eff), 1)
            writer.writerow([r.timestamp, r.upstream_level, r.downstream_level, diff, eff, att])
        filename = "drainpulse_hydraulic_analysis.csv"

    elif dataset == "experimental_results":
        writer.writerow(["ID", "Name", "Type", "Timestamp", "Inflow (L/s)", "Restriction (%)", "Peak Upstream (cm)", "Response Delay (s)", "Remaining Capacity (%)", "Diagnosis"])
        for e in engine.experiments:
            writer.writerow([e["id"], e["name"], e["type"], e["timestamp"], e["inflow_ls"], e["restriction_pct"], e["peak_upstream_cm"], e["response_delay_s"], e["capacity_remaining_pct"], e["diagnosis"]])
        filename = "drainpulse_experimental_results.csv"

    elif dataset == "alert_history":
        writer.writerow(["ID", "Type", "Severity", "Timestamp", "Measurements", "Reason", "Status"])
        for a in engine.alerts:
            writer.writerow([a["id"], a["type"], a["severity"], a["timestamp"], a["measurements"], a["reason"], a["status"]])
        filename = "drainpulse_alert_history.csv"
    else:
        return jsonify({"error": "Unknown dataset"}), 404

    return Response(
        output.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5050, debug=False)
