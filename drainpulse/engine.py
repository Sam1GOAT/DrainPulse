"""
DrainPulse Python Analysis Engine
Implements hydraulic fingerprinting, intelligent drainage diagnosis,
response delay analysis, remaining capacity estimation, adaptive baseline
learning, anomaly detection, predictive warnings, and hydraulic simulation.
"""

from __future__ import annotations

import math
import random
import time
from collections import deque
from dataclasses import dataclass, asdict
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional


@dataclass
class SensorReading:
    timestamp: str
    epoch: float
    upstream_level: float      # cm (0 - 100)
    downstream_level: float    # cm (0 - 100)
    inflow: float              # L/s
    outflow: float             # L/s
    esp32_connected: bool
    signal_rssi: int           # dBm
    mode: str
    restriction_pct: float     # 0 - 100%


class DrainPulseEngine:
    """Core intelligent analysis and simulation engine for DrainPulse."""

    def __init__(self) -> None:
        self.channel_max_level_cm: float = 100.0
        self.channel_length_m: float = 12.0
        self.channel_width_m: float = 0.6
        self.warning_level_cm: float = 70.0
        self.critical_level_cm: float = 85.0
        self.max_design_flow_ls: float = 45.0

        self.mode: str = "normal"  # normal | increased_inflow | blockage | high_water | historical_replay | live
        self.sim_inflow_multiplier: float = 1.0
        self.sim_restriction_pct: float = 0.0
        self.esp32_last_seen: Optional[float] = None
        self.esp32_device_id: str = "ESP32-DP-NODE-01"
        self.sample_interval_sec: float = 1.0

        self.settings: Dict[str, Any] = {
            "device_id": "ESP32-DP-NODE-01",
            "sampling_rate_ms": 1000,
            "channel_max_cm": 100.0,
            "warning_threshold_cm": 70.0,
            "critical_threshold_cm": 85.0,
            "blockage_delta_threshold_cm": 18.0,
            "anomaly_z_threshold": 2.2,
            "auto_baseline_learning": True,
            "predictive_horizon_min": 15,
            "units": "metric",
        }

        self.history: deque[SensorReading] = deque(maxlen=360)
        self.replay_buffer: List[SensorReading] = []
        self.replay_index: int = 0

        self.alerts: List[Dict[str, Any]] = []
        self.alert_counter: int = 1
        self.experiments: List[Dict[str, Any]] = []
        self.diagnosis_history: deque[Dict[str, Any]] = deque(maxlen=50)

        # Adaptive baseline parameters (learned from normal operating patterns)
        self.baseline: Dict[str, Any] = {
            "samples_learned": 420,
            "last_updated": datetime.now().isoformat(timespec="seconds"),
            "upstream_mean": 28.4,
            "upstream_std": 2.6,
            "downstream_mean": 26.1,
            "downstream_std": 2.4,
            "delta_mean": 2.3,
            "delta_std": 0.9,
            "inflow_mean": 14.5,
            "outflow_mean": 14.3,
            "flow_efficiency_mean": 0.985,
            "response_delay_mean": 3.2,
            "fingerprint_vector": [0.32, 0.98, 0.14, 0.88, 0.25, 0.95],
        }

        self._sim_state = {
            "upstream": 28.0,
            "downstream": 25.8,
            "inflow": 14.5,
            "outflow": 14.3,
            "phase": 0.0,
        }

        self._seed_initial_data()

    def _seed_initial_data(self) -> None:
        """Populate initial historical readings, replay scenarios, alerts, and experiments."""
        now = time.time()
        # Seed 60 seconds of normal-to-slight-wave history
        for i in range(60, 0, -1):
            t = now - i
            ts = datetime.fromtimestamp(t).strftime("%H:%M:%S")
            wave = math.sin(i * 0.2) * 1.4
            up = round(28.2 + wave + random.uniform(-0.3, 0.3), 2)
            down = round(25.9 + wave * 0.9 + random.uniform(-0.3, 0.3), 2)
            inf = round(14.5 + math.sin(i * 0.15) * 0.8, 2)
            outf = round(inf - 0.15 + random.uniform(-0.1, 0.1), 2)
            self.history.append(
                SensorReading(
                    timestamp=ts,
                    epoch=t,
                    upstream_level=up,
                    downstream_level=down,
                    inflow=inf,
                    outflow=outf,
                    esp32_connected=True,
                    signal_rssi=-58,
                    mode="normal",
                    restriction_pct=0.0,
                )
            )

        # Seed a rich 90-step Historical Replay buffer showing a storm surge + blockage + recovery
        for i in range(90):
            t = now - (90 - i) * 2
            ts = datetime.fromtimestamp(t).strftime("%H:%M:%S")
            if i < 20:
                up, down, inf, outf, rest, m = 28 + math.sin(i * 0.3), 26 + math.sin(i * 0.3), 14.5, 14.3, 0.0, "normal"
            elif i < 45:
                prog = (i - 20) / 25.0
                up = 28 + prog * 34
                down = 26 + prog * 30
                inf = 14.5 + prog * 22
                outf = inf * 0.92
                rest, m = 5.0, "increased_inflow"
            elif i < 70:
                prog = (i - 45) / 25.0
                up = 62 + prog * 24
                down = 56 - prog * 26
                inf = 28.0
                outf = 28.0 * (1.0 - 0.62 * prog)
                rest, m = 65.0, "blockage"
            else:
                prog = (i - 70) / 20.0
                up = 86 - prog * 54
                down = 30 - prog * 3
                inf = 15.0
                outf = 15.0 + (1.0 - prog) * 10.0
                rest, m = max(0.0, 65.0 * (1.0 - prog * 1.4)), "normal"

            self.replay_buffer.append(
                SensorReading(
                    timestamp=ts,
                    epoch=t,
                    upstream_level=round(up, 2),
                    downstream_level=round(down, 2),
                    inflow=round(inf, 2),
                    outflow=round(outf, 2),
                    esp32_connected=True,
                    signal_rssi=-61,
                    mode=m,
                    restriction_pct=round(rest, 1),
                )
            )

        # Seed sample alerts
        self.alerts = [
            {
                "id": 1,
                "type": "Possible Blockage",
                "severity": "critical",
                "timestamp": (datetime.now() - timedelta(minutes=42)).strftime("%Y-%m-%d %H:%M:%S"),
                "measurements": "Upstream: 74.2 cm | Downstream: 31.8 cm | Outflow: 8.4 L/s",
                "reason": "Upstream-downstream differential (42.4 cm) exceeded normal baseline by 4.8σ with 61% outflow attenuation.",
                "status": "resolved",
            },
            {
                "id": 2,
                "type": "Increased Inflow Surge",
                "severity": "warning",
                "timestamp": (datetime.now() - timedelta(minutes=18)).strftime("%Y-%m-%d %H:%M:%S"),
                "measurements": "Inflow: 31.6 L/s | Upstream: 58.4 cm | Capacity: 41.6%",
                "reason": "Incoming flow rate 2.18× above learned baseline (14.5 L/s).",
                "status": "resolved",
            },
        ]
        self.alert_counter = 3

        # Seed initial experiments
        self.experiments = [
            {
                "id": "EXP-001",
                "name": "Baseline Normal Flow Calibration",
                "type": "Normal-Flow Experiment",
                "timestamp": (datetime.now() - timedelta(hours=3)).strftime("%Y-%m-%d %H:%M"),
                "inflow_ls": 14.5,
                "restriction_pct": 0.0,
                "peak_upstream_cm": 29.8,
                "response_delay_s": 3.1,
                "capacity_remaining_pct": 70.2,
                "diagnosis": "Normal Drainage",
            },
            {
                "id": "EXP-002",
                "name": "60% Mid-Channel Restriction Test",
                "type": "Adjustable Restriction Experiment",
                "timestamp": (datetime.now() - timedelta(hours=1, minutes=20)).strftime("%Y-%m-%d %H:%M"),
                "inflow_ls": 22.0,
                "restriction_pct": 60.0,
                "peak_upstream_cm": 76.4,
                "response_delay_s": 9.8,
                "capacity_remaining_pct": 23.6,
                "diagnosis": "Possible Blockage",
            },
        ]

    def set_mode(
        self,
        mode: str,
        inflow_multiplier: Optional[float] = None,
        restriction_pct: Optional[float] = None,
        replay_index: Optional[int] = None,
    ) -> None:
        valid = {"normal", "increased_inflow", "blockage", "high_water", "historical_replay", "live"}
        if mode in valid:
            self.mode = mode
        if inflow_multiplier is not None:
            self.sim_inflow_multiplier = max(0.3, min(3.5, float(inflow_multiplier)))
        if restriction_pct is not None:
            self.sim_restriction_pct = max(0.0, min(95.0, float(restriction_pct)))
        if replay_index is not None and self.replay_buffer:
            self.replay_index = int(replay_index) % len(self.replay_buffer)

    def ingest_esp32(self, payload: Dict[str, Any]) -> SensorReading:
        """Accept real telemetry from ESP32 hardware."""
        now = time.time()
        self.esp32_last_seen = now
        self.mode = "live"
        reading = SensorReading(
            timestamp=datetime.fromtimestamp(now).strftime("%H:%M:%S"),
            epoch=now,
            upstream_level=float(payload.get("upstream_level", 30.0)),
            downstream_level=float(payload.get("downstream_level", 28.0)),
            inflow=float(payload.get("inflow", 15.0)),
            outflow=float(payload.get("outflow", 14.8)),
            esp32_connected=True,
            signal_rssi=int(payload.get("rssi", -55)),
            mode="live",
            restriction_pct=float(payload.get("restriction_pct", 0.0)),
        )
        self.history.append(reading)
        self._update_adaptive_baseline(reading)
        self._evaluate_alerts(reading)
        return reading

    def step_simulation(self) -> SensorReading:
        """Advance simulation by one tick unless live hardware recently posted."""
        now = time.time()
        if self.mode == "live" and self.esp32_last_seen and (now - self.esp32_last_seen) < 5.0:
            return self.history[-1]

        if self.mode == "historical_replay" and self.replay_buffer:
            src = self.replay_buffer[self.replay_index]
            self.replay_index = (self.replay_index + 1) % len(self.replay_buffer)
            reading = SensorReading(
                timestamp=src.timestamp,
                epoch=now,
                upstream_level=src.upstream_level,
                downstream_level=src.downstream_level,
                inflow=src.inflow,
                outflow=src.outflow,
                esp32_connected=True,
                signal_rssi=src.signal_rssi,
                mode="historical_replay",
                restriction_pct=src.restriction_pct,
            )
            self.history.append(reading)
            return reading

        self._sim_state["phase"] += 0.25
        osc = math.sin(self._sim_state["phase"]) * 1.2 + random.uniform(-0.35, 0.35)

        # Target parameters per mode
        if self.mode == "normal":
            target_inflow = 14.5 * self.sim_inflow_multiplier
            eff_rest = self.sim_restriction_pct
        elif self.mode == "increased_inflow":
            target_inflow = 33.5 * max(1.0, self.sim_inflow_multiplier)
            eff_rest = max(self.sim_restriction_pct, 8.0)
        elif self.mode == "blockage":
            target_inflow = 21.0 * self.sim_inflow_multiplier
            eff_rest = max(self.sim_restriction_pct, 68.0)
        elif self.mode == "high_water":
            target_inflow = 39.0 * max(1.0, self.sim_inflow_multiplier)
            eff_rest = max(self.sim_restriction_pct, 32.0)
        else:  # live fallback
            target_inflow = 15.0 * self.sim_inflow_multiplier
            eff_rest = self.sim_restriction_pct

        # Hydraulic response physics
        rest_factor = eff_rest / 100.0
        target_outflow = target_inflow * (1.0 - rest_factor * 0.78)
        target_upstream = min(
            self.channel_max_level_cm - 2.0,
            14.0 + target_inflow * 1.25 + rest_factor * 46.0 + osc,
        )
        target_downstream = max(
            6.0,
            min(
                self.channel_max_level_cm - 5.0,
                12.0 + target_outflow * 1.15 - rest_factor * 14.0 + osc * 0.7,
            ),
        )

        # Smooth exponential approach
        alpha = 0.28
        self._sim_state["inflow"] += (target_inflow - self._sim_state["inflow"]) * alpha
        self._sim_state["outflow"] += (target_outflow - self._sim_state["outflow"]) * alpha
        self._sim_state["upstream"] += (target_upstream - self._sim_state["upstream"]) * alpha
        self._sim_state["downstream"] += (target_downstream - self._sim_state["downstream"]) * alpha

        reading = SensorReading(
            timestamp=datetime.fromtimestamp(now).strftime("%H:%M:%S"),
            epoch=now,
            upstream_level=round(max(2.0, self._sim_state["upstream"]), 2),
            downstream_level=round(max(2.0, self._sim_state["downstream"]), 2),
            inflow=round(max(0.5, self._sim_state["inflow"]), 2),
            outflow=round(max(0.2, self._sim_state["outflow"]), 2),
            esp32_connected=True,
            signal_rssi=-56 + random.randint(-3, 3),
            mode=self.mode,
            restriction_pct=round(eff_rest, 1),
        )
        self.history.append(reading)
        if self.mode == "normal" and self.settings.get("auto_baseline_learning", True):
            self._update_adaptive_baseline(reading)
        self._evaluate_alerts(reading)
        return reading

    def _update_adaptive_baseline(self, r: SensorReading) -> None:
        """Exponentially weighted moving baseline update during normal operation."""
        n = self.baseline["samples_learned"]
        w = 0.015
        self.baseline["upstream_mean"] = round((1 - w) * self.baseline["upstream_mean"] + w * r.upstream_level, 3)
        self.baseline["downstream_mean"] = round((1 - w) * self.baseline["downstream_mean"] + w * r.downstream_level, 3)
        delta = r.upstream_level - r.downstream_level
        self.baseline["delta_mean"] = round((1 - w) * self.baseline["delta_mean"] + w * delta, 3)
        self.baseline["inflow_mean"] = round((1 - w) * self.baseline["inflow_mean"] + w * r.inflow, 3)
        self.baseline["outflow_mean"] = round((1 - w) * self.baseline["outflow_mean"] + w * r.outflow, 3)
        self.baseline["samples_learned"] = n + 1
        self.baseline["last_updated"] = datetime.now().isoformat(timespec="seconds")

    def compute_hydraulic_fingerprint(self, r: SensorReading) -> Dict[str, Any]:
        """Compute current 6-axis hydraulic fingerprint and similarity to learned baseline."""
        level_norm = min(1.0, r.upstream_level / self.channel_max_level_cm)
        flow_eff = min(1.0, r.outflow / max(0.1, r.inflow))
        delta = max(0.0, r.upstream_level - r.downstream_level)
        head_loss_idx = min(1.0, delta / 50.0)
        stability = self._compute_stability_index()
        inflow_load = min(1.0, r.inflow / self.max_design_flow_ls)
        delay_score = max(0.0, 1.0 - (self.compute_response_delay()["delay_seconds"] / 15.0))

        current_vec = [
            round(level_norm, 3),
            round(flow_eff, 3),
            round(head_loss_idx, 3),
            round(stability, 3),
            round(inflow_load, 3),
            round(delay_score, 3),
        ]
        base_vec = self.baseline["fingerprint_vector"]

        # Cosine / Euclidean hybrid similarity
        dist = math.sqrt(sum((a - b) ** 2 for a, b in zip(current_vec, base_vec)) / len(current_vec))
        similarity_pct = round(max(0.0, min(100.0, (1.0 - dist * 1.45) * 100.0)), 1)

        return {
            "axes": [
                "Water Level Load",
                "Flow Efficiency",
                "Head Loss Index",
                "Channel Stability",
                "Inflow Intensity",
                "Response Agility",
            ],
            "current_vector": current_vec,
            "baseline_vector": base_vec,
            "similarity_pct": similarity_pct,
            "flow_to_level_ratio": round(r.outflow / max(1.0, r.upstream_level), 3),
            "attenuation_pct": round(max(0.0, (1.0 - flow_eff) * 100.0), 1),
        }

    def _compute_stability_index(self) -> float:
        recent = list(self.history)[-10:]
        if len(recent) < 3:
            return 0.92
        mean_u = sum(x.upstream_level for x in recent) / len(recent)
        var = sum((x.upstream_level - mean_u) ** 2 for x in recent) / len(recent)
        std = math.sqrt(var)
        return max(0.1, min(1.0, 1.0 - std / 15.0))

    def compute_response_delay(self) -> Dict[str, Any]:
        """Estimate upstream-to-downstream hydraulic response lag and damping."""
        recent = list(self.history)[-20:]
        r = recent[-1]
        delta = max(0.0, r.upstream_level - r.downstream_level)
        # Base transit time + restriction-induced lag
        delay_s = round(2.8 + (delta * 0.19) + (r.restriction_pct * 0.06), 2)
        baseline_delay = self.baseline["response_delay_mean"]
        delay_diff = round(delay_s - baseline_delay, 2)
        damping = round(max(0.05, 1.0 - (r.outflow / max(0.5, r.inflow)) * 0.85), 2)

        status = "Normal"
        if delay_diff > 4.0:
            status = "Severely Delayed"
        elif delay_diff > 1.8:
            status = "Elevated Lag"

        return {
            "delay_seconds": delay_s,
            "baseline_seconds": baseline_delay,
            "deviation_seconds": delay_diff,
            "damping_factor": damping,
            "status": status,
        }

    def compute_capacity(self, r: SensorReading) -> Dict[str, Any]:
        """Estimate remaining drainage channel capacity and time to critical threshold."""
        max_cm = float(self.settings["channel_max_cm"])
        crit_cm = float(self.settings["critical_threshold_cm"])
        warn_cm = float(self.settings["warning_threshold_cm"])

        used_pct = round(min(100.0, (r.upstream_level / max_cm) * 100.0), 1)
        remaining_pct = round(max(0.0, 100.0 - used_pct), 1)
        remaining_cm = round(max(0.0, max_cm - r.upstream_level), 1)

        # Volume in liters (channel_length_m * channel_width_m * height_m * 1000)
        total_vol_l = self.channel_length_m * self.channel_width_m * (max_cm / 100.0) * 1000.0
        remaining_vol_l = round(total_vol_l * (remaining_pct / 100.0), 0)

        net_accumulation_ls = max(0.0, r.inflow - r.outflow)
        if net_accumulation_ls > 0.25 and r.upstream_level < crit_cm:
            vol_to_crit = self.channel_length_m * self.channel_width_m * ((crit_cm - r.upstream_level) / 100.0) * 1000.0
            ttc_sec = round(vol_to_crit / net_accumulation_ls, 0)
            ttc_str = f"{int(ttc_sec // 60)}m {int(ttc_sec % 60)}s" if ttc_sec < 3600 else "> 60 min"
        elif r.upstream_level >= crit_cm:
            ttc_str = "THRESHOLD EXCEEDED"
        else:
            ttc_str = "Stable (No Accumulation)"

        return {
            "current_level_cm": r.upstream_level,
            "used_pct": used_pct,
            "remaining_pct": remaining_pct,
            "remaining_cm": remaining_cm,
            "remaining_volume_liters": remaining_vol_l,
            "net_accumulation_ls": round(net_accumulation_ls, 2),
            "time_to_critical": ttc_str,
            "approaching_warning": r.upstream_level >= warn_cm,
            "approaching_critical": r.upstream_level >= crit_cm,
        }

    def diagnose(self, r: SensorReading, fp: Dict[str, Any], delay: Dict[str, Any]) -> Dict[str, Any]:
        """Intelligent Drainage Diagnosis with multi-measurement evidence."""
        delta = round(r.upstream_level - r.downstream_level, 2)
        flow_ratio = round(r.outflow / max(0.1, r.inflow), 2)
        crit_cm = float(self.settings["critical_threshold_cm"])
        warn_cm = float(self.settings["warning_threshold_cm"])
        block_delta = float(self.settings["blockage_delta_threshold_cm"])

        evidence: List[str] = []
        if r.upstream_level >= crit_cm:
            label = "Critically High Water Levels"
            severity = "critical"
            confidence = 96
            evidence = [
                f"Upstream water level ({r.upstream_level} cm) has exceeded critical threshold ({crit_cm} cm).",
                f"Remaining freeboard is only {round(self.settings['channel_max_cm'] - r.upstream_level, 1)} cm.",
                f"Hydraulic fingerprint similarity dropped to {fp['similarity_pct']}%.",
            ]
        elif delta >= block_delta and flow_ratio < 0.72:
            label = "Possible Blockage"
            severity = "critical"
            confidence = 93
            evidence = [
                f"Upstream-downstream head differential is {delta} cm (normal baseline: {self.baseline['delta_mean']:.1f} cm).",
                f"Outflow ({r.outflow} L/s) is {round((1 - flow_ratio) * 100, 1)}% lower than inflow ({r.inflow} L/s).",
                f"Response delay elevated to {delay['delay_seconds']}s (+{delay['deviation_seconds']}s above baseline).",
            ]
        elif flow_ratio < 0.78:
            label = "Reduced Flow"
            severity = "warning"
            confidence = 87
            evidence = [
                f"Flow efficiency dropped to {round(flow_ratio * 100, 1)}% (baseline: {round(self.baseline['flow_efficiency_mean']*100, 1)}%).",
                f"Moderate upstream accumulation detected ({r.upstream_level} cm vs {r.downstream_level} cm downstream).",
                f"Channel attenuation is {fp['attenuation_pct']}%.",
            ]
        elif r.inflow > self.baseline["inflow_mean"] * 1.55 or r.upstream_level >= warn_cm:
            label = "Increased Inflow"
            severity = "warning"
            confidence = 91
            evidence = [
                f"Incoming flow ({r.inflow} L/s) is {round(r.inflow / max(0.1, self.baseline['inflow_mean']), 2)}× higher than baseline.",
                f"Upstream level rose to {r.upstream_level} cm; downstream is tracking at {r.downstream_level} cm.",
                f"Channel is actively conveying surge with {round(flow_ratio * 100, 1)}% flow-through efficiency.",
            ]
        else:
            label = "Normal Drainage"
            severity = "normal"
            confidence = 97
            evidence = [
                f"Upstream ({r.upstream_level} cm) and downstream ({r.downstream_level} cm) levels are balanced (Δ={delta} cm).",
                f"Inflow ({r.inflow} L/s) and outflow ({r.outflow} L/s) show {round(flow_ratio * 100, 1)}% conveyance efficiency.",
                f"Hydraulic fingerprint matches learned baseline at {fp['similarity_pct']}% similarity.",
            ]

        result = {
            "condition": label,
            "severity": severity,
            "confidence_pct": confidence,
            "evidence": evidence,
            "timestamp": r.timestamp,
        }
        if not self.diagnosis_history or self.diagnosis_history[-1]["condition"] != label:
            self.diagnosis_history.appendleft(result)
        return result

    def detect_anomalies(self, r: SensorReading, fp: Dict[str, Any]) -> Dict[str, Any]:
        """Detect subtle anomalies even before hard thresholds are crossed."""
        delta = r.upstream_level - r.downstream_level
        z_up = round((r.upstream_level - self.baseline["upstream_mean"]) / max(0.5, self.baseline["upstream_std"]), 2)
        z_delta = round((delta - self.baseline["delta_mean"]) / max(0.4, self.baseline["delta_std"]), 2)
        z_thresh = float(self.settings["anomaly_z_threshold"])

        anomalies = []
        if abs(z_delta) >= z_thresh:
            anomalies.append({
                "metric": "Upstream-Downstream Differential",
                "z_score": z_delta,
                "detail": f"Differential {delta:.1f} cm deviates {z_delta:+.2f}σ from baseline ({self.baseline['delta_mean']:.1f} cm).",
                "severity": "high" if abs(z_delta) > 3.5 else "medium",
            })
        if abs(z_up) >= z_thresh:
            anomalies.append({
                "metric": "Upstream Level Deviation",
                "z_score": z_up,
                "detail": f"Upstream level {r.upstream_level:.1f} cm is {z_up:+.2f}σ from learned mean.",
                "severity": "high" if z_up > 3.5 else "medium",
            })
        if fp["similarity_pct"] < 80.0:
            anomalies.append({
                "metric": "Hydraulic Fingerprint Drift",
                "z_score": round((85.0 - fp["similarity_pct"]) / 8.0, 2),
                "detail": f"Fingerprint similarity fell to {fp['similarity_pct']}% indicating altered hydraulic regime.",
                "severity": "high" if fp["similarity_pct"] < 65.0 else "medium",
            })

        return {
            "anomaly_detected": len(anomalies) > 0,
            "count": len(anomalies),
            "z_upstream": z_up,
            "z_differential": z_delta,
            "items": anomalies,
        }

    def predict_warnings(self, r: SensorReading, cap: Dict[str, Any]) -> List[Dict[str, Any]]:
        """Trend-based early-warning predictions."""
        recent = list(self.history)[-12:]
        if len(recent) >= 4:
            slope_cm_per_s = (recent[-1].upstream_level - recent[0].upstream_level) / max(1.0, len(recent) - 1)
        else:
            slope_cm_per_s = 0.0

        projected_5min = round(min(100.0, max(0.0, r.upstream_level + slope_cm_per_s * 30.0)), 1)
        warnings = []

        if projected_5min >= self.settings["critical_threshold_cm"] or cap["approaching_critical"]:
            warnings.append({
                "title": "Possible Overflow Risk",
                "risk": "high",
                "horizon": "5–10 min",
                "detail": f"Projected level ({projected_5min} cm) approaches critical threshold ({self.settings['critical_threshold_cm']} cm).",
            })
        if slope_cm_per_s > 0.25:
            warnings.append({
                "title": "Rapidly Increasing Water Level",
                "risk": "medium",
                "horizon": "Immediate",
                "detail": f"Water level rising at +{slope_cm_per_s:.2f} cm/s; remaining capacity {cap['remaining_pct']}%.",
            })
        if r.outflow < r.inflow * 0.8:
            warnings.append({
                "title": "Possible Channel Restriction Forming",
                "risk": "high" if r.outflow < r.inflow * 0.6 else "medium",
                "horizon": "Ongoing",
                "detail": f"Outflow deficit of {round(r.inflow - r.outflow, 1)} L/s suggests downstream impedance.",
            })
        if not warnings:
            warnings.append({
                "title": "No Imminent Hydraulic Risks",
                "risk": "low",
                "horizon": "Next 15 min",
                "detail": f"Projected level steady at {projected_5min} cm with {cap['remaining_pct']}% capacity available.",
            })
        return warnings

    def _evaluate_alerts(self, r: SensorReading) -> None:
        """Record system alerts when critical or warning conditions occur (debounced)."""
        crit = float(self.settings["critical_threshold_cm"])
        delta = r.upstream_level - r.downstream_level
        alert_type = None
        severity = "warning"
        reason = ""

        if r.upstream_level >= crit:
            alert_type = "Critically High Water Level"
            severity = "critical"
            reason = f"Upstream level reached {r.upstream_level} cm (threshold: {crit} cm)."
        elif delta >= float(self.settings["blockage_delta_threshold_cm"]) and r.outflow < r.inflow * 0.72:
            alert_type = "Possible Blockage Detected"
            severity = "critical"
            reason = f"Head differential {delta:.1f} cm with {round((1 - r.outflow / max(0.1, r.inflow))*100, 1)}% flow loss."

        if alert_type:
            # Avoid duplicate active alerts of the same type
            for a in self.alerts:
                if a["type"] == alert_type and a["status"] == "active":
                    return
            self.alerts.insert(
                0,
                {
                    "id": self.alert_counter,
                    "type": alert_type,
                    "severity": severity,
                    "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                    "measurements": f"Upstream: {r.upstream_level} cm | Downstream: {r.downstream_level} cm | In: {r.inflow} L/s | Out: {r.outflow} L/s",
                    "reason": reason,
                    "status": "active",
                },
            )
            self.alert_counter += 1
            self.alerts = self.alerts[:50]

    def resolve_alert(self, alert_id: int) -> bool:
        for a in self.alerts:
            if a["id"] == alert_id:
                a["status"] = "resolved"
                return True
        return False

    def run_experiment(self, name: str, exp_type: str, inflow_ls: float, restriction_pct: float) -> Dict[str, Any]:
        """Run a controlled hydraulic experiment and record results."""
        rest_f = restriction_pct / 100.0
        outflow = round(inflow_ls * (1.0 - rest_f * 0.78), 2)
        peak_up = round(min(100.0, 14.0 + inflow_ls * 1.25 + rest_f * 46.0), 1)
        peak_down = round(max(6.0, 12.0 + outflow * 1.15 - rest_f * 14.0), 1)
        delay_s = round(2.8 + max(0.0, peak_up - peak_down) * 0.19 + restriction_pct * 0.06, 2)
        cap_rem = round(max(0.0, 100.0 - peak_up), 1)

        if peak_up >= self.settings["critical_threshold_cm"]:
            diag = "Critically High Water Levels"
        elif (peak_up - peak_down) >= 18.0 and outflow < inflow_ls * 0.72:
            diag = "Possible Blockage"
        elif inflow_ls > 24.0:
            diag = "Increased Inflow"
        else:
            diag = "Normal Drainage"

        exp = {
            "id": f"EXP-{len(self.experiments) + 1:03d}",
            "name": name or f"{exp_type} #{len(self.experiments) + 1}",
            "type": exp_type,
            "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M"),
            "inflow_ls": round(inflow_ls, 2),
            "outflow_ls": outflow,
            "restriction_pct": round(restriction_pct, 1),
            "peak_upstream_cm": peak_up,
            "peak_downstream_cm": peak_down,
            "response_delay_s": delay_s,
            "capacity_remaining_pct": cap_rem,
            "diagnosis": diag,
        }
        self.experiments.insert(0, exp)
        return exp

    def get_snapshot(self) -> Dict[str, Any]:
        """Return complete telemetry & intelligence payload for the web dashboard."""
        r = self.step_simulation()
        fp = self.compute_hydraulic_fingerprint(r)
        delay = self.compute_response_delay()
        cap = self.compute_capacity(r)
        diag = self.diagnose(r, fp, delay)
        anomalies = self.detect_anomalies(r, fp)
        warnings = self.predict_warnings(r, cap)

        return {
            "current": asdict(r),
            "history": [asdict(x) for x in list(self.history)[-60:]],
            "fingerprint": fp,
            "response_delay": delay,
            "capacity": cap,
            "diagnosis": diag,
            "diagnosis_history": list(self.diagnosis_history)[:12],
            "baseline": self.baseline,
            "anomalies": anomalies,
            "predictive_warnings": warnings,
            "alerts": self.alerts[:20],
            "active_alert_count": sum(1 for a in self.alerts if a["status"] == "active"),
            "experiments": self.experiments[:15],
            "replay": {
                "index": self.replay_index,
                "total": len(self.replay_buffer),
                "buffer": [asdict(x) for x in self.replay_buffer],
            },
            "settings": self.settings,
            "sim_controls": {
                "mode": self.mode,
                "inflow_multiplier": self.sim_inflow_multiplier,
                "restriction_pct": self.sim_restriction_pct,
            },
        }
